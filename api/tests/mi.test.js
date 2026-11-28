import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { makeTestApp, agenteComo } from './helpers.js';

/** Dos educadores, dos grupos y dos estudiantes con sus claves temporales cambiadas a una conocida. */
async function contexto() {
  const ctx = makeTestApp();
  const adm = await agenteComo(ctx.app, ctx.db, 'administrativo');
  const profs = [];
  for (const n of [1, 2]) {
    const r = (await adm.post('/api/educadores').send({ nombre: `Prof ${n}`, correo: `prof${n}@x.test`, especialidad: 'Arte' })).body;
    profs.push({ ...r.educador, clave: r.claveTemporal });
  }
  const programa = (await adm.post('/api/programas').send({ nombre: 'Teatro' })).body.programa;
  const grupos = [];
  for (const [i, p] of profs.entries()) {
    grupos.push((await adm.post('/api/grupos').send({ programaId: programa.id, nombre: `G${i + 1}`, educadorId: p.id, cupo: 10, horario: 'Lun 3 pm', salon: `Salón ${i + 1}`, periodo: '2026-2' })).body.grupo);
  }
  const ests = [];
  for (const n of [1, 2]) {
    const r = (await adm.post('/api/estudiantes').send({ nombre: `Est ${n}`, correo: `est${n}@x.test`, documento: `99${n}`, fechaNacimiento: '2010-01-01', genero: 'Otro', barrio: 'Cuba' })).body;
    ests.push({ ...r.estudiante, clave: r.claveTemporal });
    await adm.post('/api/matriculas').send({ estudianteId: r.estudiante.id, grupoId: grupos[n - 1].id });
  }
  // Las claves temporales obligan a cambiarla: se actualizan en la base para poder iniciar sesión como ellos.
  const sesion = async (u) => {
    ctx.db.prepare('UPDATE usuarios SET debe_cambiar_clave = 0 WHERE id = ?').run(u.id);
    const login = await request(ctx.app).post('/api/auth/login').send({ correo: u.correo, clave: u.clave });
    const h = { Authorization: `Bearer ${login.body.token}` };
    return {
      get: (url) => request(ctx.app).get(url).set(h),
      patch: (url) => request(ctx.app).patch(url).set(h),
    };
  };
  return { ...ctx, adm, profs, grupos, ests, sesion };
}

describe('GET /api/mi/academico (estudiante)', () => {
  it('cada estudiante ve solo su matrícula con grupo, educador, horario y salón', async () => {
    const c = await contexto();
    const a = await c.sesion(c.ests[0]);
    const res = await a.get('/api/mi/academico');
    expect(res.status).toBe(200);
    expect(res.body.matriculas).toHaveLength(1);
    expect(res.body.matriculas[0]).toMatchObject({ programa: 'Teatro', grupo: 'G1', educador: 'Prof 1', horario: 'Lun 3 pm', salon: 'Salón 1', estado: 'Activa' });
    const b = await c.sesion(c.ests[1]);
    expect((await b.get('/api/mi/academico')).body.matriculas[0].grupo).toBe('G2');
  });

  it('incluye el progreso cualitativo y oculta matrículas retiradas', async () => {
    const c = await contexto();
    const mat = c.db.prepare('SELECT id FROM matriculas WHERE estudiante_id = ?').get(c.ests[0].id).id;
    c.db.prepare("INSERT INTO indicadores (id,nombre) VALUES (1,'Compromiso')").run();
    c.db.prepare("INSERT INTO evaluaciones (matricula_id,indicador_id,valoracion,comentario,educador_id) VALUES (?,1,'Logrado','Muy bien',?)").run(mat, c.profs[0].id);
    const a = await c.sesion(c.ests[0]);
    const evs = (await a.get('/api/mi/academico')).body.matriculas[0].evaluaciones;
    expect(evs[0]).toMatchObject({ indicador: 'Compromiso', valoracion: 'Logrado', comentario: 'Muy bien' });
    c.db.prepare("UPDATE matriculas SET estado='Retirada' WHERE id=?").run(mat);
    expect((await a.get('/api/mi/academico')).body.matriculas).toHaveLength(0);
  });

  it('otros roles reciben 403', async () => {
    const c = await contexto();
    expect((await (await agenteComo(c.app, c.db, 'educador')).get('/api/mi/academico')).status).toBe(403);
    expect((await request(c.app).get('/api/mi/academico')).status).toBe(401);
  });
});

describe('GET /api/mi/perfil (estudiante)', () => {
  it('devuelve los datos completos del propio estudiante para precargar el formulario', async () => {
    const c = await contexto();
    const a = await c.sesion(c.ests[0]);
    const res = await a.get('/api/mi/perfil');
    expect(res.status).toBe(200);
    expect(res.body.estudiante).toMatchObject({ id: c.ests[0].id, documento: '991', barrio: 'Cuba' });
  });

  it('guardar un cambio parcial conserva el resto de campos (no los borra)', async () => {
    const c = await contexto();
    const a = await c.sesion(c.ests[0]);
    await a.patch('/api/mi/perfil').send({ telefono: '3101112222' });
    const despues = (await a.get('/api/mi/perfil')).body.estudiante;
    expect(despues).toMatchObject({ telefono: '3101112222', barrio: 'Cuba' });
  });

  it('otros roles reciben 403', async () => {
    const c = await contexto();
    expect((await (await c.sesion(c.profs[0])).get('/api/mi/perfil')).status).toBe(403);
  });
});

describe('PATCH /api/mi/perfil (estudiante)', () => {
  it('actualiza contacto, pero ignora documento y rol', async () => {
    const c = await contexto();
    const a = await c.sesion(c.ests[0]);
    const res = await a.patch('/api/mi/perfil').send({ telefono: '3109998888', barrio: 'Centro', documento: '000', rol: 'admin' });
    expect(res.status).toBe(200);
    expect(res.body.estudiante).toMatchObject({ telefono: '3109998888', barrio: 'Centro', documento: '991' });
    expect(c.db.prepare('SELECT rol FROM usuarios WHERE id=?').get(c.ests[0].id).rol).toBe('estudiante');
  });
});

describe('Grupos del educador', () => {
  it('GET /api/mi/grupos devuelve solo los grupos asignados', async () => {
    const c = await contexto();
    const p1 = await c.sesion(c.profs[0]);
    const res = await p1.get('/api/mi/grupos');
    expect(res.status).toBe(200);
    expect(res.body.grupos.map((g) => g.nombre)).toEqual(['G1']);
  });

  it('GET /api/grupos/:id/estudiantes: dueño y administrativo sí; otro educador y estudiante no', async () => {
    const c = await contexto();
    const p1 = await c.sesion(c.profs[0]);
    const propio = await p1.get(`/api/grupos/${c.grupos[0].id}/estudiantes`);
    expect(propio.status).toBe(200);
    expect(propio.body.estudiantes.map((e) => e.nombre)).toEqual(['Est 1']);
    expect((await p1.get(`/api/grupos/${c.grupos[1].id}/estudiantes`)).status).toBe(403);
    expect((await c.adm.get(`/api/grupos/${c.grupos[1].id}/estudiantes`)).status).toBe(200);
    const est = await c.sesion(c.ests[0]);
    expect((await est.get(`/api/grupos/${c.grupos[0].id}/estudiantes`)).status).toBe(403);
    expect((await p1.get('/api/grupos/9999/estudiantes')).status).toBe(404);
  });

  it('un estudiante no puede usar /api/mi/grupos', async () => {
    const c = await contexto();
    const est = await c.sesion(c.ests[0]);
    expect((await est.get('/api/mi/grupos')).status).toBe(403);
  });
});
