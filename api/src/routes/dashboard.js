import express from 'express';
import { db } from '../db/index.js';
import { asynchronous } from '../middleware/asynchronous.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';
import { filtrarAcademico } from '../services/filtrosAcademicos.js';

const router = express.Router();

router.get('/', autenticar, autorizarRoles(ROLES.ADMINISTRATIVO, ROLES.DIRECCION), asynchronous(async (req, res) => {
  const { where, whereGrupos, params } = filtrarAcademico(req.query);
  const { paneles } = await db.one(`
    WITH filtradas AS (
      SELECT m.*
      FROM matriculas_analiticas m JOIN grupos g ON g.id = m.grupo_id
      WHERE ${where}
    ), resumen AS (
      SELECT count(*) AS total_matriculas,count(DISTINCT participante) AS participantes_unicos,
        count(*) FILTER (WHERE estado = 'activa') AS activas,
        count(*) FILTER (WHERE estado IN ('activa','finalizada')) AS permanecen,
        count(*) FILTER (WHERE estado = 'retirada') AS retirados,
        count(*) FILTER (WHERE estado = 'perdida_cupo') AS perdida_cupo
      FROM filtradas
    ), geografica AS (
      SELECT barrio_zona,ciudad_origen,count(DISTINCT participante) AS participantes_unicos
      FROM filtradas GROUP BY barrio_zona,ciudad_origen
    ), asistencias_actuales AS (
      SELECT count(*) AS total_registros, count(*) FILTER (WHERE a.estado = 'Presente') AS presentes,
        count(*) FILTER (WHERE a.estado = 'Ausente') AS ausentes
      FROM asistencias a JOIN sesiones s ON s.id = a.sesion_id WHERE s.estado = 'realizada'
        AND EXISTS (SELECT 1 FROM filtradas m WHERE m.id = a.matricula_id
          OR (a.matricula_id IS NULL AND m.participante = a.estudiante_id::text AND m.id > 0 AND m.grupo_id = s.grupo_id))
    ), asistencia AS (
      SELECT a.total_registros + coalesce(h.presentes + h.ausentes, 0) AS total_registros,
        a.presentes + coalesce(h.presentes, 0) AS presentes, a.ausentes + coalesce(h.ausentes, 0) AS ausentes
      FROM asistencias_actuales a CROSS JOIN (SELECT sum(presentes) AS presentes, sum(ausentes) AS ausentes FROM filtradas) h
    ), desempeno AS (
      SELECT count(nivel) AS evaluaciones_registradas,
        round(avg(CASE nivel WHEN 'Bajo' THEN 1 WHEN 'Intermedio' THEN 2 WHEN 'Alto' THEN 3 END), 2) AS promedio_puntaje,
        count(*) FILTER (WHERE nivel = 'Alto') AS nivel_alto,
        count(*) FILTER (WHERE nivel = 'Intermedio') AS nivel_intermedio,
        count(*) FILTER (WHERE nivel = 'Bajo') AS nivel_bajo
      FROM filtradas
    ), ocupadas AS (
      SELECT grupo_id,count(*) AS total FROM filtradas WHERE estado = 'activa' GROUP BY grupo_id
    ), programas AS (
      SELECT p.id,p.codigo,p.nombre,count(g.id) AS total_grupos,coalesce(sum(g.cupos),0) AS cupos_totales,
        coalesce(sum(o.total),0) AS cupos_ocupados
      FROM programas p JOIN grupos g ON g.programa_id = p.id LEFT JOIN ocupadas o ON o.grupo_id = g.id
      WHERE ${whereGrupos} GROUP BY p.id
    )
    SELECT json_build_object(
      'matricula', json_build_object('total_matriculas', r.total_matriculas, 'participantes_unicos', r.participantes_unicos, 'activas', r.activas),
      'distribucionGeografica', coalesce((SELECT json_agg(g ORDER BY g.participantes_unicos DESC, g.barrio_zona) FROM geografica g), '[]'),
      'asistencia', to_jsonb(a) || jsonb_build_object('porcentaje_asistencia', coalesce(round(a.presentes * 100.0 / nullif(a.total_registros,0),2),0)),
      'desempeno', row_to_json(d),
      'programas', coalesce((SELECT json_agg(p ORDER BY p.cupos_ocupados DESC, p.nombre) FROM programas p), '[]'),
      'permanencia', json_build_object('total', r.total_matriculas, 'permanecen', r.permanecen, 'retirados', r.retirados,
        'perdida_cupo', r.perdida_cupo, 'tasa_permanencia', coalesce(round(r.permanecen * 100.0 / nullif(r.total_matriculas,0),2),0))
    ) AS paneles FROM resumen r CROSS JOIN asistencia a CROSS JOIN desempeno d
  `, ...params);
  res.json(paneles);
}));

export default router;
