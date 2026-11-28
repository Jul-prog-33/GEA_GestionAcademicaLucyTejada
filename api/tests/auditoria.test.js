import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { makeTestApp, agenteComo } from './helpers.js';
import { contextoAcademico } from './contextoAcademico.js';

describe('trazabilidad de acciones relevantes', () => {
  it('crear una matrícula deja una fila con usuario, entidad y fecha', async () => {
    const c = await contextoAcademico();
    const fila = c.db.prepare("SELECT * FROM auditoria WHERE accion='matricula_creada'").get();
    expect(fila).toBeTruthy();
    expect(fila.usuario_id).toBeGreaterThan(0);
    expect(fila.entidad).toBe('matriculas');
    expect(fila.fecha).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  });
});

describe('GET /api/auditoria (solo admin)', () => {
  it('devuelve registros con el nombre del usuario y permite filtrar por acción', async () => {
    const { app, db } = makeTestApp();
    const admin = await agenteComo(app, db, 'admin');
    await request(app).post('/api/auth/login').send({ correo: 'nadie@x.test', clave: 'mal' });
    const todo = await admin.get('/api/auditoria');
    expect(todo.status).toBe(200);
    expect(todo.body.registros.some((r) => r.accion === 'login_exitoso' && r.usuarioNombre)).toBe(true);
    const fallidos = await admin.get('/api/auditoria?accion=login_fallido');
    expect(fallidos.body.registros.length).toBe(1);
    expect(fallidos.body.registros.every((r) => r.accion === 'login_fallido')).toBe(true);
  });

  it('filtra por usuario y por rango de fechas; fechas inválidas → 400', async () => {
    const { app, db } = makeTestApp();
    const admin = await agenteComo(app, db, 'admin');
    const propios = await admin.get(`/api/auditoria?usuarioId=${admin.usuario.id}`);
    expect(propios.body.registros.length).toBeGreaterThan(0);
    expect((await admin.get('/api/auditoria?desde=2999-01-01')).body.registros).toHaveLength(0);
    expect((await admin.get('/api/auditoria?desde=2000-01-01&hasta=2999-01-01')).body.registros.length).toBeGreaterThan(0);
    expect((await admin.get('/api/auditoria?desde=ayer')).status).toBe(400);
  });

  it('los demás roles reciben 403 y sin sesión 401', async () => {
    const { app, db } = makeTestApp();
    expect((await (await agenteComo(app, db, 'administrativo')).get('/api/auditoria')).status).toBe(403);
    expect((await (await agenteComo(app, db, 'educador')).get('/api/auditoria')).status).toBe(403);
    expect((await request(app).get('/api/auditoria')).status).toBe(401);
  });
});

describe('/api/perfil (cualquier rol autenticado)', () => {
  it('lee y actualiza nombre y teléfono, e ignora rol y correo', async () => {
    const { app, db } = makeTestApp();
    const ag = await agenteComo(app, db, 'resp_mantenimiento', { correo: 'rm@x.test' });
    const antes = await ag.get('/api/perfil');
    expect(antes.body.perfil).toMatchObject({ rol: 'resp_mantenimiento', correo: 'rm@x.test' });
    const res = await ag.patch('/api/perfil').send({ nombre: 'Nuevo Nombre', telefono: '3123456789', rol: 'admin', correo: 'otro@x.test' });
    expect(res.status).toBe(200);
    expect(res.body.perfil).toMatchObject({ nombre: 'Nuevo Nombre', telefono: '3123456789', rol: 'resp_mantenimiento', correo: 'rm@x.test' });
    expect(db.prepare('SELECT rol FROM usuarios WHERE id=?').get(ag.usuario.id).rol).toBe('resp_mantenimiento');
  });

  it('nombre vacío → 400 y sin sesión → 401', async () => {
    const { app, db } = makeTestApp();
    const ag = await agenteComo(app, db, 'educador');
    expect((await ag.patch('/api/perfil').send({ nombre: '   ' })).status).toBe(400);
    expect((await request(app).get('/api/perfil')).status).toBe(401);
  });
});
