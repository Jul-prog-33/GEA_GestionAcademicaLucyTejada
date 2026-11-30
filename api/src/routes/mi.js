import { z } from 'zod';
import { AppError } from '../errors.js';
import { domicilio, validar } from '../validators.js';
import { auditarGestion } from '../services/gestion.js';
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

  const asistenciaResumen = await db.one(`
    SELECT
      SUM(CASE WHEN a.estado = 'Presente' THEN 1 ELSE 0 END) AS presentes,
      SUM(CASE WHEN a.estado = 'Ausente' THEN 1 ELSE 0 END) AS ausentes,
      COUNT(*) AS total_sesiones_realizadas
    FROM asistencias a
    JOIN sesiones s ON s.id = a.sesion_id
    WHERE a.estudiante_id = $1 AND s.estado = 'realizada'
  `, estudianteId);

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
    WHERE o.estudiante_id = $1
    ORDER BY o.fecha DESC, o.id DESC
  `, estudianteId);

  const historico = await db.all(`SELECT h.id,p.nombre AS periodo,g.codigo AS grupo,l.procedencia,
    h.estado,h.nivel,h.presentes,h.ausentes FROM historico_academico h JOIN periodos p ON p.id = h.periodo_id
    JOIN grupos g ON g.id = h.grupo_id JOIN migracion_lotes l ON l.id = h.lote_id
    WHERE h.estudiante_id = $1 ORDER BY p.fecha_inicio DESC,h.id DESC`, estudianteId);
  res.json({ estudiante, matriculas, asistenciaResumen, evaluaciones, observaciones, historico });
}));

export default router;