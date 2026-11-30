import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import ExcelJS from 'exceljs';
import { parse } from 'csv-parse/sync';
import { readFile } from 'node:fs/promises';
import { procesarReporte } from '../src/jobs/reportingWorker.js';
import { procesarOutbox } from '../src/jobs/outboxWorker.js';
import { encolarNotificacion } from '../src/services/notificaciones.js';
import { hashPassword } from '../src/services/passwords.js';
import { protegerMfa } from '../src/services/credenciales.js';
import { crearConexion, conConexion, db } from '../src/db/index.js';
import { generarCodigoTOTP } from '../src/services/mfa.js';

const jwtSecret = process.env.JWT_SECRET;
let connection;
let app;
let reporting;
const demoPassword = 'LucyTejada2026*';
const login = (correo, password = demoPassword) => request(app).post('/api/auth/login').send({ correo, password });
const adminMfa = 'JBSWY3DPEHPK3PXQ';
const bearer = token => 'Bearer ' + token;

beforeAll(() => {
  if (!process.env.TEST_DATABASE_URL || !process.env.REPORTING_DATABASE_URL) {
    throw new Error('Use disposable TEST_DATABASE_URL and REPORTING_DATABASE_URL for integration testing');
  }
  connection = crearConexion(process.env.TEST_DATABASE_URL);
  reporting = crearConexion(process.env.REPORTING_DATABASE_URL);
  app = createApp({ connection, jwtSecret });
});
afterAll(() => Promise.all([connection?.end(), reporting?.end()]));

describe('PostgreSQL and authentication', () => {
  it('responds to health and readiness with a migrated database', async () => {
    expect((await request(app).get('/api/health')).body).toEqual({ ok: true });
    expect((await request(app).get('/api/ready')).status).toBe(200);
  });

  it('checks the live session and revokes it on logout', async () => {
    const result = await login('direccion@lucytejada.gov.co');
    expect(result.status).toBe(200);
    const token = bearer(result.body.token);
    expect((await request(app).get('/api/dashboard').set('Authorization', token)).status).toBe(200);
    expect((await request(app).post('/api/auth/logout').set('Authorization', token)).status).toBe(204);
    expect((await request(app).get('/api/dashboard').set('Authorization', token)).status).toBe(401);
  });

  it('requires TOTP and consumes the challenge exactly once', async () => {
    await connection.query("UPDATE usuarios SET ultimo_totp = NULL WHERE correo = 'ti@lucytejada.gov.co'");
    const result = await login('ti@lucytejada.gov.co');
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ mfaRequerido: true, mfaToken: expect.any(String) });
    expect(result.body.token).toBeUndefined();
    const datos = { mfaToken: result.body.mfaToken, codigo: generarCodigoTOTP('JBSWY3DPEHPK3PXP') };
    const verify = () => request(app).post('/api/auth/mfa/verificar').send(datos);
    const session = await verify();
    expect(session.status).toBe(200);
    const token = bearer(session.body.token);
    expect((await request(app).get('/api/usuarios').set('Authorization', token)).status).toBe(200);
    expect((await request(app).get('/api/dashboard').set('Authorization', token)).status).toBe(403);
    expect((await verify()).status).toBe(401);
  });

  it('keeps liveness available when PostgreSQL is unavailable', async () => {
    const unavailable = crearConexion('postgresql://gea:gea@127.0.0.1:1/gea');
    try {
      const isolated = createApp({ connection: unavailable, jwtSecret });
      expect((await request(isolated).get('/api/health')).status).toBe(200);
      expect((await request(isolated).get('/api/ready')).status).toBe(503);
    } finally {
      await unavailable.end();
    }
  });

  it('rejects modification of audit entries in PostgreSQL', async () => {
    await expect(connection.query("UPDATE auditoria SET accion = 'cambio' WHERE false")).rejects.toThrow('solo inserción');
  });
});

