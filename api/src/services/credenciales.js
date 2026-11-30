import { createHash, randomBytes, randomUUID, createCipheriv, createDecipheriv } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { db } from '../db/index.js';
import { encolarNotificacion } from './notificaciones.js';

export const huella = value => createHash('sha256').update(value).digest('hex');

export async function crearCredencial(usuarioId, proposito, minutos, secretoPendiente = null) {
  const token = randomBytes(32).toString('base64url');
  await db.run(
    "INSERT INTO credenciales_un_uso VALUES ($1, $2, $3, now() + $4::integer * interval '1 minute', $5)",
    huella(token), usuarioId, proposito, minutos, secretoPendiente
  );
  return token;
}

export async function notificarCredencial(usuario, proposito, minutos) {
  await db.run('DELETE FROM credenciales_un_uso WHERE usuario_id=$1 AND proposito=$2',usuario.id,proposito);
  const token = await crearCredencial(usuario.id, proposito, minutos);
  const titulo = proposito === 'activacion' ? 'Activación de cuenta GEA' : 'Recuperación de contraseña GEA';
  await encolarNotificacion({
    eventoTipo: proposito.toUpperCase(),
    destinatarioCorreo: usuario.correo,
    asunto: titulo,
    minutosValidez: minutos,
    protegido: true,
    payload: { credencial:huella(token),usuarioId:usuario.id },
    claveEvento: proposito+':'+huella(token),
    cuerpo: titulo + '. Ingrese el código en el portal. ' + (usuario.debe_cambiar_clave && proposito==='activacion' ? 'Establezca su contraseña durante la activación. ' : '') + 'Código de un solo uso (vence en ' + minutos + ' minutos)\n' + token
  });
  return token;
}

export async function emitirSesion(usuario, secret, mfa) {
  const id = randomUUID();
  await db.run(
    "INSERT INTO sesiones_usuario (id, usuario_id, mfa, vence_en) VALUES ($1, $2, $3, now() + interval '8 hours')",
    id, usuario.id, mfa
  );
  const { correo, rol, nombres, apellidos } = usuario;
  return {
    token: jwt.sign({ sid: id }, secret, { subject: String(usuario.id), expiresIn: '8h', issuer: 'gea' }),
    debeCambiarClave: Boolean(usuario.debe_cambiar_clave),
    usuario: { id: usuario.id, correo, rol, nombres, apellidos, nombre: nombres + ' ' + apellidos }
  };
}

export async function revocarCredenciales(usuarioId) {
  await db.run('UPDATE sesiones_usuario SET revocada_en = now() WHERE usuario_id = $1 AND revocada_en IS NULL', usuarioId);
  await db.run('DELETE FROM credenciales_un_uso WHERE usuario_id = $1', usuarioId);
}

export function protegerMfa(secret, value) {
  const key = createHash('sha256').update('gea-mfa:' + secret).digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const bytes = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString('base64url');
}

export function leerMfa(secret, value) {
  const key = createHash('sha256').update('gea-mfa:' + secret).digest();
  const bytes = Buffer.from(value, 'base64url');
  const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8');
}
