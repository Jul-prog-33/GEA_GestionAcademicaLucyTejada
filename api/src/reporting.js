import { crearConexion, conConexion, db } from './db/index.js';
import { ejecutarPeriodicamente } from './jobs/poll.js';
import { procesarReporte } from './jobs/reportingWorker.js';

if (!process.env.REPORTING_DATABASE_URL) throw new Error('REPORTING_DATABASE_URL is required');
const connection = crearConexion(process.env.REPORTING_DATABASE_URL);
await ejecutarPeriodicamente({
  nombre: 'reporting', connection, intervalo: 1500,
  ejecutar: () => conConexion(connection, () => procesarReporte(db))
});
