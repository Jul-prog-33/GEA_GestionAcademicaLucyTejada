import { leerCuerpo } from '../src/services/cifradoOutbox.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import ExcelJS from 'exceljs';
import { parse } from 'csv-parse/sync';
import { readFile } from 'node:fs/promises';
import { procesarReporte } from '../src/jobs/reportingWorker.js';
import { programarRecordatorios24h } from '../src/jobs/recordatoriosJob.js';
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

async function mfaDemo(correo,codigo) {
  const desafio=await login(correo);
  expect(desafio.status).toBe(200);
  const sesion=await request(app).post('/api/auth/mfa/verificar').send({mfaToken:desafio.body.mfaToken,codigo});
  expect(sesion.status).toBe(200);
  return bearer(sesion.body.token);
}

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
    const catalogo = await request(app).get('/api/reportes/catalogo-grupos').set('Authorization', token);
    expect(catalogo.status).toBe(200);
    expect(catalogo.body.length).toBeGreaterThan(0);
    expect(Object.keys(catalogo.body[0]).sort()).toEqual(['codigo', 'id', 'periodo', 'programa_nombre']);
    expect((await request(app).get('/api/grupos').set('Authorization', token)).status).toBe(403);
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
    const salon=await request(app).post('/api/salones').set('Authorization',admin).send({nombre:'Aula prueba concurrente'});
    expect(salon.status).toBe(201);
    const crearGrupo=d => request(app).post('/api/grupos').set('Authorization',admin).send({...oferta,...d});
    const paralelo=await crearGrupo({ codigo:codigo+'-PAR',salon_id:salon.body.id,cupos:2 });
    expect(paralelo.status).toBe(201);
    const adyacente=await crearGrupo({ codigo:codigo+'-ADY',horarios:[{dia:1,inicio:'07:00',fin:'08:00'}] });
    expect(adyacente.status).toBe(201);
    expect((await request(app).patch('/api/grupos/'+paralelo.body.id).set('Authorization',admin)
      .send({salon_id:base.salon_id})).status).toBe(409);
    for (const [ruta,id] of [['salones',salon.body.id],['programas',base.programa_id]]) {
      expect((await request(app).patch('/api/'+ruta+'/'+id).set('Authorization',admin).send({activo:false})).status).toBe(409);
    }
    const f=await connection.query('SELECT current_date+1 AS fecha');
    const fechaFutura=f.rows[0].fecha;
    const programar=(id,inicio='00:00',fin='00:01') => request(app).post('/api/sesiones').set('Authorization',admin)
      .send({grupoId:id,fecha:fechaFutura,horaInicio:inicio,horaFin:fin});
    const contrincantes=await Promise.all([programar(grupoId),programar(adyacente.body.id)]);
    expect(contrincantes.map(r=>r.status).sort()).toEqual([201,409]);
    expect((await programar(paralelo.body.id)).status).toBe(201);
    const {rows:[lunes]}=await connection.query('SELECT current_date+(8-extract(isodow FROM current_date)::int) AS fecha');
    const clase=(id,fecha)=>request(app).post('/api/sesiones').set('Authorization',admin)
      .send({grupoId:id,fecha,horaInicio:'06:00',horaFin:'07:00'});
    const {rows:[recurrente]}=await connection.query(
      'SELECT id FROM sesiones WHERE grupo_id=$1 AND fecha=$2::date',[grupoId,lunes.fecha]);
    expect(recurrente).toBeTruthy();
    expect((await clase(adyacente.body.id,lunes.fecha)).status).toBe(409);
    expect((await request(app).patch('/api/sesiones/'+recurrente.id+'/cancelar').set('Authorization',admin)
      .send({motivoCancelacion:'Aula liberada para esta fecha'})).status).toBe(200);
    expect((await clase(adyacente.body.id,lunes.fecha)).status).toBe(201);
    const {rows:[otroLunes]}=await connection.query('SELECT $1::date+7 AS fecha',[lunes.fecha]);
    expect((await clase(adyacente.body.id,otroLunes.fecha)).status).toBe(409);
    const { rows:[ocupacion] }=await connection.query("SELECT id FROM salones WHERE nombre='Aula prueba concurrente'");
    expect(ocupacion.id).toBe(salon.body.id);
    const matricular = (estudianteId, token, extra = {}) => request(app).post('/api/matriculas')
      .set('Authorization', bearer(token)).send({ estudianteId, grupoId, ...extra });
    const resultados = await Promise.all([matricular(mayor.id, adulto.body.token), matricular(menor.id, acudiente.body.token)]);
    expect(resultados.map(r => r.status).sort()).toEqual([201, 409]);
    const matricula = resultados.find(r => r.status === 201).body;
    expect(resultados.find(r => r.status === 409).body.code).toBe('SIN_CUPOS');
    const restante=matricula.estudiante_id===mayor.id ? menor : mayor;
    const accesoRestante=restante.id===mayor.id ? adulto.body.token : acudiente.body.token;
    const reducir=cupos => request(app).patch('/api/grupos/'+grupoId).set('Authorization',admin).send({cupos});
    expect((await reducir(2)).status).toBe(200);
    const [reduccion,nueva]=await Promise.all([reducir(1),matricular(restante.id,accesoRestante)]);
    expect([reduccion.status,nueva.status]).toEqual(nueva.status===201?[409,201]:[200,409]);
    const { rows:[capacidad] }=await connection.query(
      "SELECT g.cupos,count(m.id)::int AS ocupados FROM grupos g LEFT JOIN matriculas m ON m.grupo_id=g.id AND m.estado='activa' WHERE g.id=$1 GROUP BY g.id",[grupoId]);
    expect(capacidad.ocupados).toBeLessThanOrEqual(capacidad.cupos);
    if(nueva.status===201) {
      expect((await request(app).post('/api/matriculas/'+nueva.body.id+'/retirar').set('Authorization',admin)
        .send({motivoRetiro:'Fin de la prueba de capacidad'})).status).toBe(200);
      expect((await reducir(1)).status).toBe(200);
    }
    const fecha = (await connection.query('SELECT current_date-1 AS fecha')).rows[0].fecha;
    const sesion = await request(app).post('/api/sesiones').set('Authorization', admin).send({
      grupoId, fecha, horaInicio: '00:00', horaFin: '00:01'
    });
    expect(sesion.status).toBe(201);
    const asistencia = (token, estado) => request(app).post('/api/asistencia/sesion/' + sesion.body.id)
      .set('Authorization', bearer(token)).send({ registros: [{ estudianteId: matricula.estudiante_id, estado }] });
    expect((await asistencia(ajeno.body.token, 'Ausente')).status).toBe(403);
    expect((await asistencia(educador.body.token, 'Ausente')).status).toBe(409);
    await connection.query("UPDATE matriculas SET creado_en=now()-interval '2 days' WHERE id=$1",[matricula.id]);
    const hoja=await request(app).get('/api/asistencia/sesion/'+sesion.body.id).set('Authorization',bearer(educador.body.token));
    expect(hoja.body).toMatchObject({ elegibles:1,sinRegistrar:1,registrados:0,porcentajeAsistencia:null });
    const detalleAsistencia = '/api/mi/estudiantes/' + matricula.estudiante_id + '/asistencias';
    const antes = await request(app).get(detalleAsistencia).set('Authorization', admin);
    expect(antes.status).toBe(200);
    expect(antes.body).toContainEqual(expect.objectContaining({ id: sesion.body.id, estado: null }));
    expect((await request(app).get(detalleAsistencia).set('Authorization', bearer(ajeno.body.token))).status).toBe(403);
    expect((await request(app).get('/api/asistencia/sesion/'+sesion.body.id).set('Authorization',bearer(ajeno.body.token))).status).toBe(403);
    expect((await request(app).get('/api/grupos/'+grupoId+'/estudiantes').set('Authorization',bearer(educador.body.token))).body.map(e => e.matricula_id)).toContain(matricula.id);
    expect((await request(app).get('/api/matriculas/'+matricula.id).set('Authorization',bearer(ajeno.body.token))).status).toBe(403);
    expect((await request(app).patch('/api/grupos/'+grupoId).set('Authorization',admin).send({ activo:false })).status).toBe(409);
    const registro = await asistencia(educador.body.token, 'Ausente');
    expect(registro.status).toBe(200);
    expect(registro.body.perdidasCupo[0].estado).toBe('perdida_cupo');
    expect((await asistencia(educador.body.token, 'Presente')).status).toBe(200);
    const titular = matricula.estudiante_id === mayor.id ? adulto : acudiente;
    const corregida = await request(app).get(detalleAsistencia).set('Authorization', bearer(titular.body.token));
    expect(corregida.status).toBe(200);
    expect(corregida.body).toContainEqual(expect.objectContaining({ id: sesion.body.id, estado: 'Presente' }));
    expect((await matricular(matricula.estudiante_id, titular.body.token)).status).toBe(409);
    const excepcion = await matricular(matricula.estudiante_id, auth.body.token, { excepcion: 'Tras revisión académica' });
    expect(excepcion.status).toBe(201);

    const segundo=matricula.estudiante_id===mayor.id ? menor : mayor;
    const distinta=await request(app).post('/api/matriculas').set('Authorization',admin)
      .send({ estudianteId:segundo.id,grupoId:paralelo.body.id });
    expect(distinta.status).toBe(201);
    const recordatorios=async()=> (await connection.query("SELECT count(*)::int AS n FROM outbox_notificaciones WHERE evento_tipo='RECORDATORIO_CLASE' AND payload_json::jsonb->>'grupoId'=$1",[String(paralelo.body.id)])).rows[0].n;
    await conConexion(connection,() => programarRecordatorios24h());
    expect(await recordatorios()).toBe(1);
    const { rows:[tercero] }=await connection.query("INSERT INTO usuarios (correo,password_hash,rol,nombres,apellidos,verificado_en) VALUES ($1,$2,'estudiante','Tercera','Prueba',now()) RETURNING id",
      ['tercera-'+crypto.randomUUID()+'@ejemplo.test',await hashPassword(demoPassword)]);
    const { rows:[tercera] }=await connection.query("INSERT INTO estudiantes (usuario_id,tipo_doc,numero_doc,nombres,apellidos,fecha_nacimiento,genero,direccion,barrio_zona) VALUES ($1,'CC',$2,'Tercera','Prueba','1990-01-01','Femenino','Calle','Centro') RETURNING id",
      [tercero.id,crypto.randomUUID().slice(0,12)]);
    await connection.query("INSERT INTO aceptaciones_privacidad (usuario_id,version) VALUES ($1,'v1.0-2026')",[tercero.id]);
    expect((await request(app).post('/api/matriculas').set('Authorization',admin)
      .send({estudianteId:tercera.id,grupoId:paralelo.body.id})).status).toBe(201);
    await Promise.all([conConexion(connection,()=>programarRecordatorios24h()),conConexion(connection,()=>programarRecordatorios24h())]);
    expect(await recordatorios()).toBe(2);
    const pasada=await request(app).post('/api/sesiones').set('Authorization',admin)
      .send({ grupoId:paralelo.body.id,fecha,horaInicio:'01:00',horaFin:'01:01' });
    expect(pasada.status).toBe(201);
    await connection.query("UPDATE matriculas SET creado_en=now()-interval '2 days' WHERE id=$1",[distinta.body.id]);
    expect((await request(app).post('/api/matriculas/'+distinta.body.id+'/retirar').set('Authorization',admin)
      .send({motivoRetiro:'Retiro después de la clase'})).status).toBe(200);
    const registroHistorico=await request(app).post('/api/asistencia/sesion/'+pasada.body.id)
      .set('Authorization',bearer(educador.body.token)).send({registros:[{estudianteId:segundo.id,estado:'Presente'}]});
    expect(registroHistorico.status).toBe(200);
    expect(registroHistorico.body).toMatchObject({ presentes:1,ausentes:0,registrados:1,porcentajeAsistencia:100 });
    expect((await request(app).get('/api/matriculas').query({ grupoId:paralelo.body.id,estado:'retirada' })
      .set('Authorization',admin)).body.map(m=>m.id)).toEqual([distinta.body.id]);

    const evaluar = nivel => request(app).post('/api/evaluaciones').set('Authorization', bearer(educador.body.token))
      .send({ matriculaId: excepcion.body.id, nivel });
    const primera = await evaluar('Intermedio');
    expect(primera.status).toBe(201);
    expect((await evaluar('Alto')).body.puntaje).toBe(3);
    const historial = await connection.query('SELECT nivel FROM evaluaciones_historial WHERE evaluacion_id = $1 ORDER BY id', [primera.body.id]);
    expect(historial.rows.map(r => r.nivel)).toEqual(['Intermedio', 'Alto']);
    const baseEval='/api/evaluaciones/matricula/'+excepcion.body.id;
    expect((await request(app).get(baseEval).set('Authorization',bearer(educador.body.token))).body.puntaje).toBe(3);
    expect((await request(app).get(baseEval+'/historial').set('Authorization',bearer(educador.body.token))).body.map(e=>e.nivel)).toEqual(['Alto','Intermedio']);
    expect((await request(app).get(baseEval+'/historial').set('Authorization',bearer(ajeno.body.token))).status).toBe(403);
    const revision=await connection.query("SELECT count(*)::int AS n FROM outbox_notificaciones WHERE evento_tipo='EVALUACION_REGISTRADA' AND payload_json::jsonb->>'grupoId'=$1",[String(grupoId)]);
    expect(revision.rows[0].n).toBe(2);
    await evaluar('Alto');
    expect((await connection.query("SELECT count(*)::int AS n FROM outbox_notificaciones WHERE evento_tipo='EVALUACION_REGISTRADA' AND payload_json::jsonb->>'grupoId'=$1",[String(grupoId)])).rows[0].n).toBe(2);
    const observacion=await request(app).post('/api/observaciones').set('Authorization',bearer(educador.body.token))
      .send({ grupoId,estudianteId:matricula.estudiante_id,texto:'Avance cualitativo' });
    expect(observacion.status).toBe(201);
    expect((await request(app).get('/api/observaciones/grupo/'+grupoId).set('Authorization',bearer(educador.body.token))).body[0].id).toBe(observacion.body.id);
    expect((await request(app).get('/api/observaciones/grupo/'+grupoId).set('Authorization',bearer(ajeno.body.token))).status).toBe(403);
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
    const codigo = async tipo => leerCuerpo((await connection.query(`SELECT cuerpo FROM outbox_notificaciones
      WHERE destinatario_correo = $1 AND evento_tipo = $2 ORDER BY id DESC LIMIT 1`, [correo, tipo])).rows[0].cuerpo,tipo).split('\n').at(-1);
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
    const agregado = await request(app).get('/api/reportes').query(filtro).set('Authorization', direccion);
    expect(agregado.body.resumen).toEqual({ totalRegistros: 2, participantesUnicos: 2 });
    expect(agregado.body.tipo).toBe('agregado');
    expect(JSON.stringify(agregado.body)).not.toContain('Mateo');
    expect((await request(app).get('/api/reportes?tipo=detallado').set('Authorization',direccion)).status).toBe(403);
    const cuenta='reportes-'+crypto.randomUUID()+'@ejemplo.test';
    await connection.query("INSERT INTO usuarios (correo,password_hash,rol,nombres,apellidos,verificado_en,mfa_habilitado,mfa_secreto) VALUES ($1,$2,'administrativo','Prueba','Reportes',now(),1,$3)",[cuenta,await hashPassword(demoPassword),protegerMfa(jwtSecret,adminMfa)]);
    const challengeAdmin=await login(cuenta);
    const loginAdmin=await request(app).post('/api/auth/mfa/verificar').send({ mfaToken:challengeAdmin.body.mfaToken,codigo:generarCodigoTOTP(adminMfa) });
    expect(loginAdmin.status).toBe(200);
    const admin=bearer(loginAdmin.body.token);
    const vista = await request(app).get('/api/reportes').query(filtro).set('Authorization',admin);
    expect(vista.body.resumen).toEqual({ totalRegistros: 2, participantesUnicos: 2 });
    await expect(reporting.query('SELECT password_hash FROM usuarios')).rejects.toMatchObject({ code: '42501' });

    const archivo = (jobId,token=admin) => request(app).get('/api/reportes/trabajos/' + jobId + '/archivo').set('Authorization',token)
      .buffer().parse((res, callback) => {
        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      });
    const trabajoDireccion=await request(app).post('/api/reportes/trabajos').set('Authorization',direccion).send({ formato:'csv',filtros:filtro });
    expect(trabajoDireccion.body.tipo).toBe('agregado');
    expect(await conConexion(reporting, () => procesarReporte(db))).toBe(true);
    const csvDireccion=await archivo(trabajoDireccion.body.id,direccion);
    expect(csvDireccion.status).toBe(200);
    expect(csvDireccion.body.toString()).not.toMatch(/Mateo|Estudiante|Matrícula,Periodo/);
    expect((await archivo(trabajoDireccion.body.id,admin)).status).toBe(404);
    for (const formato of ['csv','xlsx','pdf']) {
      const job = await request(app).post('/api/reportes/trabajos').set('Authorization',admin).send({ formato, filtros: filtro });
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
    const pendientes=await request(app).get('/api/migracion/identidades').set('Authorization',ti);
    expect(pendientes.status).toBe(200);
    const identidad=pendientes.body.find(r=>r.numero_doc==='9900000001');
    expect(identidad).toBeDefined();
    const correoMarina='marina-'+crypto.randomUUID()+'@ejemplo.test';
    const registro=await request(app).post('/api/auth/registro').send({ correo:correoMarina,clave:demoPassword,rol:'estudiante',
      nombres:'Marina',apellidos:'Coral',fecha_nacimiento:'1994-02-03',tipo_doc:'CC',numero_doc:'9900-000001',genero:'Femenino',
      telefono:'3005555555',direccion:'Calle 6',barrio_zona:'Centro',ciudad_origen:'Pereira',version:'v1.0-2026',aceptaPrivacidad:true });
    expect(registro.status).toBe(201);
    const candidatos=await request(app).get('/api/migracion/identidades/'+identidad.id).set('Authorization',ti);
    expect(candidatos.body.candidatos).toHaveLength(1);
    const estudianteId=candidatos.body.candidatos[0].id;
    const vincular=()=>request(app).post('/api/migracion/identidades/'+identidad.id+'/vincular').set('Authorization',ti).send({estudianteId});
    expect((await vincular()).body.vinculados).toBe(1);
    expect((await vincular()).body.vinculados).toBe(0);
    const result=await connection.query("SELECT estudiante_id FROM historico_academico WHERE identidad_id=$1",[identidad.id]);
    expect(result.rows[0].estudiante_id).toBe(estudianteId);
    const todos=()=>request(app).get('/api/dashboard').query({ ciudadOrigen:'Pereira' }).set('Authorization',direccion);
    const antes=(await todos()).body.matricula;
    await connection.query("INSERT INTO matriculas (estudiante_id,grupo_id,periodo_id,solicitante_usuario_id,tipo_solicitante,estado) SELECT $1,g.id,g.periodo_id,u.id,'asistida','finalizada' FROM grupos g,usuarios u WHERE g.codigo='TEA-2026-2-ADU' AND u.correo=$2",[estudianteId,correo]);
    const despues=(await todos()).body.matricula;
    expect(despues.total_matriculas).toBe(antes.total_matriculas+1);
    expect(despues.participantes_unicos).toBe(antes.participantes_unicos);
  }, 20000);
});

