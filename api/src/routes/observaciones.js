import { asynchronous } from '../middleware/asynchronous.js';
import express from 'express';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';

const router = express.Router();

router.post('/', autenticar, autorizarRoles(ROLES.EDUCADOR, ROLES.ADMINISTRATIVO), asynchronous(async (req, res) => {
  const { estudianteId, grupoId, fecha, texto } = req.body || {};
  if (!estudianteId || !grupoId || !texto || !texto.trim()) {
    return res.status(400).json({ error: 'estudianteId, grupoId y texto son obligatorios' });
  }
  const fechaObs = fecha || new Date().toISOString().slice(0, 10);
  const info = await db.one(`
    INSERT INTO observaciones (estudiante_id, grupo_id, educador_id, fecha, texto)
    VALUES ($1, $2, $3, $4, $5)
   RETURNING id`, Number(estudianteId), Number(grupoId), req.user.id, fechaObs, texto.trim());

  res.status(201).json(await db.one('SELECT * FROM observaciones WHERE id = $1', info.id));
}));

export default router;