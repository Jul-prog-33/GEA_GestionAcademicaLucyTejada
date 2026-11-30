import { asynchronous } from '../middleware/asynchronous.js';
import express from 'express';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';
import { publicadorEventos } from '../observers/PublicadorEventos.js';

const router = express.Router();
const ESCALA = { Bajo: 1, Intermedio: 2, Alto: 3 };

router.post('/', autenticar, autorizarRoles(ROLES.EDUCADOR, ROLES.ADMINISTRATIVO), asynchronous(async (req, res) => {
  const { matriculaId, nivel, comentario = '' } = req.body || {};
  if (!matriculaId || !ESCALA[nivel]) {
    return res.status(400).json({ error: 'matriculaId y nivel válido (Bajo, Intermedio, Alto) son obligatorios' });
  }

  const mat = await db.one('SELECT * FROM matriculas WHERE id = $1', Number(matriculaId));
  if (!mat) return res.status(404).json({ error: 'Matrícula no encontrada' });

  await db.run(`
    INSERT INTO evaluaciones (matricula_id, estudiante_id, grupo_id, periodo_id, educador_id, nivel, puntaje, comentario)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    ON CONFLICT (matricula_id)
    DO UPDATE SET nivel = excluded.nivel, puntaje = excluded.puntaje, comentario = excluded.comentario, educador_id = excluded.educador_id
  `, mat.id, mat.estudiante_id, mat.grupo_id, mat.periodo_id, req.user.id, nivel, ESCALA[nivel], comentario.trim());

  const evaluacion = await db.one('SELECT * FROM evaluaciones WHERE matricula_id = $1', mat.id);
  const estudiante = await db.one('SELECT * FROM estudiantes WHERE id = $1', mat.estudiante_id);
  const grupo = await db.one('SELECT * FROM grupos WHERE id = $1', mat.grupo_id);

  await publicadorEventos.emitir('EVALUACION_REGISTRADA', {
    estudiante,
    grupo,
    detalle: { nivel, puntaje: ESCALA[nivel] },
    db
  });

  res.status(201).json(evaluacion);
}));

export default router;