import express from 'express';
import { db } from '../db/index.js';
import { asynchronous } from '../middleware/asynchronous.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';
import { consultarIndicadores } from '../services/indicadores.js';

const router = express.Router();

router.get('/', autenticar, autorizarRoles(ROLES.ADMINISTRATIVO, ROLES.DIRECCION), asynchronous(async (req, res) => {
  res.json(await consultarIndicadores(db,req.query));
}));

export default router;
