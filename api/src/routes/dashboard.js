import express from 'express';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';

const router = express.Router();

router.get('/', autenticar, autorizarRoles(ROLES.ADMINISTRATIVO, ROLES.DIRECCION, ROLES.TI), (req, res) => {
  const { periodoId } = req.query;
  const filtroPeriodo = periodoId ? 'AND m.periodo_id = @periodoId' : '';
  const params = periodoId ? { periodoId: Number(periodoId) } : {};

  // 1. Panel de Matrícula
  const matricula = db.prepare(`
    SELECT
      COUNT(*) AS total_matriculas,
      COUNT(DISTINCT m.estudiante_id) AS participantes_unicos,
      SUM(CASE WHEN m.estado = 'activa' THEN 1 ELSE 0 END) AS activas
    FROM matriculas m
    WHERE 1=1 ${filtroPeriodo}
  `).get(params);

  // 2. Panel de Distribución Geográfica (agregado por barrio/zona, sin domicilios individuales)
  const distribucionGeografica = db.prepare(`
    SELECT e.barrio_zona, e.ciudad_origen, COUNT(DISTINCT m.estudiante_id) AS participantes_unicos
    FROM matriculas m
    JOIN estudiantes e ON e.id = m.estudiante_id
    WHERE 1=1 ${filtroPeriodo}
    GROUP BY e.barrio_zona, e.ciudad_origen
    ORDER BY participantes_unicos DESC
  `).all(params);

  // 3. Panel de Asistencia (excluye sesiones canceladas)
  const asistencia = db.prepare(`
    SELECT
      COUNT(*) AS total_registros,
      SUM(CASE WHEN a.estado = 'Presente' THEN 1 ELSE 0 END) AS presentes,
      SUM(CASE WHEN a.estado = 'Ausente' THEN 1 ELSE 0 END) AS ausentes,
      ROUND(
        CASE WHEN COUNT(*) > 0
          THEN (SUM(CASE WHEN a.estado = 'Presente' THEN 1 ELSE 0 END) * 100.0) / COUNT(*)
          ELSE 0 END, 2
      ) AS porcentaje_asistencia
    FROM asistencias a
    JOIN sesiones s ON s.id = a.sesion_id
    JOIN grupos g ON g.id = s.grupo_id
    WHERE s.estado = 'realizada'
    ${periodoId ? 'AND g.periodo_id = @periodoId' : ''}
  `).get(params);

  // 4. Panel de Desempeño (escala 1-3, excluye no registradas)
  const desempeno = db.prepare(`
    SELECT
      COUNT(*) AS evaluaciones_registradas,
      ROUND(AVG(puntaje), 2) AS promedio_puntaje,
      SUM(CASE WHEN nivel = 'Alto' THEN 1 ELSE 0 END) AS nivel_alto,
      SUM(CASE WHEN nivel = 'Intermedio' THEN 1 ELSE 0 END) AS nivel_intermedio,
      SUM(CASE WHEN nivel = 'Bajo' THEN 1 ELSE 0 END) AS nivel_bajo
    FROM evaluaciones
    WHERE 1=1 ${periodoId ? 'AND periodo_id = @periodoId' : ''}
  `).get(params);

  // 5. Panel de Programas (ocupación y demanda)
  const programas = db.prepare(`
    SELECT
      p.id, p.codigo, p.nombre,
      COUNT(DISTINCT g.id) AS total_grupos,
      COALESCE(SUM(g.cupos), 0) AS cupos_totales,
      COALESCE(SUM(g.cupos_ocupados), 0) AS cupos_ocupados
    FROM programas p
    LEFT JOIN grupos g ON g.programa_id = p.id ${periodoId ? 'AND g.periodo_id = @periodoId' : ''}
    GROUP BY p.id
    ORDER BY cupos_ocupados DESC, p.nombre ASC
  `).all(params);

  // 6. Panel de Permanencia y Deserción
  const permanencia = db.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN m.estado IN ('activa', 'finalizada') THEN 1 ELSE 0 END) AS permanecen,
      SUM(CASE WHEN m.estado = 'retirada' THEN 1 ELSE 0 END) AS retirados,
      SUM(CASE WHEN m.estado = 'perdida_cupo' THEN 1 ELSE 0 END) AS perdida_cupo,
      ROUND(
        CASE WHEN COUNT(*) > 0
          THEN (SUM(CASE WHEN m.estado IN ('activa', 'finalizada') THEN 1 ELSE 0 END) * 100.0) / COUNT(*)
          ELSE 0 END, 2
      ) AS tasa_permanencia
    FROM matriculas m
    WHERE 1=1 ${filtroPeriodo}
  `).get(params);

  res.json({
    matricula,
    distribucionGeografica,
    asistencia,
    desempeno,
    programas,
    permanencia
  });
});

export default router;