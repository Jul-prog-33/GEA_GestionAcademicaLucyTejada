import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { makeTestApp, agenteComo } from './helpers.js';
import { validarPolitica } from '../src/services/passwords.js';

const base = (n = 1, extra = {}) => ({
  nombre: `Estudiante ${n}`,
  correo: `est${n}@x.test`,
  documento: `1000${n}`,
  fechaNacimiento: '2010-05-17',
  genero: 'Femenino',
  telefono: '3001234567',
  direccion: 'Calle 1 # 2-3',
  barrio: 'Cuba',
  ciudadOrigen: 'Pereira',
  ...extra,
});

describe('POST /api/estudiantes', () => {
  it('administrativo registra un estudiante y recibe clave temporal', async () => {
    const { app, db } = makeTestApp();
    const ag = await agenteComo(app, db, 'administrativo');
    const res = await ag.post('/api/estudiantes').send(base(1));
    expect(res.status).toBe(201);
    expect(validarPolitica(res.body.claveTemporal)).toBeNull();
    expect(res.body.estudiante).toMatchObject({ nombre: 'Estudiante 1', documento: '10001', barrio: 'Cuba', ciudadOrigen: 'Pereira' });
    const u = db.prepare("SELECT rol, debe_cambiar_clave d FROM usuarios WHERE correo='est1@x.test'").get();
    expect(u).toEqual({ rol: 'estudiante', d: 1 });
    const login = await request(app).post('/api/auth/login').send({ correo: 'est1@x.test', clave: res.body.claveTemporal });
    expect(login.status).toBe(200);
  });

  it('documento repetido → 409 sin dejar un usuario huérfano', async () => {
    const { app, db } = makeTestApp();
    const ag = await agenteComo(app, db, 'administrativo');
    expect((await ag.post('/api/estudiantes').send(base(1))).status).toBe(201);
    const antes = db.prepare('SELECT COUNT(*) n FROM usuarios').get().n;
    const res = await ag.post('/api/estudiantes').send(base(2, { documento: '10001' }));
    expect(res.status).toBe(409);
    expect(db.prepare('SELECT COUNT(*) n FROM usuarios').get().n).toBe(antes);
  });

  it('correo repetido → 409', async () => {
    const { app, db } = makeTestApp();
    const ag = await agenteComo(app, db, 'administrativo');
    await ag.post('/api/estudiantes').send(base(1));
    expect((await ag.post('/api/estudiantes').send(base(2, { correo: 'est1@x.test' }))).status).toBe(409);
  });

  it('campos obligatorios faltantes o fecha imposible → 400', async () => {
    const { app, db } = makeTestApp();
    const ag = await agenteComo(app, db, 'administrativo');
    const { documento, ...sinDocumento } = base(1);
    expect((await ag.post('/api/estudiantes').send(sinDocumento)).status).toBe(400);
    expect((await ag.post('/api/estudiantes').send(base(2, { fechaNacimiento: '2010-02-30' }))).status).toBe(400);
    expect((await ag.post('/api/estudiantes').send(base(3, { correo: 'no-es-correo' }))).status).toBe(400);
  });

  it('estudiante, educador y sin sesión no pueden registrar', async () => {
    const { app, db } = makeTestApp();
    expect((await (await agenteComo(app, db, 'estudiante')).post('/api/estudiantes').send(base(1))).status).toBe(403);
    expect((await (await agenteComo(app, db, 'educador')).post('/api/estudiantes').send(base(1))).status).toBe(403);
    expect((await request(app).post('/api/estudiantes').send(base(1))).status).toBe(401);
  });

  it('admin también puede registrar', async () => {
    const { app, db } = makeTestApp();
    const ag = await agenteComo(app, db, 'admin');
    expect((await ag.post('/api/estudiantes').send(base(1))).status).toBe(201);
  });
});

