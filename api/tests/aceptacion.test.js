// Criterios generales de aceptación del Documento de Visión y Alcance (sección 6.1).
// Cada prueba recorre el criterio de punta a punta con los usuarios y datos de demostración.
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../src/db/index.js';
import { createApp } from '../src/app.js';
import { sembrar, USUARIOS_DEMO, CLAVE_DEMO } from '../src/db/seed.js';
import { ahoraLocal } from '../src/validators.js';

async function demo() {
  const db = openDb(':memory:');
  sembrar(db);
  const app = createApp(db, { uploadsDir: mkdtempSync(join(tmpdir(), 'lt-acept-')) });
  const como = async (correo) => {
    const login = await request(app).post('/api/auth/login').send({ correo, clave: CLAVE_DEMO });
    const h = { Authorization: `Bearer ${login.body.token}` };
    const m = (metodo) => (url) => request(app)[metodo](url).set(h);
    return { usuario: login.body.usuario, get: m('get'), post: m('post'), put: m('put'), patch: m('patch'), delete: m('delete') };
  };
  return { app, db, como };
}

/** Fecha futura 'YYYY-MM-DDTHH:mm' a `dias` días de hoy. */
function futuro(dias, hhmm) {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return `${ahoraLocal(d).slice(0, 10)}T${hhmm}`;
}
const hoy = () => ahoraLocal().slice(0, 10);
const estudiante = (n) => ({ nombre: `Aceptación ${n}`, correo: `acep${n}@x.test`, documento: `7770${n}`, fechaNacimiento: '2012-04-04', genero: 'Femenino', barrio: 'Cuba', ciudadOrigen: 'Pereira' });

