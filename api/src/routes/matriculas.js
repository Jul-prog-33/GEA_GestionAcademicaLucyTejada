import { offset,paginacion } from '../services/gestion.js';
import { db } from '../db/index.js';
import { AppError } from '../errors.js';
import { alcance,contexto } from '../services/lecturaAcademica.js';
import { z } from 'zod';
import { idNumero, textoCorto, validar } from '../validators.js';
import { asynchronous } from '../middleware/asynchronous.js';
import express from 'express';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';
import { matriculaService } from '../services/matriculas.js';

const router = express.Router();

const lectura = autorizarRoles(ROLES.ADMINISTRATIVO,ROLES.EDUCADOR,ROLES.ESTUDIANTE,ROLES.ACUDIENTE);
const seleccionar = `SELECT m.*,e.nombres,e.apellidos,g.codigo AS grupo_codigo,p.nombre AS programa_nombre,
 per.nombre AS periodo_nombre,s.nombre AS salon,g.horario_texto ${contexto} WHERE ${alcance}`;
router.get('/',autenticar,lectura,asynchronous(async (req,res) => {
 const q=validar(paginacion.extend({ estudianteId:idNumero.optional(),periodoId:idNumero.optional(),grupoId:idNumero.optional(),
 programaId:idNumero.optional(),estado:z.enum(['activa','retirada','perdida_cupo','finalizada']).optional() }),req.query);
 res.json(await db.all(seleccionar+` AND ($3::int IS NULL OR m.periodo_id=$3) AND ($4::int IS NULL OR m.grupo_id=$4)
 AND ($5::int IS NULL OR p.id=$5) AND ($6::text IS NULL OR m.estado=$6)
 AND ($7::int IS NULL OR e.id=$7) AND strpos(lower(concat_ws(' ',e.nombres,e.apellidos,g.codigo)),lower($8))>0
 ORDER BY m.id DESC LIMIT $9 OFFSET $10`,req.user.rol,req.user.id,q.periodoId,q.grupoId,q.programaId,q.estado,q.estudianteId,q.buscar,q.limite,offset(q)));
}));
router.get('/:id',autenticar,lectura,asynchronous(async (req,res) => {
 const row=await db.one(seleccionar+' AND m.id=$3',req.user.rol,req.user.id,validar(idNumero,req.params.id));
 if (!row) throw new AppError(403,'No tiene acceso a la matrícula');
 res.json(row);
}));

router.post('/', autenticar, autorizarRoles(ROLES.ESTUDIANTE, ROLES.ACUDIENTE, ROLES.ADMINISTRATIVO), asynchronous(async (req, res, next) => {
  try {
    const { estudianteId, grupoId, excepcion } = validar(z.object({ estudianteId: idNumero, grupoId: idNumero, excepcion: textoCorto.optional() }), req.body);
    const matricula = await matriculaService.matricular({
      estudianteId,
      grupoId, excepcion,
      solicitante: req.user,
      ip: req.ip
    });
    res.status(201).json(matricula);
  } catch (err) {
    next(err);
  }
}));

router.post('/:id/retirar', autenticar, autorizarRoles(ROLES.ADMINISTRATIVO, ROLES.ESTUDIANTE, ROLES.ACUDIENTE), asynchronous(async (req, res, next) => {
  try {
    const { motivoRetiro } = validar(z.object({ motivoRetiro: textoCorto }), req.body);
    const matricula = await matriculaService.retirar({
      matriculaId: validar(idNumero, req.params.id),
      motivoRetiro,
      actor: req.user,
      ip: req.ip
    });
    res.json(matricula);
  } catch (err) {
    next(err);
  }
}));

export default router;