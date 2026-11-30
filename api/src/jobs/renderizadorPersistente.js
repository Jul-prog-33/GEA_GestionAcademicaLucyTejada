import { Worker } from 'node:worker_threads';
import { AppError } from '../errors.js';
import { generarCSV } from '../services/reportesExport.js';

export function crearRenderizadorPersistente() {
  let worker;
  function iniciar() {
    const proceso = new Worker(new URL('./renderReporte.js', import.meta.url), {
      execArgv: [], resourceLimits: { maxOldGenerationSizeMb: 128 }
    });
    const invalidar = () => { if (worker === proceso) worker = null; };
    proceso.on('error', invalidar);
    proceso.on('exit', invalidar);
    proceso.unref();
    return proceso;
  }

  worker = iniciar();
  return async (formato, datos) => {
    if (formato === 'csv') return Buffer.from(generarCSV(datos.filas, datos.tipo));
    const proceso = worker ?? (worker = iniciar());
    return new Promise((resolve, reject) => {
      const cerrar = () => {
        clearTimeout(timer);
        proceso.off('message', respuesta);
        proceso.off('error', fallo);
        proceso.off('exit', fallo);
        proceso.unref();
      };
      const fallo = () => {
        cerrar();
        reject(new Error('La generación del archivo falló'));
      };
      const respuesta = (resultado) => {
        if (resultado.error) return fallo();
        cerrar();
        resolve(Buffer.from(resultado.archivo));
      };
      const timer = setTimeout(() => {
        cerrar();
        if (worker === proceso) worker = null;
        proceso.terminate().catch(() => {});
        reject(new AppError(504, 'El reporte excedió el tiempo permitido'));
      }, 20000);
      proceso.ref();
      proceso.once('message', respuesta);
      proceso.once('error', fallo);
      proceso.once('exit', fallo);
      proceso.postMessage({ formato, datos });
    });
  };
}
