import express from 'express';
import { z } from 'zod';
import { asynchronous } from '../middleware/asynchronous.js';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';
import { exigirGrupo, hora } from './grupos.js';
import { grupoEditable, sesionEditable } from '../services/seguimiento.js';
import { auditarGestion } from '../services/gestion.js';
import { fechaIso, idNumero, textoCorto, validar } from '../validators.js';
import { AppError } from '../errors.js';
import { publicadorEventos } from '../observers/PublicadorEventos.js';

const router = express.Router();
const gestor = autorizarRoles(ROLES.EDUCADOR, ROLES.ADMINISTRATIVO);
const franja = z.object({ fecha: fechaIso, horaInicio: hora, horaFin: hora }).refine(d => d.horaInicio < d.horaFin);
const programacion = { administrar: true };

router.get('/grupo/:grupoId', autenticar, gestor, asynchronous(async (req, res) => {
  const grupoId = validar(idNumero, req.params.grupoId);
  await exigirGrupo(req, grupoId);
  res.json(await db.all('SELECT * FROM sesiones WHERE grupo_id = $1 ORDER BY fecha, hora_inicio LIMIT 500', grupoId));
}));

async function validarFranja(grupo, periodo, d, id = null) {
  if (d.fecha < periodo.fecha_inicio || d.fecha > periodo.fecha_fin) throw new AppError(400, 'La sesión está fuera del periodo');
  const solapamiento = await db.one(`SELECT s.id FROM sesiones s JOIN grupos g ON g.id = s.grupo_id
    WHERE s.fecha = $1 AND s.hora_inicio < $2 AND s.hora_fin > $3 AND s.estado <> 'cancelada'
      AND (g.salon_id = $4 OR g.educador_id = $5) AND ($6::integer IS NULL OR s.id <> $6) LIMIT 1`,
    d.fecha, d.horaFin, d.horaInicio, grupo.salon_id, grupo.educador_id, id);
  const horario = await db.one(`SELECT h.id FROM horarios_grupo h JOIN grupos g ON g.id = h.grupo_id
    JOIN periodos p ON p.id = g.periodo_id
    WHERE $1::date BETWEEN p.fecha_inicio AND p.fecha_fin AND h.dia = extract(isodow FROM $1::date)
      AND h.inicio < $2::time AND h.fin > $3::time AND p.estado <> 'closed'
      AND g.activo = 1 AND g.id <> $6 AND (g.salon_id = $4 OR g.educador_id = $5) LIMIT 1`,
      d.fecha, d.horaFin, d.horaInicio, grupo.salon_id, grupo.educador_id, grupo.id);
  if (solapamiento || horario) throw new AppError(409, 'El salón o educador ya tiene una sesión en esa franja');
}

router.post('/', autenticar, gestor, asynchronous(async (req, res) => {
  const grupoId = validar(idNumero, req.body?.grupoId);
  const d = validar(franja, req.body);
  const row = await db.transaction(async () => {
    await db.run('SELECT pg_advisory_xact_lock(731040)');
    const { grupo, periodo } = await grupoEditable(req, grupoId, programacion);
    await validarFranja(grupo, periodo, d);
    const sesion = await db.one('INSERT INTO sesiones (grupo_id,fecha,hora_inicio,hora_fin) VALUES ($1,$2,$3,$4) RETURNING *',
      grupoId, d.fecha, d.horaInicio, d.horaFin);
    await auditarGestion(req, 'SESION_PROGRAMADA', 'sesion', sesion.id);
    return sesion;
  });
  res.status(201).json(row);
}));

for (const [ruta, evento] of [['reprogramar', 'CAMBIO_HORARIO'], ['cancelar', 'SESION_CANCELADA']]) {
  router.patch('/:id/' + ruta, autenticar, gestor, asynchronous(async (req, res) => {
    const id = validar(idNumero, req.params.id);
    const d = validar(ruta === 'cancelar' ? z.object({ motivoCancelacion: textoCorto }) : franja, req.body);
    const row = await db.transaction(async () => {
      await db.run('SELECT pg_advisory_xact_lock(731040)');
      const { grupo, periodo, sesion } = await sesionEditable(req, id, programacion);
      if (ruta === 'cancelar' && sesion.estado === 'cancelada' && sesion.motivo_cancelacion === d.motivoCancelacion) return sesion;
      if (ruta === 'reprogramar' && sesion.estado === 'programada' && sesion.fecha === d.fecha
          && sesion.hora_inicio.slice(0, 5) === d.horaInicio && sesion.hora_fin.slice(0, 5) === d.horaFin) return sesion;
      if (sesion.estado !== 'programada') throw new AppError(409, 'La sesión ya fue realizada o cancelada');
      if (ruta === 'reprogramar') await validarFranja(grupo, periodo, d, id);
      const actual = ruta === 'cancelar'
        ? await db.one("UPDATE sesiones SET estado = 'cancelada', motivo_cancelacion = $1 WHERE id = $2 RETURNING *", d.motivoCancelacion, id)
        : await db.one(`UPDATE sesiones SET fecha = $1, hora_inicio = $2, hora_fin = $3, recordatorio_enviado = 0
          WHERE id = $4 RETURNING *`, d.fecha,d.horaInicio,d.horaFin,id);
      await auditarGestion(req, ruta === 'cancelar' ? 'SESION_CANCELADA' : 'SESION_REPROGRAMADA', 'sesion', id);
      await publicadorEventos.emitir(evento, { grupo, sesion: actual, db });
      return actual;
    });
    res.json(row);
  }));
}

export default router;
