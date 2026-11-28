import { db as defaultDb } from '../db/index.js';
import { crearTransporterSMTP } from '../services/notificaciones.js';

const MAX_REINTENTOS = 5;

export async function procesarOutbox(conexion = defaultDb, transporter = crearTransporterSMTP()) {
  const pendientes = conexion.prepare(`
    SELECT * FROM outbox_notificaciones
    WHERE estado IN ('pendiente', 'fallido')
      AND reintentos < ?
      AND proximo_intento <= datetime('now')
    ORDER BY id ASC
    LIMIT 25
  `).all(MAX_REINTENTOS);

  let enviados = 0;
  let fallidos = 0;

  for (const item of pendientes) {
    try {
      await transporter.sendMail({
        from: process.env.SMTP_FROM || 'no-reply@lucytejada.gov.co',
        to: item.destinatario_correo,
        subject: item.asunto,
        text: item.cuerpo
      });

      conexion.prepare(`
        UPDATE outbox_notificaciones
        SET estado = 'enviado', enviado_en = datetime('now'), ultimo_error = NULL
        WHERE id = ?
      `).run(item.id);
      enviados++;
    } catch (err) {
      const nuevosReintentos = item.reintentos + 1;
      const minutosEspera = Math.pow(2, nuevosReintentos);
      conexion.prepare(`
        UPDATE outbox_notificaciones
        SET estado = 'fallido',
            reintentos = ?,
            ultimo_error = ?,
            proximo_intento = datetime('now', '+' || ? || ' minutes')
        WHERE id = ?
      `).run(nuevosReintentos, err.message, minutosEspera, item.id);
      fallidos++;
    }
  }

  return { procesados: pendientes.length, enviados, fallidos };
}