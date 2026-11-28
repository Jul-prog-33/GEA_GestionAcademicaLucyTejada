import express from 'express';
import multer from 'multer';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';
import { cargarLoteStaging, conciliarLoteStaging } from '../services/migracion.js';

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage() });

router.get('/lotes', autenticar, autorizarRoles(ROLES.TI, ROLES.ADMINISTRATIVO), (_req, res) => {
  const lotes = db.prepare(`
    SELECT lote_id, periodo_origen, procedencia,
           COUNT(*) AS total,
           SUM(CASE WHEN estado = 'valido' THEN 1 ELSE 0 END) AS validos,
           SUM(CASE WHEN estado = 'error' THEN 1 ELSE 0 END) AS errores,
           SUM(CASE WHEN estado = 'conciliado' THEN 1 ELSE 0 END) AS conciliados
    FROM migracion_staging
    GROUP BY lote_id, periodo_origen, procedencia
    ORDER BY MAX(id) DESC
  `).all();
  res.json(lotes);
});

router.post('/staging', autenticar, autorizarRoles(ROLES.TI, ROLES.ADMINISTRATIVO), upload.single('archivo'), (req, res) => {
  const { loteId, periodoOrigen, procedencia } = req.body || {};
  const csvContenido = req.file ? req.file.buffer.toString('utf8') : req.body?.csvContenido;
  if (!loteId || !periodoOrigen || !procedencia || !csvContenido) {
    return res.status(400).json({ error: 'loteId, periodoOrigen, procedencia y archivo CSV son obligatorios' });
  }
  const resultado = cargarLoteStaging({ db, loteId, periodoOrigen, procedencia, csvContenido, actor: req.user });
  res.status(201).json(resultado);
});

router.post('/conciliar/:loteId', autenticar, autorizarRoles(ROLES.TI), (req, res) => {
  const resultado = conciliarLoteStaging({ db, loteId: req.params.loteId, actor: req.user });
  res.json(resultado);
});

export default router;