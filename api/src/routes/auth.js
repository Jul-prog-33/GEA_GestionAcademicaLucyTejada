import express from 'express';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { asynchronous } from '../middleware/asynchronous.js';
import { autenticar } from '../middleware/auth.js';
import { db } from '../db/index.js';
import { ROLES_MFA_OBLIGATORIO } from '../roles.js';
import { AppError } from '../errors.js';
import { verifyPassword, hashPassword } from '../services/passwords.js';
import { generarCodigoTOTP, generarSecretoMFA } from '../services/mfa.js';
import { registrarAuditoria } from '../services/auditoria.js';
import { crearCredencial, emitirSesion, huella, leerMfa, notificarCredencial, protegerMfa, revocarCredenciales } from '../services/credenciales.js';
import { calcularEdad } from '../services/ValidadorMatricula.js';
import { claveValida, correoValido, documento, domicilio, fechaIso, hoyBogota, textoCorto, validar } from '../validators.js';

const router = express.Router();
const correoSchema = z.object({ correo: correoValido });
const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const claveAcceso = z.string().min(1).refine(value => Buffer.byteLength(value) <= 72);
const perfil = documento.safeExtend(domicilio.shape).safeExtend({
  correo: correoValido, clave: claveValida, nombres: textoCorto, apellidos: textoCorto,
  fecha_nacimiento: fechaIso, version: textoCorto, aceptaPrivacidad: z.literal(true),
  rol: z.enum(['estudiante', 'acudiente']),
  genero: z.enum(['Femenino', 'Masculino', 'No binario', 'Prefiere no decir']).optional()
});
const hashFalso = await hashPassword('GEA-' + crypto.randomUUID());

function auditoria(req, accion, user, resultado = 'EXITO') {
  return registrarAuditoria({
    usuarioId: user?.id ?? null, rol: user?.rol ?? null, accion,
    recurso: 'auth', resultado, ip: req.ip
  });
}

async function desafioMfa(req, usuario) {
  if (process.env.MFA_SIEMPRE_QR !== '1' && usuario.mfa_habilitado && usuario.mfa_secreto) {
    const mfaToken = await crearCredencial(usuario.id, 'mfa', 5, usuario.mfa_secreto);
    return { mfaRequerido: true, mfaToken };
  }
  const secreto = generarSecretoMFA(32);
  const mfaToken = await crearCredencial(usuario.id, 'mfa', 5, protegerMfa(req.app.locals.jwtSecret, secreto));
  const etiqueta = encodeURIComponent('GEA:' + usuario.correo);
  return { mfaRequerido: true, mfaToken, configuracionMfa: 'otpauth://totp/' + etiqueta + '?secret=' + secreto + '&issuer=GEA' };
}

async function codigosMfa(usuarioId) {
  await db.run('DELETE FROM mfa_recuperacion WHERE usuario_id = $1', usuarioId);
  const codes = Array.from({ length: 8 }, () => randomBytes(12).toString('base64url'));
  await db.run('INSERT INTO mfa_recuperacion (huella,usuario_id) SELECT unnest($1::text[]),$2',
    codes.map(huella), usuarioId);
  return codes;
}

