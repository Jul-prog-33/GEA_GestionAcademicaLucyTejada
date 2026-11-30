import { offset,paginacion } from '../services/gestion.js';
import { exigirMatricula } from '../services/lecturaAcademica.js';
import express from 'express';
import { z } from 'zod';
import { asynchronous } from '../middleware/asynchronous.js';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';
import { AppError } from '../errors.js';
import { grupoEditable } from '../services/seguimiento.js';
import { auditarGestion } from '../services/gestion.js';
import { idNumero, validar } from '../validators.js';
import { publicadorEventos } from '../observers/PublicadorEventos.js';

const router = express.Router();
const ESCALA = { Bajo: 1, Intermedio: 2, Alto: 3 };

const lectura = autorizarRoles(ROLES.ADMINISTRATIVO,ROLES.EDUCADOR,ROLES.ESTUDIANTE,ROLES.ACUDIENTE);
for (const historial of [false,true]) {
 router.get('/matricula/:matriculaId'+(historial?'/historial':''),autenticar,lectura,asynchronous(async (req,res) => {
  const id=validar(idNumero,req.params.matriculaId);
  await exigirMatricula(req,id);
  if (!historial) return res.json(await db.one('SELECT * FROM evaluaciones WHERE matricula_id=$1',id) ?? null);
  const q=validar(paginacion,req.query);
  res.json(await db.all(`SELECT h.* FROM evaluaciones_historial h JOIN evaluaciones e ON e.id=h.evaluacion_id
    WHERE e.matricula_id=$1 ORDER BY h.id DESC LIMIT $2 OFFSET $3`,id,q.limite,offset(q)));
 }));
}

router.post('/', autenticar, autorizarRoles(ROLES.EDUCADOR), asynchronous(async (req, res) => {
  const d = validar(z.object({ matriculaId: idNumero, nivel: z.enum(['Bajo', 'Intermedio', 'Alto']),
    comentario: z.string().trim().max(4000).default('') }), req.body);
  const evaluacion = await db.transaction(async () => {
    const referencia = await db.one('SELECT grupo_id FROM matriculas WHERE id = $1', d.matriculaId);
    if (!referencia) throw new AppError(404, 'Matrícula no encontrada');
    const { grupo } = await grupoEditable(req, referencia.grupo_id);
    const mat = await db.one('SELECT * FROM matriculas WHERE id = $1 FOR UPDATE', d.matriculaId);
    if (mat.estado === 'retirada') throw new AppError(409, 'La matrícula está retirada');
    const previa = await db.one('SELECT * FROM evaluaciones WHERE matricula_id = $1', mat.id);
    if (previa?.nivel === d.nivel && previa.comentario === d.comentario) return previa;
    const actual = await db.one(`INSERT INTO evaluaciones (matricula_id, estudiante_id, grupo_id, periodo_id, educador_id, nivel, puntaje, comentario)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (matricula_id) DO UPDATE SET nivel = excluded.nivel,
        puntaje = excluded.puntaje, comentario = excluded.comentario, educador_id = excluded.educador_id
      RETURNING *`, mat.id, mat.estudiante_id, mat.grupo_id, mat.periodo_id, req.user.id, d.nivel, ESCALA[d.nivel], d.comentario);
    const revision = await db.one('INSERT INTO evaluaciones_historial (evaluacion_id,educador_id,nivel,comentario) VALUES ($1,$2,$3,$4) RETURNING id',
      actual.id, req.user.id, d.nivel, d.comentario);
    await auditarGestion(req, previa ? 'EVALUACION_MODIFICADA' : 'EVALUACION_REGISTRADA', 'evaluacion', actual.id);
    const estudiante = await db.one('SELECT id,nombres,apellidos FROM estudiantes WHERE id = $1', mat.estudiante_id);
    await publicadorEventos.emitir('EVALUACION_REGISTRADA', { estudiante, grupo, detalle: { nivel: d.nivel, revision:revision.id, evaluacionId:actual.id }, db });
    return actual;
  });
  res.status(201).json(evaluacion);
}));
export default router;