describe('Academic operations', () => {
  it('serializes competing enrollments and atomically records a loss of enrollment', async () => {
    const challenge = await login('admin@lucytejada.gov.co');
    expect(challenge.body.mfaRequerido).toBe(true);
    const auth = await request(app).post('/api/auth/mfa/verificar').send({
      mfaToken: challenge.body.mfaToken, codigo: generarCodigoTOTP(adminMfa)
    });
    expect(auth.status).toBe(200);
    const admin = bearer(auth.body.token);
    const adulto = await login('estudiante.adulto@ejemplo.com');
    const acudiente = await login('acudiente@ejemplo.com');
    const educador = await login('educador.teatro@lucytejada.gov.co');
    const ajeno = await login('educador.danza@lucytejada.gov.co');

    const { rows: [base] } = await connection.query("SELECT * FROM grupos WHERE codigo = 'TEA-2026-2-ADU'");
    const { rows: alumnos } = await connection.query('SELECT id FROM estudiantes ORDER BY id');
    const [mayor, menor] = alumnos;
    await connection.query(`UPDATE periodos SET fecha_inicio = current_date - 30, fecha_fin = current_date + 30,
      matricula_inicio = current_date - 30, matricula_fin = current_date + 30, max_ausencias_perdida_cupo = 1 WHERE id = $1`, [base.periodo_id]);
    const codigo = 'PRUEBA-' + crypto.randomUUID().slice(0, 8);
    const oferta = {
      codigo, programa_id: base.programa_id, periodo_id: base.periodo_id, educador_id: base.educador_id,
      salon_id: base.salon_id, edad_minima: 4, edad_maxima: 120, cupos: 1,
      horarios: [{ dia: 1, inicio: '06:00', fin: '07:00' }]
    };
    const creado = await request(app).post('/api/grupos').set('Authorization', admin).send(oferta);
    expect(creado.status).toBe(201);
    const grupoId = creado.body.id;
    const conflicto = await request(app).post('/api/grupos').set('Authorization', admin).send({ ...oferta, codigo: codigo + '-2' });
    expect(conflicto.status).toBe(409);
    const matricular = (estudianteId, token, extra = {}) => request(app).post('/api/matriculas')
      .set('Authorization', bearer(token)).send({ estudianteId, grupoId, ...extra });
    const resultados = await Promise.all([matricular(mayor.id, adulto.body.token), matricular(menor.id, acudiente.body.token)]);
    expect(resultados.map(r => r.status).sort()).toEqual([201, 409]);
    const matricula = resultados.find(r => r.status === 201).body;
    expect(resultados.find(r => r.status === 409).body.code).toBe('SIN_CUPOS');
    const fecha = (await connection.query('SELECT current_date AS fecha')).rows[0].fecha;
    const sesion = await request(app).post('/api/sesiones').set('Authorization', admin).send({
      grupoId, fecha, horaInicio: '00:00', horaFin: '00:01'
    });
    expect(sesion.status).toBe(201);
    const asistencia = (token, estado) => request(app).post('/api/asistencia/sesion/' + sesion.body.id)
      .set('Authorization', bearer(token)).send({ registros: [{ estudianteId: matricula.estudiante_id, estado }] });
    expect((await asistencia(ajeno.body.token, 'Ausente')).status).toBe(403);
    const registro = await asistencia(educador.body.token, 'Ausente');
    expect(registro.status).toBe(200);
    expect(registro.body.perdidasCupo[0].estado).toBe('perdida_cupo');
    expect((await asistencia(educador.body.token, 'Presente')).status).toBe(200);
    const titular = matricula.estudiante_id === mayor.id ? adulto : acudiente;
    expect((await matricular(matricula.estudiante_id, titular.body.token)).status).toBe(409);
    const excepcion = await matricular(matricula.estudiante_id, auth.body.token, { excepcion: 'Tras revisión académica' });
    expect(excepcion.status).toBe(201);

    const evaluar = nivel => request(app).post('/api/evaluaciones').set('Authorization', bearer(educador.body.token))
      .send({ matriculaId: excepcion.body.id, nivel });
    const primera = await evaluar('Intermedio');
    expect(primera.status).toBe(201);
    expect((await evaluar('Alto')).body.puntaje).toBe(3);
    const historial = await connection.query('SELECT nivel FROM evaluaciones_historial WHERE evaluacion_id = $1 ORDER BY id', [primera.body.id]);
    expect(historial.rows.map(r => r.nivel)).toEqual(['Intermedio', 'Alto']);
    const estado = await connection.query('SELECT estado FROM matriculas WHERE id = $1', [matricula.id]);
    expect(estado.rows[0].estado).toBe('perdida_cupo');
    const notificacion = await connection.query("SELECT count(*)::int AS total FROM outbox_notificaciones WHERE evento_tipo = 'PERDIDA_CUPO' AND (payload_json::jsonb->>'matriculaId')::integer = $1", [matricula.id]);
    expect(notificacion.rows[0].total).toBe(1);
    const cierre = await request(app).post('/api/periodos/' + base.periodo_id + '/cerrar').set('Authorization', admin);
    expect(cierre.status).toBe(200);
    const finalizada = await connection.query('SELECT estado FROM matriculas WHERE id = $1', [excepcion.body.id]);
    expect(finalizada.rows[0].estado).toBe('finalizada');
  });
});

