import { bloquearOcupacion } from '../services/ocupacion.js';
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
    if (req.user.rol === ROLES.ESTUDIANTE) await db.one('SELECT id FROM estudiantes WHERE usuario_id=$1 FOR UPDATE',req.user.id);
    const user = await db.one('UPDATE usuarios SET nombres = $1, apellidos = $2 WHERE id = $3 RETURNING ' + campos, nombres, apellidos, req.user.id);
    if (user.rol === ROLES.ESTUDIANTE) {
      await db.run('UPDATE estudiantes SET nombres = $1, apellidos = $2 WHERE usuario_id = $3', nombres, apellidos, user.id);
    }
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
  if (d.rol === ROLES.ESTUDIANTE || d.rol === ROLES.ACUDIENTE) {
    throw new AppError(400, 'Use el registro asistido de estudiantes o acudientes para crear este perfil');
  }
  if (req.user.rol === ROLES.ADMINISTRATIVO && d.rol !== ROLES.EDUCADOR) {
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
  const cambio = validar(z.object({ activo: z.boolean().optional(), resetMfa: z.literal(true).optional(),
    rol: z.enum(['educador','administrativo','ti','direccion']).optional() })
    .refine(d => Object.keys(d).length > 0), req.body);
  if (id === req.user.id) throw new AppError(409, 'Solicite a otra cuenta de TI que administre su cuenta');
  const usuario = await db.transaction(async () => {
    await bloquearOcupacion();
    const estudiante = await db.one('SELECT id FROM estudiantes WHERE usuario_id=$1 FOR UPDATE',id);
    await db.one('SELECT id FROM acudientes WHERE usuario_id=$1 FOR UPDATE',id);
    const actual = await db.one('SELECT id, rol, verificado_en FROM usuarios WHERE id = $1 FOR UPDATE', id);
    if (!actual) throw new AppError(404, 'Usuario no encontrado');
    if (cambio.activo && !actual.verificado_en) throw new AppError(409, 'La cuenta requiere verificación del correo');
    if (cambio.rol && ['estudiante', 'acudiente'].includes(actual.rol)) {
      throw new AppError(409, 'El rol de un participante corresponde a su perfil académico');
    }
    if (actual.rol === 'educador' && (cambio.activo === false || (cambio.rol && cambio.rol !== actual.rol)) && await db.one(`
      SELECT g.id FROM grupos g JOIN periodos p ON p.id = g.periodo_id
      WHERE g.educador_id = $1 AND g.activo = 1 AND p.estado <> 'closed' LIMIT 1
    `, id)) throw new AppError(409, 'Reasigne los grupos del educador antes de cambiar su rol');
    if (cambio.activo === false && actual.rol === 'acudiente' && await db.one(`
      SELECT e.id FROM estudiantes e JOIN acudientes a ON a.id = e.acudiente_id
      WHERE a.usuario_id = $1 AND e.activo = 1 AND e.fecha_nacimiento > current_date - interval '18 years' LIMIT 1
    `, id)) throw new AppError(409, 'Vincule otro acudiente a los menores antes de desactivar la cuenta');
    if (cambio.activo === false && estudiante && await db.one("SELECT 1 FROM matriculas WHERE estudiante_id=$1 AND estado='activa' LIMIT 1",estudiante.id)) {
      throw new AppError(409,'Retire las matrículas activas antes de desactivar la cuenta');
    }
    if (actual.rol==='ti' && (cambio.activo===false || (cambio.rol && cambio.rol!=='ti')) &&
        !await db.one("SELECT 1 FROM usuarios WHERE id<>$1 AND rol='ti' AND activo=1 AND verificado_en IS NOT NULL LIMIT 1",id)) {
      throw new AppError(409,'Debe permanecer una cuenta activa y verificada de TI');
    }
    const actualizado = await db.one(`
      UPDATE usuarios SET activo = COALESCE($1, activo),
        mfa_habilitado = CASE WHEN $2 THEN 0 ELSE mfa_habilitado END,
        mfa_secreto = CASE WHEN $2 THEN NULL ELSE mfa_secreto END,
        ultimo_totp = CASE WHEN $2 THEN NULL ELSE ultimo_totp END, rol = COALESCE($4, rol)
      WHERE id = $3 RETURNING ${campos}
    `, cambio.activo === undefined ? null : Number(cambio.activo), cambio.resetMfa ?? false, id, cambio.rol);
    if (cambio.activo !== undefined) {
      await db.run('UPDATE estudiantes SET activo=$2 WHERE usuario_id=$1',id,Number(cambio.activo));
      await db.run('UPDATE acudientes SET activo=$2 WHERE usuario_id=$1',id,Number(cambio.activo));
    }
    await revocarCredenciales(id);
    if (cambio.resetMfa) await db.run('DELETE FROM mfa_recuperacion WHERE usuario_id = $1', id);
    await auditar(req, cambio.resetMfa ? 'MFA_RESTABLECIDO' : cambio.rol ? 'ROL_ACTUALIZADO' : 'ESTADO_CUENTA_ACTUALIZADO', id);
    return actualizado;
  });
  res.json(usuario);
}));

export default router;
