import { randomUUID } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { AppError } from '../errors.js';
import { consultarDatosReporte } from '../services/reportesExport.js';

function renderizar(formato, datos) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./renderReporte.js', import.meta.url), {
      workerData: { formato, datos }, execArgv: [], resourceLimits: { maxOldGenerationSizeMb: 128 }
    });
    const timer = setTimeout(() => {
      worker.terminate().catch(() => {});
      reject(new AppError(504, 'El reporte excedió el tiempo permitido'));
    }, 20000);
    worker.once('message', bytes => resolve(Buffer.from(bytes)));
    worker.once('error', reject);
    worker.once('exit', () => {
      clearTimeout(timer);
      reject(new Error('El proceso de exportación terminó sin entregar un archivo'));
    });
  });
}

export async function procesarReporte(db) {
  await db.run(`UPDATE reportes_jobs SET estado = 'fallido', error = 'Se agotaron los intentos de generación',
    lease_id = NULL, lease_hasta = NULL, actualizado_en = now()
    WHERE estado = 'procesando' AND intentos >= 3 AND lease_hasta <= now()`);
  const lease = randomUUID();
  const job = await db.one(`WITH candidato AS (
    SELECT id FROM reportes_jobs WHERE estado = 'pendiente' OR (estado = 'procesando' AND lease_hasta <= now() AND intentos < 3)
    ORDER BY creado_en FOR UPDATE SKIP LOCKED LIMIT 1
  ) UPDATE reportes_jobs j SET estado = 'procesando', lease_id = $1, lease_hasta = now() + interval '60 seconds',
    intentos = intentos + 1, actualizado_en = now() FROM candidato c WHERE j.id = c.id
    RETURNING j.id,j.formato,j.filtros,j.tipo,j.alcance_grupo`, lease);
  if (!job) return false;
  let archivo;
  try {
    archivo = await renderizar(job.formato, await consultarDatosReporte(db, job.alcance_grupo ? { ...job.filtros, grupoId:job.alcance_grupo } : job.filtros,job.tipo));
    if (archivo.length > 2097152) throw new AppError(422, 'El reporte excede el tamaño permitido');
  } catch (error) {
    if (!(error instanceof AppError)) console.error(JSON.stringify({ level: 'error', service: 'reporting',
      code: error.code ?? 'RENDER_ERROR' }));
    await db.run(`UPDATE reportes_jobs SET estado = 'fallido', error = $1, actualizado_en = now(),
      lease_id = NULL, lease_hasta = NULL WHERE id = $2 AND lease_id = $3`,
      error instanceof AppError ? error.message : 'No se pudo generar el reporte', job.id, lease);
    return true;
  }
  await db.run(`UPDATE reportes_jobs SET estado = 'listo', archivo = $1, actualizado_en = now(),
    lease_id = NULL, lease_hasta = NULL WHERE id = $2 AND lease_id = $3`, archivo, job.id, lease);
  return true;
}
