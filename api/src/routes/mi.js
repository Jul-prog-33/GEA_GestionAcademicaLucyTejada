import { vigenciaEnSesion } from '../services/lecturaAcademica.js';
import { estudiante } from './personas.js';
import { calcularEdad } from '../services/ValidadorMatricula.js';
import { idNumero, textoCorto } from '../validators.js';
import { z } from 'zod';
import { AppError } from '../errors.js';
import { domicilio, validar } from '../validators.js';
import { auditarGestion, offset, paginacion } from '../services/gestion.js';
import { asynchronous } from '../middleware/asynchronous.js';
import express from 'express';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles, verificarPropiedadEstudiante } from '../middleware/auth.js';
import { ROLES } from '../roles.js';

const router = express.Router();

const consultarHistorial = autorizarRoles(ROLES.ESTUDIANTE, ROLES.ACUDIENTE, ROLES.ADMINISTRATIVO);

const miPerfil = autorizarRoles(ROLES.ESTUDIANTE, ROLES.ACUDIENTE);
const perfilTabla = req => req.user.rol === ROLES.ESTUDIANTE ? 'estudiantes' : 'acudientes';

router.get('/perfil', autenticar, miPerfil, asynchronous(async (req, res) => {
  const row = await db.one(`SELECT telefono,direccion,barrio_zona,ciudad_origen
    FROM ${perfilTabla(req)} WHERE usuario_id = $1`, req.user.id);
  if (!row) throw new AppError(404, 'Perfil académico no encontrado');
  res.json(row);
}));

router.patch('/perfil', autenticar, miPerfil, asynchronous(async (req, res) => {
  const d = validar(domicilio.partial(), req.body);
  const row = await db.transaction(async () => {
    const tabla = perfilTabla(req);
    const result = await db.one(`UPDATE ${tabla} SET telefono = COALESCE($1,telefono), direccion = COALESCE($2,direccion),
      barrio_zona = COALESCE($3,barrio_zona), ciudad_origen = COALESCE($4,ciudad_origen)
      WHERE usuario_id = $5 RETURNING id,telefono,direccion,barrio_zona,ciudad_origen`,
      d.telefono,d.direccion,d.barrio_zona,d.ciudad_origen,req.user.id);
    if (!result) throw new AppError(404, 'Perfil académico no encontrado');
    await auditarGestion(req, 'CONTACTO_ACTUALIZADO', tabla, result.id);
    return result;
  });
  res.json(row);
}));

const acudiente = autorizarRoles(ROLES.ACUDIENTE);
const permiso = { version: textoCorto, aceptaPrivacidad: z.literal(true) };
const menor = estudiante.omit({ correo: true, acudiente_id: true });
const edicionMenor = menor.omit({ tipo_doc:true, numero_doc:true, fecha_nacimiento:true }).partial().strict();

async function guardarAutorizacion(req, id, acudienteId, version) {
  if (!await db.one('SELECT version FROM politicas_privacidad WHERE vigente = 1 AND version = $1 FOR SHARE', version)) {
    throw new AppError(409, 'Autorice el tratamiento de datos con la política vigente');
  }
  const inserted = await db.run(`INSERT INTO autorizaciones_menor (estudiante_id,acudiente_id,version)
    VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`,id,acudienteId,version);
  await db.run('UPDATE estudiantes SET acepto_privacidad_version=$1 WHERE id=$2 AND acudiente_id=$3',version,id,acudienteId);
  if (inserted.rowCount) await auditarGestion(req,'AUTORIZACION_MENOR','estudiante',id,{ version });
}

async function acudienteActual(req) {
  const a = await db.one(`SELECT a.id FROM acudientes a JOIN usuarios u ON u.id=a.usuario_id
    WHERE u.id=$1 AND u.rol='acudiente' AND u.activo=1 AND u.verificado_en IS NOT NULL AND a.activo=1 FOR SHARE OF a,u`,req.user.id);
  if (!a) throw new AppError(403,'El acudiente no está habilitado');
  return a.id;
}
async function menorPropio(id, acudienteId) {
  const est = await db.one(`SELECT * FROM estudiantes WHERE id=$1 AND acudiente_id=$2 AND usuario_id IS NULL
    AND fecha_nacimiento > current_date - interval '18 years' FOR UPDATE`,id,acudienteId);
  if (!est) throw new AppError(403,'El estudiante no está vinculado a su cuenta');
  return est;
}

