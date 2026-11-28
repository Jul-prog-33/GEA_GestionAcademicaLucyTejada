import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeTestApp, agenteComo } from './helpers.js';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(64)]);

async function contexto() {
  const ctx = makeTestApp({ uploadsDir: mkdtempSync(join(tmpdir(), 'lt-evid-')) });
  const sol = await agenteComo(ctx.app, ctx.db, 'solicitante_mantenimiento');
  const solB = await agenteComo(ctx.app, ctx.db, 'solicitante_mantenimiento');
  const resp = await agenteComo(ctx.app, ctx.db, 'resp_mantenimiento');
  ctx.db.prepare("INSERT INTO escenarios (id,nombre,tipo,capacidad) VALUES (1,'Auditorio Lucy Tejada','auditorio',400)").run();
  ctx.db.prepare("INSERT INTO bienes (id,nombre,escenario_id) VALUES (1,'Ascensor principal',1)").run();
  const crear = async (extra = {}, quien = sol) => {
    const r = await quien.post('/api/mantenimientos').send({ escenarioId: 1, descripcion: 'Falla en las luminarias', ...extra });
    if (r.status !== 201) throw new Error(`no se pudo crear: ${r.status} ${JSON.stringify(r.body)}`);
    return r.body.mantenimiento;
  };
  const estado = (id, cuerpo, quien = resp) => quien.post(`/api/mantenimientos/${id}/estado`).send(cuerpo);
  return { ...ctx, sol, solB, resp, crear, estado };
}

describe('registro de solicitudes de mantenimiento', () => {
  it('crea una solicitud Pendiente sobre un escenario y deja el primer evento del historial', async () => {
    const c = await contexto();
    const m = await c.crear();
    expect(m).toMatchObject({ estado: 'Pendiente', escenarioId: 1, escenarioNombre: 'Auditorio Lucy Tejada', tipo: null });
    expect(c.db.prepare('SELECT estado FROM mantenimiento_eventos WHERE mantenimiento_id=?').all(m.id).map((e) => e.estado)).toEqual(['Pendiente']);
  });

  it('también se puede crear sobre un bien cultural y con tipo ya indicado', async () => {
    const c = await contexto();
    const m = await c.crear({ escenarioId: undefined, bienId: 1, tipo: 'preventivo' });
    expect(m).toMatchObject({ bienId: 1, bienNombre: 'Ascensor principal', tipo: 'preventivo' });
  });

  it('sin escenario ni bien, descripción vacía o tipo inválido → 400; referencias inexistentes → 404', async () => {
    const c = await contexto();
    const post = (b) => c.sol.post('/api/mantenimientos').send(b);
    expect((await post({ descripcion: 'x' })).status).toBe(400);
    expect((await post({ escenarioId: 1, descripcion: '  ' })).status).toBe(400);
    expect((await post({ escenarioId: 1, descripcion: 'x', tipo: 'urgente' })).status).toBe(400);
    expect((await post({ escenarioId: 999, descripcion: 'x' })).status).toBe(404);
    expect((await post({ bienId: 999, descripcion: 'x' })).status).toBe(404);
  });

  it('un estudiante o un solicitante de escenario no pueden registrar mantenimientos', async () => {
    const c = await contexto();
    for (const rol of ['estudiante', 'solicitante_escenario', 'educador']) {
      expect((await (await agenteComo(c.app, c.db, rol)).post('/api/mantenimientos').send({ escenarioId: 1, descripcion: 'x' })).status, rol).toBe(403);
    }
    expect((await request(c.app).post('/api/mantenimientos').send({})).status).toBe(401);
  });
});