describe('Aceptación · gestión académica', () => {
  it('criterio 01 · el sistema permite iniciar sesión y restringe las funcionalidades según el rol', async () => {
    const { app, como } = await demo();
    for (const u of USUARIOS_DEMO) {
      const login = await request(app).post('/api/auth/login').send({ correo: u.correo, clave: CLAVE_DEMO });
      expect(login.status, u.correo).toBe(200);
      expect(login.body.usuario.rol).toBe(u.rol);
    }
    expect((await request(app).get('/api/estudiantes')).status).toBe(401);
    expect((await (await como('estudiante@lucytejada.test')).get('/api/estudiantes')).status).toBe(403);
    expect((await (await como('educador@lucytejada.test')).get('/api/usuarios')).status).toBe(403);
    expect((await (await como('admin@lucytejada.test')).get('/api/usuarios')).status).toBe(200);
  });

  it('criterio 02 · es posible registrar y consultar estudiantes, programas y grupos', async () => {
    const { como } = await demo();
    const adm = await como('administrativo@lucytejada.test');
    const prog = (await adm.post('/api/programas').send({ nombre: 'Fotografía', descripcion: 'Taller de fotografía' })).body.programa;
    const educ = (await adm.get('/api/educadores')).body.educadores[0];
    const grupo = (await adm.post('/api/grupos').send({ programaId: prog.id, nombre: 'Foto A', educadorId: educ.id, cupo: 10 })).body.grupo;
    const est = (await adm.post('/api/estudiantes').send(estudiante(2))).body.estudiante;
    expect((await adm.get('/api/programas')).body.programas.map((p) => p.nombre)).toContain('Fotografía');
    expect((await adm.get('/api/grupos')).body.grupos.map((g) => g.id)).toContain(grupo.id);
    expect((await adm.get(`/api/estudiantes/${est.id}`)).body.estudiante.nombre).toBe('Aceptación 2');
  });

  it('criterio 03 · es posible matricular a un estudiante en un programa y grupo', async () => {
    const { como } = await demo();
    const adm = await como('administrativo@lucytejada.test');
    const est = (await adm.post('/api/estudiantes').send(estudiante(3))).body.estudiante;
    const grupo = (await adm.get('/api/grupos')).body.grupos.find((g) => g.cupoOcupado < g.cupo);
    const r = await adm.post('/api/matriculas').send({ estudianteId: est.id, grupoId: grupo.id });
    expect(r.status).toBe(201);
    expect((await adm.get(`/api/estudiantes?grupoId=${grupo.id}`)).body.estudiantes.map((e) => e.id)).toContain(est.id);
  });

  it('criterio 04 · un educador puede consultar los grupos que tenga asignados', async () => {
    const { como } = await demo();
    const prof = await como('educador@lucytejada.test');
    const { grupos } = (await prof.get('/api/mi/grupos')).body;
    expect(grupos.length).toBeGreaterThan(0);
    expect(grupos.every((g) => g.educadorId === prof.usuario.id)).toBe(true);
  });

  it('criterio 05 · un educador puede registrar la asistencia de sus estudiantes', async () => {
    const { como } = await demo();
    const prof = await como('educador@lucytejada.test');
    const g = (await prof.get('/api/mi/grupos')).body.grupos[0];
    const { estudiantes } = (await prof.get(`/api/grupos/${g.id}/estudiantes`)).body;
    const r = await prof.put(`/api/grupos/${g.id}/asistencia`).send({ fecha: hoy(), registros: estudiantes.map((e) => ({ estudianteId: e.id, estado: 'presente' })) });
    expect(r.status).toBe(200);
    expect(r.body.guardados).toBe(estudiantes.length);
  });

  it('criterio 06 · un educador puede registrar una evaluación cualitativa', async () => {
    const { como } = await demo();
    const prof = await como('educador@lucytejada.test');
    const g = (await prof.get('/api/mi/grupos')).body.grupos[0];
    const e = (await prof.get(`/api/grupos/${g.id}/estudiantes`)).body.estudiantes[0];
    const indicador = (await prof.get('/api/indicadores')).body.indicadores[0];
    const r = await prof.post(`/api/matriculas/${e.matriculaId}/evaluaciones`).send({ indicadorId: indicador.id, valoracion: 'Logrado', comentario: 'Gran progreso' });
    expect(r.status).toBe(201);
    expect(r.body.evaluacion.valoracion).toBe('Logrado');
  });

  it('criterio 07 · un estudiante puede consultar la información académica definida dentro del alcance', async () => {
    const { como } = await demo();
    const est = await como('estudiante@lucytejada.test');
    const { matriculas } = (await est.get('/api/mi/academico')).body;
    expect(matriculas.length).toBeGreaterThan(0);
    for (const campo of ['programa', 'grupo', 'educador', 'horario', 'salon', 'evaluaciones']) expect(matriculas[0]).toHaveProperty(campo);
    expect(matriculas[0].evaluaciones.length).toBeGreaterThan(0);
  });

  it('criterio 08 · el personal administrativo puede realizar consultas y visualizar información general', async () => {
    const { como } = await demo();
    const adm = await como('administrativo@lucytejada.test');
    const f = (await adm.get('/api/estudiantes?genero=Femenino&ciudad=Pereira')).body.estudiantes;
    expect(f.length).toBeGreaterThan(0);
    expect(f.every((e) => e.genero === 'Femenino')).toBe(true);
    const d = (await adm.get('/api/dashboard')).body;
    expect(d.programas.estudiantes).toBeGreaterThan(0);
    expect(d.matriculasPorPrograma.length).toBe(7);
    expect((await adm.get('/api/reportes/estudiantes.csv')).status).toBe(200);
  });
});

