import express from 'express';
import { z } from 'zod';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { asynchronous } from '../middleware/asynchronous.js';
import { offset, paginacion } from '../services/gestion.js';
import { ROLES } from '../roles.js';
import { fechaIso,idNumero,textoCorto,validar } from '../validators.js';

const router = express.Router();
const ti = autorizarRoles(ROLES.TI);
const fechas = { desde:fechaIso.optional(),hasta:fechaIso.optional() };

router.get('/auditoria',autenticar,ti,asynchronous(async (req,res) => {
  const q = validar(paginacion.extend({ actor:idNumero.optional(), accion:textoCorto.optional(),
    recurso:textoCorto.optional(),resultado:z.enum(['EXITO','DENEGADO','ERROR']).optional(),...fechas })
    .refine(q => !q.desde || !q.hasta || q.desde <= q.hasta),req.query);
  res.json(await db.all(`SELECT id,usuario_id,rol,accion,recurso,recurso_id,resultado,creado_en FROM auditoria
    WHERE ($1::int IS NULL OR usuario_id=$1) AND ($2::text IS NULL OR accion=$2)
    AND ($3::text IS NULL OR recurso=$3) AND ($4::text IS NULL OR resultado=$4)
    AND ($5::date IS NULL OR creado_en >= $5::date)
    AND ($6::date IS NULL OR creado_en < $6::date + interval '1 day')
    ORDER BY creado_en DESC,id DESC LIMIT $7 OFFSET $8`,q.actor,q.accion,q.recurso,q.resultado,q.desde,q.hasta,q.limite,offset(q)));
}));

router.get('/notificaciones',autenticar,ti,asynchronous(async (req,res) => {
  const q = validar(paginacion.extend({ tipo:textoCorto.optional(),estado:z.enum(['pendiente','enviado','fallido']).optional() }),req.query);
  res.json(await db.all(`SELECT id,evento_tipo,estado,reintentos,creado_en,proximo_intento,enviado_en
    FROM outbox_notificaciones WHERE ($1::text IS NULL OR evento_tipo=$1) AND ($2::text IS NULL OR estado=$2)
    ORDER BY creado_en DESC,id DESC LIMIT $3 OFFSET $4`,q.tipo,q.estado,q.limite,offset(q)));
}));
export default router;