describe('Account lifecycle', () => {
  it('requires explicit acceptance, rejects minors, activates once and revokes sessions after recovery', async () => {
    const correo = 'registro-' + crypto.randomUUID() + '@ejemplo.test';
    const d = {
      correo, clave: 'PruebaSegura123!', rol: 'estudiante', nombres: 'Marta', apellidos: 'Río',
      fecha_nacimiento: '1991-05-09', version: 'v1.0-2026', aceptaPrivacidad: true,
      tipo_doc: 'CC', numero_doc: crypto.randomUUID().slice(0, 12), telefono: '3005550102',
      direccion: 'Cra 4', barrio_zona: 'Centro', ciudad_origen: 'Pereira', genero: 'Femenino'
    };
    const registrar = body => request(app).post('/api/auth/registro').send(body);
    expect((await registrar({ ...d, aceptaPrivacidad: false })).status).toBe(400);
    expect((await registrar({ ...d, fecha_nacimiento: new Date().toISOString().slice(0, 10) })).status).toBe(400);
    expect((await registrar(d)).status).toBe(201);
    expect((await login(correo, d.clave)).status).toBe(401);
    const codigo = async tipo => (await connection.query(`SELECT cuerpo FROM outbox_notificaciones
      WHERE destinatario_correo = $1 AND evento_tipo = $2 ORDER BY id DESC LIMIT 1`, [correo, tipo])).rows[0].cuerpo.split('\n').at(-1);
    const token = await codigo('ACTIVACION');
    const activar = () => request(app).post('/api/auth/activar').send({ token });
    expect((await activar()).status).toBe(200);
    expect((await activar()).status).toBe(400);
    const session = await login(correo, d.clave);
    const auth = bearer(session.body.token);
    const propios = await request(app).get('/api/mi/estudiantes').set('Authorization', auth);
    expect(propios.body).toHaveLength(1);
    const protegido = await connection.query("SELECT id FROM estudiantes WHERE numero_doc = '1088900100'");
    expect((await request(app).get('/api/mi/hoja-vida/' + protegido.rows[0].id).set('Authorization', auth)).status).toBe(403);
    expect((await request(app).post('/api/auth/recuperar').send({ correo })).status).toBe(202);
    const nueva = 'Recuperada123!';
    expect((await request(app).post('/api/auth/restablecer').send({ token: await codigo('RECUPERACION'), clave: nueva })).status).toBe(200);
    expect((await request(app).get('/api/mi/estudiantes').set('Authorization', auth)).status).toBe(401);
    expect((await login(correo, nueva)).status).toBe(200);
  });

  it('enrolls a new TOTP device, uses a recovery code once and revokes the previous session', async () => {
    const correo = 'mfa-' + crypto.randomUUID() + '@ejemplo.test';
    await connection.query(`INSERT INTO usuarios (correo,password_hash,rol,nombres,apellidos,verificado_en)
      VALUES ($1,$2,'administrativo','MFA','Prueba',now())`, [correo, await hashPassword(demoPassword)]);
    const iniciar = async () => {
      const response = await login(correo);
      expect(response.body.mfaRequerido).toBe(true);
      return response.body;
    };
    const confirmar = desafio => request(app).post('/api/auth/mfa/verificar').send({
      mfaToken: desafio.mfaToken,
      codigo: generarCodigoTOTP(new URL(desafio.configuracionMfa).searchParams.get('secret'))
    });
    const inicial = await confirmar(await iniciar());
    expect(inicial.status).toBe(200);
    expect(inicial.body.codigosRecuperacion).toHaveLength(8);
    const recuperación = await iniciar();
    const datos = { mfaToken: recuperación.mfaToken, codigo: inicial.body.codigosRecuperacion[0] };
    const recuperar = () => request(app).post('/api/auth/mfa/recuperar').send(datos);
    const cambio = await recuperar();
    expect(cambio.status).toBe(200);
    expect(cambio.body.configuracionMfa).toMatch(/^otpauth:/);
    expect((await recuperar()).status).toBe(401);
    expect((await request(app).get('/api/dashboard').set('Authorization', bearer(inicial.body.token))).status).toBe(401);
    const nuevo = await confirmar(cambio.body);
    expect(nuevo.status).toBe(200);
    expect(nuevo.body.codigosRecuperacion).toHaveLength(8);
    expect(nuevo.body.codigosRecuperacion).not.toContain(datos.codigo);
  });

  it('shares rate limits across independently created apps', async () => {
    const correo = 'limit-' + crypto.randomUUID() + '@ejemplo.test';
    const otro = createApp({ connection, jwtSecret });
    for (let i = 0; i < 12; i++) {
      const r = await request(i % 2 ? app : otro).post(i % 3 ? '/api/auth/login' : '/api/auth/LOGIN/').send({ correo });
      expect(r.status).toBe(400);
    }
    expect((await request(otro).post('/api/auth/login').send({ correo })).status).toBe(429);
  });
});

