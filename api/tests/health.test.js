import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { makeTestApp } from './helpers.js';

describe('esqueleto de la api', () => {
  it('GET /api/health responde ok', async () => {
    const { app } = makeTestApp();
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  it('ruta inexistente devuelve 404 con formato de error', async () => {
    const { app } = makeTestApp();
    const res = await request(app).get('/api/no-existe');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NO_ENCONTRADO');
    expect(typeof res.body.error.message).toBe('string');
  });

  it('JSON malformado devuelve 400 y no 500', async () => {
    const { app } = makeTestApp();
    const res = await request(app)
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{malo');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('JSON_INVALIDO');
  });
});

describe('trigger de solapamiento de reservas', () => {
  function prepararEscenario(db) {
    db.prepare("INSERT INTO usuarios (id,nombre,correo,clave_hash,rol) VALUES (1,'U','u@x.test','h','solicitante_escenario')").run();
    db.prepare("INSERT INTO escenarios (id,nombre,tipo,capacidad) VALUES (1,'Auditorio','auditorio',300)").run();
    db.prepare("INSERT INTO escenarios (id,nombre,tipo,capacidad) VALUES (2,'Salón','salon',50)").run();
    const ins = db.prepare(
      "INSERT INTO solicitudes_escenario (id,escenario_id,solicitante_id,inicio,fin,motivo,estado) VALUES (?,?,1,?,?,'m','Aprobada')"
    );
    ins.run(1, 1, '2026-12-01T10:00', '2026-12-01T12:00');
    ins.run(2, 1, '2026-12-01T12:00', '2026-12-01T14:00');
    ins.run(3, 1, '2026-12-01T11:00', '2026-12-01T13:00');
    ins.run(4, 2, '2026-12-01T10:00', '2026-12-01T12:00');
  }
  const reservar = (db, id, esc, ini, fin) =>
    db.prepare("INSERT INTO reservas (solicitud_id,escenario_id,inicio,fin,estado) VALUES (?,?,?,?,'Aprobada')").run(id, esc, ini, fin);

  it('rechaza reservas aprobadas solapadas en el mismo escenario', () => {
    const { db } = makeTestApp();
    prepararEscenario(db);
    reservar(db, 1, 1, '2026-12-01T10:00', '2026-12-01T12:00');
    expect(() => reservar(db, 3, 1, '2026-12-01T11:00', '2026-12-01T13:00')).toThrow(/solapamiento/);
  });

  it('permite reservas que solo se tocan en el borde', () => {
    const { db } = makeTestApp();
    prepararEscenario(db);
    reservar(db, 1, 1, '2026-12-01T10:00', '2026-12-01T12:00');
    expect(() => reservar(db, 2, 1, '2026-12-01T12:00', '2026-12-01T14:00')).not.toThrow();
  });

  it('permite el mismo horario en otro escenario', () => {
    const { db } = makeTestApp();
    prepararEscenario(db);
    reservar(db, 1, 1, '2026-12-01T10:00', '2026-12-01T12:00');
    expect(() => reservar(db, 4, 2, '2026-12-01T10:00', '2026-12-01T12:00')).not.toThrow();
  });
});
