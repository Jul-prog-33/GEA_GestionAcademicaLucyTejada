import { claveOutbox } from './services/cifradoOutbox.js';
import { crearConexion, conConexion, db } from './db/index.js';
import { procesarOutbox } from './jobs/outboxWorker.js';
import { programarRecordatorios24h } from './jobs/recordatoriosJob.js';
import { ejecutarPeriodicamente } from './jobs/poll.js';
import { crearTransporterSMTP } from './services/notificaciones.js';

claveOutbox();
const connection = crearConexion();
const transporter = crearTransporterSMTP();
await ejecutarPeriodicamente({
  nombre: 'worker', connection, intervalo: 10000,
  ejecutar: () => conConexion(connection, async () => {
    await programarRecordatorios24h();
    await procesarOutbox(db, transporter);
    await db.run("DELETE FROM intentos_auth WHERE clave IN (SELECT clave FROM intentos_auth WHERE ventana<now()-interval '1 day' LIMIT 500)");
    await db.run("DELETE FROM credenciales_un_uso WHERE huella IN (SELECT huella FROM credenciales_un_uso WHERE vence_en<=now() LIMIT 500)");
    await db.run("DELETE FROM sesiones_usuario WHERE id IN (SELECT id FROM sesiones_usuario WHERE vence_en<now()-interval '1 day' LIMIT 500)");
    await db.run("DELETE FROM reportes_jobs WHERE id IN (SELECT id FROM reportes_jobs WHERE creado_en<now()-interval '7 days' AND (lease_hasta IS NULL OR lease_hasta<now()) LIMIT 100) AND (lease_hasta IS NULL OR lease_hasta<now())");
  })
});
