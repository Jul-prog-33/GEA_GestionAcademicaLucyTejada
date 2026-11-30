import { randomUUID } from 'node:crypto';
import { resolverCorreoResponsable } from '../services/notificaciones.js';

const MAX_INTENTOS = 5;

export async function procesarOutbox(conexion, transporter) {
  const expirados = await conexion.run(`UPDATE outbox_notificaciones
    SET estado = 'fallido', reintentos = $1, ultimo_error = 'ENTREGA_EXPIRADA', cuerpo = '', lease_id = NULL, lease_hasta = NULL
    WHERE estado <> 'enviado' AND reintentos < $1 AND vence_en <= now()
      AND (lease_hasta IS NULL OR lease_hasta <= now())`, MAX_INTENTOS);
  const lease = randomUUID();
  let enviados = 0;
  let fallidos = expirados.rowCount;
  for (let i = 0; i < 25; i++) {
    const item = await conexion.one(`WITH candidato AS (
      SELECT id FROM outbox_notificaciones
      WHERE estado IN ('pendiente','fallido') AND reintentos < $1 AND proximo_intento <= now()
        AND (lease_hasta IS NULL OR lease_hasta <= now()) AND (vence_en IS NULL OR vence_en > now())
      ORDER BY proximo_intento, id FOR UPDATE SKIP LOCKED LIMIT 1
    )
    UPDATE outbox_notificaciones o SET lease_id = $2, lease_hasta = now() + interval '2 minutes'
    FROM candidato c WHERE o.id = c.id RETURNING o.*`, MAX_INTENTOS, lease);
    if (!item) break;
    try {
      const { estudianteId, sesionId, fecha, hora } = JSON.parse(item.payload_json);
      if (item.evento_tipo === 'RECORDATORIO_CLASE' && !await conexion.one(`
        SELECT id FROM sesiones WHERE id = $1 AND estado = 'programada' AND fecha = $2 AND hora_inicio = $3
          AND (fecha + hora_inicio) AT TIME ZONE 'America/Bogota' > now()
      `, sesionId, fecha, hora)) {
        await conexion.run(`UPDATE outbox_notificaciones SET estado = 'fallido', reintentos = $1, cuerpo = '',
          lease_id = NULL, lease_hasta = NULL, ultimo_error = 'SESION_NO_VIGENTE'
          WHERE id = $2 AND lease_id = $3`, MAX_INTENTOS, item.id, lease);
        fallidos++;
        continue;
      }
      if (estudianteId && await resolverCorreoResponsable({ id: estudianteId }, conexion) !== item.destinatario_correo) {
        await conexion.run(`UPDATE outbox_notificaciones SET estado = 'fallido', reintentos = $1, cuerpo = '',
          lease_id = NULL, lease_hasta = NULL, ultimo_error = 'DESTINATARIO_NO_AUTORIZADO'
          WHERE id = $2 AND lease_id = $3`, MAX_INTENTOS, item.id, lease);
        fallidos++;
        continue;
      }
      await transporter.sendMail({
        messageId: '<gea-outbox-' + item.id + '@' + (process.env.SMTP_MESSAGE_DOMAIN ?? 'gea.local') + '>',
        from: process.env.SMTP_FROM || 'no-reply@gea.local',
        to: item.destinatario_correo, subject: item.asunto, text: item.cuerpo
      });
    } catch {
      const intentos = item.reintentos + 1;
      await conexion.run(`UPDATE outbox_notificaciones SET estado = 'fallido', reintentos = $1,
        ultimo_error = 'ERROR_DE_ENTREGA', proximo_intento = now() + $2::integer * interval '1 minute',
        lease_id = NULL, lease_hasta = NULL, cuerpo = CASE WHEN $5 THEN '' ELSE cuerpo END
        WHERE id = $3 AND lease_id = $4`, intentos, 2 ** intentos, item.id, lease, intentos >= MAX_INTENTOS);
      fallidos++;
      continue;
    }
    await conexion.run(`UPDATE outbox_notificaciones SET estado = 'enviado', enviado_en = now(),
      ultimo_error = NULL, lease_id = NULL, lease_hasta = NULL, cuerpo = ''
      WHERE id = $1 AND lease_id = $2`, item.id, lease);
    enviados++;
  }
  return { procesados: enviados + fallidos, enviados, fallidos };
}