describe('Aceptación · escenarios culturales: alquiler y reserva', () => {
  it('criterio 09 · es posible registrar escenarios culturales', async () => {
    const { como } = await demo();
    const resp = await como('resp.escenarios@lucytejada.test');
    const r = await resp.post('/api/escenarios').send({ nombre: 'Sala de Ensayos', tipo: 'sala', capacidad: 30, tarifaReferencia: 'Tarifa institucional' });
    expect(r.status).toBe(201);
    expect((await resp.get('/api/escenarios')).body.escenarios.map((e) => e.nombre)).toContain('Sala de Ensayos');
  });

  it('criterio 10 · es posible consultar la disponibilidad de un escenario', async () => {
    const { como, db } = await demo();
    const sol = await como('solicitante@lucytejada.test');
    const auditorio = db.prepare("SELECT id FROM escenarios WHERE nombre='Auditorio Lucy Tejada'").get().id;
    const reserva = db.prepare("SELECT inicio, fin FROM reservas WHERE escenario_id=? AND estado='Aprobada'").get(auditorio);
    const r = await sol.get(`/api/escenarios/${auditorio}/disponibilidad?fecha=${reserva.inicio.slice(0, 10)}&inicio=${reserva.inicio}&fin=${reserva.fin}`);
    expect(r.status).toBe(200);
    expect(r.body.ocupadas.length).toBeGreaterThan(0);
    expect(r.body.disponible).toBe(false);
    expect((await sol.get(`/api/escenarios/${auditorio}/disponibilidad?fecha=${futuro(90, '08:00').slice(0, 10)}`)).body.ocupadas).toEqual([]);
  });

  it('criterio 11 · un solicitante puede registrar una solicitud de utilización de un escenario', async () => {
    const { como, db } = await demo();
    const sol = await como('solicitante@lucytejada.test');
    const salon = db.prepare("SELECT id FROM escenarios WHERE nombre='Salón de Eventos 2'").get().id;
    const r = await sol.post('/api/solicitudes-escenario').send({ escenarioId: salon, inicio: futuro(20, '09:00'), fin: futuro(20, '11:00'), motivo: 'Capacitación interna', referenciaSoporte: 'Oficio 100' });
    expect(r.status).toBe(201);
    expect(r.body.solicitud).toMatchObject({ estado: 'Pendiente', referenciaSoporte: 'Oficio 100' });
  });

  it('criterio 12 · el responsable de escenarios puede aprobar o rechazar una solicitud', async () => {
    const { como, db } = await demo();
    const resp = await como('resp.escenarios@lucytejada.test');
    const pendiente = db.prepare("SELECT id FROM solicitudes_escenario WHERE motivo LIKE 'Función de teatro infantil'").get().id;
    const aprobada = await resp.post(`/api/solicitudes-escenario/${pendiente}/aprobar`).send({});
    expect(aprobada.body.solicitud.estado).toBe('Aprobada');
    const enRevision = db.prepare("SELECT id FROM solicitudes_escenario WHERE estado='En revisión'").get().id;
    const rechazada = await resp.post(`/api/solicitudes-escenario/${enRevision}/rechazar`).send({ observacion: 'Se cruza con mantenimiento programado' });
    expect(rechazada.body.solicitud.estado).toBe('Rechazada');
  });

  it('criterio 13 · el solicitante puede consultar el estado de su solicitud', async () => {
    const { como } = await demo();
    const sol = await como('solicitante@lucytejada.test');
    const { solicitudes } = (await sol.get('/api/solicitudes-escenario')).body;
    const estados = new Set(solicitudes.map((s) => s.estado));
    expect(estados.size).toBeGreaterThanOrEqual(4);
    const una = (await sol.get(`/api/solicitudes-escenario/${solicitudes[0].id}`)).body.solicitud;
    expect(una.estado).toBeTruthy();
  });

  it('criterio 14 · el sistema impide que existan reservas aprobadas superpuestas para un mismo escenario', async () => {
    const { como, db } = await demo();
    const resp = await como('resp.escenarios@lucytejada.test');
    const enConflicto = db.prepare("SELECT id FROM solicitudes_escenario WHERE motivo LIKE '%Ensayo general%'").get().id;
    const r = await resp.post(`/api/solicitudes-escenario/${enConflicto}/aprobar`).send({});
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('SOLAPAMIENTO');
    const solapadas = db
      .prepare("SELECT COUNT(*) n FROM reservas a JOIN reservas b ON a.escenario_id=b.escenario_id AND a.id<b.id AND a.estado='Aprobada' AND b.estado='Aprobada' AND a.inicio<b.fin AND a.fin>b.inicio")
      .get().n;
    expect(solapadas).toBe(0);
  });
});

