import { describe, it, expect } from 'vitest';
import { contextoEscenarios, hora } from './contextoEscenarios.js';
import { agenteComo } from './helpers.js';

const aprobar = (c, id) => c.resp.post(`/api/solicitudes-escenario/${id}/aprobar`).send({});
const reservas = (c) => c.db.prepare("SELECT COUNT(*) n FROM reservas WHERE estado='Aprobada'").get().n;

/** Escenario E1 con una reserva aprobada de 10:00 a 12:00. */
async function conReservaBase() {
  const c = await contextoEscenarios();
  const base = await c.solicitar(c.e1.id, hora('10:00'), hora('12:00'));
  expect((await aprobar(c, base)).status).toBe(200);
  return c;
}

describe('regla: no hay dos reservas aprobadas superpuestas', () => {
  it('una solicitud que solo toca el borde (12:00-14:00) se aprueba', async () => {
    const c = await conReservaBase();
    const id = await c.solicitar(c.e1.id, hora('12:00'), hora('14:00'), c.solB);
    const r = await aprobar(c, id);
    expect(r.status).toBe(200);
    expect(reservas(c)).toBe(2);
  });

  it('también se aprueba si termina justo cuando empieza la reserva (08:00-10:00)', async () => {
    const c = await conReservaBase();
    expect((await aprobar(c, await c.solicitar(c.e1.id, hora('08:00'), hora('10:00'), c.solB))).status).toBe(200);
  });

  for (const [nombre, ini, fin] of [
    ['parcial por el final (11:00-13:00)', '11:00', '13:00'],
    ['parcial por el inicio (09:00-11:00)', '09:00', '11:00'],
    ['contenida (10:30-11:30)', '10:30', '11:30'],
    ['que la envuelve (09:00-13:00)', '09:00', '13:00'],
    ['idéntica (10:00-12:00)', '10:00', '12:00'],
  ]) {
    it(`una solicitud ${nombre} → 409 SOLAPAMIENTO y no crea reserva`, async () => {
      const c = await conReservaBase();
      const id = await c.solicitar(c.e1.id, hora(ini), hora(fin), c.solB);
      const r = await aprobar(c, id);
      expect(r.status).toBe(409);
      expect(r.body.error.code).toBe('SOLAPAMIENTO');
      expect(reservas(c)).toBe(1);
      expect(c.db.prepare('SELECT estado FROM solicitudes_escenario WHERE id=?').get(id).estado).not.toBe('Aprobada');
    });
  }

  it('el mismo horario en otro escenario se aprueba', async () => {
    const c = await conReservaBase();
    expect((await aprobar(c, await c.solicitar(c.e2.id, hora('10:00'), hora('12:00'), c.solB))).status).toBe(200);
  });

  it('en otro día el mismo horario se aprueba', async () => {
    const c = await conReservaBase();
    expect((await aprobar(c, await c.solicitar(c.e1.id, hora('10:00', '2030-03-11'), hora('12:00', '2030-03-11'), c.solB))).status).toBe(200);
  });

  it('dos solicitudes pendientes solapadas: la primera se aprueba, la segunda falla y la primera queda intacta', async () => {
    const c = await contextoEscenarios();
    const a = await c.solicitar(c.e1.id, hora('14:00'), hora('16:00'));
    const b = await c.solicitar(c.e1.id, hora('15:00'), hora('17:00'), c.solB);
    expect((await aprobar(c, a)).status).toBe(200);
    const r = await aprobar(c, b);
    expect(r.status).toBe(409);
    expect(reservas(c)).toBe(1);
    expect(c.db.prepare('SELECT estado FROM solicitudes_escenario WHERE id=?').get(a).estado).toBe('Aprobada');
  });

  it('una reserva finalizada libera el horario', async () => {
    const c = await conReservaBase();
    const aprobada = c.db.prepare("SELECT id FROM solicitudes_escenario WHERE estado='Aprobada'").get().id;
    expect((await c.resp.post(`/api/solicitudes-escenario/${aprobada}/finalizar`).send({})).status).toBe(200);
    expect((await aprobar(c, await c.solicitar(c.e1.id, hora('10:00'), hora('12:00'), c.solB))).status).toBe(200);
  });
});

