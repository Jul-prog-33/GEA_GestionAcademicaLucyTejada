import { idNumero, validar } from '../validators.js';
import { asynchronous } from './asynchronous.js';
import jwt from 'jsonwebtoken';
import { db } from '../db/index.js';
import { ROLES, ROLES_MFA_OBLIGATORIO } from '../roles.js';
import { registrarAuditoria } from '../services/auditoria.js';


export const autenticar = asynchronous(async (req, res, next) => {
  res.set("Cache-Control", "no-store");
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: 'Token de autenticación requerido' });
  }

  let payload;
  try {
    payload = jwt.verify(token, req.app.locals.jwtSecret, { algorithms: ['HS256'], issuer: 'gea' });
  } catch {
    return res.status(401).json({ error: 'Token inválido o expirado' });
  }
  const user = await db.one(`
    SELECT u.id, u.correo, u.rol, u.nombres, u.apellidos, u.debe_cambiar_clave, u.mfa_habilitado, s.mfa
    FROM sesiones_usuario s JOIN usuarios u ON u.id = s.usuario_id
    WHERE s.id = $1 AND s.usuario_id = $2 AND s.revocada_en IS NULL AND s.vence_en > now()
      AND u.activo = 1 AND u.verificado_en IS NOT NULL
  `, payload.sid, payload.sub);
  if (!user) return res.status(401).json({ error: 'Sesión inválida o revocada' });

  if ((ROLES_MFA_OBLIGATORIO.has(user.rol) || user.mfa_habilitado) && !user.mfa) {
    await registrarAuditoria({
      usuarioId: user.id, rol: user.rol, accion: 'ACCESO_SIN_MFA',
      recurso: 'auth', resultado: 'DENEGADO', ip: req.ip
    });
    return res.status(403).json({ error: 'Verificación MFA obligatoria pendiente' });
  }

  if (user.debe_cambiar_clave && !['/cambiar-clave', '/logout'].includes(req.path)) {
    return res.status(403).json({
      error: 'Debe cambiar su contraseña temporal antes de continuar',
      code: 'CAMBIO_CLAVE_OBLIGATORIO'
    });
  }
  req.user = user;
  req.sessionId = payload.sid;
  return next();
});

export function autorizarRoles(...rolesPermitidos) {
  return asynchronous(async (req, res, next) => {
    if (!req.user || !rolesPermitidos.includes(req.user.rol)) {
      await registrarAuditoria({
        usuarioId: req.user?.id || null,
        rol: req.user?.rol || null,
        accion: 'ACCESO_ROL_DENEGADO',
        recurso: req.baseUrl + req.path,
        resultado: 'DENEGADO',
        detalle: { rolesPermitidos },
        ip: req.ip
      });
      return res.status(403).json({ error: 'No tiene permisos para realizar esta acción' });
    }
    next();
  });
}

export function verificarPropiedadEstudiante(obtenerEstudianteId) {
  return asynchronous(async (req, res, next) => {
    const estudianteId = validar(idNumero, obtenerEstudianteId(req));
    const { id: usuarioId, rol } = req.user;

    if (rol === ROLES.ADMINISTRATIVO) {
      return next();
    }

    if (rol === ROLES.ESTUDIANTE) {
      const est = await db.one('SELECT id FROM estudiantes WHERE id = $1 AND usuario_id = $2', estudianteId, usuarioId);
      if (est) return next();
    }

    if (rol === ROLES.ACUDIENTE) {
      const est = await db.one(`
        SELECT e.id FROM estudiantes e
        JOIN acudientes a ON a.id = e.acudiente_id
        WHERE e.id = $1 AND a.usuario_id = $2 AND a.activo = 1
          AND e.fecha_nacimiento > (CURRENT_DATE - interval '18 years')
      `, estudianteId, usuarioId);
      if (est) return next();
    }

    if (rol === ROLES.EDUCADOR) {
      const est = await db.one(`
        SELECT m.estudiante_id FROM matriculas m
        JOIN grupos g ON g.id = m.grupo_id
        WHERE m.estudiante_id = $1 AND g.educador_id = $2
      `, estudianteId, usuarioId);
      if (est) return next();
    }

    await registrarAuditoria({
      usuarioId,
      rol,
      accion: 'ACCESO_PROPIEDAD_DENEGADO',
      recurso: 'estudiante',
      recursoId: estudianteId,
      resultado: 'DENEGADO',
      ip: req.ip
    });
    return res.status(403).json({ error: 'Acceso denegado: el estudiante no está vinculado a su cuenta' });
  });
}