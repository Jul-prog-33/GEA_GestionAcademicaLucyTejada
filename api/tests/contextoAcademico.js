import request from 'supertest';
import { makeTestApp, agenteComo } from './helpers.js';

/**
 * Escenario académico de prueba: 2 educadores, 2 grupos (uno por educador), 2 estudiantes
 * (cada uno matriculado en su grupo) y 4 indicadores. `sesion(usuario)` abre sesión como ellos.
 */
export async function contextoAcademico() {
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
    grupos.push(
      (await adm.post('/api/grupos').send({ programaId: programa.id, nombre: `G${i + 1}`, educadorId: p.id, cupo: 10, horario: 'Lun 3 pm', salon: `Salón ${i + 1}`, periodo: '2026-2' })).body.grupo,
    );
  }
  const ests = [];
  for (const n of [1, 2]) {
    const r = (await adm.post('/api/estudiantes').send({ nombre: `Est ${n}`, correo: `est${n}@x.test`, documento: `99${n}`, fechaNacimiento: '2010-01-01', genero: 'Otro', barrio: 'Cuba' })).body;
    ests.push({ ...r.estudiante, clave: r.claveTemporal });
    await adm.post('/api/matriculas').send({ estudianteId: r.estudiante.id, grupoId: grupos[n - 1].id });
  }
  for (const nombre of ['Compromiso', 'Técnica', 'Participación', 'Progreso']) {
    ctx.db.prepare('INSERT INTO indicadores (nombre) VALUES (?)').run(nombre);
  }
  // Las claves temporales obligan a cambiarla: se marca como cambiada para poder iniciar sesión con ellas.
  const sesion = async (u) => {
    ctx.db.prepare('UPDATE usuarios SET debe_cambiar_clave = 0 WHERE id = ?').run(u.id);
    const login = await request(ctx.app).post('/api/auth/login').send({ correo: u.correo, clave: u.clave });
    const h = { Authorization: `Bearer ${login.body.token}` };
    const m = (metodo) => (url) => request(ctx.app)[metodo](url).set(h);
    return { get: m('get'), post: m('post'), put: m('put'), patch: m('patch'), delete: m('delete') };
  };
  return { ...ctx, adm, profs, programa, grupos, ests, sesion };
}
