import { crearConexion, conConexion, db } from './db/index.js';
import { ejecutarPeriodicamente } from './jobs/poll.js';
import { procesarReporte } from './jobs/reportingWorker.js';
import { crearRenderizadorPersistente } from './jobs/renderizadorPersistente.js';

if (!process.env.REPORTING_DATABASE_URL) throw new Error('REPORTING_DATABASE_URL is required');
const connection = crearConexion(process.env.REPORTING_DATABASE_URL);
const renderizadores = [crearRenderizadorPersistente(), crearRenderizadorPersistente()];
await ejecutarPeriodicamente({
  nombre: 'reporting', connection, intervalo: 300,
  ejecutar: async () => {
    const resultados = await Promise.allSettled(renderizadores.map(render =>
      conConexion(connection, () => procesarReporte(db, render))));
    const fallo = resultados.find(resultado => resultado.status === 'rejected');
    if (fallo) throw fallo.reason;
  }
});