describe('GET /api/estudiantes con filtros', () => {
  async function escenario() {
    const ctx = makeTestApp();
    const ag = await agenteComo(ctx.app, ctx.db, 'administrativo');
    await ag.post('/api/estudiantes').send(base(1, { nombre: 'Ana Pérez', genero: 'Femenino', barrio: 'Cuba' }));
    await ag.post('/api/estudiantes').send(base(2, { nombre: 'Luis Gómez', genero: 'Masculino', barrio: 'Dosquebradas', ciudadOrigen: 'Dosquebradas' }));
    await ag.post('/api/estudiantes').send(base(3, { nombre: 'Marta Ruiz', genero: 'Femenino', barrio: 'Cuba' }));
    // programa, educador, grupo y una matrícula para probar los filtros por grupo
    ctx.db.prepare("INSERT INTO programas (id,nombre) VALUES (1,'Danza')").run();
    ctx.db.prepare("INSERT INTO usuarios (id,nombre,correo,clave_hash,rol) VALUES (900,'Prof','prof@x.test','h','educador')").run();
    ctx.db.prepare('INSERT INTO educadores (usuario_id) VALUES (900)').run();
    ctx.db.prepare("INSERT INTO grupos (id,programa_id,nombre,educador_id,cupo) VALUES (1,1,'Danza A',900,10)").run();
    const idLuis = ctx.db.prepare("SELECT usuario_id i FROM estudiantes WHERE documento='10002'").get().i;
    ctx.db.prepare('INSERT INTO matriculas (estudiante_id,grupo_id) VALUES (?,1)').run(idLuis);
    return { ...ctx, ag };
  }

  it('sin filtros lista a todos', async () => {
    const { ag } = await escenario();
    const res = await ag.get('/api/estudiantes');
    expect(res.body.estudiantes.length).toBe(3);
  });

  it('filtra por género, barrio y texto', async () => {
    const { ag } = await escenario();
    expect((await ag.get('/api/estudiantes?genero=Masculino')).body.estudiantes.map((e) => e.nombre)).toEqual(['Luis Gómez']);
    expect((await ag.get('/api/estudiantes?barrio=Cuba')).body.estudiantes.length).toBe(2);
    expect((await ag.get('/api/estudiantes?ciudad=Dosquebradas')).body.estudiantes.length).toBe(1);
    expect((await ag.get('/api/estudiantes?q=marta')).body.estudiantes.length).toBe(1);
    expect((await ag.get('/api/estudiantes?q=10002')).body.estudiantes.length).toBe(1);
  });

  it('filtra por programa y por grupo', async () => {
    const { ag } = await escenario();
    expect((await ag.get('/api/estudiantes?programaId=1')).body.estudiantes.map((e) => e.nombre)).toEqual(['Luis Gómez']);
    expect((await ag.get('/api/estudiantes?grupoId=1')).body.estudiantes.length).toBe(1);
    expect((await ag.get('/api/estudiantes?grupoId=99')).body.estudiantes.length).toBe(0);
  });

  it('un id de filtro no numérico → 400 y no 500', async () => {
    const { ag } = await escenario();
    expect((await ag.get('/api/estudiantes?grupoId=abc')).status).toBe(400);
  });

  it('un estudiante no puede listar a los demás', async () => {
    const { app, db } = await escenario();
    expect((await (await agenteComo(app, db, 'estudiante')).get('/api/estudiantes')).status).toBe(403);
  });
});

describe('GET/PATCH /api/estudiantes/:id', () => {
  it('lee y edita datos; documento duplicado en edición → 409; inexistente → 404', async () => {
    const { app, db } = makeTestApp();
    const ag = await agenteComo(app, db, 'administrativo');
    const a = (await ag.post('/api/estudiantes').send(base(1))).body.estudiante;
    await ag.post('/api/estudiantes').send(base(2));
    expect((await ag.get(`/api/estudiantes/${a.id}`)).body.estudiante.nombre).toBe('Estudiante 1');
    const edit = await ag.patch(`/api/estudiantes/${a.id}`).send({ barrio: 'Villavicencio' });
    expect(edit.status).toBe(200);
    expect(edit.body.estudiante.barrio).toBe('Villavicencio');
    expect((await ag.patch(`/api/estudiantes/${a.id}`).send({ documento: '10002' })).status).toBe(409);
    expect((await ag.get('/api/estudiantes/9999')).status).toBe(404);
  });
});

describe('/api/educadores', () => {
  it('administrativo registra un educador con clave temporal y se lista', async () => {
    const { app, db } = makeTestApp();
    const ag = await agenteComo(app, db, 'administrativo');
    const res = await ag.post('/api/educadores').send({ nombre: 'Prof. Ríos', correo: 'rios@x.test', especialidad: 'Danza', telefono: '3010000000' });
    expect(res.status).toBe(201);
    expect(validarPolitica(res.body.claveTemporal)).toBeNull();
    expect(db.prepare("SELECT rol FROM usuarios WHERE correo='rios@x.test'").get().rol).toBe('educador');
    const lista = await ag.get('/api/educadores');
    expect(lista.body.educadores.map((e) => e.nombre)).toEqual(['Prof. Ríos']);
  });

  it('educador no puede registrar educadores', async () => {
    const { app, db } = makeTestApp();
    const ag = await agenteComo(app, db, 'educador');
    expect((await ag.post('/api/educadores').send({ nombre: 'x', correo: 'x@x.test' })).status).toBe(403);
  });
});
