import express from 'express';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';

const router = express.Router();

router.post('/', autenticar, autorizarRoles(ROLES.EDUCADOR, ROLES.ADMINISTRATIVO), (req, res) => {
  const { estudianteId, grupoId, fecha, texto } = req.body || {};
  if (!estudianteId || !grupoId || !texto || !texto.trim()) {
    return res.status(400).json({ error: 'estudianteId, grupoId y texto son obligatorios' });
  }
  const fechaObs = fecha || new Date().toISOString().slice(0, 10);
  const info = db.prepare(`
    INSERT INTO observaciones (estudiante_id, grupo_id, educador_id, fecha, texto)
    VALUES (?, ?, ?, ?, ?)
  `).run(Number(estudianteId), Number(grupoId), req.user.id, fechaObs, texto.trim());

  res.status(201).json(db.prepare('SELECT * FROM observaciones WHERE id = ?').get(info.lastInsertRowid));
});

export default router;