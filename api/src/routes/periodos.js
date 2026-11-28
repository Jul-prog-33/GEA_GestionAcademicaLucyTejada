import express from 'express';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';

const router = express.Router();

router.get('/', autenticar, (_req, res) => {
  res.json(db.prepare('SELECT * FROM periodos ORDER BY fecha_inicio DESC').all());
});

router.post('/', autenticar, autorizarRoles(ROLES.ADMINISTRATIVO, ROLES.TI), (req, res) => {
  const { nombre, fechaInicio, fechaFin, vigente = 0, maxAusencias = 3 } = req.body || {};
  if (!nombre || !fechaInicio || !fechaFin) {
    return res.status(400).json({ error: 'nombre, fechaInicio y fechaFin son obligatorios' });
  }

  const tx = db.transaction(() => {
    if (vigente) db.prepare('UPDATE periodos SET vigente = 0 WHERE vigente = 1').run();
    const info = db.prepare(`
      INSERT INTO periodos (nombre, fecha_inicio, fecha_fin, vigente, max_ausencias_perdida_cupo)
      VALUES (?, ?, ?, ?, ?)
    `).run(nombre.trim(), fechaInicio, fechaFin, vigente ? 1 : 0, Number(maxAusencias));
    return db.prepare('SELECT * FROM periodos WHERE id = ?').get(info.lastInsertRowid);
  });

  res.status(201).json(tx());
});

export default router;