describe('Guardian ownership and protected invitations', () => {
  it('creates a minor with individual consent, rejects ownership changes and revokes access at adulthood', async () => {
    const guardian=bearer((await login('acudiente@ejemplo.com')).body.token);
    const otroCorreo='acudiente-'+crypto.randomUUID()+'@ejemplo.test';
    const menor={ nombres:'Marta',apellidos:'Río',fecha_nacimiento:'2015-04-06',tipo_doc:'TI',numero_doc:'M-'+crypto.randomUUID().slice(0,10),
      telefono:'3000000000',direccion:'Calle 9',barrio_zona:'Centro',ciudad_origen:'Pereira',genero:'Femenino' };
    const registrar=d=>request(app).post('/api/mi/estudiantes').set('Authorization',guardian).send(d);
    expect((await registrar(menor)).status).toBe(400);
    const d={...menor,version:'v1.0-2026',aceptaPrivacidad:true};
    expect((await registrar({...d,acudiente_id:1})).status).toBe(400);
    const creado=await registrar(d);
    expect(creado.status).toBe(201);
    expect((await registrar(d)).status).toBe(409);
    const id=creado.body.estudiante.id;
    const editar=(token,body)=>request(app).patch('/api/mi/estudiantes/'+id).set('Authorization',token).send(body);
    const otro=await request(app).post('/api/auth/registro').send({...d,tipo_doc:'CC',numero_doc:crypto.randomUUID().slice(0,12),
      fecha_nacimiento:'1990-01-01',correo:otroCorreo,clave:demoPassword,rol:'acudiente'});
    expect(otro.status).toBe(201);
    const mensaje=await connection.query("SELECT cuerpo,evento_tipo,protegido FROM outbox_notificaciones WHERE destinatario_correo=$1",[otroCorreo]);
    expect(mensaje.rows[0].protegido).toBe(true);
    const token=leerCuerpo(mensaje.rows[0].cuerpo,'ACTIVACION').split('\n').at(-1);
    expect(mensaje.rows[0].cuerpo).not.toContain(token);
    expect((await request(app).post('/api/auth/activar').send({token})).status).toBe(200);
    const otroToken=bearer((await login(otroCorreo)).body.token);
    const proximas = '/api/mi/estudiantes/' + id + '/sesiones';
    const agenda = await request(app).get(proximas).set('Authorization', guardian);
    expect(agenda.status).toBe(200);
    expect(agenda.body).toEqual([]);
    expect((await request(app).get(proximas).set('Authorization', otroToken)).status).toBe(403);
    expect((await request(app).get(proximas)).status).toBe(401);
    expect((await editar(otroToken,{telefono:'3110000001'})).status).toBe(403);
    expect((await editar(guardian,{acudiente_id:99})).status).toBe(400);
    expect((await editar(guardian,{telefono:'3110000001'})).status).toBe(200);
    const listar=()=>request(app).get('/api/mi/estudiantes').set('Authorization',guardian);
    expect((await listar()).body.some(e=>e.id===id)).toBe(true);
    await connection.query("UPDATE estudiantes SET fecha_nacimiento=current_date-interval '18 years' WHERE id=$1",[id]);
    expect((await listar()).body.some(e=>e.id===id)).toBe(false);
    expect((await editar(guardian,{telefono:'3110000002'})).status).toBe(403);
  });

  it('exposes monitoring only to IT and expires or consumes an encrypted invitation exactly once', async () => {
    const correoTi='monitor-'+crypto.randomUUID()+'@ejemplo.test';
    await connection.query("INSERT INTO usuarios (correo,password_hash,rol,nombres,apellidos,verificado_en,mfa_habilitado,mfa_secreto) VALUES ($1,$2,'ti','Monitor','Prueba',now(),1,$3)",
      [correoTi,await hashPassword(demoPassword),protegerMfa(jwtSecret,'JBSWY3DPEHPK3PXP')]);
    const ti=await mfaDemo(correoTi,generarCodigoTOTP('JBSWY3DPEHPK3PXP'));
    const direccion=bearer((await login('direccion@lucytejada.gov.co')).body.token);
    for (const ruta of ['/api/auditoria?resultado=DENEGADO','/api/notificaciones']) {
      expect((await request(app).get(ruta).set('Authorization',direccion)).status).toBe(403);
      const respuesta=await request(app).get(ruta).set('Authorization',ti);
      expect(respuesta.status).toBe(200);
      expect(respuesta.headers['cache-control']).toBe('no-store');
      expect(JSON.stringify(respuesta.body)).not.toMatch(/cuerpo|password_hash|mfa_secreto|payload_json/);
    }
    const correo='invitado-'+crypto.randomUUID()+'@ejemplo.test';
    const invitado=await request(app).post('/api/usuarios').set('Authorization',ti)
      .send({correo,nombres:'Invitada',apellidos:'Prueba',rol:'educador'});
    expect(invitado.status).toBe(201);
    const obtener=async()=> (await connection.query("SELECT cuerpo,protegido FROM outbox_notificaciones WHERE destinatario_correo=$1 AND evento_tipo='ACTIVACION' ORDER BY id DESC LIMIT 1",[correo])).rows[0];
    const codigo=mensaje=>leerCuerpo(mensaje.cuerpo,'ACTIVACION').split('\n').at(-1);
    const inicial=await obtener();
    expect(inicial.protegido).toBe(true);
    await connection.query("UPDATE credenciales_un_uso SET vence_en=now()-interval '1 minute' WHERE usuario_id=$1",[invitado.body.id]);
    const activar=(token,clave)=>request(app).post('/api/auth/activar').send({token,clave});
    expect((await activar(codigo(inicial),demoPassword)).status).toBe(400);
    expect((await request(app).post('/api/auth/recuperar').send({correo})).status).toBe(202);
    const nueva=codigo(await obtener());
    expect(nueva).not.toBe(codigo(inicial));
    expect((await activar(nueva)).status).toBe(400);
    const resultados=await Promise.all([activar(nueva,demoPassword),activar(nueva,demoPassword)]);
    expect(resultados.map(r=>r.status).sort()).toEqual([200,400]);
    expect((await login(correo)).body.debeCambiarClave).toBe(false);
  },40000);
});

