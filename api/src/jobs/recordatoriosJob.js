import { db as defaultDb } from '../db/index.js';
import { encolarNotificacion, resolverCorreoResponsable } from '../services/notificaciones.js';

export function programarRecordatorios24h(conexion = defaultDb) {
  const sesiones = conexion.prepare(`
    SELECT s.*, g.codigo AS grupo_codigo, g.salon, p.nombre AS programa_nombre
    FROM sesiones s
    JOIN grupos g ON g.id = s.grupo_id
    JOIN programas p ON p.id = g.programa_id
    WHERE s.estado = 'programada'
      AND s.recordatorio_enviado = 0
      AND datetime(s.fecha || ' ' || s.hora_inicio) BETWEEN datetime('now') AND datetime('now', '+24 hours')
  `).all();

  let totalRecordatorios = 0;

  const tx = conexion.transaction(() => {
    for (const sesion of sesiones) {
      const estudiantes = conexion.prepare(`
        SELECT e.* FROM matriculas m
        JOIN estudiantes e ON e.id = m.estudiante_id
        WHERE m.grupo_id = ? AND m.estado = 'activa'
      `).all(sesion.grupo_id);

      for (const est of estudiantes) {
        const correo = resolverCorreoResponsable(est, conexion);
        encolarNotificacion({
          eventoTipo: 'RECORDATORIO_CLASE_24H',
          destinatarioCorreo: correo,
          asunto: `Recordatorio de clase mañana - ${sesion.programa_nombre}`,
          cuerpo: `Le recordamos que ${est.nombres} ${est.apellidos} tiene clase del grupo ${sesion.grupo_codigo} el ${sesion.fecha} a las ${sesion.hora_inicio} en ${sesion.salon}.`,
          payload: { sesionId: sesion.id, estudianteId: est.id }
        }, conexion);
        totalRecordatorios++;
      }

      conexion.prepare('UPDATE sesiones SET recordatorio_enviado = 1 WHERE id = ?').run(sesion.id);
    }
  });

  tx();
  return { sesionesProcesadas: sesiones.length, totalRecordatorios };
}