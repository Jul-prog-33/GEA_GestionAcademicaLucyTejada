import { crearConexion, conConexion, db } from './db/index.js';
import { procesarOutbox } from './jobs/outboxWorker.js';
import { programarRecordatorios24h } from './jobs/recordatoriosJob.js';
import { ejecutarPeriodicamente } from './jobs/poll.js';
import { crearTransporterSMTP } from './services/notificaciones.js';

const connection = crearConexion();
const transporter = crearTransporterSMTP();
await ejecutarPeriodicamente({
  nombre: 'worker', connection, intervalo: 10000,
  ejecutar: () => conConexion(connection, async () => {
    await programarRecordatorios24h();
    await procesarOutbox(db, transporter);
    await db.run("DELETE FROM intentos_auth WHERE ventana < now() - interval '1 day'");
    await db.run("DELETE FROM credenciales_un_uso WHERE vence_en <= now()");
    await db.run("DELETE FROM sesiones_usuario WHERE vence_en < now() - interval '1 day'");
  })
});
