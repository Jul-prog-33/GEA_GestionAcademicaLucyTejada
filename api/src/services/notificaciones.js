import nodemailer from 'nodemailer';
import { db as defaultDb } from '../db/index.js';

export async function resolverCorreoResponsable(estudiante, conexion = defaultDb) {
  if (estudiante.acudiente_id) {
    const row = await conexion.one(`
      SELECT u.correo FROM acudientes a
      JOIN usuarios u ON u.id = a.usuario_id
      WHERE a.id = $1
    `, estudiante.acudiente_id);
    if (row) return row.correo;
  }
  if (estudiante.usuario_id) {
    const row = await conexion.one('SELECT correo FROM usuarios WHERE id = $1', estudiante.usuario_id);
    if (row) return row.correo;
  }
  throw new Error('No se encontró correo electrónico de contacto para el estudiante o su acudiente');
}

export async function encolarNotificacion({ eventoTipo, destinatarioCorreo, asunto, cuerpo, payload = {} }, conexion = defaultDb) {
  return await conexion.run(`
    INSERT INTO outbox_notificaciones (evento_tipo, destinatario_correo, asunto, cuerpo, payload_json)
    VALUES ($1, $2, $3, $4, $5)
  `, eventoTipo, destinatarioCorreo, asunto, cuerpo, JSON.stringify(payload));
}

export function crearTransporterSMTP() {
  if (process.env.SMTP_HOST) {
    return nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined
    });
  }
  return nodemailer.createTransport({ jsonTransport: true });
}