import { db } from '../db/index.js';
import { encolarNotificacion } from '../services/notificaciones.js';

export async function programarRecordatorios24h(conexion = db) {
  const pendientes=await conexion.all(`WITH candidatos AS (
    SELECT s.id,s.fecha,s.hora_inicio,s.revision_agenda,g.id AS grupo_id,g.revision_agenda AS revision_grupo,
      g.codigo,sal.nombre AS salon,m.id AS matricula_id,e.id AS estudiante_id,u.correo,
      concat_ws(':','recordatorio',s.id,s.revision_agenda,g.revision_agenda,m.id,
        encode(sha256(convert_to(u.correo,'UTF8')),'hex')) AS clave
    FROM sesiones s JOIN grupos g ON g.id=s.grupo_id JOIN salones sal ON sal.id=g.salon_id
    JOIN periodos p ON p.id=g.periodo_id JOIN matriculas m ON m.grupo_id=g.id AND m.estado='activa'
    JOIN estudiantes e ON e.id=m.estudiante_id
    LEFT JOIN acudientes a ON a.id=e.acudiente_id AND a.activo=1
    JOIN usuarios u ON u.id=CASE WHEN e.fecha_nacimiento>current_date-interval '18 years' THEN a.usuario_id ELSE e.usuario_id END
    WHERE s.estado='programada' AND g.activo=1 AND p.estado='active'
      AND (s.fecha+s.hora_inicio) AT TIME ZONE 'America/Bogota' BETWEEN now() AND now()+interval '24 hours'
      AND u.activo=1 AND u.verificado_en IS NOT NULL
  ) SELECT c.* FROM candidatos c LEFT JOIN outbox_notificaciones o ON o.clave_evento=c.clave
    WHERE o.id IS NULL ORDER BY fecha,hora_inicio,id,matricula_id LIMIT 100`);
  for (const c of pendientes) {
    await encolarNotificacion({
      eventoTipo:'RECORDATORIO_CLASE',claveEvento:c.clave,destinatarioCorreo:c.correo,
      asunto:'Recordatorio de clase GEA',
      cuerpo:'La clase del grupo '+c.codigo+' es el '+c.fecha+' a las '+c.hora_inicio+' en '+c.salon+'.',
      payload:{ estudianteId:c.estudiante_id,grupoId:c.grupo_id,matriculaId:c.matricula_id,
        sesionId:c.id,fecha:c.fecha,hora:c.hora_inicio,revision:c.revision_agenda,revisionGrupo:c.revision_grupo }
    },conexion);
  }
  return pendientes.length;
}