router.use(asynchronous(async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (process.env.GEA_AUTH_TIMING === '1' && req.method === 'POST' && req.path === '/login') {
    const started = performance.now();
    const metrics = {};
    req.authTiming = metrics;
    res.once('finish', () => console.log(JSON.stringify({
      event: 'auth_timing', status: res.statusCode, totalMs: performance.now() - started, ...metrics
    })));
  }
  if (req.method !== 'POST') return next();
  const correo = typeof req.body?.correo === 'string' ? req.body.correo.slice(0, 254).trim().toLowerCase() : '';
  const ruta = req.path.toLowerCase().replace(/\/+$/, '');
  const claves = [huella('ip:' + ruta + ':' + req.ip)];
  if (correo) claves.push(huella('correo:' + ruta + ':' + correo));
  const credencial = req.body?.mfaToken ?? req.body?.token;
  if (typeof credencial === 'string' && tokenSchema.safeParse(credencial).success) {
    claves.push(huella('credencial:' + ruta + ':' + credencial));
  }
  const limitStarted = req.authTiming && performance.now();
  for (const [index, clave] of claves.entries()) {
    const { total } = await db.one(`
      INSERT INTO intentos_auth VALUES ($1, now(), 1)
      ON CONFLICT (clave) DO UPDATE SET
        total = CASE WHEN intentos_auth.ventana <= now() - interval '15 minutes' THEN 1
                     ELSE LEAST(intentos_auth.total + 1, 1000) END,
        ventana = CASE WHEN intentos_auth.ventana <= now() - interval '15 minutes' THEN now()
                       ELSE intentos_auth.ventana END
      RETURNING total
    `, clave);
    if (req.authTiming) req.authTiming.rateLimitMs = performance.now() - limitStarted;
    if (total > (index === 0 ? 240 : 12)) {
      res.set('Retry-After', '900');
      await auditoria(req, 'LIMITE_AUTH', null, 'DENEGADO');
      return res.status(429).json({ error: 'Demasiados intentos. Intente más tarde' });
    }
  }
  return next();
}));

router.post('/login', asynchronous(async (req, res) => {
  const { correo, password, clave } = validar(correoSchema.extend({
    password: claveAcceso.optional(), clave: claveAcceso.optional()
  }).refine(value => value.password || value.clave), req.body);
  const lookupStarted = req.authTiming && performance.now();
  const user = await db.one('SELECT * FROM usuarios WHERE lower(correo) = $1', correo);
  if (req.authTiming) req.authTiming.lookupMs = performance.now() - lookupStarted;
  const bcryptStarted = req.authTiming && performance.now();
  const correcta = await verifyPassword(password ?? clave, user?.password_hash ?? hashFalso);
  if (req.authTiming) req.authTiming.bcryptMs = performance.now() - bcryptStarted;
  if (!correcta || !user?.activo || !user.verificado_en) {
    await auditoria(req, 'LOGIN_FALLIDO', user, 'DENEGADO');
    return res.status(401).json({ error: 'Credenciales inválidas' });
  }
  const transactionStarted = req.authTiming && performance.now();
  const data = await db.transaction(async () => {
    if (req.authTiming) req.authTiming.checkoutAndBeginMs = performance.now() - transactionStarted;
    const actual = await db.one('SELECT * FROM usuarios WHERE id = $1 FOR UPDATE', user.id);
    if (actual.password_hash !== user.password_hash || !actual.activo || !actual.verificado_en) {
      throw new AppError(401, 'Credenciales inválidas');
    }
    if (ROLES_MFA_OBLIGATORIO.has(actual.rol) || actual.mfa_habilitado) {
      return desafioMfa(req, actual);
    }
    await auditoria(req, 'LOGIN_EXITOSO', actual);
    return emitirSesion(actual, req.app.locals.jwtSecret, false);
  });
  if (req.authTiming) req.authTiming.transactionMs = performance.now() - transactionStarted;
  res.json(data);
}));

