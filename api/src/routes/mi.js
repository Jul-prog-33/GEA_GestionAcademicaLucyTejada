import express from 'express';
import { db } from '../db/index.js';
import { autenticar, verificarPropiedadEstudiante } from '../middleware/auth.js';
import { ROLES } from '../roles.js';

const router = express.Router();

router.get('/estudiantes', autenticar, (req, res) => {
  if (req.user.rol === ROLES.ESTUDIANTE) {
    return res.json(db.prepare('SELECT * FROM estudiantes WHERE usuario_id = ?').all(req.user.id));
  }
  if (req.user.rol === ROLES.ACUDIENTE) {
    return res.json(db.prepare(`
      SELECT e.* FROM estudiantes e
      JOIN acudientes a ON a.id = e.acudiente_id
      WHERE a.usuario_id = ?
    `).all(req.user.id));
  }
  return res.json(db.prepare('SELECT * FROM estudiantes ORDER BY id DESC LIMIT 100').all());
});

router.get('/hoja-vida/:estudianteId', autenticar, verificarPropiedadEstudiante((req) => req.params.estudianteId), (req, res) => {
  const estudianteId = Number(req.params.estudianteId);
  const estudiante = db.prepare('SELECT * FROM estudiantes WHERE id = ?').get(estudianteId);
  if (!estudiante) return res.status(404).json({ error: 'Estudiante no encontrado' });

  const matriculas = db.prepare(`
    SELECT m.*, g.codigo AS grupo_codigo, g.horario_texto, g.salon, p.nombre AS programa_nombre, per.nombre AS periodo_nombre
    FROM matriculas m
    JOIN grupos g ON g.id = m.grupo_id
    JOIN programas p ON p.id = g.programa_id
    JOIN periodos per ON per.id = m.periodo_id
    WHERE m.estudiante_id = ?
    ORDER BY m.creado_en DESC
  `).all(estudianteId);

  const asistenciaResumen = db.prepare(`
    SELECT
      SUM(CASE WHEN a.estado = 'Presente' THEN 1 ELSE 0 END) AS presentes,
      SUM(CASE WHEN a.estado = 'Ausente' THEN 1 ELSE 0 END) AS ausentes,
      COUNT(*) AS total_sesiones_realizadas
    FROM asistencias a
    JOIN sesiones s ON s.id = a.sesion_id
    WHERE a.estudiante_id = ? AND s.estado = 'realizada'
  `).get(estudianteId);

  const evaluaciones = db.prepare(`
    SELECT ev.*, per.nombre AS periodo_nombre, p.nombre AS programa_nombre
    FROM evaluaciones ev
    JOIN periodos per ON per.id = ev.periodo_id
    JOIN grupos g ON g.id = ev.grupo_id
    JOIN programas p ON p.id = g.programa_id
    WHERE ev.estudiante_id = ?
    ORDER BY ev.creado_en DESC
  `).all(estudianteId);

  const observaciones = db.prepare(`
    SELECT o.*, u.nombres || ' ' || u.apellidos AS educador_nombre, g.codigo AS grupo_codigo
    FROM observaciones o
    JOIN usuarios u ON u.id = o.educador_id
    JOIN grupos g ON g.id = o.grupo_id
    WHERE o.estudiante_id = ?
    ORDER BY o.fecha DESC, o.id DESC
  `).all(estudianteId);

  res.json({ estudiante, matriculas, asistenciaResumen, evaluaciones, observaciones });
});

export default router;