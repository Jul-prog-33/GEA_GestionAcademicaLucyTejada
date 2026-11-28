import jwt from 'jsonwebtoken';
import { db } from '../db/index.js';
import { ROLES, ROLES_MFA_OBLIGATORIO } from '../roles.js';
import { registrarAuditoria } from '../services/auditoria.js';

export const JWT_SECRET = process.env.JWT_SECRET || 'gea-lucy-tejada-secret-2026';

export function autenticar(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: 'Token de autenticación requerido' });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    if (payload.mfaPendiente) {
      return res.status(401).json({ error: 'Verificación MFA obligatoria pendiente' });
    }

    const user = db.prepare('SELECT id, correo, rol, nombres, apellidos, activo, debe_cambiar_clave, mfa_habilitado FROM usuarios WHERE id = ?').get(payload.sub);
    if (!user || !user.activo) {
      return res.status(401).json({ error: 'Usuario inactivo o inexistente' });
    }

    if (ROLES_MFA_OBLIGATORIO.has(user.rol) && !payload.mfaVerificado) {
      registrarAuditoria({
        usuarioId: user.id,
        rol: user.rol,
        accion: 'ACCESO_SIN_MFA',
        recurso: req.originalUrl,
        resultado: 'DENEGADO',
        ip: req.ip
      });
      return res.status(403).json({ error: 'Acceso denegado: MFA obligatorio para este rol' });
    }

    if (user.debe_cambiar_clave && !req.originalUrl.startsWith('/api/auth/cambiar-clave')) {
      return res.status(403).json({
        error: 'Debe cambiar su contraseña temporal antes de continuar',
        code: 'CAMBIO_CLAVE_OBLIGATORIO'
      });
    }

    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: 'Token inválido o expirado' });
  }
}

export function autorizarRoles(...rolesPermitidos) {
  return (req, res, next) => {
    if (!req.user || !rolesPermitidos.includes(req.user.rol)) {
      registrarAuditoria({
        usuarioId: req.user?.id || null,
        rol: req.user?.rol || null,
        accion: 'ACCESO_ROL_DENEGADO',
        recurso: req.originalUrl,
        resultado: 'DENEGADO',
        detalle: { rolesPermitidos },
        ip: req.ip
      });
      return res.status(403).json({ error: 'No tiene permisos para realizar esta acción' });
    }
    next();
  };
}

export function verificarPropiedadEstudiante(obtenerEstudianteId) {
  return (req, res, next) => {
    const estudianteId = Number(obtenerEstudianteId(req));
    const { id: usuarioId, rol } = req.user;

    if ([ROLES.ADMINISTRATIVO, ROLES.TI, ROLES.DIRECCION].includes(rol)) {
      return next();
    }

    if (rol === ROLES.ESTUDIANTE) {
      const est = db.prepare('SELECT id FROM estudiantes WHERE id = ? AND usuario_id = ?').get(estudianteId, usuarioId);
      if (est) return next();
    }

    if (rol === ROLES.ACUDIENTE) {
      const est = db.prepare(`
        SELECT e.id FROM estudiantes e
        JOIN acudientes a ON a.id = e.acudiente_id
        WHERE e.id = ? AND a.usuario_id = ?
      `).get(estudianteId, usuarioId);
      if (est) return next();
    }

    if (rol === ROLES.EDUCADOR) {
      const est = db.prepare(`
        SELECT m.estudiante_id FROM matriculas m
        JOIN grupos g ON g.id = m.grupo_id
        WHERE m.estudiante_id = ? AND g.educador_id = ?
      `).get(estudianteId, usuarioId);
      if (est) return next();
    }

    registrarAuditoria({
      usuarioId,
      rol,
      accion: 'ACCESO_PROPIEDAD_DENEGADO',
      recurso: 'estudiante',
      recursoId: estudianteId,
      resultado: 'DENEGADO',
      ip: req.ip
    });
    return res.status(403).json({ error: 'Acceso denegado: el estudiante no está vinculado a su cuenta' });
  };
}