describe('visibilidad', () => {
  it('cada solicitante ve solo las suyas; el responsable ve todas; no se lee la de otro por id', async () => {
    const c = await contexto();
    const a = await c.crear({}, c.sol);
    await c.crear({}, c.solB);
    expect((await c.sol.get('/api/mantenimientos')).body.mantenimientos.map((m) => m.id)).toEqual([a.id]);
    expect((await c.resp.get('/api/mantenimientos')).body.mantenimientos).toHaveLength(2);
    expect((await c.solB.get(`/api/mantenimientos/${a.id}`)).status).toBe(403);
    expect((await c.sol.get(`/api/mantenimientos/${a.id}`)).status).toBe(200);
    expect((await c.sol.get('/api/mantenimientos/9999')).status).toBe(404);
  });
});

describe('flujo de estados', () => {
  it('Pendiente → En revisión → Asignada/Remitida → En proceso → Finalizada deja 5 eventos', async () => {
    const c = await contexto();
    const m = await c.crear();
    expect((await c.estado(m.id, { estado: 'En revisión' })).status).toBe(200);
    expect((await c.resp.post(`/api/mantenimientos/${m.id}/clasificar`).send({ tipo: 'correctivo' })).body.mantenimiento.tipo).toBe('correctivo');
    const asig = await c.resp.post(`/api/mantenimientos/${m.id}/asignar`).send({ responsableId: c.resp.usuario.id });
    expect(asig.body.mantenimiento).toMatchObject({ estado: 'Asignada/Remitida', responsableId: c.resp.usuario.id });
    expect((await c.estado(m.id, { estado: 'En proceso' })).status).toBe(200);
    const fin = await c.estado(m.id, { estado: 'Finalizada', descripcion: 'Se cambiaron 12 luminarias' });
    expect(fin.status).toBe(200);
    expect(fin.body.mantenimiento.estado).toBe('Finalizada');
    const detalle = (await c.resp.get(`/api/mantenimientos/${m.id}`)).body.mantenimiento;
    expect(detalle.eventos.map((e) => e.estado)).toEqual(['Pendiente', 'En revisión', 'Asignada/Remitida', 'En proceso', 'Finalizada']);
    expect(detalle.eventos[4].descripcion).toBe('Se cambiaron 12 luminarias');
  });

  it('saltarse un estado → 409 TRANSICION_INVALIDA y no cambia nada', async () => {
    const c = await contexto();
    const m = await c.crear();
    const r = await c.estado(m.id, { estado: 'En proceso' });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('TRANSICION_INVALIDA');
    expect((await c.estado(m.id, { estado: 'Finalizada', descripcion: 'x' })).status).toBe(409);
    expect(c.db.prepare('SELECT estado FROM mantenimientos WHERE id=?').get(m.id).estado).toBe('Pendiente');
  });

  it("'Asignada/Remitida' solo se alcanza asignando o remitiendo; un estado desconocido → 400", async () => {
    const c = await contexto();
    const m = await c.crear();
    await c.estado(m.id, { estado: 'En revisión' });
    expect((await c.estado(m.id, { estado: 'Asignada/Remitida' })).status).toBe(400);
    expect((await c.estado(m.id, { estado: 'Inventado' })).status).toBe(400);
  });

  it('finalizar sin descripción del trabajo → 400 y el estado no cambia', async () => {
    const c = await contexto();
    const m = await c.crear({ tipo: 'correctivo' });
    await c.estado(m.id, { estado: 'En revisión' });
    await c.resp.post(`/api/mantenimientos/${m.id}/remitir`).send({ remitidoA: 'Secretaría de Infraestructura' });
    await c.estado(m.id, { estado: 'En proceso' });
    expect((await c.estado(m.id, { estado: 'Finalizada' })).status).toBe(400);
    expect((await c.estado(m.id, { estado: 'Finalizada', descripcion: '   ' })).status).toBe(400);
    expect(c.db.prepare('SELECT estado FROM mantenimientos WHERE id=?').get(m.id).estado).toBe('En proceso');
  });

  it('remitir guarda a quién se remite, sin integración, y pasa a Asignada/Remitida', async () => {
    const c = await contexto();
    const m = await c.crear({ tipo: 'correctivo' });
    await c.estado(m.id, { estado: 'En revisión' });
    const r = await c.resp.post(`/api/mantenimientos/${m.id}/remitir`).send({ remitidoA: 'Secretaría de Infraestructura' });
    expect(r.body.mantenimiento).toMatchObject({ estado: 'Asignada/Remitida', remitidoA: 'Secretaría de Infraestructura', responsableId: null });
    expect((await c.estado(m.id, { estado: 'En proceso' })).status).toBe(200);
  });

  it('asignar/remitir exigen estar En revisión y clasificada; remitidoA vacío o responsable inválido → 400', async () => {
    const c = await contexto();
    const m = await c.crear();
    expect((await c.resp.post(`/api/mantenimientos/${m.id}/remitir`).send({ remitidoA: 'X' })).status).toBe(409); // aún Pendiente
    await c.estado(m.id, { estado: 'En revisión' });
    const sinClasificar = await c.resp.post(`/api/mantenimientos/${m.id}/asignar`).send({ responsableId: c.resp.usuario.id });
    expect(sinClasificar.status).toBe(409);
    expect(sinClasificar.body.error.code).toBe('SIN_CLASIFICAR');
    await c.resp.post(`/api/mantenimientos/${m.id}/clasificar`).send({ tipo: 'preventivo' });
    expect((await c.resp.post(`/api/mantenimientos/${m.id}/remitir`).send({ remitidoA: '  ' })).status).toBe(400);
    const estudiante = (await agenteComo(c.app, c.db, 'estudiante')).usuario;
    const mala = await c.resp.post(`/api/mantenimientos/${m.id}/asignar`).send({ responsableId: estudiante.id });
    expect(mala.status).toBe(400);
    expect(mala.body.error.code).toBe('RESPONSABLE_INVALIDO');
  });

  it('clasificar: tipo inválido → 400; el solicitante no puede clasificar ni cambiar estados', async () => {
    const c = await contexto();
    const m = await c.crear();
    expect((await c.resp.post(`/api/mantenimientos/${m.id}/clasificar`).send({ tipo: 'otro' })).status).toBe(400);
    expect((await c.sol.post(`/api/mantenimientos/${m.id}/clasificar`).send({ tipo: 'preventivo' })).status).toBe(403);
    expect((await c.estado(m.id, { estado: 'En revisión' }, c.sol)).status).toBe(403);
  });
});