it('serializes competing IT deactivations while keeping one verified operator', async () => {
  const hash=await hashPassword(demoPassword);
  const secreto=protegerMfa(jwtSecret,'JBSWY3DPEHPK3PXP');
  const mail=['ti-primero-','ti-segundo-'].map(p=>p+crypto.randomUUID()+'@ejemplo.test');
  const { rows:cuentas }=await connection.query(`INSERT INTO usuarios
    (correo,password_hash,rol,nombres,apellidos,verificado_en,mfa_habilitado,mfa_secreto)
    SELECT unnest($1::text[]),$2,'ti','Prueba','TI',now(),1,$3 RETURNING id,correo`, [mail,hash,secreto]);
  await connection.query("UPDATE usuarios SET activo=0 WHERE rol='ti' AND NOT (correo=ANY($1::text[]))",[mail]);
  const [primero,segundo]=await Promise.all(cuentas.map(c=>mfaDemo(c.correo,generarCodigoTOTP('JBSWY3DPEHPK3PXP'))));
  const desactivar=(id,token)=>request(app).patch('/api/usuarios/'+id).set('Authorization',token).send({activo:false});
  const resultados=await Promise.all([desactivar(cuentas[1].id,primero),desactivar(cuentas[0].id,segundo)]);
  expect(resultados.filter(r=>r.status===200)).toHaveLength(1);
  expect(resultados.some(r=>[401,409].includes(r.status))).toBe(true);
  const verificacion=await connection.query("SELECT count(*)::int AS n FROM usuarios WHERE rol='ti' AND activo=1 AND verificado_en IS NOT NULL");
  expect(verificacion.rows[0].n).toBe(1);
});
