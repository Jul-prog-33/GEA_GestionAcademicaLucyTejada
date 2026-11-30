import { setTimeout as delay } from 'node:timers/promises';

export async function ejecutarPeriodicamente({ nombre, connection, ejecutar, intervalo }) {
  let detener = false;
  const controller = new AbortController();
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      detener = true;
      controller.abort();
      setTimeout(() => process.exit(1), 45000).unref();
    });
  }
  connection.on('error', (error) => console.error(JSON.stringify({ level: 'error', service: nombre, code: error.code ?? 'POOL_ERROR' })));
  try {
    while (!detener) {
      try {
        await ejecutar();
      } catch (error) {
        console.error(JSON.stringify({ level: 'error', service: nombre, code: error.code ?? 'JOB_ERROR' }));
      }
      if (!detener) await delay(intervalo, undefined, { signal: controller.signal }).catch(error => {
        if (error.name !== 'AbortError') throw error;
      });
    }
  } finally {
    await connection.end();
  }
}
