import { describe, it, expect } from 'vitest';
import { contextoAcademico } from './contextoAcademico.js';
import { ahoraLocal } from '../src/validators.js';

const hoy = () => ahoraLocal().slice(0, 10);
const cuenta = (db, grupoId) => db.prepare('SELECT COUNT(*) n FROM asistencias WHERE grupo_id=?').get(grupoId).n;

describe('PUT /api/grupos/:id/asistencia', () => {
  it('el educador dueño registra y vuelve a registrar el mismo día sin duplicar filas', async () => {
    const c = await contextoAcademico();
    const p1 = await c.sesion(c.profs[0]);
    const url = `/api/grupos/${c.grupos[0].id}/asistencia`;
    const r1 = await p1.put(url).send({ fecha: hoy(), registros: [{ estudianteId: c.ests[0].id, estado: 'ausente' }] });
    expect(r1.status).toBe(200);
    const r2 = await p1.put(url).send({ fecha: hoy(), registros: [{ estudianteId: c.ests[0].id, estado: 'presente' }] });
    expect(r2.status).toBe(200);
    expect(cuenta(c.db, c.grupos[0].id)).toBe(1);
    expect(c.db.prepare('SELECT estado FROM asistencias WHERE grupo_id=?').get(c.grupos[0].id).estado).toBe('presente');
  });

  it('un grupo ajeno → 403 y no se escribe nada', async () => {
    const c = await contextoAcademico();
    const p1 = await c.sesion(c.profs[0]);
    const res = await p1.put(`/api/grupos/${c.grupos[1].id}/asistencia`).send({ fecha: hoy(), registros: [{ estudianteId: c.ests[1].id, estado: 'presente' }] });
    expect(res.status).toBe(403);
    expect(cuenta(c.db, c.grupos[1].id)).toBe(0);
  });

  it('un estudiante no matriculado en el grupo → 400 y no se guarda ningún registro del lote', async () => {
    const c = await contextoAcademico();
    const p1 = await c.sesion(c.profs[0]);
    const res = await p1.put(`/api/grupos/${c.grupos[0].id}/asistencia`).send({
      fecha: hoy(),
      registros: [{ estudianteId: c.ests[0].id, estado: 'presente' }, { estudianteId: c.ests[1].id, estado: 'presente' }],
    });
    expect(res.status).toBe(400);
    expect(cuenta(c.db, c.grupos[0].id)).toBe(0);
  });

  it('fecha imposible, futura, estado inválido o lote vacío → 400', async () => {
    const c = await contextoAcademico();
    const p1 = await c.sesion(c.profs[0]);
    const url = `/api/grupos/${c.grupos[0].id}/asistencia`;
    const reg = [{ estudianteId: c.ests[0].id, estado: 'presente' }];
    expect((await p1.put(url).send({ fecha: '2026-13-45', registros: reg })).status).toBe(400);
    expect((await p1.put(url).send({ fecha: '2999-01-01', registros: reg })).status).toBe(400);
    expect((await p1.put(url).send({ fecha: hoy(), registros: [{ estudianteId: c.ests[0].id, estado: 'tal vez' }] })).status).toBe(400);
    expect((await p1.put(url).send({ fecha: hoy(), registros: [] })).status).toBe(400);
  });

  it('estudiante y administrativo no pueden registrar asistencia', async () => {
    const c = await contextoAcademico();
    const est = await c.sesion(c.ests[0]);
    const cuerpo = { fecha: hoy(), registros: [{ estudianteId: c.ests[0].id, estado: 'presente' }] };
    expect((await est.put(`/api/grupos/${c.grupos[0].id}/asistencia`).send(cuerpo)).status).toBe(403);
    expect((await c.adm.put(`/api/grupos/${c.grupos[0].id}/asistencia`).send(cuerpo)).status).toBe(403);
  });
});

describe('GET /api/grupos/:id/asistencia', () => {
  it('dueño y administrativo leen con filtro de fechas; otro educador no', async () => {
    const c = await contextoAcademico();
    const p1 = await c.sesion(c.profs[0]);
    const url = `/api/grupos/${c.grupos[0].id}/asistencia`;
    await p1.put(url).send({ fecha: '2026-10-01', registros: [{ estudianteId: c.ests[0].id, estado: 'presente' }] });
    await p1.put(url).send({ fecha: '2026-10-08', registros: [{ estudianteId: c.ests[0].id, estado: 'ausente' }] });
    const todo = await p1.get(url);
    expect(todo.body.registros.map((r) => r.fecha)).toEqual(['2026-10-01', '2026-10-08']);
    expect(todo.body.registros[0]).toMatchObject({ estudianteNombre: 'Est 1', estado: 'presente' });
    expect((await p1.get(`${url}?desde=2026-10-05`)).body.registros).toHaveLength(1);
    expect((await p1.get(`${url}?desde=basura`)).status).toBe(400);
    expect((await c.adm.get(url)).status).toBe(200);
    const p2 = await c.sesion(c.profs[1]);
    expect((await p2.get(url)).status).toBe(403);
  });
});