describe('Aceptación · escenarios culturales: mantenimiento preventivo y correctivo', () => {
  it('criterio 15 · un usuario autorizado puede registrar una solicitud de mantenimiento preventivo o correctivo', async () => {
    const { como, db } = await demo();
    const sol = await como('sol.mantenimiento@lucytejada.test');
    const escenario = db.prepare("SELECT id FROM escenarios WHERE nombre='Expo-rampa'").get().id;
    const r = await sol.post('/api/mantenimientos').send({ escenarioId: escenario, descripcion: 'Pintura de la rampa de exposición' });
    expect(r.status).toBe(201);
    expect(r.body.mantenimiento.estado).toBe('Pendiente');
    const resp = await como('resp.mantenimiento@lucytejada.test');
    const preventivo = await resp.post('/api/mantenimientos').send({ escenarioId: escenario, descripcion: 'Revisión anual', tipo: 'preventivo' });
    expect(preventivo.body.mantenimiento.tipo).toBe('preventivo');
  });

  it('criterio 16 · el responsable de mantenimiento puede revisar y clasificar las solicitudes recibidas', async () => {
    const { como, db } = await demo();
    const resp = await como('resp.mantenimiento@lucytejada.test');
    const pendiente = db.prepare("SELECT id FROM mantenimientos WHERE estado='Pendiente' ORDER BY id LIMIT 1").get().id;
    expect((await resp.post(`/api/mantenimientos/${pendiente}/estado`).send({ estado: 'En revisión' })).body.mantenimiento.estado).toBe('En revisión');
    const c = await resp.post(`/api/mantenimientos/${pendiente}/clasificar`).send({ tipo: 'correctivo' });
    expect(c.body.mantenimiento.tipo).toBe('correctivo');
  });

  it('criterio 17 · una solicitud de mantenimiento puede ser asignada o registrada como remitida para atención externa', async () => {
    const { como, db } = await demo();
    const resp = await como('resp.mantenimiento@lucytejada.test');
    const [a, b] = db.prepare("SELECT id FROM mantenimientos WHERE estado='Pendiente' ORDER BY id").all();
    for (const { id } of [a, b]) {
      await resp.post(`/api/mantenimientos/${id}/estado`).send({ estado: 'En revisión' });
      await resp.post(`/api/mantenimientos/${id}/clasificar`).send({ tipo: 'preventivo' });
    }
    const asignada = await resp.post(`/api/mantenimientos/${a.id}/asignar`).send({ responsableId: resp.usuario.id });
    expect(asignada.body.mantenimiento).toMatchObject({ estado: 'Asignada/Remitida', responsableId: resp.usuario.id });
    const remitida = await resp.post(`/api/mantenimientos/${b.id}/remitir`).send({ remitidoA: 'Secretaría de Infraestructura' });
    expect(remitida.body.mantenimiento).toMatchObject({ estado: 'Asignada/Remitida', remitidoA: 'Secretaría de Infraestructura' });
  });

  it('criterio 18 · el estado de una solicitud de mantenimiento puede actualizarse durante su atención', async () => {
    const { como, db } = await demo();
    const resp = await como('resp.mantenimiento@lucytejada.test');
    const remitida = db.prepare("SELECT id FROM mantenimientos WHERE estado='Asignada/Remitida' LIMIT 1").get().id;
    expect((await resp.post(`/api/mantenimientos/${remitida}/estado`).send({ estado: 'En proceso' })).body.mantenimiento.estado).toBe('En proceso');
    const sinSaltos = await resp.post(`/api/mantenimientos/${db.prepare("SELECT id FROM mantenimientos WHERE estado='Pendiente' LIMIT 1").get().id}/estado`).send({ estado: 'En proceso' });
    expect(sinSaltos.status).toBe(409);
  });

  it('criterio 19 · una vez realizado el mantenimiento, se puede registrar una descripción del trabajo y su evidencia básica', async () => {
    const { como, db } = await demo();
    const resp = await como('resp.mantenimiento@lucytejada.test');
    const enProceso = db.prepare("SELECT id FROM mantenimientos WHERE estado='En proceso' LIMIT 1").get().id;
    expect((await resp.post(`/api/mantenimientos/${enProceso}/estado`).send({ estado: 'Finalizada' })).status).toBe(400); // sin descripción
    const r = await resp.post(`/api/mantenimientos/${enProceso}/estado`).send({ estado: 'Finalizada', descripcion: 'Mantenimiento completado y probado', evidencia: 'Fotos en la carpeta compartida del área' });
    expect(r.status).toBe(200);
    const ultimo = r.body.mantenimiento.eventos.at(-1);
    expect(ultimo).toMatchObject({ estado: 'Finalizada', descripcion: 'Mantenimiento completado y probado', evidencia: 'Fotos en la carpeta compartida del área' });
  });

  it('criterio 20 · es posible consultar el historial básico de mantenimiento de un escenario o bien cultural', async () => {
    const { como, db } = await demo();
    const resp = await como('resp.mantenimiento@lucytejada.test');
    const auditorio = db.prepare("SELECT id FROM escenarios WHERE nombre='Auditorio Lucy Tejada'").get().id;
    const porEscenario = (await resp.get(`/api/escenarios/${auditorio}/mantenimientos`)).body.mantenimientos;
    expect(porEscenario.length).toBeGreaterThan(0);
    expect(porEscenario.every((m) => m.eventos.length > 0)).toBe(true);
    const ascensor = db.prepare("SELECT id FROM bienes WHERE nombre LIKE 'Ascensor%'").get().id;
    const porBien = (await resp.get(`/api/bienes/${ascensor}/mantenimientos`)).body.mantenimientos;
    expect(porBien[0].eventos.map((e) => e.estado)).toEqual(['Pendiente', 'En revisión', 'Asignada/Remitida', 'En proceso', 'Finalizada']);
  });
});