router.post('/estudiantes', autenticar, acudiente, asynchronous(async (req,res) => {
  const d = validar(menor.extend(permiso).strict(),req.body);
  const edad = calcularEdad(d.fecha_nacimiento);
  if (edad < 4 || edad >= 18) throw new AppError(400,'El estudiante debe tener entre 4 y 17 años');
  const estudiante = await db.transaction(async () => {
    const id = await acudienteActual(req);
    const row = await db.one(`INSERT INTO estudiantes (acudiente_id,nombres,apellidos,tipo_doc,numero_doc,fecha_nacimiento,
      genero,telefono,direccion,barrio_zona,ciudad_origen)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      id,d.nombres,d.apellidos,d.tipo_doc,d.numero_doc,d.fecha_nacimiento,d.genero,d.telefono,d.direccion,d.barrio_zona,d.ciudad_origen);
    await guardarAutorizacion(req,row.id,id,d.version);
    await auditarGestion(req,'ESTUDIANTE_CREADO','estudiante',row.id);
    return row;
  });
  res.status(201).json({ estudiante });
}));

router.patch('/estudiantes/:id', autenticar, acudiente, asynchronous(async (req,res) => {
  const id = validar(idNumero,req.params.id);
  const d = validar(edicionMenor,req.body);
  const campos = Object.keys(d);
  if (!campos.length) throw new AppError(400,'Envíe al menos un campo');
  const row = await db.transaction(async () => {
    const acudienteId = await acudienteActual(req);
    await menorPropio(id,acudienteId);
    if (!await db.one(`SELECT 1 FROM autorizaciones_menor a JOIN politicas_privacidad p ON p.version=a.version
      WHERE a.estudiante_id=$1 AND a.acudiente_id=$2 AND p.vigente=1 FOR SHARE OF p`,id,acudienteId)) {
      throw new AppError(409,'Autorice el tratamiento de datos del menor con la política vigente');
    }
    const set = campos.map((campo,i) => campo + '=$' + (i+2)).join(',');
    const actualizado = await db.one(`UPDATE estudiantes SET ${set} WHERE id=$1 RETURNING *`,id,...campos.map(c => d[c]));
    await auditarGestion(req,'ESTUDIANTE_ACTUALIZADO','estudiante',id);
    return actualizado;
  });
  res.json(row);
}));

router.post('/estudiantes/:id/autorizar', autenticar, acudiente, asynchronous(async (req,res) => {
  const id = validar(idNumero,req.params.id);
  const { version } = validar(z.object(permiso).strict(),req.body);
  await db.transaction(async () => {
    const acudienteId = await acudienteActual(req);
    await menorPropio(id,acudienteId);
    await guardarAutorizacion(req,id,acudienteId,version);
  });
  res.status(204).end();
}));

router.get('/estudiantes', autenticar, consultarHistorial, asynchronous(async (req, res) => {
  if (req.user.rol === ROLES.ESTUDIANTE) {
    return res.json(await db.all('SELECT * FROM estudiantes WHERE usuario_id = $1', req.user.id));
  }
  if (req.user.rol === ROLES.ACUDIENTE) {
    return res.json(await db.all(`
      SELECT e.* FROM estudiantes e
      JOIN acudientes a ON a.id = e.acudiente_id
      WHERE a.usuario_id = $1 AND a.activo = 1 AND e.fecha_nacimiento > (CURRENT_DATE - interval '18 years')
    `, req.user.id));
  }
  return res.json(await db.all('SELECT * FROM estudiantes ORDER BY id DESC LIMIT 100'));
}));

router.get('/estudiantes/:estudianteId/sesiones', autenticar, miPerfil,
  verificarPropiedadEstudiante(req => req.params.estudianteId), asynchronous(async (req, res) => {
    const estudianteId = Number(req.params.estudianteId);
    const sesiones = await db.all(`
      WITH estudiante_grupos AS (
        SELECT g.id AS grupo_id, g.codigo, g.salon, p.nombre AS programa_nombre,
          per.fecha_inicio, per.fecha_fin
        FROM matriculas m JOIN grupos g ON g.id=m.grupo_id JOIN programas p ON p.id=g.programa_id
        JOIN periodos per ON per.id=g.periodo_id
        WHERE m.estudiante_id=$1 AND m.estado='activa' AND g.activo=1
      ), fechas AS (
        SELECT eg.*, d::date AS fecha FROM estudiante_grupos eg
        CROSS JOIN LATERAL generate_series(
          GREATEST((now() AT TIME ZONE 'America/Bogota')::date, eg.fecha_inicio)::timestamp,
          LEAST((now() AT TIME ZONE 'America/Bogota')::date + 7, eg.fecha_fin)::timestamp,
          interval '1 day') AS gs(d)
      ), agenda AS (
        SELECT s.id, s.fecha, s.hora_inicio, s.hora_fin, g.codigo AS grupo_codigo, g.salon,
          p.nombre AS programa_nombre
        FROM sesiones s JOIN grupos g ON g.id=s.grupo_id JOIN programas p ON p.id=g.programa_id
        WHERE s.estado='programada' AND g.activo=1
          AND EXISTS (SELECT 1 FROM matriculas m WHERE m.estudiante_id=$1 AND m.grupo_id=s.grupo_id AND m.estado='activa')
          AND s.fecha + s.hora_inicio >= (now() AT TIME ZONE 'America/Bogota')
          AND s.fecha + s.hora_inicio < (now() AT TIME ZONE 'America/Bogota') + interval '7 days'
        UNION ALL
        SELECT -(((f.grupo_id::bigint * 1000000) + (f.fecha - DATE '2000-01-01')) % 2147483647)::int,
          f.fecha, h.inicio, h.fin, f.codigo, f.salon, f.programa_nombre
        FROM fechas f JOIN horarios_grupo h ON h.grupo_id=f.grupo_id
          AND h.dia=extract(isodow FROM f.fecha)
        WHERE (f.fecha + h.inicio) >= (now() AT TIME ZONE 'America/Bogota')
          AND (f.fecha + h.inicio) < (now() AT TIME ZONE 'America/Bogota') + interval '7 days'
          AND NOT EXISTS (SELECT 1 FROM sesiones s WHERE s.grupo_id=f.grupo_id
            AND coalesce(s.fecha_recurrencia,s.fecha)=f.fecha
            AND coalesce(s.inicio_recurrencia,s.hora_inicio)=h.inicio
            AND coalesce(s.fin_recurrencia,s.hora_fin)=h.fin)
      )
      SELECT id, fecha, to_char(hora_inicio, 'HH24:MI') AS hora_inicio,
        to_char(hora_fin, 'HH24:MI') AS hora_fin, grupo_codigo, salon, programa_nombre
      FROM agenda
      ORDER BY fecha, hora_inicio, id LIMIT 100
    `, estudianteId);
    res.json(sesiones);
  }));

const asistenciasElegibles = `
      SELECT DISTINCT s.id FROM sesiones s JOIN matriculas m ON m.grupo_id=s.grupo_id
      WHERE m.estudiante_id=$1 AND s.estado<>'cancelada'
        AND (s.fecha+s.hora_inicio) AT TIME ZONE 'America/Bogota'<=now() AND (${vigenciaEnSesion})
      UNION SELECT a.sesion_id FROM asistencias a JOIN sesiones s ON s.id=a.sesion_id
        WHERE a.estudiante_id=$1 AND s.estado='realizada'
`;

router.get('/estudiantes/:estudianteId/asistencias', autenticar, consultarHistorial,
  verificarPropiedadEstudiante(req => req.params.estudianteId), asynchronous(async (req, res) => {
    const student = Number(req.params.estudianteId);
    const query = validar(paginacion, req.query);
    res.json(await db.all(`
      WITH elegibles AS (${asistenciasElegibles})
      SELECT s.id, s.fecha, to_char(s.hora_inicio, 'HH24:MI') AS hora_inicio,
        p.nombre AS programa_nombre, g.codigo AS grupo_codigo, a.estado
      FROM elegibles ev JOIN sesiones s ON s.id = ev.id
      JOIN grupos g ON g.id = s.grupo_id JOIN programas p ON p.id = g.programa_id
      LEFT JOIN asistencias a ON a.sesion_id = s.id AND a.estudiante_id = $1
      ORDER BY s.fecha DESC, s.hora_inicio DESC, s.id DESC LIMIT $2 OFFSET $3
    `, student, query.limite, offset(query)));
  }));

router.get('/hoja-vida/:estudianteId', autenticar, consultarHistorial, verificarPropiedadEstudiante((req) => req.params.estudianteId), asynchronous(async (req, res) => {
  const estudianteId = Number(req.params.estudianteId);
  const estudiante = await db.one('SELECT * FROM estudiantes WHERE id = $1', estudianteId);
  if (!estudiante) return res.status(404).json({ error: 'Estudiante no encontrado' });

  const matriculas = await db.all(`
    SELECT m.*, g.codigo AS grupo_codigo, g.horario_texto, g.salon, p.nombre AS programa_nombre, per.nombre AS periodo_nombre
    FROM matriculas m
    JOIN grupos g ON g.id = m.grupo_id
    JOIN programas p ON p.id = g.programa_id
    JOIN periodos per ON per.id = m.periodo_id
    WHERE m.estudiante_id = $1
    ORDER BY m.creado_en DESC
  `, estudianteId);

  const asistenciaResumen = await db.one(`WITH elegibles AS (${asistenciasElegibles}), conteo AS (
      SELECT count(*)::int AS elegibles,count(a.id)::int AS registrados,
        count(*) FILTER (WHERE a.estado='Presente')::int AS presentes,
        count(*) FILTER (WHERE a.estado='Ausente')::int AS ausentes
      FROM elegibles s LEFT JOIN asistencias a ON a.sesion_id=s.id AND a.estudiante_id=$1
    ) SELECT *, registrados AS total_sesiones_realizadas,elegibles-registrados AS sin_registrar,
      round(presentes*100.0/nullif(registrados,0),2)::float AS porcentaje_asistencia FROM conteo`, estudianteId);

  const evaluaciones = await db.all(`
    SELECT ev.*, per.nombre AS periodo_nombre, p.nombre AS programa_nombre
    FROM evaluaciones ev
    JOIN periodos per ON per.id = ev.periodo_id
    JOIN grupos g ON g.id = ev.grupo_id
    JOIN programas p ON p.id = g.programa_id
    WHERE ev.estudiante_id = $1
    ORDER BY ev.creado_en DESC
  `, estudianteId);

  const observaciones = await db.all(`
    SELECT o.*, u.nombres || ' ' || u.apellidos AS educador_nombre, g.codigo AS grupo_codigo
    FROM observaciones o
    JOIN usuarios u ON u.id = o.educador_id
    JOIN grupos g ON g.id = o.grupo_id
    WHERE o.estudiante_id = $1 AND ($2::text <> 'acudiente' OR o.visible_acudiente)
    ORDER BY o.fecha DESC, o.id DESC
  `, estudianteId, req.user.rol);

  const historico = await db.all(`SELECT h.id,p.nombre AS periodo,g.codigo AS grupo,l.procedencia,
    h.estado,h.nivel,h.presentes,h.ausentes FROM historico_academico h JOIN periodos p ON p.id = h.periodo_id
    JOIN grupos g ON g.id = h.grupo_id JOIN migracion_lotes l ON l.id = h.lote_id
    WHERE h.estudiante_id = $1 ORDER BY p.fecha_inicio DESC,h.id DESC`, estudianteId);
  res.json({ estudiante, matriculas, asistenciaResumen, evaluaciones, observaciones, historico });
}));

export default router;
