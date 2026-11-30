import { parentPort, workerData } from 'node:worker_threads';
import { generarCSV, generarXLSX, generarPDF } from '../services/reportesExport.js';

async function render({ formato, datos }) {
  const formatos = { csv: () => generarCSV(datos.filas, datos.tipo), xlsx: () => generarXLSX(datos), pdf: () => generarPDF(datos) };
  return Buffer.from(await formatos[formato]());
}

if (workerData) {
  parentPort.postMessage(await render(workerData));
} else {
  parentPort.on('message', async (job) => {
    try {
      parentPort.postMessage({ archivo: await render(job) });
    } catch {
      parentPort.postMessage({ error: true });
    }
  });
}
