import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import app from './app.js';
import { procesarOutbox } from './jobs/outboxWorker.js';
import { programarRecordatorios24h } from './jobs/recordatoriosJob.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIST = path.join(__dirname, '../../web/dist');
const PORT = Number(process.env.PORT || 3000);

// Servir frontend compilado de React (Vite) en producción
app.use(express.static(WEB_DIST));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) return next();
  res.sendFile(path.join(WEB_DIST, 'index.html'));
});

// Workers asíncronos (Outbox SMTP y Recordatorios 24h)
setInterval(() => {
  procesarOutbox().catch((err) => console.error('[OutboxWorker]', err.message));
}, 30_000);

setInterval(() => {
  try {
    programarRecordatorios24h();
  } catch (err) {
    console.error('[RecordatoriosJob]', err.message);
  }
}, 60 * 60 * 1000);

app.listen(PORT, () => {
  console.log(`Servidor GEA - Centro Cultural Lucy Tejada activo en http://localhost:${PORT}`);
});