import { describe, it, expect } from 'vitest';
import { makeTestApp, agenteComo } from './helpers.js';

async function contexto(cupo = 1) {
  const ctx = makeTestApp();
  const adm = await agenteComo(ctx.app, ctx.db, 'administrativo');
  const prof = (await adm.post('/api/educadores').send({ nombre: 'Prof', correo: 'p@x.test' })).body.educador;
  const programa = (await adm.post('/api/programas').send({ nombre: 'Danza' })).body.programa;
  const grupo = (await adm.post('/api/grupos').send({ programaId: programa.id, nombre: 'A', educadorId: prof.id, cupo })).body.grupo;
  const estudiantes = [];
  for (const n of [1, 2, 3]) {
    estudiantes.push(
      (await adm.post('/api/estudiantes').send({ nombre: `Est ${n}`, correo: `m${n}@x.test`, documento: `55${n}`, fechaNacimiento: '2011-03-03', genero: 'Otro' })).body.estudiante,
    );
  }
  return { ...ctx, adm, grupo, estudiantes };
}
const filas = (db, grupoId) => db.prepare("SELECT COUNT(*) n FROM matriculas WHERE grupo_id=? AND estado='Activa'").get(grupoId).n;

describe('POST /api/matriculas', () => {
  it('matricula con cupo disponible', async () => {
    const c = await contexto(2);
    const res = await c.adm.post('/api/matriculas').send({ estudianteId: c.estudiantes[0].id, grupoId: c.grupo.id });
    expect(res.status).toBe(201);
    expect(res.body.matricula).toMatchObject({ estudianteId: c.estudiantes[0].id, grupoId: c.grupo.id, estado: 'Activa' });
    expect(filas(c.db, c.grupo.id)).toBe(1);
  });

  it('cupo lleno → 409 CUPO_LLENO y el conteo no cambia', async () => {
    const c = await contexto(1);
    await c.adm.post('/api/matriculas').send({ estudianteId: c.estudiantes[0].id, grupoId: c.grupo.id });
    const res = await c.adm.post('/api/matriculas').send({ estudianteId: c.estudiantes[1].id, grupoId: c.grupo.id });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CUPO_LLENO');
    expect(filas(c.db, c.grupo.id)).toBe(1);
  });

  it('la misma matrícula dos veces → 409 MATRICULA_DUPLICADA con una sola fila', async () => {
    const c = await contexto(5);
    const cuerpo = { estudianteId: c.estudiantes[0].id, grupoId: c.grupo.id };
    expect((await c.adm.post('/api/matriculas').send(cuerpo)).status).toBe(201);
    const res = await c.adm.post('/api/matriculas').send(cuerpo);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('MATRICULA_DUPLICADA');
    expect(c.db.prepare('SELECT COUNT(*) n FROM matriculas').get().n).toBe(1);
  });

  it('solicitudes simultáneas con un solo cupo: exactamente una se acepta', async () => {
    const c = await contexto(1);
    const resultados = await Promise.all(
      c.estudiantes.map((e) => c.adm.post('/api/matriculas').send({ estudianteId: e.id, grupoId: c.grupo.id })),
    );
    expect(resultados.filter((r) => r.status === 201).length).toBe(1);
    expect(resultados.filter((r) => r.status === 409).length).toBe(2);
    expect(filas(c.db, c.grupo.id)).toBe(1);
  });

  it('estudiante o grupo inexistente → 404; ids inválidos → 400', async () => {
    const c = await contexto(2);
    expect((await c.adm.post('/api/matriculas').send({ estudianteId: 9999, grupoId: c.grupo.id })).status).toBe(404);
    expect((await c.adm.post('/api/matriculas').send({ estudianteId: c.estudiantes[0].id, grupoId: 9999 })).status).toBe(404);
    expect((await c.adm.post('/api/matriculas').send({ estudianteId: 'x', grupoId: c.grupo.id })).status).toBe(400);
    expect((await c.adm.post('/api/matriculas').send({})).status).toBe(400);
  });

  it('un grupo inactivo no admite matrículas', async () => {
    const c = await contexto(2);
    await c.adm.patch(`/api/grupos/${c.grupo.id}`).send({ activo: false });
    const res = await c.adm.post('/api/matriculas').send({ estudianteId: c.estudiantes[0].id, grupoId: c.grupo.id });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('GRUPO_INACTIVO');
  });

  it('estudiante y educador no pueden matricular', async () => {
    const c = await contexto(2);
    const cuerpo = { estudianteId: c.estudiantes[0].id, grupoId: c.grupo.id };
    expect((await (await agenteComo(c.app, c.db, 'estudiante')).post('/api/matriculas').send(cuerpo)).status).toBe(403);
    expect((await (await agenteComo(c.app, c.db, 'educador')).post('/api/matriculas').send(cuerpo)).status).toBe(403);
  });
});

describe('DELETE /api/matriculas/:id y GET', () => {
  it('retirar libera el cupo para otra persona y permite reactivar la misma matrícula', async () => {
    const c = await contexto(1);
    const m = (await c.adm.post('/api/matriculas').send({ estudianteId: c.estudiantes[0].id, grupoId: c.grupo.id })).body.matricula;
    expect((await c.adm.delete(`/api/matriculas/${m.id}`)).status).toBe(200);
    expect(filas(c.db, c.grupo.id)).toBe(0);
    expect((await c.adm.post('/api/matriculas').send({ estudianteId: c.estudiantes[1].id, grupoId: c.grupo.id })).status).toBe(201);
    await c.adm.delete(`/api/matriculas/${(await c.adm.get(`/api/matriculas?grupoId=${c.grupo.id}`)).body.matriculas.find((x) => x.estudianteId === c.estudiantes[1].id).id}`);
    const otra = await c.adm.post('/api/matriculas').send({ estudianteId: c.estudiantes[0].id, grupoId: c.grupo.id });
    expect(otra.status).toBe(201);
    expect(otra.body.matricula.id).toBe(m.id); // misma fila reactivada
    expect(filas(c.db, c.grupo.id)).toBe(1);
  });

  it('retirar dos veces → 409; id inexistente → 404', async () => {
    const c = await contexto(2);
    const m = (await c.adm.post('/api/matriculas').send({ estudianteId: c.estudiantes[0].id, grupoId: c.grupo.id })).body.matricula;
    await c.adm.delete(`/api/matriculas/${m.id}`);
    expect((await c.adm.delete(`/api/matriculas/${m.id}`)).status).toBe(409);
    expect((await c.adm.delete('/api/matriculas/9999')).status).toBe(404);
  });

  it('lista las matrículas de un grupo con nombre del estudiante', async () => {
    const c = await contexto(3);
    await c.adm.post('/api/matriculas').send({ estudianteId: c.estudiantes[0].id, grupoId: c.grupo.id });
    const res = await c.adm.get(`/api/matriculas?grupoId=${c.grupo.id}`);
    expect(res.body.matriculas).toHaveLength(1);
    expect(res.body.matriculas[0]).toMatchObject({ estudianteNombre: 'Est 1', estado: 'Activa' });
    expect((await c.adm.get('/api/matriculas?grupoId=abc')).status).toBe(400);
  });
});
