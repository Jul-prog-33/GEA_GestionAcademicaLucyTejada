import { describe, it, expect } from 'vitest';
import { contextoAcademico } from './contextoAcademico.js';

const matriculaDe = (c, i) => c.db.prepare('SELECT id FROM matriculas WHERE estudiante_id=?').get(c.ests[i].id).id;

describe('indicadores y evaluaciones cualitativas', () => {
  it('GET /api/indicadores lista los indicadores definidos por el centro', async () => {
    const c = await contextoAcademico();
    const res = await c.adm.get('/api/indicadores');
    expect(res.body.indicadores.map((i) => i.nombre)).toContain('Compromiso');
  });

  it('el educador dueño evalúa y la evaluación aparece en el listado', async () => {
    const c = await contextoAcademico();
    const p1 = await c.sesion(c.profs[0]);
    const m = matriculaDe(c, 0);
    const res = await p1.post(`/api/matriculas/${m}/evaluaciones`).send({ indicadorId: 1, valoracion: 'Logrado', comentario: 'Excelente avance' });
    expect(res.status).toBe(201);
    expect(res.body.evaluacion).toMatchObject({ indicador: 'Compromiso', valoracion: 'Logrado', comentario: 'Excelente avance' });
    const lista = await p1.get(`/api/matriculas/${m}/evaluaciones`);
    expect(lista.body.evaluaciones).toHaveLength(1);
  });

  it('una valoración fuera de la escala o un indicador inexistente → 400', async () => {
    const c = await contextoAcademico();
    const p1 = await c.sesion(c.profs[0]);
    const url = `/api/matriculas/${matriculaDe(c, 0)}/evaluaciones`;
    expect((await p1.post(url).send({ indicadorId: 1, valoracion: 'Excelente' })).status).toBe(400);
    expect((await p1.post(url).send({ indicadorId: 999, valoracion: 'Logrado' })).status).toBe(400);
    expect((await p1.post(url).send({ valoracion: 'Logrado' })).status).toBe(400);
  });

  it('evaluar una matrícula de un grupo ajeno → 403; inexistente → 404', async () => {
    const c = await contextoAcademico();
    const p1 = await c.sesion(c.profs[0]);
    expect((await p1.post(`/api/matriculas/${matriculaDe(c, 1)}/evaluaciones`).send({ indicadorId: 1, valoracion: 'Logrado' })).status).toBe(403);
    expect((await p1.post('/api/matriculas/9999/evaluaciones').send({ indicadorId: 1, valoracion: 'Logrado' })).status).toBe(404);
  });

  it('una matrícula retirada no se evalúa → 409', async () => {
    const c = await contextoAcademico();
    const m = matriculaDe(c, 0);
    c.db.prepare("UPDATE matriculas SET estado='Retirada' WHERE id=?").run(m);
    const p1 = await c.sesion(c.profs[0]);
    expect((await p1.post(`/api/matriculas/${m}/evaluaciones`).send({ indicadorId: 1, valoracion: 'Logrado' })).status).toBe(409);
  });

  it('el estudiante dueño lee sus evaluaciones; otro estudiante o un educador ajeno no', async () => {
    const c = await contextoAcademico();
    const m = matriculaDe(c, 0);
    const p1 = await c.sesion(c.profs[0]);
    await p1.post(`/api/matriculas/${m}/evaluaciones`).send({ indicadorId: 2, valoracion: 'En proceso' });
    expect((await (await c.sesion(c.ests[0])).get(`/api/matriculas/${m}/evaluaciones`)).body.evaluaciones).toHaveLength(1);
    expect((await (await c.sesion(c.ests[1])).get(`/api/matriculas/${m}/evaluaciones`)).status).toBe(403);
    expect((await (await c.sesion(c.profs[1])).get(`/api/matriculas/${m}/evaluaciones`)).status).toBe(403);
    expect((await c.adm.get(`/api/matriculas/${m}/evaluaciones`)).status).toBe(200);
  });

  it('un estudiante no puede crear evaluaciones', async () => {
    const c = await contextoAcademico();
    const est = await c.sesion(c.ests[0]);
    expect((await est.post(`/api/matriculas/${matriculaDe(c, 0)}/evaluaciones`).send({ indicadorId: 1, valoracion: 'Destacado' })).status).toBe(403);
  });
});
