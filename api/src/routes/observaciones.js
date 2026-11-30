import { offset,paginacion } from '../services/gestion.js';
import { exigirGrupo } from './grupos.js';
import express from 'express';
import { z } from 'zod';
import { asynchronous } from '../middleware/asynchronous.js';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';
import { AppError } from '../errors.js';
import { grupoEditable } from '../services/seguimiento.js';
import { auditarGestion } from '../services/gestion.js';
import { fechaIso, hoyBogota, idNumero, validar } from '../validators.js';

const router = express.Router();

router.get('/grupo/:grupoId',autenticar,autorizarRoles(ROLES.ADMINISTRATIVO,ROLES.EDUCADOR),asynchronous(async (req,res) => {
 const id=validar(idNumero,req.params.grupoId);
 await exigirGrupo(req,id);
 const q=validar(paginacion.extend({ estudianteId:idNumero.optional() }),req.query);
 res.json(await db.all(`SELECT o.*,e.nombres,e.apellidos FROM observaciones o JOIN estudiantes e ON e.id=o.estudiante_id
 WHERE o.grupo_id=$1 AND ($2::int IS NULL OR o.estudiante_id=$2) ORDER BY fecha DESC,o.id DESC LIMIT $3 OFFSET $4`,
 id,q.estudianteId,q.limite,offset(q)));
}));

router.post('/', autenticar, autorizarRoles(ROLES.EDUCADOR), asynchronous(async (req, res) => {
  const d = validar(z.object({ estudianteId: idNumero, grupoId: idNumero, fecha: fechaIso.optional(),
    texto: z.string().trim().min(1).max(4000) }), req.body);
  const fecha = d.fecha ?? hoyBogota();
  const observacion = await db.transaction(async () => {
    const { periodo } = await grupoEditable(req, d.grupoId);
    if (fecha > hoyBogota() || fecha < periodo.fecha_inicio || fecha > periodo.fecha_fin) throw new AppError(400, 'La fecha está fuera del periodo');
    if (!await db.one("SELECT id FROM matriculas WHERE estudiante_id = $1 AND grupo_id = $2 AND estado <> 'retirada' LIMIT 1 FOR SHARE", d.estudianteId, d.grupoId)) {
      throw new AppError(409, 'El estudiante no tiene una matrícula elegible en el grupo');
    }
    const row = await db.one(`INSERT INTO observaciones (estudiante_id,grupo_id,educador_id,fecha,texto)
      VALUES ($1,$2,$3,$4,$5) RETURNING *`, d.estudianteId, d.grupoId, req.user.id, fecha, d.texto);
    await auditarGestion(req, 'OBSERVACION_REGISTRADA', 'observacion', row.id);
    return row;
  });
  res.status(201).json(observacion);
}));
export default router;
