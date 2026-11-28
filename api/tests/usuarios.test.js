import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { makeTestApp, agenteComo, crearUsuario } from './helpers.js';
import { validarPolitica } from '../src/services/passwords.js';

describe('/api/usuarios (solo admin)', () => {
  it('un rol distinto de admin recibe 403', async () => {
    const { app, db } = makeTestApp();
    const ag = await agenteComo(app, db, 'administrativo');
    expect((await ag.get('/api/usuarios')).status).toBe(403);
    expect((await ag.post('/api/usuarios').send({ nombre: 'x', correo: 'x@x.test', rol: 'educador' })).status).toBe(403);
  });

  it('sin sesión recibe 401', async () => {
    const { app } = makeTestApp();
    expect((await request(app).get('/api/usuarios')).status).toBe(401);
  });

  it('admin crea usuario y recibe una clave temporal válida, que obliga a cambiarla', async () => {
    const { app, db } = makeTestApp();
    const admin = await agenteComo(app, db, 'admin');
    const res = await admin.post('/api/usuarios').send({ nombre: 'Laura Gómez', correo: 'laura@lucytejada.test', rol: 'resp_escenarios' });
    expect(res.status).toBe(201);
    expect(validarPolitica(res.body.claveTemporal)).toBeNull();
    expect(res.body.usuario).toMatchObject({ nombre: 'Laura Gómez', rol: 'resp_escenarios', debeCambiarClave: true });
    expect(res.body.usuario.clave_hash).toBeUndefined();
    const login = await request(app).post('/api/auth/login').send({ correo: 'laura@lucytejada.test', clave: res.body.claveTemporal });
    expect(login.status).toBe(200);
    expect(login.body.usuario.debeCambiarClave).toBe(true);
    expect(db.prepare("SELECT COUNT(*) n FROM auditoria WHERE accion='usuario_creado'").get().n).toBe(1);
  });

  it('correo repetido → 409 y rol inválido → 400', async () => {
    const { app, db } = makeTestApp();
    const admin = await agenteComo(app, db, 'admin');
    const base = { nombre: 'A', correo: 'a@x.test', rol: 'resp_escenarios' };
    expect((await admin.post('/api/usuarios').send(base)).status).toBe(201);
    expect((await admin.post('/api/usuarios').send(base)).status).toBe(409);
    expect((await admin.post('/api/usuarios').send({ ...base, correo: 'b@x.test', rol: 'superheroe' })).status).toBe(400);
  });

  it('listar no expone hashes y permite filtrar por rol', async () => {
    const { app, db } = makeTestApp();
    const admin = await agenteComo(app, db, 'admin');
    crearUsuario(db, { rol: 'educador' });
    const res = await admin.get('/api/usuarios?rol=educador');
    expect(res.status).toBe(200);
    expect(res.body.usuarios.length).toBe(1);
    expect(res.body.usuarios[0].clave_hash).toBeUndefined();
  });

  it('desactivar un usuario impide su inicio de sesión', async () => {
    const { app, db } = makeTestApp();
    const admin = await agenteComo(app, db, 'admin');
    const u = crearUsuario(db, { rol: 'educador' });
    const res = await admin.patch(`/api/usuarios/${u.id}`).send({ activo: false });
    expect(res.status).toBe(200);
    const login = await request(app).post('/api/auth/login').send({ correo: u.correo, clave: u.clave });
    expect(login.status).toBe(401);
  });

  it('PATCH de un usuario inexistente → 404', async () => {
    const { app, db } = makeTestApp();
    const admin = await agenteComo(app, db, 'admin');
    expect((await admin.patch('/api/usuarios/9999').send({ activo: false })).status).toBe(404);
  });
});

describe('integridad de roles de usuario (revisión final)', () => {
  it('crear estudiantes o educadores desde /api/usuarios → 400 (deben registrarse en su sección con su perfil)', async () => {
    const { app, db } = makeTestApp();
    const admin = await agenteComo(app, db, 'admin');
    for (const rol of ['estudiante', 'educador']) {
      const r = await admin.post('/api/usuarios').send({ nombre: 'X', correo: `${rol}@x.test`, rol });
      expect(r.status, rol).toBe(400);
    }
    expect(db.prepare("SELECT COUNT(*) n FROM usuarios WHERE correo LIKE '%@x.test'").get().n).toBe(0);
  });

  it('el rol de un estudiante o educador no se puede cambiar, ni asignar esos roles a otra cuenta', async () => {
    const { app, db } = makeTestApp();
    const admin = await agenteComo(app, db, 'admin');
    const prof = crearUsuario(db, { rol: 'educador' });
    const otro = crearUsuario(db, { rol: 'resp_escenarios' });
    expect((await admin.patch(`/api/usuarios/${prof.id}`).send({ rol: 'resp_escenarios' })).status).toBe(409);
    expect((await admin.patch(`/api/usuarios/${otro.id}`).send({ rol: 'estudiante' })).status).toBe(409);
    expect(db.prepare('SELECT rol FROM usuarios WHERE id=?').get(prof.id).rol).toBe('educador');
  });

  it('un admin no puede cambiar su propio rol ni quitar al último administrador activo', async () => {
    const { app, db } = makeTestApp();
    const admin = await agenteComo(app, db, 'admin');
    const r = await admin.patch(`/api/usuarios/${admin.usuario.id}`).send({ rol: 'resp_escenarios' });
    expect(r.status).toBe(409);
    expect(db.prepare('SELECT rol FROM usuarios WHERE id=?').get(admin.usuario.id).rol).toBe('admin');
    // otro admin sí puede ser degradado mientras quede este
    const otroAdmin = crearUsuario(db, { rol: 'admin' });
    expect((await admin.patch(`/api/usuarios/${otroAdmin.id}`).send({ rol: 'resp_escenarios' })).status).toBe(200);
  });
});

describe('POST /api/auth/registro (público)', () => {
  it('crea siempre un solicitante de escenario, ignorando el rol enviado', async () => {
    const { app, db } = makeTestApp();
    const res = await request(app)
      .post('/api/auth/registro')
      .send({ nombre: 'Marta Ríos', correo: 'marta@x.test', clave: 'Abcdef1!', rol: 'admin' });
    expect(res.status).toBe(201);
    expect(res.body.usuario.rol).toBe('solicitante_escenario');
    expect(db.prepare("SELECT rol FROM usuarios WHERE correo='marta@x.test'").get().rol).toBe('solicitante_escenario');
    const login = await request(app).post('/api/auth/login').send({ correo: 'marta@x.test', clave: 'Abcdef1!' });
    expect(login.status).toBe(200);
  });

  it('clave débil → 400 y correo repetido → 409', async () => {
    const { app } = makeTestApp();
    const cuerpo = { nombre: 'M', correo: 'm@x.test', clave: 'Abcdef1!' };
    expect((await request(app).post('/api/auth/registro').send({ ...cuerpo, clave: 'abc' })).status).toBe(400);
    expect((await request(app).post('/api/auth/registro').send(cuerpo)).status).toBe(201);
    expect((await request(app).post('/api/auth/registro').send(cuerpo)).status).toBe(409);
  });
});
