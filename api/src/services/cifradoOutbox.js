import { createCipheriv,createDecipheriv,createHash,randomBytes } from 'node:crypto';

export function claveOutbox() {
  const secret=process.env.OUTBOX_ENCRYPTION_KEY;
  if (!secret || Buffer.byteLength(secret)<32 ||
      (process.env.NODE_ENV==='production' && secret.startsWith('local-demo'))) {
    throw new Error('OUTBOX_ENCRYPTION_KEY must be a private key of at least 32 bytes');
  }
  return createHash('sha256').update('gea-outbox:'+secret).digest();
}

export function cifrarCuerpo(texto,evento) {
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',claveOutbox(),iv);
  cipher.setAAD(Buffer.from(evento));
  const data=Buffer.concat([cipher.update(texto,'utf8'),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64url');
}

export function leerCuerpo(texto,evento) {
  const data=Buffer.from(texto,'base64url');
  const cipher=createDecipheriv('aes-256-gcm',claveOutbox(),data.subarray(0,12));
  cipher.setAAD(Buffer.from(evento));
  cipher.setAuthTag(data.subarray(12,28));
  return Buffer.concat([cipher.update(data.subarray(28)),cipher.final()]).toString('utf8');
}
