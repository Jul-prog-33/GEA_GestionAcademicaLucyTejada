import express from 'express';
import { z } from 'zod';
import { asynchronous } from '../middleware/asynchronous.js';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';
import { hashPassword, generarClaveTemporal } from '../services/passwords.js';
import { registrarAuditoria } from '../services/auditoria.js';
import { notificarCredencial, revocarCredenciales } from '../services/credenciales.js';
import { encolarNotificacion } from '../services/notificaciones.js';
import { correoValido, idNumero, textoCorto, validar } from '../validators.js';
import { AppError } from '../errors.js';

const router = express.Router();
const cuenta = z.object({ correo: correoValido, rol: z.enum(Object.values(ROLES)), nombres: textoCorto, apellidos: textoCorto });
const campos = 'id, correo, rol, nombres, apellidos, activo, debe_cambiar_clave, mfa_habilitado, creado_en';
router.use(autenticar);

function auditar(req, accion, recursoId) {
  return registrarAuditoria({
    usuarioId: req.user.id, rol: req.user.rol, accion, recurso: 'usuario',
    recursoId, resultado: 'EXITO', ip: req.ip
  });
}

router.get('/perfil', (req, res) => {
  const { id, correo, rol, nombres, apellidos } = req.user;
  res.json({ id, correo, rol, nombres, apellidos, nombre: nombres + ' ' + apellidos });
});

router.patch('/perfil', asynchronous(async (req, res) => {
  const { nombres, apellidos } = validar(cuenta.pick({ nombres: true, apellidos: true }), req.body);
  const result = await db.transaction(async () => {
    const user = await db.one('UPDATE usuarios SET nombres = $1, apellidos = $2 WHERE id = $3 RETURNING ' + campos, nombres, apellidos, req.user.id);
    await auditar(req, 'PERFIL_ACTUALIZADO', user.id);
    return user;
  });
  res.json(result);
}));

router.get('/', autorizarRoles(ROLES.TI), asynchronous(async (req, res) => {
  const { pagina, limite, buscar, rol } = validar(z.object({
    pagina: z.coerce.number().int().min(1).max(100000).default(1),
    limite: z.coerce.number().int().min(1).max(100).default(50),
    buscar: z.string().trim().max(120).default(''), rol: cuenta.shape.rol.optional()
  }), req.query);
  const usuarios = await db.all(`
    SELECT ${campos} FROM usuarios
    WHERE ($1::text IS NULL OR rol = $1)
      AND strpos(lower(correo || ' ' || nombres || ' ' || apellidos), lower($2)) > 0
    ORDER BY id DESC LIMIT $3 OFFSET $4
  `, rol ?? null, buscar, limite, (pagina - 1) * limite);
  res.json(usuarios);
}));

router.post('/', autorizarRoles(ROLES.TI, ROLES.ADMINISTRATIVO), asynchronous(async (req, res) => {
  const d = validar(cuenta, req.body);
  if (req.user.rol === ROLES.ADMINISTRATIVO && !['educador', 'estudiante', 'acudiente'].includes(d.rol)) {
    await registrarAuditoria({ usuarioId: req.user.id, rol: req.user.rol, accion: 'CREACION_USUARIO_DENEGADA',
      recurso: 'usuario', resultado: 'DENEGADO', ip: req.ip });
    throw new AppError(403, 'No tiene permiso para crear cuentas con ese rol');
  }
  const temporal = generarClaveTemporal();
  const hash = await hashPassword(temporal);
  const user = await db.transaction(async () => {
    const creado = await db.one(`
      INSERT INTO usuarios (correo, password_hash, rol, nombres, apellidos, activo, debe_cambiar_clave)
      VALUES ($1,$2,$3,$4,$5,0,1) RETURNING ${campos}
    `, d.correo, hash, d.rol, d.nombres, d.apellidos);
    await notificarCredencial(creado, 'activacion', 1440);
    await encolarNotificacion({ eventoTipo: 'CLAVE_TEMPORAL', destinatarioCorreo: d.correo,
      asunto: 'Contraseña temporal GEA', cuerpo: 'Su contraseña temporal es ' + temporal });
    await auditar(req, 'USUARIO_CREADO', creado.id);
    return creado;
  });
  res.status(201).json(user);
}));

router.patch('/:id', autorizarRoles(ROLES.TI), asynchronous(async (req, res) => {
  const id = validar(idNumero, req.params.id);
  const cambio = validar(z.object({ activo: z.boolean().optional(), resetMfa: z.literal(true).optional() })
    .refine(d => Object.keys(d).length > 0), req.body);
  if (id === req.user.id) throw new AppError(409, 'Solicite a otra cuenta de TI que administre su cuenta');
  const usuario = await db.transaction(async () => {
    const actual = await db.one('SELECT id, verificado_en FROM usuarios WHERE id = $1 FOR UPDATE', id);
    if (!actual) throw new AppError(404, 'Usuario no encontrado');
    if (cambio.activo && !actual.verificado_en) throw new AppError(409, 'La cuenta requiere verificación del correo');
    const actualizado = await db.one(`
      UPDATE usuarios SET activo = COALESCE($1, activo),
        mfa_habilitado = CASE WHEN $2 THEN 0 ELSE mfa_habilitado END,
        mfa_secreto = CASE WHEN $2 THEN NULL ELSE mfa_secreto END,
        ultimo_totp = CASE WHEN $2 THEN NULL ELSE ultimo_totp END
      WHERE id = $3 RETURNING ${campos}
    `, cambio.activo === undefined ? null : Number(cambio.activo), cambio.resetMfa ?? false, id);
    await revocarCredenciales(id);
    await auditar(req, cambio.resetMfa ? 'MFA_RESTABLECIDO' : 'ESTADO_CUENTA_ACTUALIZADO', id);
    return actualizado;
  });
  res.json(usuario);
}));

export default router;
