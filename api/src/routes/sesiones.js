import { bloquearOcupacion,validarSesion } from '../services/ocupacion.js';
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
  res.json(await db.all(`SELECT * FROM sesiones WHERE grupo_id = $1
    ORDER BY CASE WHEN fecha=(now() AT TIME ZONE 'America/Bogota')::date THEN 0
        WHEN fecha>(now() AT TIME ZONE 'America/Bogota')::date THEN 1 ELSE 2 END,
      CASE WHEN fecha >= (now() AT TIME ZONE 'America/Bogota')::date THEN fecha END ASC,
      CASE WHEN fecha < (now() AT TIME ZONE 'America/Bogota')::date THEN fecha END DESC,
      hora_inicio,id LIMIT 500`, grupoId));
}));

router.post('/', autenticar, gestor, asynchronous(async (req, res) => {
  const grupoId = validar(idNumero, req.body?.grupoId);
  const d = validar(franja, req.body);
  const row = await db.transaction(async () => {
    await bloquearOcupacion();
    const { grupo, periodo } = await grupoEditable(req, grupoId, programacion);
    // El horario semanal ya crea estas sesiones: aceptar un envío idéntico evita
    // que el cliente reciba un conflicto al confirmar una ocurrencia existente.
    const existente = await db.one(`SELECT * FROM sesiones WHERE grupo_id=$1 AND fecha=$2
      AND hora_inicio=$3 AND hora_fin=$4 AND estado='programada' FOR UPDATE`,
    grupoId,d.fecha,d.horaInicio,d.horaFin);
    if (existente) return { ...existente, yaProgramada: true };
    await validarSesion(grupo,periodo,d.fecha,d.horaInicio,d.horaFin);
    if (await db.one(`SELECT id FROM sesiones WHERE grupo_id=$1 AND fecha=$2 AND estado<>'cancelada'
      AND hora_inicio < $4 AND hora_fin > $3 LIMIT 1`, grupoId,d.fecha,d.horaInicio,d.horaFin)) {
      throw new AppError(409, 'Ya existe una sesión en ese horario');
    }
    const sesion = await db.one('INSERT INTO sesiones (grupo_id,fecha,hora_inicio,hora_fin) VALUES ($1,$2,$3,$4) RETURNING *',
      grupoId, d.fecha, d.horaInicio, d.horaFin);
    await auditarGestion(req, 'SESION_PROGRAMADA', 'sesion', sesion.id);
    await publicadorEventos.emitir('CAMBIO_HORARIO', { grupo, sesion, db });
    return sesion;
  });
  res.status(201).json(row);
}));

for (const [ruta, evento] of [['reprogramar', 'CAMBIO_HORARIO'], ['cancelar', 'SESION_CANCELADA']]) {
  router.patch('/:id/' + ruta, autenticar, gestor, asynchronous(async (req, res) => {
    const id = validar(idNumero, req.params.id);
    const d = validar(ruta === 'cancelar' ? z.object({ motivoCancelacion: textoCorto }) : franja, req.body);
    const row = await db.transaction(async () => {
      await bloquearOcupacion();
      const { grupo, periodo, sesion } = await sesionEditable(req, id, programacion);
      if (ruta === 'cancelar' && sesion.estado === 'cancelada' && sesion.motivo_cancelacion === d.motivoCancelacion) return sesion;
      if (ruta === 'reprogramar' && sesion.estado === 'programada' && sesion.fecha === d.fecha
          && sesion.hora_inicio.slice(0, 5) === d.horaInicio && sesion.hora_fin.slice(0, 5) === d.horaFin) return sesion;
      if (sesion.estado !== 'programada') throw new AppError(409, 'La sesión ya fue realizada o cancelada');
      if (ruta === 'reprogramar') await validarSesion(grupo,periodo,d.fecha,d.horaInicio,d.horaFin,id);
      const actual = ruta === 'cancelar'
        ? await db.one("UPDATE sesiones SET estado = 'cancelada', revision_agenda=revision_agenda+1, motivo_cancelacion = $1 WHERE id = $2 RETURNING *", d.motivoCancelacion, id)
        : await db.one(`UPDATE sesiones s SET fecha = $1, hora_inicio = $2, hora_fin = $3, revision_agenda=revision_agenda+1,
          fecha_recurrencia=CASE WHEN $5 THEN s.fecha ELSE s.fecha_recurrencia END,
          inicio_recurrencia=CASE WHEN $5 THEN s.hora_inicio ELSE s.inicio_recurrencia END,
          fin_recurrencia=CASE WHEN $5 THEN s.hora_fin ELSE s.fin_recurrencia END
          WHERE id = $4 RETURNING *`, d.fecha,d.horaInicio,d.horaFin,id,
          sesion.revision_agenda===0 && Boolean(await db.one(`SELECT 1 FROM horarios_grupo WHERE grupo_id=$1
            AND dia=extract(isodow FROM $2::date) AND inicio=$3 AND fin=$4`,grupo.id,sesion.fecha,sesion.hora_inicio,sesion.hora_fin)));
      await auditarGestion(req, ruta === 'cancelar' ? 'SESION_CANCELADA' : 'SESION_REPROGRAMADA', 'sesion', id);
      await publicadorEventos.emitir(evento, { grupo, sesion: actual, db });
      return actual;
    });
    res.json(row);
  }));
}

export default router;
