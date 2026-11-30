import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { crearConexion } from '../src/db/index.js';
import { generarCodigoTOTP } from '../src/services/mfa.js';

const jwtSecret = process.env.JWT_SECRET;
let connection;
let app;
const demoPassword = 'LucyTejada2026*';
const login = (correo, password = demoPassword) => request(app).post('/api/auth/login').send({ correo, password });
const bearer = token => 'Bearer ' + token;

beforeAll(() => {
  connection = crearConexion(process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL);
  app = createApp({ connection, jwtSecret });
});
afterAll(() => connection?.end());

describe('PostgreSQL and authentication', () => {
  it('responds to health and readiness with a migrated database', async () => {
    expect((await request(app).get('/api/health')).body).toEqual({ ok: true });
    expect((await request(app).get('/api/ready')).status).toBe(200);
  });

  it('checks the live session and revokes it on logout', async () => {
    const result = await login('direccion@lucytejada.gov.co');
    expect(result.status).toBe(200);
    const token = bearer(result.body.token);
    expect((await request(app).get('/api/dashboard').set('Authorization', token)).status).toBe(200);
    expect((await request(app).post('/api/auth/logout').set('Authorization', token)).status).toBe(204);
    expect((await request(app).get('/api/dashboard').set('Authorization', token)).status).toBe(401);
  });

  it('requires TOTP and consumes the challenge exactly once', async () => {
    const result = await login('ti@lucytejada.gov.co');
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ mfaRequerido: true, mfaToken: expect.any(String) });
    expect(result.body.token).toBeUndefined();
    const datos = { mfaToken: result.body.mfaToken, codigo: generarCodigoTOTP('JBSWY3DPEHPK3PXP') };
    const verify = () => request(app).post('/api/auth/mfa/verificar').send(datos);
    const session = await verify();
    expect(session.status).toBe(200);
    const token = bearer(session.body.token);
    expect((await request(app).get('/api/usuarios').set('Authorization', token)).status).toBe(200);
    expect((await request(app).get('/api/dashboard').set('Authorization', token)).status).toBe(403);
    expect((await verify()).status).toBe(401);
  });

  it('keeps liveness available when PostgreSQL is unavailable', async () => {
    const unavailable = crearConexion('postgresql://gea:gea@127.0.0.1:1/gea');
    try {
      const isolated = createApp({ connection: unavailable, jwtSecret });
      expect((await request(isolated).get('/api/health')).status).toBe(200);
      expect((await request(isolated).get('/api/ready')).status).toBe(503);
    } finally {
      await unavailable.end();
    }
  });

  it('rejects modification of audit entries in PostgreSQL', async () => {
    await expect(connection.query("UPDATE auditoria SET accion = 'cambio' WHERE false")).rejects.toThrow('solo inserción');
  });
});
