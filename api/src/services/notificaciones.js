import { createHash } from 'node:crypto';
import { cifrarCuerpo } from './cifradoOutbox.js';
import nodemailer from 'nodemailer';
import { db as defaultDb } from '../db/index.js';

export async function resolverCorreoResponsable(estudiante, conexion = defaultDb) {
  const row = await conexion.one(`SELECT u.correo
    FROM estudiantes e LEFT JOIN acudientes a ON a.id = e.acudiente_id AND a.activo = 1
    JOIN usuarios u ON u.id = CASE WHEN e.fecha_nacimiento > current_date - interval '18 years'
      THEN a.usuario_id ELSE e.usuario_id END
    WHERE e.id = $1 AND u.activo = 1 AND u.verificado_en IS NOT NULL`, estudiante.id);
  return row?.correo ?? null;
}

export const claveDestinatario = correo => createHash('sha256').update(correo).digest('hex');

export async function encolarNotificacion({ eventoTipo, destinatarioCorreo, asunto, cuerpo, payload = {}, claveEvento = null, minutosValidez = null, protegido = false }, conexion = defaultDb) {
  if (!destinatarioCorreo) return null;
  const contenido=protegido ? cifrarCuerpo(cuerpo,eventoTipo) : cuerpo;
  return conexion.run(`
    INSERT INTO outbox_notificaciones (evento_tipo, destinatario_correo, asunto, cuerpo, payload_json, clave_evento, vence_en, protegido)
    VALUES ($1, $2, $3, $4, $5, $6, now() + $7::integer * interval '1 minute',$8)
    ON CONFLICT (clave_evento) DO NOTHING
  `, eventoTipo, destinatarioCorreo, asunto, contenido, JSON.stringify(payload), claveEvento, minutosValidez, protegido);
}

export function crearTransporterSMTP() {
  if (process.env.SMTP_HOST) {
    return nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      requireTLS: process.env.SMTP_REQUIRE_TLS === 'true',
      connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined
    });
  }
  return {
    async sendMail(mail) {
      console.log('[CORREO SIMULADO]', mail.to, '|', mail.subject, '\n' + mail.text);
      return { messageId: mail.messageId || 'simulado-' + Date.now() };
    }
  };
}