describe('evidencia del trabajo realizado', () => {
  async function enProceso(c) {
    const m = await c.crear({ tipo: 'preventivo' });
    await c.estado(m.id, { estado: 'En revisión' });
    await c.resp.post(`/api/mantenimientos/${m.id}/asignar`).send({ responsableId: c.resp.usuario.id });
    await c.estado(m.id, { estado: 'En proceso' });
    return m;
  }
  const finalizar = (c, m, adjuntar) => {
    const r = c.resp.post(`/api/mantenimientos/${m.id}/estado`).field('estado', 'Finalizada').field('descripcion', 'Revisión completa');
    return adjuntar ? adjuntar(r) : r;
  };

  it('acepta una foto PNG, la guarda y solo usuarios autorizados pueden descargarla', async () => {
    const c = await contexto();
    const m = await enProceso(c);
    const r = await finalizar(c, m, (q) => q.attach('evidencia', PNG, { filename: 'foto.png', contentType: 'image/png' }));
    expect(r.status).toBe(200);
    const ev = r.body.mantenimiento.eventos.at(-1);
    expect(ev.evidencia).toMatch(/^\/api\/mantenimientos\/evidencias\/[a-f0-9]{32}\.png$/);
    const bajada = await c.resp.get(ev.evidencia);
    expect(bajada.status).toBe(200);
    expect(bajada.headers['content-type']).toMatch(/image\/png/);
    expect((await request(c.app).get(ev.evidencia)).status).toBe(401);
    expect((await (await agenteComo(c.app, c.db, 'estudiante')).get(ev.evidencia)).status).toBe(403);
  });

  it('acepta un PDF y también una referencia de texto como evidencia', async () => {
    const c = await contexto();
    const a = await enProceso(c);
    expect((await finalizar(c, a, (q) => q.attach('evidencia', PDF, { filename: 'acta.pdf', contentType: 'application/pdf' }))).status).toBe(200);
    const b = await enProceso(c);
    const r = await finalizar(c, b, (q) => q.field('evidencia', 'Fotos en la carpeta compartida del área'));
    expect(r.status).toBe(200);
    expect(r.body.mantenimiento.eventos.at(-1).evidencia).toBe('Fotos en la carpeta compartida del área');
  });

  it('un ejecutable, un archivo con extensión permitida pero contenido falso o uno enorme → 400 sin cambiar el estado', async () => {
    const c = await contexto();
    const m = await enProceso(c);
    const exe = await finalizar(c, m, (q) => q.attach('evidencia', Buffer.from('MZ....'), { filename: 'virus.exe', contentType: 'application/octet-stream' }));
    expect(exe.status).toBe(400);
    const falso = await finalizar(c, m, (q) => q.attach('evidencia', Buffer.from('esto no es una imagen'), { filename: 'foto.png', contentType: 'image/png' }));
    expect(falso.status).toBe(400);
    const grande = await finalizar(c, m, (q) => q.attach('evidencia', Buffer.concat([PNG, Buffer.alloc(6 * 1024 * 1024)]), { filename: 'grande.png', contentType: 'image/png' }));
    expect(grande.status).toBe(400);
    expect(c.db.prepare('SELECT estado FROM mantenimientos WHERE id=?').get(m.id).estado).toBe('En proceso');
  });

  it('nombres de archivo manipulados no permiten recorrer carpetas', async () => {
    const c = await contexto();
    const r = await c.resp.get('/api/mantenimientos/evidencias/..%2F..%2Fpackage.json');
    expect([400, 404]).toContain(r.status);
    expect((await c.resp.get('/api/mantenimientos/evidencias/noexiste.png')).status).toBe(404);
  });
});

