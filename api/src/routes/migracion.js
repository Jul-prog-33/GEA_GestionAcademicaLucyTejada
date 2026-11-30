import express from 'express';
import multer from 'multer';
import { z } from 'zod';
import { db } from '../db/index.js';
import { asynchronous } from '../middleware/asynchronous.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';
import { AppError } from '../errors.js';
import { leerArchivoMigracion, seleccionarCampos } from '../services/archivoMigracion.js';
import { cargarLoteStaging, conciliarLoteStaging, corregirLote, resumenLotes } from '../services/migracion.js';
import { offset, paginacion } from '../services/gestion.js';
import { idNumero, textoCorto, validar } from '../validators.js';

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { files: 1, fields: 5, fileSize: 2 * 1024 * 1024 } });
const lote = z.string().trim().regex(/^[a-zA-Z0-9_-]{1,80}$/);
router.use(autenticar, autorizarRoles(ROLES.TI, ROLES.ADMINISTRATIVO), (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.get('/lotes', asynchronous(async (req, res) => {
  const q = validar(paginacion, req.query);
  res.json(await db.all(resumenLotes + ` WHERE strpos(lower(l.id),lower($1)) > 0
    GROUP BY l.id ORDER BY l.creado_en DESC LIMIT $2 OFFSET $3`, q.buscar, q.limite, offset(q)));
}));

router.get('/lotes/:loteId/errores', asynchronous(async (req, res) => {
  const id = validar(lote, req.params.loteId);
  const q = validar(paginacion, req.query);
  if (!await db.one('SELECT id FROM migracion_lotes WHERE id = $1', id)) throw new AppError(404, 'Lote no encontrado');
  const rows = await db.all(`SELECT fila_numero AS numero, datos_crudos_json::jsonb AS datos, errores_json::jsonb AS errores
    FROM migracion_staging WHERE lote_id = $1 AND estado = 'error' ORDER BY fila_numero LIMIT $2 OFFSET $3`, id, q.limite, offset(q));
  res.json(rows);
}));

router.post('/staging', upload.single('archivo'), asynchronous(async (req, res) => {
  const d = validar(z.object({ loteId: lote, periodoOrigen: textoCorto, procedencia: textoCorto,
    csvContenido: z.string().min(1).max(1000000).optional() }), req.body);
  if (!req.file && !d.csvContenido) throw new AppError(400, 'Adjunte un archivo CSV o XLSX');
  const registros = await leerArchivoMigracion(req.file, d.csvContenido);
  res.status(201).json(await cargarLoteStaging(req, d, registros));
}));

router.patch('/lotes/:loteId', asynchronous(async (req, res) => {
  const id = validar(lote, req.params.loteId);
  const d = validar(z.object({ filas: z.array(z.object({ numero: idNumero, datos: z.record(z.string(),
    z.union([z.string().max(1000), z.number(), z.null()])) })).max(100) }), req.body);
  res.json(await corregirLote(req, id, d.filas.map(row => ({ ...row, datos: seleccionarCampos(row.datos) }))));
}));

router.post('/conciliar/:loteId', autorizarRoles(ROLES.TI), asynchronous(async (req, res) => {
  res.json(await conciliarLoteStaging(req, validar(lote, req.params.loteId)));
}));

router.use((error, _req, _res, next) => {
  if (error instanceof multer.MulterError) return next(new AppError(413, 'El archivo o formulario supera los límites de carga'));
  return next(error);
});

export default router;
