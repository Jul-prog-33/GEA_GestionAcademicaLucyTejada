import { parentPort, workerData } from 'node:worker_threads';
import { generarCSV, generarXLSX, generarPDF } from '../services/reportesExport.js';

const { formato, datos } = workerData;
const render = { csv: () => generarCSV(datos.filas,datos.tipo), xlsx: () => generarXLSX(datos), pdf: () => generarPDF(datos) };
parentPort.postMessage(Buffer.from(await render[formato]()));
