import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { openDb } from '../src/db/index.js';
import { createApp } from '../src/app.js';
import { sembrar, CLAVE_DEMO } from '../src/db/seed.js';

async function sembrada(correo = 'administrativo@lucytejada.test') {
  const db = openDb(':memory:');
  sembrar(db);
  const app = createApp(db);
  const login = await request(app).post('/api/auth/login').send({ correo, clave: CLAVE_DEMO });
  const h = { Authorization: `Bearer ${login.body.token}` };
  return { app, db, get: (u) => request(app).get(u).set(h), post: (u) => request(app).post(u).set(h) };
}

describe('GET /api/reportes/estudiantes.csv', () => {
  it('descarga un CSV con encabezados y una fila por estudiante', async () => {
    const c = await sembrada();
    const res = await c.get('/api/reportes/estudiantes.csv').buffer(true).parse((r, cb) => { let d = ''; r.setEncoding('utf8'); r.on('data', (x) => (d += x)); r.on('end', () => cb(null, d)); });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="estudiantes.*\.csv"/);
    const lineas = res.body.slice(1).split('\r\n');
    expect(lineas[0]).toBe('Nombre,Documento,Género,Barrio,Ciudad de origen,Teléfono,Dirección,Programa,Grupo');
    expect(lineas.length - 1).toBeGreaterThanOrEqual(40);
  });

  it('aplica los mismos filtros que la consulta', async () => {
    const c = await sembrada();
    const total = c.db.prepare("SELECT COUNT(*) n FROM estudiantes WHERE genero='Femenino'").get().n;
    const res = await c.get('/api/reportes/estudiantes.csv?genero=Femenino').buffer(true).parse((r, cb) => { let d = ''; r.setEncoding('utf8'); r.on('data', (x) => (d += x)); r.on('end', () => cb(null, d)); });
    expect(res.body.trim().split('\r\n').length - 1).toBe(total);
  });

  it('un nombre malicioso sale neutralizado en el archivo', async () => {
    const c = await sembrada();
    c.db.prepare("UPDATE usuarios SET nombre='=HYPERLINK(\"http://x\")' WHERE correo='estudiante@lucytejada.test'").run();
    const res = await c.get('/api/reportes/estudiantes.csv').buffer(true).parse((r, cb) => { let d = ''; r.setEncoding('utf8'); r.on('data', (x) => (d += x)); r.on('end', () => cb(null, d)); });
    expect(res.body).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(res.body).not.toMatch(/\r\n=HYPERLINK/);
  });

  it('educador y estudiante reciben 403', async () => {
    expect((await (await sembrada('educador@lucytejada.test')).get('/api/reportes/estudiantes.csv')).status).toBe(403);
    expect((await (await sembrada('estudiante@lucytejada.test')).get('/api/reportes/estudiantes.csv')).status).toBe(403);
  });

  it('un filtro con id no numérico → 400', async () => {
    const c = await sembrada();
    expect((await c.get('/api/reportes/estudiantes.csv?grupoId=abc')).status).toBe(400);
  });
});

describe('GET /api/reportes/asistencia.csv', () => {
  it('exige grupoId válido y existente', async () => {
    const c = await sembrada();
    expect((await c.get('/api/reportes/asistencia.csv')).status).toBe(400);
    expect((await c.get('/api/reportes/asistencia.csv?grupoId=zzz')).status).toBe(400);
    expect((await c.get('/api/reportes/asistencia.csv?grupoId=9999')).status).toBe(404);
  });

  it('devuelve las asistencias del grupo', async () => {
    const c = await sembrada();
    const n = c.db.prepare('SELECT COUNT(*) n FROM asistencias WHERE grupo_id=1').get().n;
    const res = await c.get('/api/reportes/asistencia.csv?grupoId=1').buffer(true).parse((r, cb) => { let d = ''; r.setEncoding('utf8'); r.on('data', (x) => (d += x)); r.on('end', () => cb(null, d)); });
    expect(res.status).toBe(200);
    expect(res.body.slice(1).split('\r\n')[0]).toBe('Fecha,Estudiante,Estado');
    expect(res.body.trim().split('\r\n').length - 1).toBe(n);
  });
});

describe('GET /api/dashboard', () => {
  it('los totales coinciden con conteos directos sobre la base', async () => {
    const c = await sembrada();
    const res = await c.get('/api/dashboard');
    expect(res.status).toBe(200);
    const d = res.body;
    const activas = c.db.prepare("SELECT COUNT(*) n FROM matriculas WHERE estado='Activa'").get().n;
    expect(d.matriculasPorPrograma.reduce((s, x) => s + x.total, 0)).toBe(activas);
    expect(d.matriculasPorGrupo.reduce((s, x) => s + x.total, 0)).toBe(activas);
    const estudiantesActivos = c.db.prepare("SELECT COUNT(DISTINCT estudiante_id) n FROM matriculas WHERE estado='Activa'").get().n;
    expect(d.matriculasPorGenero.reduce((s, x) => s + x.total, 0)).toBe(estudiantesActivos);
    expect(d.programas).toMatchObject({ estudiantes: estudiantesActivos, educadores: 6, gruposActivos: 12 });
    expect(d.evaluacionesPorNivel.reduce((s, x) => s + x.total, 0)).toBe(c.db.prepare('SELECT COUNT(*) n FROM evaluaciones').get().n);
  });

  it('el porcentaje de asistencia está entre 0 y 100 y el de un grupo coincide con el cálculo directo', async () => {
    const c = await sembrada();
    const d = (await c.get('/api/dashboard')).body;
    expect(d.asistenciaPromedioPorGrupo.length).toBe(12);
    expect(d.asistenciaPromedioPorGrupo.every((g) => g.porcentaje >= 0 && g.porcentaje <= 100)).toBe(true);
    const g1 = c.db.prepare("SELECT 100.0*SUM(estado='presente')/COUNT(*) p FROM asistencias WHERE grupo_id=1").get().p;
    expect(d.asistenciaPromedioPorGrupo.find((g) => g.grupoId === 1).porcentaje).toBeCloseTo(g1, 0);
    expect(d.asistenciaPorMes.length).toBeGreaterThan(0);
  });

  it('incluye deserción por programa (matrículas retiradas)', async () => {
    const c = await sembrada();
    const d = (await c.get('/api/dashboard')).body;
    expect(d.desercionPorPrograma.reduce((s, x) => s + x.retirados, 0)).toBe(c.db.prepare("SELECT COUNT(*) n FROM matriculas WHERE estado='Retirada'").get().n);
  });

  it('educador y estudiante reciben 403; admin sí puede', async () => {
    expect((await (await sembrada('educador@lucytejada.test')).get('/api/dashboard')).status).toBe(403);
    expect((await (await sembrada('estudiante@lucytejada.test')).get('/api/dashboard')).status).toBe(403);
    expect((await (await sembrada('admin@lucytejada.test')).get('/api/dashboard')).status).toBe(200);
  });
});
