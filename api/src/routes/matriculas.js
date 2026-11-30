import { asynchronous } from '../middleware/asynchronous.js';
import express from 'express';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';
import { matriculaService } from '../services/matriculas.js';

const router = express.Router();

router.post('/', autenticar, autorizarRoles(ROLES.ESTUDIANTE, ROLES.ACUDIENTE, ROLES.ADMINISTRATIVO), asynchronous(async (req, res, next) => {
  try {
    const { estudianteId, grupoId } = req.body || {};
    const matricula = await matriculaService.matricular({
      estudianteId: Number(estudianteId),
      grupoId: Number(grupoId),
      solicitante: req.user,
      ip: req.ip
    });
    res.status(201).json(matricula);
  } catch (err) {
    next(err);
  }
}));

router.post('/:id/retirar', autenticar, autorizarRoles(ROLES.ADMINISTRATIVO), asynchronous(async (req, res, next) => {
  try {
    const { motivoRetiro } = req.body || {};
    const matricula = await matriculaService.retirar({
      matriculaId: Number(req.params.id),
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