describe('Outbox', () => {
  it('recovers abandoned jobs, retries SMTP failure and prevents concurrent duplicate delivery', async () => {
    const claveEvento = 'prueba:' + crypto.randomUUID();
    const destinatarioCorreo = 'worker-' + crypto.randomUUID() + '@ejemplo.test';
    const evento = { eventoTipo: 'PRUEBA', claveEvento, destinatarioCorreo, asunto: 'Prueba', cuerpo: 'Mensaje' };
    await conConexion(connection, async () => {
      await encolarNotificacion(evento);
      await encolarNotificacion(evento);
    });
    await connection.query("UPDATE outbox_notificaciones SET lease_id = gen_random_uuid(), lease_hasta = now() - interval '1 min' WHERE clave_evento = $1", [claveEvento]);
    const enviarConFalla = { async sendMail({ to }) { if (to === destinatarioCorreo) throw new Error('SMTP no disponible'); } };
    await conConexion(connection, () => procesarOutbox(db, enviarConFalla));
    const estado = async () => (await connection.query(`SELECT estado,reintentos,ultimo_error,cuerpo,proximo_intento > now() AS retrasado
      FROM outbox_notificaciones WHERE clave_evento = $1`, [claveEvento])).rows;
    expect(await estado()).toMatchObject([{ estado: 'fallido', reintentos: 1, ultimo_error: 'ERROR_DE_ENTREGA', retrasado: true }]);
    expect((await request(app).get('/api/ready')).status).toBe(200);
    await connection.query('UPDATE outbox_notificaciones SET proximo_intento = now() WHERE clave_evento = $1', [claveEvento]);
    const remitidos = [];
    const smtp = { async sendMail(data) { if (data.to === destinatarioCorreo) remitidos.push(data.messageId); } };
    await Promise.all([conConexion(connection, () => procesarOutbox(db, smtp)), conConexion(connection, () => procesarOutbox(db, smtp))]);
    expect(remitidos).toHaveLength(1);
    expect(await estado()).toMatchObject([{ estado: 'enviado', reintentos: 1, cuerpo: '' }]);
  });
});

