import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { crearConexion } from '../src/db/index.js';
import { generarCodigoTOTP } from '../src/services/mfa.js';

const jwtSecret = process.env.JWT_SECRET;
let connection;
let app;
const demoPassword = 'LucyTejada2026*';
const login = (correo, password = demoPassword) => request(app).post('/api/auth/login').send({ correo, password });
const adminMfa = 'JBSWY3DPEHPK3PXQ';
const bearer = token => 'Bearer ' + token;

beforeAll(() => {
  connection = crearConexion(process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL);
  app = createApp({ connection, jwtSecret });
});
afterAll(() => connection?.end());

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
