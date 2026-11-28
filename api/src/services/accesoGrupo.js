import { HttpError } from '../errors.js';
import { obtenerGrupo } from './grupos.js';

/**
 * Devuelve el grupo si el usuario puede accederlo; si no, lanza 404 o 403.
 * Un educador solo accede a sus grupos. `permitirAdministracion` deja pasar a administrativo/admin.
 */
export function exigirAccesoGrupo(db, user, grupoId, { permitirAdministracion = false } = {}) {
  const grupo = obtenerGrupo(db, grupoId);
  if (!grupo) throw new HttpError(404, 'NO_ENCONTRADO', 'Grupo no encontrado');
  const esDueno = user.rol === 'educador' && grupo.educadorId === user.id;
  const esAdmin = permitirAdministracion && (user.rol === 'administrativo' || user.rol === 'admin');
  if (!esDueno && !esAdmin) throw new HttpError(403, 'PROHIBIDO', 'No tienes acceso a este grupo');
  return grupo;
}
