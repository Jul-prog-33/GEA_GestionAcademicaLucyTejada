import { bloquearOcupacion,validarAgenda } from '../services/ocupacion.js';
import express from 'express';
import { z } from 'zod';
import { asynchronous } from '../middleware/asynchronous.js';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';
import { auditarGestion, estadoActivo, offset, paginacion } from '../services/gestion.js';
import { fechaIso, idNumero, textoCorto, validar } from '../validators.js';
import { AppError } from '../errors.js';

const router = express.Router();
const admin = autorizarRoles(ROLES.ADMINISTRATIVO);
const datos = z.object({
  nombre: textoCorto, fechaInicio: fechaIso, fechaFin: fechaIso,
  matriculaInicio: fechaIso.optional(), matriculaFin: fechaIso.optional(),
  vigente: estadoActivo.default(0), maxAusencias: z.coerce.number().int().min(1).max(200).optional()
});
router.use(autenticar);
router.get('/', asynchronous(async (req, res) => {
  const q = validar(paginacion.extend({ estado: z.enum(['planned', 'active', 'closed']).optional() }), req.query);
  res.json(await db.all(`SELECT * FROM periodos WHERE strpos(lower(nombre), lower($1)) > 0
    AND ($2::text IS NULL OR estado = $2) ORDER BY fecha_inicio DESC, id DESC LIMIT $3 OFFSET $4`,
    q.buscar, q.estado ?? null, q.limite, offset(q)));
}));

router.post('/', admin, asynchronous(async (req, res) => {
  const d = validar(datos, req.body);
  const periodo = await db.transaction(async () => {
    const nuevo = await db.one(`INSERT INTO periodos
      (nombre, fecha_inicio, fecha_fin, vigente, estado, max_ausencias_perdida_cupo, matricula_inicio, matricula_fin)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`, d.nombre, d.fechaInicio, d.fechaFin,
      d.vigente, d.vigente ? 'active' : 'planned', d.maxAusencias ?? 3, d.matriculaInicio ?? d.fechaInicio, d.matriculaFin ?? d.fechaFin);
    await auditarGestion(req, 'PERIODO_CREADO', 'periodo', nuevo.id);
    return nuevo;
  });
  res.status(201).json(periodo);
}));

router.patch('/:id', admin, asynchronous(async (req, res) => {
  const id = validar(idNumero, req.params.id);
  const d = validar(datos.omit({ vigente: true }).partial(), req.body);
  const actual = await db.transaction(async () => {
    const previo = await db.one('SELECT * FROM periodos WHERE id = $1 FOR UPDATE', id);
    if (!previo) throw new AppError(404, 'Periodo no encontrado');
    if (previo.estado === 'closed') throw new AppError(409, 'El periodo está cerrado');
    if ((d.fechaInicio || d.fechaFin) && (previo.estado === 'active'
        || await db.one('SELECT id FROM grupos WHERE periodo_id = $1 LIMIT 1', id))) {
      throw new AppError(409, 'Las fechas académicas son fijas para un periodo activo o con grupos');
    }
    const actualizado = await db.one(`UPDATE periodos SET nombre = COALESCE($1, nombre),
      fecha_inicio = COALESCE($2, fecha_inicio), fecha_fin = COALESCE($3, fecha_fin),
      matricula_inicio = COALESCE($4, matricula_inicio), matricula_fin = COALESCE($5, matricula_fin),
      max_ausencias_perdida_cupo = COALESCE($6, max_ausencias_perdida_cupo)
      WHERE id = $7 RETURNING *`,
      d.nombre, d.fechaInicio, d.fechaFin, d.matriculaInicio, d.matriculaFin, d.maxAusencias, id);
    await auditarGestion(req, 'PERIODO_ACTUALIZADO', 'periodo', id);
    return actualizado;
  });
  res.json(actual);
}));

for (const [ruta, previo, estado, vigente] of [['activar', 'planned', 'active', 1], ['cerrar', 'active', 'closed', 0]]) {
  router.post('/:id/' + ruta, admin, asynchronous(async (req, res) => {
    const id = validar(idNumero, req.params.id);
    const periodo = await db.transaction(async () => {
      await bloquearOcupacion();
      const result = await db.one('UPDATE periodos SET estado = $1, vigente = $2 WHERE id = $3 AND estado = $4 RETURNING *',
        estado, vigente, id, previo);
      if (!result) throw new AppError(409, 'Transición de periodo inválida');
      if (!vigente) {
        const finalizadas = await db.run("UPDATE matriculas SET estado = 'finalizada', actualizado_en = clock_timestamp() WHERE periodo_id = $1 AND estado = 'activa'", id);
        await auditarGestion(req, 'PERIODO_CERRADO', 'periodo', id, { finalizadas: finalizadas.rowCount });
      } else {
        const grupos = await db.all('SELECT * FROM grupos WHERE periodo_id=$1 AND activo=1 ORDER BY id',id);
        for (const g of grupos) {
          const horarios=await db.all('SELECT dia,inicio,fin FROM horarios_grupo WHERE grupo_id=$1',g.id);
          await validarAgenda(g,result,horarios);
        }
        await auditarGestion(req,'PERIODO_ACTIVADO','periodo',id);
      }
      return result;
    });
    res.json(periodo);
  }));
}

export default router;