describe('Historical reconciliation and reporting', () => {
  it('validates CSV and XLSX, corrects a batch, reconciles once and includes historical data in every format', async () => {
    const correo = 'ti-' + crypto.randomUUID() + '@ejemplo.test';
    await connection.query(`INSERT INTO usuarios (correo,password_hash,rol,nombres,apellidos,verificado_en,mfa_habilitado,mfa_secreto)
      VALUES ($1,$2,'ti','Operador','Prueba',now(),1,$3)`,
      [correo, await hashPassword(demoPassword), protegerMfa(jwtSecret, 'JBSWY3DPEHPK3PXP')]);
    const challenge = await login(correo);
    const sesion = await request(app).post('/api/auth/mfa/verificar').send({
      mfaToken: challenge.body.mfaToken, codigo: generarCodigoTOTP('JBSWY3DPEHPK3PXP')
    });
    expect(sesion.status).toBe(200);
    const ti = bearer(sesion.body.token);
    const direccion = bearer((await login('direccion@lucytejada.gov.co')).body.token);
    const importar = async (ext, id) => {
      const archivo = await readFile(new URL('../../docs/backend/examples/historico.' + ext, import.meta.url));
      return request(app).post('/api/migracion/staging').set('Authorization', ti).field('loteId', id)
        .field('periodoOrigen', '2026-1').field('procedencia', 'Fuente ficticia')
        .attach('archivo', archivo, 'historico.' + ext);
    };
    const id = 'CSV-' + crypto.randomUUID();
    const csv = await importar('csv', id);
    expect(csv.status).toBe(201);
    expect(csv.body).toMatchObject({ total: 4, validos: 2, conErrores: 2 });
    expect((await importar('csv', id)).body).toMatchObject({ total: 4, validos: 2, conErrores: 2 });
    const errores = await request(app).get('/api/migracion/lotes/' + id + '/errores').set('Authorization', ti);
    expect(errores.body.map(r => r.numero)).toEqual([3, 4]);
    const corregido = await request(app).patch('/api/migracion/lotes/' + id).set('Authorization', ti)
      .send({ filas: [{ numero: 3, datos: { ...errores.body[0].datos, fecha_nacimiento: '1990-02-28' } }] });
    expect(corregido.body).toMatchObject({ validos: 3, conErrores: 1 });
    const conciliar = token => request(app).post('/api/migracion/conciliar/' + id).set('Authorization', token);
    expect((await conciliar(direccion)).status).toBe(403);
    expect((await conciliar(ti)).body).toMatchObject({ incorporados: 3, conciliados: 3, conErrores: 1 });
    expect((await conciliar(ti)).body).toMatchObject({ incorporados: 0, conciliados: 3, conErrores: 1 });
    const xlsx = await importar('xlsx', 'XLSX-' + crypto.randomUUID());
    expect(xlsx.status).toBe(201);
    expect(xlsx.body).toMatchObject({ total: 4, validos: 0, conErrores: 4 });
    const { rows: [periodo] } = await connection.query("SELECT id FROM periodos WHERE nombre = '2026-1'");
    const filtro = { periodoId: periodo.id, ciudadOrigen: 'Pereira', estado: 'finalizada' };
    const dashboard = await request(app).get('/api/dashboard').query(filtro).set('Authorization', direccion);
    expect(dashboard.body.matricula).toMatchObject({ total_matriculas: 2, participantes_unicos: 2 });
    expect(dashboard.body.asistencia).toMatchObject({ presentes: 23, ausentes: 3 });
    expect(dashboard.body.desempeno.promedio_puntaje).toBe(2.5);
    const vista = await request(app).get('/api/reportes').query(filtro).set('Authorization', direccion);
    expect(vista.body.resumen).toEqual({ totalRegistros: 2, participantesUnicos: 2 });
    await expect(reporting.query('SELECT password_hash FROM usuarios')).rejects.toMatchObject({ code: '42501' });

    const archivo = (jobId) => request(app).get('/api/reportes/trabajos/' + jobId + '/archivo').set('Authorization', direccion)
      .buffer().parse((res, callback) => {
        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      });
    for (const formato of ['csv','xlsx','pdf']) {
      const job = await request(app).post('/api/reportes/trabajos').set('Authorization', direccion).send({ formato, filtros: filtro });
      expect(job.status).toBe(202);
      expect(job.body.estado).toBe('pendiente');
      expect((await request(app).get('/api/ready')).status).toBe(200);
      expect((await archivo(job.body.id)).status).toBe(409);
      expect(await conConexion(reporting, () => procesarReporte(db))).toBe(true);
      const r = await archivo(job.body.id);
      expect(r.status).toBe(200);
      if (formato === 'csv') expect(parse(r.body, { columns: true, bom: true }).map(row => row.Estudiante)).toEqual(vista.body.filas.map(row => row.estudiante));
      if (formato === 'xlsx') {
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(r.body);
        const names = [wb.worksheets[0].getCell('E5').value, wb.worksheets[0].getCell('E6').value];
        expect(names).toEqual(vista.body.filas.map(row => row.estudiante));
      }
      if (formato === 'pdf') expect(r.body.subarray(0, 4).toString()).toBe('%PDF');
    }
  }, 20000);
});