router.post('/mfa/verificar', asynchronous(async (req, res) => {
  const { mfaToken, codigo } = validar(z.object({ mfaToken: tokenSchema, codigo: z.string().regex(/^\d{6}$/) }), req.body);
  const sesion = await db.transaction(async () => {
    const hash = huella(mfaToken);
    const token = await db.one("SELECT usuario_id FROM credenciales_un_uso WHERE huella = $1 AND proposito = 'mfa' AND vence_en > now()", hash);
    if (!token) return null;
    const user = await db.one('SELECT * FROM usuarios WHERE id = $1 FOR UPDATE', token.usuario_id);
    const acceso = await db.one("SELECT secreto_pendiente FROM credenciales_un_uso WHERE huella = $1 AND vence_en > now() FOR UPDATE", hash);
    if (!user?.activo || !user.verificado_en || !acceso?.secreto_pendiente) return null;
    const secreto = leerMfa(req.app.locals.jwtSecret, acceso.secreto_pendiente);
    const paso = Math.floor(Date.now() / 30000);
    const usado = [paso - 1, paso, paso + 1].find(t =>
      (user.ultimo_totp == null || t > Number(user.ultimo_totp)) &&
      timingSafeEqual(Buffer.from(generarCodigoTOTP(secreto, t * 30000)), Buffer.from(codigo)));
    if (usado === undefined) return null;
    let codigosRecuperacion;
    if (user.mfa_habilitado) {
      await db.run('UPDATE usuarios SET ultimo_totp = $1 WHERE id = $2', usado, user.id);
    } else {
      await db.run('UPDATE usuarios SET mfa_habilitado = 1, mfa_secreto = $1, ultimo_totp = $2 WHERE id = $3',
        acceso.secreto_pendiente, usado, user.id);
      codigosRecuperacion = await codigosMfa(user.id);
    }
    await db.run("DELETE FROM credenciales_un_uso WHERE usuario_id = $1 AND proposito = 'mfa'", user.id);
    await auditoria(req, 'LOGIN_MFA_EXITOSO', user);
    const sesionEmitida = await emitirSesion(user, req.app.locals.jwtSecret, true);
    return codigosRecuperacion ? { ...sesionEmitida, codigosRecuperacion } : sesionEmitida;
  });
  if (!sesion) {
    await auditoria(req, 'MFA_FALLIDO', null, 'DENEGADO');
    return res.status(401).json({ error: 'Código MFA inválido o expirado' });
  }
  return res.json(sesion);
}));

router.post('/mfa/recuperar', asynchronous(async (req, res) => {
  const { mfaToken, codigo } = validar(z.object({ mfaToken: tokenSchema,
    codigo: z.string().regex(/^[A-Za-z0-9_-]{16}$/) }), req.body);
  const desafio = await db.transaction(async () => {
    const digest = huella(mfaToken);
    const referencia = await db.one("SELECT usuario_id FROM credenciales_un_uso WHERE huella = $1 AND proposito = 'mfa' AND vence_en > now()", digest);
    if (!referencia) return null;
    const user = await db.one('SELECT * FROM usuarios WHERE id = $1 FOR UPDATE', referencia.usuario_id);
    const acceso = await db.one("SELECT huella FROM credenciales_un_uso WHERE huella = $1 AND vence_en > now() FOR UPDATE", digest);
    if (!acceso || !user?.activo || !user.verificado_en || !user.mfa_habilitado) return null;
    const usada = await db.run('DELETE FROM mfa_recuperacion WHERE huella = $1 AND usuario_id = $2',
      huella(codigo), user.id);
    if (!usada.rowCount) return null;
    await db.run('DELETE FROM mfa_recuperacion WHERE usuario_id = $1', user.id);
    await db.run('UPDATE usuarios SET mfa_habilitado = 0, mfa_secreto = NULL, ultimo_totp = NULL WHERE id = $1', user.id);
    await revocarCredenciales(user.id);
    await auditoria(req, 'MFA_RECUPERADO', user);
    return desafioMfa(req, { ...user, mfa_habilitado: 0 });
  });
  if (!desafio) {
    await auditoria(req, 'MFA_RECUPERACION_DENEGADA', null, 'DENEGADO');
    return res.status(401).json({ error: 'Código de recuperación inválido o expirado' });
  }
  return res.json(desafio);
}));

