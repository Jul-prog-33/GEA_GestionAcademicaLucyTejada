import { asynchronous } from '../middleware/asynchronous.js';
import express from 'express';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';

const router = express.Router();

router.get('/', autenticar, asynchronous(async (_req, res) => {
  res.json(await db.all('SELECT * FROM periodos ORDER BY fecha_inicio DESC'));
}));

router.post('/', autenticar, autorizarRoles(ROLES.ADMINISTRATIVO, ROLES.TI), asynchronous(async (req, res) => {
  const { nombre, fechaInicio, fechaFin, vigente = 0, maxAusencias = 3 } = req.body || {};
  if (!nombre || !fechaInicio || !fechaFin) {
    return res.status(400).json({ error: 'nombre, fechaInicio y fechaFin son obligatorios' });
  }

  const tx = async () => db.transaction(async () => {
    if (vigente) await db.run('UPDATE periodos SET vigente = 0 WHERE vigente = 1');
    const info = await db.one(`
      INSERT INTO periodos (nombre, fecha_inicio, fecha_fin, vigente, max_ausencias_perdida_cupo)
      VALUES ($1, $2, $3, $4, $5)
     RETURNING id`, nombre.trim(), fechaInicio, fechaFin, vigente ? 1 : 0, Number(maxAusencias));
    return await db.one('SELECT * FROM periodos WHERE id = $1', info.id);
  });

  res.status(201).json(await tx());
}));

export default router;