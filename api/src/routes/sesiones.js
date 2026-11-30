import { asynchronous } from '../middleware/asynchronous.js';
import express from 'express';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';

const router = express.Router();

router.get('/grupo/:grupoId', autenticar, asynchronous(async (req, res) => {
  const sesiones = await db.all('SELECT * FROM sesiones WHERE grupo_id = $1 ORDER BY fecha ASC, hora_inicio ASC', Number(req.params.grupoId));
  res.json(sesiones);
}));

router.post('/', autenticar, autorizarRoles(ROLES.EDUCADOR, ROLES.ADMINISTRATIVO), asynchronous(async (req, res) => {
  const { grupoId, fecha, horaInicio, horaFin } = req.body || {};
  if (!grupoId || !fecha || !horaInicio || !horaFin) {
    return res.status(400).json({ error: 'grupoId, fecha, horaInicio y horaFin son obligatorios' });
  }
  const info = await db.one(`
    INSERT INTO sesiones (grupo_id, fecha, hora_inicio, hora_fin, estado)
    VALUES ($1, $2, $3, $4, 'programada')
   RETURNING id`, Number(grupoId), fecha, horaInicio, horaFin);

  res.status(201).json(await db.one('SELECT * FROM sesiones WHERE id = $1', info.id));
}));

router.patch('/:id/cancelar', autenticar, autorizarRoles(ROLES.EDUCADOR, ROLES.ADMINISTRATIVO), asynchronous(async (req, res) => {
  const { motivoCancelacion } = req.body || {};
  if (!motivoCancelacion || !motivoCancelacion.trim()) {
    return res.status(400).json({ error: 'El motivo de cancelación es obligatorio' });
  }
  const sesion = await db.one('SELECT * FROM sesiones WHERE id = $1', Number(req.params.id));
  if (!sesion) return res.status(404).json({ error: 'Sesión no encontrada' });

  await db.run(`
    UPDATE sesiones SET estado = 'cancelada', motivo_cancelacion = $1 WHERE id = $2
  `, motivoCancelacion.trim(), sesion.id);

  res.json(await db.one('SELECT * FROM sesiones WHERE id = $1', sesion.id));
}));

export default router;