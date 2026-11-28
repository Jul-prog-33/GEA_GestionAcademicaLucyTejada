import express from 'express';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';

const router = express.Router();

router.get('/grupo/:grupoId', autenticar, (req, res) => {
  const sesiones = db.prepare('SELECT * FROM sesiones WHERE grupo_id = ? ORDER BY fecha ASC, hora_inicio ASC')
    .all(Number(req.params.grupoId));
  res.json(sesiones);
});

router.post('/', autenticar, autorizarRoles(ROLES.EDUCADOR, ROLES.ADMINISTRATIVO), (req, res) => {
  const { grupoId, fecha, horaInicio, horaFin } = req.body || {};
  if (!grupoId || !fecha || !horaInicio || !horaFin) {
    return res.status(400).json({ error: 'grupoId, fecha, horaInicio y horaFin son obligatorios' });
  }
  const info = db.prepare(`
    INSERT INTO sesiones (grupo_id, fecha, hora_inicio, hora_fin, estado)
    VALUES (?, ?, ?, ?, 'programada')
  `).run(Number(grupoId), fecha, horaInicio, horaFin);

  res.status(201).json(db.prepare('SELECT * FROM sesiones WHERE id = ?').get(info.lastInsertRowid));
});

router.patch('/:id/cancelar', autenticar, autorizarRoles(ROLES.EDUCADOR, ROLES.ADMINISTRATIVO), (req, res) => {
  const { motivoCancelacion } = req.body || {};
  if (!motivoCancelacion || !motivoCancelacion.trim()) {
    return res.status(400).json({ error: 'El motivo de cancelación es obligatorio' });
  }
  const sesion = db.prepare('SELECT * FROM sesiones WHERE id = ?').get(Number(req.params.id));
  if (!sesion) return res.status(404).json({ error: 'Sesión no encontrada' });

  db.prepare(`
    UPDATE sesiones SET estado = 'cancelada', motivo_cancelacion = ? WHERE id = ?
  `).run(motivoCancelacion.trim(), sesion.id);

  res.json(db.prepare('SELECT * FROM sesiones WHERE id = ?').get(sesion.id));
});

export default router;