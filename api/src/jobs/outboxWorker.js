import { leerCuerpo } from '../services/cifradoOutbox.js';
import { randomUUID } from 'node:crypto';
import { resolverCorreoResponsable } from '../services/notificaciones.js';

const MAX_INTENTOS = 5;

export async function procesarOutbox(conexion, transporter) {
  const expirados = await conexion.run(`UPDATE outbox_notificaciones
    SET estado = 'fallido', reintentos = $1, ultimo_error = 'ENTREGA_EXPIRADA', cuerpo = '', lease_id = NULL, lease_hasta = NULL
    WHERE id IN (SELECT id FROM outbox_notificaciones WHERE estado<>'enviado' AND reintentos<$1
      AND vence_en<=now() AND (lease_hasta IS NULL OR lease_hasta<=now()) ORDER BY id LIMIT 100 FOR UPDATE SKIP LOCKED)`, MAX_INTENTOS);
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
      const payload=JSON.parse(item.payload_json);
      const { estudianteId,sesionId,fecha,hora }=payload;
      const credencialValida=!payload.credencial || await conexion.one(`SELECT 1 FROM credenciales_un_uso c
        JOIN usuarios u ON u.id=c.usuario_id WHERE c.huella=$1 AND c.usuario_id=$2 AND c.vence_en>now()
        AND u.correo=$3 AND ((c.proposito='activacion' AND u.verificado_en IS NULL) OR (c.proposito='recuperacion' AND u.activo=1))`,
        payload.credencial,payload.usuarioId,item.destinatario_correo);
      const sesionValida=!sesionId || await conexion.one(`SELECT 1 FROM sesiones s JOIN grupos g ON g.id=s.grupo_id
        JOIN periodos p ON p.id=g.periodo_id WHERE s.id=$1 AND g.activo=1 AND p.estado<>'closed'
        AND ($2::int IS NULL OR s.revision_agenda=$2)
        AND CASE WHEN $3='SESION_CANCELADA' THEN s.estado='cancelada' ELSE s.estado='programada' END
        AND ($4::date IS NULL OR s.fecha=$4) AND ($5::time IS NULL OR s.hora_inicio=$5)
        AND ($3<>'RECORDATORIO_CLASE' OR (s.fecha+s.hora_inicio) AT TIME ZONE 'America/Bogota'>now())`,
        sesionId,payload.revision,item.evento_tipo,fecha,hora);
      const matriculaActiva=!['RECORDATORIO_CLASE','CAMBIO_HORARIO','SESION_CANCELADA','MATRICULA_CONFIRMADA'].includes(item.evento_tipo)
        || !estudianteId || await conexion.one(`SELECT 1 FROM matriculas m JOIN grupos g ON g.id=m.grupo_id
          WHERE m.estudiante_id=$1 AND m.estado='activa' AND g.activo=1
          AND ($2::int IS NULL OR m.grupo_id=$2) AND ($3::int IS NULL OR m.id=$3)
          AND ($4::int IS NULL OR g.revision_agenda=$4) LIMIT 1`,
          estudianteId,payload.grupoId,payload.matriculaId,sesionId ? payload.revisionGrupo : payload.revision);
      const estadoFinalValido=!['MATRICULA_RETIRADA','PERDIDA_CUPO'].includes(item.evento_tipo) ||
        await conexion.one('SELECT 1 FROM matriculas WHERE id=$1 AND estado=$2',payload.matriculaId,
          item.evento_tipo==='PERDIDA_CUPO' ? 'perdida_cupo' : 'retirada');
      const destinatarioValido=!estudianteId || await resolverCorreoResponsable({id:estudianteId},conexion)===item.destinatario_correo;
      if (!credencialValida || !sesionValida || !matriculaActiva || !estadoFinalValido || !destinatarioValido) {
        await conexion.run(`UPDATE outbox_notificaciones SET estado='fallido',reintentos=$1,cuerpo='',
          lease_id=NULL,lease_hasta=NULL,ultimo_error='EVENTO_NO_VIGENTE' WHERE id=$2 AND lease_id=$3`,MAX_INTENTOS,item.id,lease);
        fallidos++;
        continue;
      }
      await transporter.sendMail({
        messageId: '<gea-outbox-' + item.id + '@' + (process.env.SMTP_MESSAGE_DOMAIN ?? 'gea.local') + '>',
        from: process.env.SMTP_FROM || 'no-reply@gea.local',
        to: item.destinatario_correo, subject: item.asunto, text: item.protegido ? leerCuerpo(item.cuerpo,item.evento_tipo) : item.cuerpo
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
