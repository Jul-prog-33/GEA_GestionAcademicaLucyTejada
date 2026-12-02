import express from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { db } from '../db/index.js';
import { asynchronous } from '../middleware/asynchronous.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';
import { AppError } from '../errors.js';
import { consultarDatosReporte, generarCSV, generarXLSX, generarPDF } from '../services/reportesExport.js';
import { filtrosAcademicos } from '../services/filtrosAcademicos.js';
import { formatosReporte, tiposReporte } from '../services/formatosReporte.js';
import { auditarGestion, offset, paginacion } from '../services/gestion.js';
import { exigirGrupo } from './grupos.js';
import { idNumero, validar } from '../validators.js';
import { procesarReporte } from '../jobs/reportingWorker.js';

const router = express.Router();
const campos = 'id, tipo, formato, filtros, estado, creado_en, actualizado_en, error';
const formatoValido = z.enum(formatosReporte);
router.use(autenticar, autorizarRoles(ROLES.ADMINISTRATIVO, ROLES.DIRECCION, ROLES.EDUCADOR), (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

const tipoReporte = z.enum(['detallado','agregado']);
async function scope(req,tipo,filtros) {
  if (req.user.rol===ROLES.DIRECCION && tipo==='detallado') throw new AppError(403,'Dirección solo puede consultar reportes agregados');
  const grupo=req.user.rol===ROLES.EDUCADOR ? filtros.grupoId : null;
  if (req.user.rol===ROLES.EDUCADOR) {
    if (!grupo) throw new AppError(400,'Seleccione un grupo asignado');
    await exigirGrupo(req,grupo);
  }
  return { tipo:tipo ?? (req.user.rol===ROLES.DIRECCION ? 'agregado' : 'detallado'),grupo };
}
const documentoConsulta=filtrosAcademicos.extend({ tipo:tipoReporte.optional() });
router.get('/catalogo-grupos', asynchronous(async (req, res) => {
  const q = validar(paginacion.extend({ periodoId: idNumero.optional(), programaId: idNumero.optional() }), req.query);
  const owner = req.user.rol === ROLES.EDUCADOR ? req.user.id : null;
  res.json(await db.all(`
    SELECT g.id, g.codigo, p.nombre AS programa_nombre, per.nombre AS periodo
    FROM grupos g JOIN programas p ON p.id = g.programa_id JOIN periodos per ON per.id = g.periodo_id
    WHERE ($1::int IS NULL OR g.educador_id = $1) AND ($2::int IS NULL OR g.periodo_id = $2)
      AND ($3::int IS NULL OR g.programa_id = $3)
      AND strpos(lower(g.codigo || ' ' || p.nombre), lower($4)) > 0
    ORDER BY g.codigo, g.id LIMIT $5 OFFSET $6
  `, owner, q.periodoId, q.programaId, q.buscar, q.limite, offset(q)));
}));

router.get('/', asynchronous(async (req,res) => {
  const { tipo,...filtros }=validar(documentoConsulta,req.query);
  const acceso=await scope(req,tipo,filtros);
  res.json(await consultarDatosReporte(db,filtros,acceso.tipo));
}));

async function renderDirecto(formato, datos) {
  const formatos = {
    csv: () => generarCSV(datos.filas, datos.tipo),
    xlsx: () => generarXLSX(datos),
    pdf: () => generarPDF(datos)
  };
  return Buffer.from(await formatos[formato]());
}

async function drenarPendientes(req) {
  if (process.env.NODE_ENV === 'test' || process.env.REPORTING_DATABASE_URL) return;
  while (await procesarReporte(db, renderDirecto)) {}
}

async function crear(req,res,formato,filtros,tipo) {
  const acceso=await scope(req,tipo,filtros);
  const job = await db.transaction(async () => {
    await db.run('SELECT pg_advisory_xact_lock(731041)');
    await db.run(`DELETE FROM reportes_jobs WHERE creado_en < now() - interval '7 days'
      AND (lease_hasta IS NULL OR lease_hasta < now())`);
    const { total, propios } = await db.one(`SELECT count(*)::int AS total,
      count(*) FILTER (WHERE solicitante_id = $1 AND estado IN ('pendiente','procesando'))::int AS propios FROM reportes_jobs`, req.user.id);
    if (total >= 100 || propios >= 5) throw new AppError(429, 'Se alcanzó el límite de reportes');
    const row = await db.one(`INSERT INTO reportes_jobs (id, solicitante_id, formato, filtros,tipo,alcance_grupo,rol_solicitante)
      VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING ${campos}`, randomUUID(), req.user.id, formato, filtros,acceso.tipo,acceso.grupo,req.user.rol);
    await auditarGestion(req, 'REPORTE_SOLICITADO', 'reporte', row.id, { formato });
    return row;
  });
  await drenarPendientes(req);
  const actual = await db.one(`SELECT ${campos} FROM reportes_jobs WHERE id = $1`, job.id) ?? job;
  res.location('/api/reportes/trabajos/' + actual.id).status(actual.estado === 'listo' ? 201 : 202).json(actual);
}

router.post('/trabajos', asynchronous(async (req, res) => {
  const d = validar(z.object({ formato: formatoValido, filtros: filtrosAcademicos.default({}),tipo:tipoReporte.optional() }), req.body);
  await crear(req, res, d.formato,d.filtros,d.tipo);
}));

router.post('/exportar/:formato', asynchronous(async (req, res) => {
  const { tipo,...filtros }=validar(documentoConsulta,req.query);
  await crear(req,res,validar(formatoValido,req.params.formato),filtros,tipo);
}));

router.get('/trabajos', asynchronous(async (req, res) => {
  await drenarPendientes(req);
  const q = validar(paginacion, req.query);
  res.json(await db.all(`SELECT ${campos} FROM reportes_jobs WHERE solicitante_id = $1 AND rol_solicitante=$4 AND ($4<>'direccion' OR tipo='agregado')
      AND ($4<>'educador' OR EXISTS (SELECT 1 FROM grupos g WHERE g.id=alcance_grupo AND g.educador_id=$1))
    ORDER BY creado_en DESC LIMIT $2 OFFSET $3`, req.user.id, q.limite, offset(q),req.user.rol));
}));

router.get('/trabajos/:id', asynchronous(async (req, res) => {
  const id = validar(z.uuid(), req.params.id);
  const job = await db.one(`SELECT ${campos} FROM reportes_jobs WHERE id = $1 AND solicitante_id = $2 AND rol_solicitante=$3 AND ($3<>'direccion' OR tipo='agregado')
      AND ($3<>'educador' OR EXISTS (SELECT 1 FROM grupos g WHERE g.id=alcance_grupo AND g.educador_id=$2))`, id, req.user.id,req.user.rol);
  if (!job) throw new AppError(404, 'Reporte no encontrado');
  res.json(job);
}));

router.get('/trabajos/:id/archivo', asynchronous(async (req, res) => {
  const id = validar(z.uuid(), req.params.id);
  const job = await db.one(`SELECT formato, estado, archivo FROM reportes_jobs WHERE id = $1 AND solicitante_id = $2 AND rol_solicitante=$3 AND ($3<>'direccion' OR tipo='agregado')
      AND ($3<>'educador' OR EXISTS (SELECT 1 FROM grupos g WHERE g.id=alcance_grupo AND g.educador_id=$2))`, id, req.user.id,req.user.rol);
  if (!job) throw new AppError(404, 'Reporte no encontrado');
  if (job.estado !== 'listo') throw new AppError(409, 'El reporte aún no está disponible');
  await auditarGestion(req, 'REPORTE_DESCARGADO', 'reporte', id);
  res.set('Content-Type', tiposReporte[job.formato]);
  res.attachment('reporte-gea.' + job.formato);
  res.send(job.archivo);
}));

export default router;
