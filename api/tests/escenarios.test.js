import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { contextoEscenarios, DIA, hora } from './contextoEscenarios.js';
import { agenteComo } from './helpers.js';

describe('/api/escenarios', () => {
  it('el responsable crea un escenario con tarifa de referencia', async () => {
    const c = await contextoEscenarios();
    expect(c.e1).toMatchObject({ nombre: 'Auditorio Lucy Tejada', tipo: 'auditorio', capacidad: 400, tarifaReferencia: 'Según Acuerdo de Tarifas', activo: true });
  });

  it('capacidad inválida o nombre vacío → 400; solicitante, educador y sin sesión no pueden crear', async () => {
    const c = await contextoEscenarios();
    expect((await c.resp.post('/api/escenarios').send({ nombre: 'X', tipo: 'salon', capacidad: 0 })).status).toBe(400);
    expect((await c.resp.post('/api/escenarios').send({ nombre: ' ', tipo: 'salon', capacidad: 10 })).status).toBe(400);
    expect((await c.solA.post('/api/escenarios').send({ nombre: 'X', tipo: 'salon', capacidad: 10 })).status).toBe(403);
    expect((await (await agenteComo(c.app, c.db, 'educador')).post('/api/escenarios').send({ nombre: 'X', tipo: 'salon', capacidad: 10 })).status).toBe(403);
    expect((await request(c.app).post('/api/escenarios').send({})).status).toBe(401);
  });

  it('el solicitante solo ve escenarios activos; el responsable ve todos', async () => {
    const c = await contextoEscenarios();
    await c.resp.patch(`/api/escenarios/${c.e2.id}`).send({ activo: false });
    expect((await c.solA.get('/api/escenarios')).body.escenarios.map((e) => e.id)).toEqual([c.e1.id]);
    expect((await c.resp.get('/api/escenarios')).body.escenarios).toHaveLength(2);
  });

  it('PATCH edita datos; inexistente → 404; capacidad inválida → 400', async () => {
    const c = await contextoEscenarios();
    const r = await c.resp.patch(`/api/escenarios/${c.e1.id}`).send({ capacidad: 450, descripcion: 'Renovado' });
    expect(r.body.escenario).toMatchObject({ capacidad: 450, descripcion: 'Renovado' });
    expect((await c.resp.patch('/api/escenarios/9999').send({ capacidad: 5 })).status).toBe(404);
    expect((await c.resp.patch(`/api/escenarios/${c.e1.id}`).send({ capacidad: -1 })).status).toBe(400);
  });
});

describe('GET /api/escenarios/:id/disponibilidad', () => {
  async function conReserva() {
    const c = await contextoEscenarios();
    const id = await c.solicitar(c.e1.id, hora('10:00'), hora('12:00'));
    await c.resp.post(`/api/solicitudes-escenario/${id}/aprobar`).send({});
    await c.solicitar(c.e1.id, hora('15:00'), hora('16:00')); // pendiente: no ocupa
    return c;
  }

  it('lista solo las franjas con reserva aprobada de ese día', async () => {
    const c = await conReserva();
    const r = await c.solA.get(`/api/escenarios/${c.e1.id}/disponibilidad?fecha=${DIA}`);
    expect(r.status).toBe(200);
    expect(r.body.ocupadas).toEqual([{ inicio: hora('10:00'), fin: hora('12:00') }]);
    expect((await c.solA.get(`/api/escenarios/${c.e1.id}/disponibilidad?fecha=2030-03-11`)).body.ocupadas).toEqual([]);
  });

  it('con inicio y fin indica si el horario está disponible (el borde no cuenta como ocupado)', async () => {
    const c = await conReserva();
    const q = (i, f) => c.solA.get(`/api/escenarios/${c.e1.id}/disponibilidad?fecha=${DIA}&inicio=${hora(i)}&fin=${hora(f)}`);
    expect((await q('11:00', '13:00')).body.disponible).toBe(false);
    expect((await q('12:00', '14:00')).body.disponible).toBe(true);
    expect((await q('08:00', '10:00')).body.disponible).toBe(true);
  });

  it('fecha inválida o escenario inexistente → 400/404', async () => {
    const c = await conReserva();
    expect((await c.solA.get(`/api/escenarios/${c.e1.id}/disponibilidad?fecha=2030-02-30`)).status).toBe(400);
    expect((await c.solA.get(`/api/escenarios/${c.e1.id}/disponibilidad`)).status).toBe(400);
    expect((await c.solA.get(`/api/escenarios/9999/disponibilidad?fecha=${DIA}`)).status).toBe(404);
  });
});