describe('creación de solicitudes: validaciones', () => {
  const cuerpo = (c, extra) => ({ escenarioId: c.e1.id, inicio: hora('10:00'), fin: hora('12:00'), motivo: 'Concierto', ...extra });

  it('crea una solicitud Pendiente con referencia de soporte opcional', async () => {
    const c = await contextoEscenarios();
    const r = await c.solA.post('/api/solicitudes-escenario').send(cuerpo(c, { referenciaSoporte: 'Oficio radicado 123' }));
    expect(r.status).toBe(201);
    expect(r.body.solicitud).toMatchObject({ estado: 'Pendiente', referenciaSoporte: 'Oficio radicado 123', escenarioNombre: 'Auditorio Lucy Tejada' });
  });

  it('fin igual o anterior al inicio → 400', async () => {
    const c = await contextoEscenarios();
    expect((await c.solA.post('/api/solicitudes-escenario').send(cuerpo(c, { fin: hora('10:00') }))).status).toBe(400);
    expect((await c.solA.post('/api/solicitudes-escenario').send(cuerpo(c, { fin: hora('09:00') }))).status).toBe(400);
  });

  it('inicio en el pasado → 400', async () => {
    const c = await contextoEscenarios();
    const r = await c.solA.post('/api/solicitudes-escenario').send(cuerpo(c, { inicio: '2020-01-01T10:00', fin: '2020-01-01T12:00' }));
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('FECHA_PASADA');
  });

  it('fechas con formato inválido, horas imposibles o motivo vacío → 400', async () => {
    const c = await contextoEscenarios();
    for (const malo of [{ inicio: 'mañana' }, { inicio: '2030-03-10 10:00' }, { fin: '2030-03-10T25:00' }, { inicio: '2030-02-30T10:00' }, { motivo: '  ' }]) {
      expect((await c.solA.post('/api/solicitudes-escenario').send(cuerpo(c, malo))).status, JSON.stringify(malo)).toBe(400);
    }
    expect((await c.solA.post('/api/solicitudes-escenario').send({})).status).toBe(400);
  });

  it('escenario inexistente → 404; escenario inactivo → 409', async () => {
    const c = await contextoEscenarios();
    expect((await c.solA.post('/api/solicitudes-escenario').send(cuerpo(c, { escenarioId: 9999 }))).status).toBe(404);
    await c.resp.patch(`/api/escenarios/${c.e1.id}`).send({ activo: false });
    expect((await c.solA.post('/api/solicitudes-escenario').send(cuerpo(c))).status).toBe(409);
  });

  it('solo el solicitante de escenario puede crear solicitudes', async () => {
    const c = await contextoEscenarios();
    expect((await c.resp.post('/api/solicitudes-escenario').send(cuerpo(c))).status).toBe(403);
    expect((await (await agenteComo(c.app, c.db, 'estudiante')).post('/api/solicitudes-escenario').send(cuerpo(c))).status).toBe(403);
  });
});