router.post('/registro', asynchronous(async (req, res) => {
  const d = validar(perfil, req.body);
  if (calcularEdad(d.fecha_nacimiento, hoyBogota()) < 18 || (d.rol === 'estudiante' && !d.genero)) {
    throw new AppError(400, 'El registro requiere una persona mayor de edad y todos los datos de su perfil');
  }
  const hash = await hashPassword(d.clave);
  await db.transaction(async () => {
    if (!await db.one('SELECT version FROM politicas_privacidad WHERE version = $1 AND vigente = 1 FOR SHARE', d.version)) {
      throw new AppError(409, 'Acepte la política de privacidad vigente');
    }
    const user = await db.one(`
      INSERT INTO usuarios (correo, password_hash, rol, nombres, apellidos, activo)
      VALUES ($1,$2,$3,$4,$5,0) RETURNING id, correo, rol
    `, d.correo, hash, d.rol, d.nombres, d.apellidos);
    const datos = [user.id, d.tipo_doc, d.numero_doc, d.telefono, d.direccion, d.barrio_zona, d.ciudad_origen, d.version];
    if (d.rol === 'estudiante') {
      await db.run(`INSERT INTO estudiantes (usuario_id, tipo_doc, numero_doc, telefono, direccion,
        barrio_zona, ciudad_origen, acepto_privacidad_version, nombres, apellidos, fecha_nacimiento, genero)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, ...datos, d.nombres, d.apellidos, d.fecha_nacimiento, d.genero);
    } else {
      await db.run(`INSERT INTO acudientes (usuario_id, tipo_doc, numero_doc, telefono, direccion,
        barrio_zona, ciudad_origen, acepto_privacidad_version) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, ...datos);
    }
    await db.run('INSERT INTO aceptaciones_privacidad (usuario_id, version) VALUES ($1, $2)', user.id, d.version);
    const tokenSimulado = await notificarCredencial(user, 'activacion', 1440);
    await auditoria(req, 'REGISTRO_PUBLICO', user);
    req._codigoSimulado = !process.env.SMTP_HOST ? tokenSimulado : undefined;
  });
  res.status(201).json({ ok: true, mensaje: 'Revise su correo para activar la cuenta', ...(req._codigoSimulado ? { codigoSimulado: req._codigoSimulado } : {}) });
}));

router.post('/recuperar', asynchronous(async (req, res) => {
  const { correo } = validar(correoSchema, req.body);
  await db.transaction(async () => {
    const user = await db.one(`
      SELECT id, correo, rol, activo, verificado_en, debe_cambiar_clave FROM usuarios WHERE lower(correo) = $1 FOR UPDATE
    `, correo);
    if (!user || (!user.activo && user.verificado_en)) return;
    const proposito = user.verificado_en ? 'recuperacion' : 'activacion';
    await db.run('DELETE FROM credenciales_un_uso WHERE usuario_id = $1 AND proposito = $2', user.id, proposito);
    const tokenSimulado = await notificarCredencial(user, proposito, user.verificado_en ? 30 : 1440);
    if (!process.env.SMTP_HOST) res.locals.codigoSimulado = tokenSimulado;
    await auditoria(req, 'RECUPERACION_SOLICITADA', user);
  });
  res.status(202).json({ ok: true, ...(res.locals.codigoSimulado ? { codigoSimulado: res.locals.codigoSimulado } : {}) });
}));

router.post('/invitacion/verificar', asynchronous(async (req, res) => {
  const { correo, token } = validar(z.object({ correo: correoValido, token: tokenSchema.optional() }), req.body);
  const user = await db.one(`
    SELECT id, correo, nombres, apellidos, activo, verificado_en, debe_cambiar_clave
    FROM usuarios WHERE lower(correo) = $1
  `, correo);
  if (!user || user.verificado_en || !user.debe_cambiar_clave) {
    throw new AppError(400, 'No encontramos una invitaci?n pendiente vigente para ese correo');
  }
  if (!token) {
    const vigente = await db.one(
      "SELECT 1 FROM credenciales_un_uso WHERE usuario_id = $1 AND proposito = 'activacion' AND vence_en > now() LIMIT 1",
      user.id
    );
    if (!vigente) throw new AppError(400, 'La invitaci?n expir? o no tiene un c?digo activo');
    return res.json({ ok: true, paso: 'codigo', correo: user.correo });
  }
  const credencial = await db.one(
    "SELECT 1 FROM credenciales_un_uso WHERE usuario_id = $1 AND huella = $2 AND proposito = 'activacion' AND vence_en > now()",
    user.id,
    huella(token)
  );
  if (!credencial) throw new AppError(400, 'C?digo inv?lido o expirado para este correo');
  return res.json({ ok: true, paso: 'clave', correo: user.correo });
}));

