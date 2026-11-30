import { db } from '../db/index.js';
import { AppError } from '../errors.js';
import { ROLES } from '../roles.js';

export async function grupoEditable(req, grupoId, { administrar = false } = {}) {
  const grupo = await db.one('SELECT periodo_id FROM grupos WHERE id = $1', grupoId);
  if (!grupo) throw new AppError(404, 'Grupo no encontrado');
  const periodo = await db.one('SELECT * FROM periodos WHERE id = $1 FOR SHARE', grupo.periodo_id);
  const actual = await db.one('SELECT * FROM grupos WHERE id = $1 FOR UPDATE', grupoId);
  if (!(req.user.rol === ROLES.ADMINISTRATIVO && administrar)
      && !(req.user.rol === ROLES.EDUCADOR && req.user.id === actual.educador_id)) {
    throw new AppError(403, 'El grupo no está asignado a su cuenta');
  }
  if (periodo.estado === 'closed') throw new AppError(409, 'El periodo está cerrado');
  return { grupo: actual, periodo };
}

export async function sesionEditable(req, id, opciones) {
  const referencia = await db.one('SELECT grupo_id FROM sesiones WHERE id = $1', id);
  if (!referencia) throw new AppError(404, 'Sesión no encontrada');
  const { grupo, periodo } = await grupoEditable(req, referencia.grupo_id, opciones);
  const sesion = await db.one(`SELECT s.*, ((s.fecha + s.hora_inicio) AT TIME ZONE 'America/Bogota') <= now() AS iniciada
    FROM sesiones s WHERE id = $1 FOR UPDATE`, id);
  return { grupo, periodo, sesion };
}