describe('visibilidad y estados', () => {
  it('cada solicitante ve solo las suyas; el responsable ve todas', async () => {
    const c = await contextoEscenarios();
    const a = await c.solicitar(c.e1.id, hora('10:00'), hora('11:00'));
    await c.solicitar(c.e1.id, hora('12:00'), hora('13:00'), c.solB);
    expect((await c.solA.get('/api/solicitudes-escenario')).body.solicitudes.map((s) => s.id)).toEqual([a]);
    expect((await c.resp.get('/api/solicitudes-escenario')).body.solicitudes).toHaveLength(2);
    expect((await c.resp.get('/api/solicitudes-escenario?estado=Pendiente')).body.solicitudes).toHaveLength(2);
  });

  it('un solicitante no puede leer la solicitud de otro cambiando el id', async () => {
    const c = await contextoEscenarios();
    const deB = await c.solicitar(c.e1.id, hora('12:00'), hora('13:00'), c.solB);
    expect((await c.solA.get(`/api/solicitudes-escenario/${deB}`)).status).toBe(403);
    expect((await c.solB.get(`/api/solicitudes-escenario/${deB}`)).status).toBe(200);
    expect((await c.solA.get('/api/solicitudes-escenario/9999')).status).toBe(404);
  });

  it('flujo Pendiente → En revisión → Aprobada → Finalizada, con la reserva y la auditoría', async () => {
    const c = await contextoEscenarios();
    const id = await c.solicitar(c.e1.id, hora('10:00'), hora('12:00'));
    expect((await c.resp.post(`/api/solicitudes-escenario/${id}/revisar`).send({})).body.solicitud.estado).toBe('En revisión');
    const ap = await c.resp.post(`/api/solicitudes-escenario/${id}/aprobar`).send({ observacion: 'Documentos completos' });
    expect(ap.body.solicitud).toMatchObject({ estado: 'Aprobada', observacionRevision: 'Documentos completos' });
    expect(c.db.prepare('SELECT estado, inicio, fin FROM reservas WHERE solicitud_id=?').get(id)).toEqual({ estado: 'Aprobada', inicio: hora('10:00'), fin: hora('12:00') });
    const fin = await c.resp.post(`/api/solicitudes-escenario/${id}/finalizar`).send({ encuestaSatisfaccion: 'Muy satisfecho' });
    expect(fin.body.solicitud).toMatchObject({ estado: 'Finalizada', encuestaSatisfaccion: 'Muy satisfecho' });
    expect(c.db.prepare('SELECT estado FROM reservas WHERE solicitud_id=?').get(id).estado).toBe('Finalizada');
    expect(c.db.prepare("SELECT COUNT(*) n FROM auditoria WHERE accion='solicitud_aprobada'").get().n).toBe(1);
  });

  it('rechazar exige observación y deja la solicitud Rechazada sin reserva', async () => {
    const c = await contextoEscenarios();
    const id = await c.solicitar(c.e1.id, hora('10:00'), hora('12:00'));
    expect((await c.resp.post(`/api/solicitudes-escenario/${id}/rechazar`).send({})).status).toBe(400);
    expect((await c.resp.post(`/api/solicitudes-escenario/${id}/rechazar`).send({ observacion: '  ' })).status).toBe(400);
    const r = await c.resp.post(`/api/solicitudes-escenario/${id}/rechazar`).send({ observacion: 'Falta el oficio' });
    expect(r.body.solicitud).toMatchObject({ estado: 'Rechazada', observacionRevision: 'Falta el oficio' });
    expect(reservas(c)).toBe(0);
  });

  it('transiciones inválidas → 409', async () => {
    const c = await contextoEscenarios();
    const id = await c.solicitar(c.e1.id, hora('10:00'), hora('12:00'));
    expect((await c.resp.post(`/api/solicitudes-escenario/${id}/finalizar`).send({})).status).toBe(409); // Pendiente no se finaliza
    await c.resp.post(`/api/solicitudes-escenario/${id}/aprobar`).send({});
    expect((await c.resp.post(`/api/solicitudes-escenario/${id}/aprobar`).send({})).status).toBe(409); // ya aprobada
    expect((await c.resp.post(`/api/solicitudes-escenario/${id}/rechazar`).send({ observacion: 'x' })).status).toBe(409);
    expect((await c.resp.post(`/api/solicitudes-escenario/${id}/revisar`).send({})).status).toBe(409);
    expect((await c.resp.post('/api/solicitudes-escenario/9999/aprobar').send({})).status).toBe(404);
  });

  it('el solicitante no puede aprobar ni rechazar; el solicitante de mantenimiento tampoco ve nada', async () => {
    const c = await contextoEscenarios();
    const id = await c.solicitar(c.e1.id, hora('10:00'), hora('12:00'));
    expect((await c.solA.post(`/api/solicitudes-escenario/${id}/aprobar`).send({})).status).toBe(403);
    expect((await c.solA.post(`/api/solicitudes-escenario/${id}/rechazar`).send({ observacion: 'x' })).status).toBe(403);
    expect((await (await agenteComo(c.app, c.db, 'solicitante_mantenimiento')).get('/api/solicitudes-escenario')).status).toBe(403);
  });
});