for (const [ruta, proposito] of [['/activar', 'activacion'], ['/restablecer', 'recuperacion']]) {
  router.post(ruta, asynchronous(async (req, res) => {
    const esquema = z.object({ token: tokenSchema, correo: correoValido.optional() });
    const { token, correo, clave } = validar(esquema.extend({ clave: proposito==='activacion' ? claveValida.optional() : claveValida }),req.body);
    const hash = clave ? await hashPassword(clave) : null;
    await db.transaction(async () => {
      const digest = huella(token);
      const credencial = await db.one('SELECT usuario_id FROM credenciales_un_uso WHERE huella = $1 AND proposito = $2 AND vence_en > now()', digest, proposito);
      if (!credencial) throw new AppError(400, 'Código inválido o expirado');
      if (proposito === 'activacion') {
        await db.one('SELECT id FROM estudiantes WHERE usuario_id=$1 FOR UPDATE',credencial.usuario_id);
        await db.one('SELECT id FROM acudientes WHERE usuario_id=$1 FOR UPDATE',credencial.usuario_id);
      }
      const user = await db.one('SELECT * FROM usuarios WHERE id = $1 FOR UPDATE', credencial.usuario_id);
      if (correo && user.correo.toLowerCase() !== correo) throw new AppError(400, 'El c?digo no corresponde al correo indicado');
      const usada = await db.run('DELETE FROM credenciales_un_uso WHERE huella = $1 AND vence_en > now()', digest);
      if (!usada.rowCount || (!user.activo && user.verificado_en)) throw new AppError(400, 'Código inválido o expirado');
      if (proposito === 'activacion') {
        if (user.debe_cambiar_clave && !hash) throw new AppError(400,'Establezca una contraseña para aceptar la invitación');
        await db.run('UPDATE usuarios SET activo=1,verificado_en=now(),password_hash=coalesce($2,password_hash),debe_cambiar_clave=0 WHERE id=$1',user.id,hash);
        await db.run('UPDATE estudiantes SET activo=1 WHERE usuario_id=$1',user.id);
        await db.run('UPDATE acudientes SET activo=1 WHERE usuario_id=$1',user.id);
      } else {
        await db.run('UPDATE usuarios SET password_hash = $1, debe_cambiar_clave = 0 WHERE id = $2', hash, user.id);
        await revocarCredenciales(user.id);
      }
      await auditoria(req, proposito === 'activacion' ? 'CUENTA_ACTIVADA' : 'CLAVE_RESTABLECIDA', user);
    });
    res.json({ ok: true });
  }));
}

router.post('/logout', autenticar, asynchronous(async (req, res) => {
  await db.run('UPDATE sesiones_usuario SET revocada_en = now() WHERE id = $1', req.sessionId);
  res.status(204).end();
}));

router.post('/cambiar-clave', autenticar, asynchronous(async (req, res) => {
  const { claveActual, claveNueva } = validar(z.object({ claveActual: claveAcceso, claveNueva: claveValida }), req.body);
  const hash = await hashPassword(claveNueva);
  const sesion = await db.transaction(async () => {
    const user = await db.one('SELECT * FROM usuarios WHERE id = $1 FOR UPDATE', req.user.id);
    if (!user.activo || !await verifyPassword(claveActual, user.password_hash)) throw new AppError(400, 'La contraseña actual no coincide');
    await db.run('UPDATE usuarios SET password_hash = $1, debe_cambiar_clave = 0 WHERE id = $2', hash, user.id);
    await revocarCredenciales(user.id);
    await auditoria(req, 'CAMBIO_CLAVE', user);
    return emitirSesion({ ...user, debe_cambiar_clave: 0 }, req.app.locals.jwtSecret, req.user.mfa);
  });
  res.json({ ok: true, ...sesion });
}));

export default router;
