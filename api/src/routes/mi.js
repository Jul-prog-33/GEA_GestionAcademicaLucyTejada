import { asynchronous } from '../middleware/asynchronous.js';
import express from 'express';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles, verificarPropiedadEstudiante } from '../middleware/auth.js';
import { ROLES } from '../roles.js';

const router = express.Router();

const consultarHistorial = autorizarRoles(ROLES.ESTUDIANTE, ROLES.ACUDIENTE, ROLES.ADMINISTRATIVO);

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

router.get('/hoja-vida/:estudianteId', autenticar, consultarHistorial, autorizarRoles, verificarPropiedadEstudiante((req) => req.params.estudianteId), asynchronous(async (req, res) => {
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