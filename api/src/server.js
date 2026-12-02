import { claveOutbox } from './services/cifradoOutbox.js';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { crearConexion } from './db/index.js';

claveOutbox();
const connection = crearConexion();
connection.on('error', (error) => console.error(JSON.stringify({ level: 'error', code: error.code ?? 'POOL_ERROR' })));
const app = createApp({
  connection,
  trustProxy: process.env.TRUST_PROXY === '1' ? 1 : false,
  jwtSecret: process.env.JWT_SECRET,
  webDist: fileURLToPath(new URL('../../web/dist/', import.meta.url))
});
const port = Number(process.env.PORT ?? 3000);
const server = app.listen(port, () => {
  console.log(JSON.stringify({ level: 'info', event: 'listening', port }));
  if (process.env.NODE_ENV !== 'test') {
    if (process.env.REPORTING_DATABASE_URL) {
      import('./reporting.js').catch((err) => console.error(JSON.stringify({ level: 'error', worker: 'reporting', message: err.message })));
    }
    if (process.env.SMTP_HOST) {
      import('./worker.js').catch((err) => console.error(JSON.stringify({ level: 'error', worker: 'outbox', message: err.message })));
    }
  }
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => {
    setTimeout(() => process.exit(1), 15000).unref();
    server.close(async () => {
      await connection.end();
    });
  });
}
