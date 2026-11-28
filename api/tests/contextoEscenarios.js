import { makeTestApp, agenteComo } from './helpers.js';

export const DIA = '2030-03-10';
export const hora = (hhmm, dia = DIA) => `${dia}T${hhmm}`;

/** Escenarios de prueba: un responsable, dos solicitantes y dos escenarios activos. */
export async function contextoEscenarios() {
  const ctx = makeTestApp();
  const resp = await agenteComo(ctx.app, ctx.db, 'resp_escenarios');
  const solA = await agenteComo(ctx.app, ctx.db, 'solicitante_escenario');
  const solB = await agenteComo(ctx.app, ctx.db, 'solicitante_escenario');
  const e1 = (await resp.post('/api/escenarios').send({ nombre: 'Auditorio Lucy Tejada', tipo: 'auditorio', capacidad: 400, tarifaReferencia: 'Según Acuerdo de Tarifas' })).body.escenario;
  const e2 = (await resp.post('/api/escenarios').send({ nombre: 'Salón de la Ciudadanía', tipo: 'salon', capacidad: 80 })).body.escenario;

  /** Crea una solicitud como `quien` (por defecto solA) y devuelve su id. */
  const solicitar = async (escenarioId, inicio, fin, quien = solA, extra = {}) => {
    const r = await quien.post('/api/solicitudes-escenario').send({ escenarioId, inicio, fin, motivo: 'Evento cultural', ...extra });
    if (r.status !== 201) throw new Error(`no se pudo crear la solicitud: ${r.status} ${JSON.stringify(r.body)}`);
    return r.body.solicitud.id;
  };
  return { ...ctx, resp, solA, solB, e1, e2, solicitar };
}