describe('historial por escenario o bien (CAR-24)', () => {
  it('lista los mantenimientos de un escenario con sus eventos', async () => {
    const c = await contexto();
    const m = await c.crear();
    await c.estado(m.id, { estado: 'En revisión' });
    const r = await c.resp.get('/api/escenarios/1/mantenimientos');
    expect(r.status).toBe(200);
    expect(r.body.mantenimientos[0].id).toBe(m.id);
    expect(r.body.mantenimientos[0].eventos.map((e) => e.estado)).toEqual(['Pendiente', 'En revisión']);
  });

  it('lista los mantenimientos de un bien; inexistentes → 404; el solicitante no accede', async () => {
    const c = await contexto();
    await c.crear({ escenarioId: undefined, bienId: 1 });
    expect((await c.resp.get('/api/bienes/1/mantenimientos')).body.mantenimientos).toHaveLength(1);
    expect((await c.resp.get('/api/bienes/999/mantenimientos')).status).toBe(404);
    expect((await c.resp.get('/api/escenarios/999/mantenimientos')).status).toBe(404);
    expect((await c.sol.get('/api/escenarios/1/mantenimientos')).status).toBe(403);
  });
});

describe('bienes culturales', () => {
  it('el responsable registra bienes y los solicitantes los consultan; no pueden crearlos', async () => {
    const c = await contexto();
    const r = await c.resp.post('/api/bienes').send({ nombre: 'Planta eléctrica', escenarioId: 1 });
    expect(r.status).toBe(201);
    expect(r.body.bien).toMatchObject({ nombre: 'Planta eléctrica', escenarioId: 1 });
    expect((await c.sol.get('/api/bienes')).body.bienes.length).toBe(2);
    expect((await c.sol.post('/api/bienes').send({ nombre: 'X' })).status).toBe(403);
    expect((await c.resp.post('/api/bienes').send({ nombre: ' ' })).status).toBe(400);
  });
});
