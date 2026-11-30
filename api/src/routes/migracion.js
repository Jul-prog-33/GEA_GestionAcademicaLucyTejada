import { auditarGestion } from '../services/gestion.js';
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

const ti = autorizarRoles(ROLES.TI);
const coincidencia = `upper(trim(e.tipo_doc))=upper(trim(i.tipo_doc))
  AND regexp_replace(upper(e.numero_doc),'[[:space:].-]','','g')=regexp_replace(upper(i.numero_doc),'[[:space:].-]','','g')`;

router.get('/identidades',ti,asynchronous(async (req,res) => {
 const q=validar(paginacion,req.query);
 res.json(await db.all(`SELECT i.id,i.tipo_doc,i.numero_doc,count(*)::int AS pendientes
 FROM historico_identidades i JOIN historico_academico h ON h.identidad_id=i.id
 WHERE h.estudiante_id IS NULL AND strpos(lower(i.numero_doc),lower($1))>0
 GROUP BY i.id ORDER BY i.id LIMIT $2 OFFSET $3`,q.buscar,q.limite,offset(q)));
}));
router.get('/identidades/:id',ti,asynchronous(async (req,res) => {
 const id=validar(idNumero,req.params.id);
 const identidad=await db.one('SELECT id,tipo_doc,numero_doc FROM historico_identidades WHERE id=$1',id);
 if (!identidad) throw new AppError(404,'Identidad histórica no encontrada');
 const registros=await db.all(`SELECT h.id,h.estudiante_id,h.fecha_nacimiento,h.nombres,h.apellidos,l.procedencia,l.periodo_origen
  FROM historico_academico h JOIN migracion_lotes l ON l.id=h.lote_id WHERE h.identidad_id=$1 ORDER BY h.id`,id);
 const candidatos=await db.all(`SELECT e.id,e.fecha_nacimiento,e.nombres,e.apellidos FROM estudiantes e
  JOIN historico_identidades i ON ${coincidencia} WHERE i.id=$1 ORDER BY e.id`,id);
 res.json({ identidad,registros,candidatos });
}));
router.post('/identidades/:id/vincular',ti,asynchronous(async (req,res) => {
 const id=validar(idNumero,req.params.id);
 const { estudianteId }=validar(z.object({ estudianteId:idNumero }).strict(),req.body);
 const vinculados=await db.transaction(async () => {
  await db.run('SELECT pg_advisory_xact_lock(731042)');
  const alumno=await db.one(`SELECT e.id,e.fecha_nacimiento FROM estudiantes e JOIN historico_identidades i ON ${coincidencia}
    WHERE i.id=$1 AND e.id=$2 FOR UPDATE OF e`,id,estudianteId);
  if (!alumno) throw new AppError(409,'El documento del estudiante no coincide');
  const conflicto=await db.one(`SELECT 1 FROM historico_academico h WHERE h.identidad_id=$1 AND (
    (h.estudiante_id IS NOT NULL AND h.estudiante_id<>$2) OR (h.fecha_nacimiento IS NOT NULL AND h.fecha_nacimiento<>$3)
    OR EXISTS (SELECT 1 FROM matriculas m WHERE m.grupo_id=h.grupo_id AND m.estudiante_id=$2)
    OR EXISTS (SELECT 1 FROM historico_academico otro WHERE otro.identidad_id<>$1 AND otro.grupo_id=h.grupo_id AND otro.estudiante_id=$2)
   ) LIMIT 1`,id,estudianteId,alumno.fecha_nacimiento);
  if (conflicto) throw new AppError(409,'Existen datos de identidad o actividades académicas incompatibles');
  if (!await db.one('SELECT 1 FROM historico_academico WHERE identidad_id=$1 AND fecha_nacimiento=$2 LIMIT 1',id,alumno.fecha_nacimiento)) {
    throw new AppError(409,'La fecha de nacimiento debe estar respaldada por el registro histórico');
  }
  const cambio=await db.run('UPDATE historico_academico SET estudiante_id=$2 WHERE identidad_id=$1 AND estudiante_id IS NULL',id,estudianteId);
  await auditarGestion(req,'IDENTIDAD_HISTORICA_VINCULADA','migracion',id,{ estudianteId,vinculados:cambio.rowCount });
  return cambio.rowCount;
 });
 res.json({ identidadId:id,estudianteId,vinculados });
}));

router.use((error, _req, _res, next) => {
  if (error instanceof multer.MulterError) return next(new AppError(413, 'El archivo o formulario supera los límites de carga'));
  return next(error);
});

export default router;
