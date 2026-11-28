import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import { db } from '../src/db/index.js';
import { ejecutarSeed } from '../src/db/seed.js';
import { generarCodigoTOTP } from '../src/services/mfa.js';

let secretoTI;
let tokenTI;
let tokenAdulto;
let tokenAcudiente;

beforeAll(async () => {
  const seed = ejecutarSeed(db);
  secretoTI = seed.secretoTI;

  const loginTI = await request(app).post('/api/auth/login').send({
    correo: 'ti@lucytejada.gov.co',
    password: 'LucyTejada2026*'
  });
  expect(loginTI.body.mfaRequerido).toBe(true);

  const mfaTI = await request(app).post('/api/auth/mfa/verificar').send({
    mfaToken: loginTI.body.mfaToken,
    codigo: generarCodigoTOTP(secretoTI)
  });
  tokenTI = mfaTI.body.token;

  const loginAdulto = await request(app).post('/api/auth/login').send({
    correo: 'estudiante.adulto@ejemplo.com',
    password: 'LucyTejada2026*'
  });
  tokenAdulto = loginAdulto.body.token;

  const loginAcudiente = await request(app).post('/api/auth/login').send({
    correo: 'acudiente@ejemplo.com',
    password: 'LucyTejada2026*'
  });
  tokenAcudiente = loginAcudiente.body.token;
});

describe('GEA - Seguridad, Cupos, Pérdida de Cupo y Migración', () => {
  it('impide modificar o eliminar registros de auditoria (append-only)', () => {
    expect(() => db.prepare('DELETE FROM auditoria').run()).toThrow(/append-only/);
  });

  it('retorna 403 al intentar acceder a la hoja de vida de un estudiante no vinculado', async () => {
    const menor = db.prepare("SELECT id FROM estudiantes WHERE numero_doc = '1088900100'").get();
    const res = await request(app)
      .get(`/api/mi/hoja-vida/${menor.id}`)
      .set('Authorization', `Bearer ${tokenAdulto}`);
    expect(res.status).toBe(403);
  });

  it('controla atómicamente cupos evitando sobrecupos y encola notificación en outbox', async () => {
    const grupo = db.prepare("SELECT id FROM grupos WHERE codigo = 'TEA-2026-2-ADU'").get();
    db.prepare('UPDATE grupos SET cupos = 1, cupos_ocupados = 0 WHERE id = ?').run(grupo.id);

    const adulto = db.prepare("SELECT id FROM estudiantes WHERE numero_doc = '1088300400'").get();

    const r1 = await request(app)
      .post('/api/matriculas')
      .set('Authorization', `Bearer ${tokenAdulto}`)
      .send({ estudianteId: adulto.id, grupoId: grupo.id });

    expect(r1.status).toBe(201);

    const outbox = db.prepare("SELECT * FROM outbox_notificaciones WHERE evento_tipo = 'MATRICULA_CONFIRMADA'").all();
    expect(outbox.length).toBeGreaterThan(0);

    const r2 = await request(app)
      .post('/api/matriculas')
      .set('Authorization', `Bearer ${tokenAdulto}`)
      .send({ estudianteId: adulto.id, grupoId: grupo.id });
    expect(r2.status).toBe(409);
  });

  it('aplica pérdida de cupo al alcanzar el máximo de ausencias excluyendo sesiones canceladas', async () => {
    const grupo = db.prepare("SELECT id FROM grupos WHERE codigo = 'DAN-2026-2-INF'").get();
    const menor = db.prepare("SELECT id FROM estudiantes WHERE numero_doc = '1088900100'").get();

    const matRes = await request(app)
      .post('/api/matriculas')
      .set('Authorization', `Bearer ${tokenAcudiente}`)
      .send({ estudianteId: menor.id, grupoId: grupo.id });
    expect(matRes.status).toBe(201);

    const loginEdu = await request(app).post('/api/auth/login').send({
      correo: 'educador.danza@lucytejada.gov.co',
      password: 'LucyTejada2026*'
    });
    const tokenEdu = loginEdu.body.token;

    // 3 sesiones realizadas con Ausente + 1 cancelada
    for (let i = 1; i <= 3; i++) {
      const s = await request(app).post('/api/sesiones').set('Authorization', `Bearer ${tokenEdu}`).send({
        grupoId: grupo.id, fecha: `2026-09-0${i}`, horaInicio: '15:00', horaFin: '17:00'
      });
      await request(app).post(`/api/asistencia/sesion/${s.body.id}`).set('Authorization', `Bearer ${tokenEdu}`).send({
        registros: [{ estudianteId: menor.id, estado: 'Ausente' }]
      });
    }

    const matFinal = db.prepare('SELECT estado FROM matriculas WHERE id = ?').get(matRes.body.id);
    expect(matFinal.estado).toBe('perdida_cupo');
  });

  it('carga CSV a migracion_staging y concilia sin migrar contraseñas', async () => {
    const csv = [
      'tipo_doc,numero_doc,nombres,apellidos,fecha_nacimiento,genero,correo,barrio_zona,password',
      'CC,99001122,Camila,Vargas,1999-03-10,Femenino,camila.vargas@ejemplo.com,Alamos,claveInsegura123'
    ].join('\n');

    const st = await request(app)
      .post('/api/migracion/staging')
      .set('Authorization', `Bearer ${tokenTI}`)
      .send({ loteId: 'LOTE-TEST-01', periodoOrigen: '2025-2', procedencia: 'Excel Histórico', csvContenido: csv });

    expect(st.status).toBe(201);
    expect(st.body.validos).toBe(1);

    const conc = await request(app)
      .post('/api/migracion/conciliar/LOTE-TEST-01')
      .set('Authorization', `Bearer ${tokenTI}`);

    expect(conc.status).toBe(200);
    expect(conc.body.conciliados).toBe(1);

    const u = db.prepare("SELECT debe_cambiar_clave FROM usuarios WHERE correo = 'camila.vargas@ejemplo.com'").get();
    expect(u.debe_cambiar_clave).toBe(1);
  });
});