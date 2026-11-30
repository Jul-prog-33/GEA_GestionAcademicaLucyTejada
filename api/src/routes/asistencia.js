import express from 'express';
import { z } from 'zod';
import { asynchronous } from '../middleware/asynchronous.js';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';
import { AppError } from '../errors.js';
import { matriculaService } from '../services/matriculas.js';
import { sesionEditable } from '../services/seguimiento.js';
import { auditarGestion } from '../services/gestion.js';
import { idNumero, validar } from '../validators.js';

const router = express.Router();
const body = z.object({ registros: z.array(z.object({ estudianteId: idNumero, estado: z.enum(['Presente', 'Ausente']) }))
  .min(1).max(1000).refine(list => new Set(list.map(item => item.estudianteId)).size === list.length) });

router.post('/sesion/:sesionId', autenticar, autorizarRoles(ROLES.EDUCADOR), asynchronous(async (req, res) => {
  const sesionId = validar(idNumero, req.params.sesionId);
  const { registros } = validar(body, req.body);
  const perdidasCupo = await db.transaction(async () => {
    const { grupo, sesion } = await sesionEditable(req, sesionId);
    if (sesion.estado === 'cancelada' || !sesion.iniciada) throw new AppError(409, 'La sesión está cancelada o todavía no ha comenzado');
    await db.run("UPDATE sesiones SET estado = 'realizada' WHERE id = $1", sesionId);
    const perdidas = [];
    for (const { estudianteId, estado } of registros) {
      const previa = await db.one('SELECT estado, matricula_id FROM asistencias WHERE sesion_id = $1 AND estudiante_id = $2', sesionId, estudianteId);
      const mat = previa ? null : await db.one(`SELECT m.id FROM matriculas m JOIN sesiones s ON s.id = $3
        WHERE m.estudiante_id = $1 AND m.grupo_id = $2 AND m.estado = 'activa'
          AND (m.creado_en AT TIME ZONE 'America/Bogota')::date <= s.fecha FOR UPDATE OF m`, estudianteId, grupo.id, sesionId);
      if (!previa && !mat) throw new AppError(409, 'El estudiante no tenía matrícula elegible para esta sesión');
      if (previa?.estado === estado) continue;
      const matriculaRegistroId = previa?.matricula_id ?? mat?.id ?? null;
      const row = await db.one(`INSERT INTO asistencias (sesion_id, estudiante_id, estado, registrado_por, matricula_id)
        VALUES ($1,$2,$3,$4,$5) ON CONFLICT (sesion_id, estudiante_id)
        DO UPDATE SET estado = excluded.estado, registrado_por = excluded.registrado_por, actualizado_en = now()
        RETURNING id`, sesionId, estudianteId, estado, req.user.id, matriculaRegistroId);
      await auditarGestion(req, previa ? 'ASISTENCIA_CORREGIDA' : 'ASISTENCIA_REGISTRADA', 'asistencia', row.id,
        { anterior: previa?.estado ?? null, estado });
      if (estado === 'Ausente' && matriculaRegistroId) {
        const perdida = await matriculaService.evaluarPerdidaCupoPorAusencias({
          estudianteId, grupoId: grupo.id, actor: req.user, matriculaRegistroId
        });
        if (perdida) perdidas.push(perdida);
      }
    }
    return perdidas;
  });
  res.json({ ok: true, sesionId, registrosProcesados: registros.length, perdidasCupo });
}));

export default router;
