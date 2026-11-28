import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { makeTestApp, agenteComo } from './helpers.js';

async function contexto() {
  const ctx = makeTestApp();
  const adm = await agenteComo(ctx.app, ctx.db, 'administrativo');
  const prof = (await adm.post('/api/educadores').send({ nombre: 'Prof. Ríos', correo: 'rios@x.test', especialidad: 'Danza' })).body.educador;
  const programa = (await adm.post('/api/programas').send({ nombre: 'Danza', descripcion: 'Danza folclórica' })).body.programa;
  return { ...ctx, adm, prof, programa };
}
const grupo = (c, extra = {}) => ({
  programaId: c.programa.id,
  nombre: 'Danza A',
  educadorId: c.prof.id,
  cupo: 2,
  horario: 'Mar y Jue 4:00-6:00 pm',
  salon: 'Salón 3',
  periodo: '2026-2',
  ...extra,
});

describe('/api/programas', () => {
  it('administrativo crea, lista y desactiva; nombre repetido → 409', async () => {
    const { adm, programa } = await contexto();
    expect(programa.nombre).toBe('Danza');
    expect((await adm.post('/api/programas').send({ nombre: 'Danza' })).status).toBe(409);
    expect((await adm.get('/api/programas')).body.programas.length).toBe(1);
    const r = await adm.patch(`/api/programas/${programa.id}`).send({ activo: false });
    expect(r.status).toBe(200);
    expect(r.body.programa.activo).toBe(false);
    expect((await adm.patch('/api/programas/9999').send({ activo: false })).status).toBe(404);
  });

  it('leer programas es para administrativo, admin y educador; escribir exige administrativo/admin', async () => {
    const { app, db } = await contexto();
    const est = await agenteComo(app, db, 'estudiante');
    const prof = await agenteComo(app, db, 'educador');
    const solicitante = await agenteComo(app, db, 'solicitante_escenario');
    expect((await prof.get('/api/programas')).status).toBe(200);
    expect((await est.get('/api/programas')).status).toBe(403);
    expect((await solicitante.get('/api/programas')).status).toBe(403);
    expect((await est.post('/api/programas').send({ nombre: 'Teatro' })).status).toBe(403);
    expect((await request(app).get('/api/programas')).status).toBe(401);
  });

  it('nombre vacío → 400', async () => {
    const { adm } = await contexto();
    expect((await adm.post('/api/programas').send({ nombre: '  ' })).status).toBe(400);
  });
});

describe('/api/grupos', () => {
  it('crea un grupo y el listado incluye cupoOcupado y nombres', async () => {
    const c = await contexto();
    const res = await c.adm.post('/api/grupos').send(grupo(c));
    expect(res.status).toBe(201);
    const lista = (await c.adm.get('/api/grupos')).body.grupos;
    expect(lista[0]).toMatchObject({ nombre: 'Danza A', cupo: 2, cupoOcupado: 0, educadorNombre: 'Prof. Ríos', programaNombre: 'Danza', salon: 'Salón 3' });
  });

  it('cupo 0 o negativo → 400', async () => {
    const c = await contexto();
    expect((await c.adm.post('/api/grupos').send(grupo(c, { cupo: 0 }))).status).toBe(400);
    expect((await c.adm.post('/api/grupos').send(grupo(c, { cupo: -3 }))).status).toBe(400);
  });

  it('educador o programa inexistentes → 400', async () => {
    const c = await contexto();
    expect((await c.adm.post('/api/grupos').send(grupo(c, { educadorId: 9999 }))).status).toBe(400);
    expect((await c.adm.post('/api/grupos').send(grupo(c, { programaId: 9999 }))).status).toBe(400);
  });

  it('filtra por programa', async () => {
    const c = await contexto();
    const otro = (await c.adm.post('/api/programas').send({ nombre: 'Teatro' })).body.programa;
    await c.adm.post('/api/grupos').send(grupo(c));
    await c.adm.post('/api/grupos').send(grupo(c, { programaId: otro.id, nombre: 'Teatro A' }));
    expect((await c.adm.get(`/api/grupos?programaId=${otro.id}`)).body.grupos.map((g) => g.nombre)).toEqual(['Teatro A']);
  });

  it('PATCH con cupo menor a los matriculados activos → 409; con cupo suficiente → 200', async () => {
    const c = await contexto();
    const g = (await c.adm.post('/api/grupos').send(grupo(c, { cupo: 3 }))).body.grupo;
    for (const n of [1, 2]) {
      const e = (await c.adm.post('/api/estudiantes').send({ nombre: `E${n}`, correo: `e${n}@x.test`, documento: `77${n}`, fechaNacimiento: '2012-01-01', genero: 'Otro' })).body.estudiante;
      c.db.prepare('INSERT INTO matriculas (estudiante_id,grupo_id) VALUES (?,?)').run(e.id, g.id);
    }
    expect((await c.adm.patch(`/api/grupos/${g.id}`).send({ cupo: 1 })).status).toBe(409);
    const ok = await c.adm.patch(`/api/grupos/${g.id}`).send({ cupo: 2, salon: 'Salón 9' });
    expect(ok.status).toBe(200);
    expect(ok.body.grupo).toMatchObject({ cupo: 2, salon: 'Salón 9', cupoOcupado: 2 });
  });

  it('listar grupos no está abierto a estudiantes ni a cuentas externas; el educador sí puede', async () => {
    const c = await contexto();
    expect((await (await agenteComo(c.app, c.db, 'educador')).get('/api/grupos')).status).toBe(200);
    expect((await (await agenteComo(c.app, c.db, 'estudiante')).get('/api/grupos')).status).toBe(403);
    expect((await (await agenteComo(c.app, c.db, 'solicitante_escenario')).get('/api/grupos')).status).toBe(403);
    expect((await (await agenteComo(c.app, c.db, 'solicitante_mantenimiento')).get('/api/grupos')).status).toBe(403);
  });

  it('educador y estudiante no pueden crear grupos', async () => {
    const c = await contexto();
    expect((await (await agenteComo(c.app, c.db, 'educador')).post('/api/grupos').send(grupo(c))).status).toBe(403);
    expect((await (await agenteComo(c.app, c.db, 'estudiante')).post('/api/grupos').send(grupo(c))).status).toBe(403);
  });
});
