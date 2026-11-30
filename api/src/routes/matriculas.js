import { z } from 'zod';
import { idNumero, textoCorto, validar } from '../validators.js';
import { asynchronous } from '../middleware/asynchronous.js';
import express from 'express';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';
import { matriculaService } from '../services/matriculas.js';

const router = express.Router();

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

router.post('/:id/retirar', autenticar, autorizarRoles(ROLES.ADMINISTRATIVO), asynchronous(async (req, res, next) => {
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