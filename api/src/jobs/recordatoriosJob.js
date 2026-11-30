import { db } from '../db/index.js';
import { encolarNotificacion, resolverCorreoResponsable } from '../services/notificaciones.js';

export async function programarRecordatorios24h(conexion = db) {
  return conexion.transaction(async () => {
    const sesiones = await conexion.all(`SELECT s.id,s.grupo_id,s.fecha,s.hora_inicio,g.codigo,g.salon
      FROM sesiones s JOIN grupos g ON g.id = s.grupo_id JOIN periodos p ON p.id = g.periodo_id
      WHERE s.estado = 'programada' AND recordatorio_enviado = 0 AND g.activo = 1 AND p.estado = 'active'
        AND ((s.fecha + s.hora_inicio) AT TIME ZONE 'America/Bogota') BETWEEN now() AND now() + interval '24 hours'
      ORDER BY s.fecha,s.hora_inicio,s.id FOR UPDATE OF s SKIP LOCKED LIMIT 15`);
    for (const sesion of sesiones) {
      const estudiantes = await conexion.all("SELECT estudiante_id AS id FROM matriculas WHERE grupo_id = $1 AND estado = 'activa'", sesion.grupo_id);
      for (const e of estudiantes) {
        await encolarNotificacion({
          eventoTipo: 'RECORDATORIO_CLASE',
          claveEvento: ['recordatorio', sesion.id, sesion.fecha, sesion.hora_inicio, e.id].join(':'),
          destinatarioCorreo: await resolverCorreoResponsable(e, conexion),
          asunto: 'Recordatorio de clase GEA',
          cuerpo: 'La clase del grupo ' + sesion.codigo + ' es el ' + sesion.fecha +
            ' a las ' + sesion.hora_inicio + ' en ' + sesion.salon + '.',
          payload: { estudianteId: e.id, sesionId: sesion.id, fecha: sesion.fecha, hora: sesion.hora_inicio }
        }, conexion);
      }
      await conexion.run('UPDATE sesiones SET recordatorio_enviado = 1 WHERE id = $1', sesion.id);
    }
    return sesiones.length;
  });
}
