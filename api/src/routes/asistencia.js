import express from 'express';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';
import { matriculaService } from '../services/matriculas.js';

const router = express.Router();

router.post('/sesion/:sesionId', autenticar, autorizarRoles(ROLES.EDUCADOR, ROLES.ADMINISTRATIVO), (req, res) => {
  const sesionId = Number(req.params.sesionId);
  const { registros } = req.body || {};
  if (!Array.isArray(registros) || registros.length === 0) {
    return res.status(400).json({ error: 'Debe enviar un arreglo de registros de asistencia' });
  }

  const sesion = db.prepare('SELECT * FROM sesiones WHERE id = ?').get(sesionId);
  if (!sesion) return res.status(404).json({ error: 'Sesión no encontrada' });
  if (sesion.estado === 'cancelada') {
    return res.status(400).json({ error: 'No se puede registrar asistencia en una sesión cancelada' });
  }

  const perdidasCupo = [];

  const tx = db.transaction(() => {
    db.prepare("UPDATE sesiones SET estado = 'realizada' WHERE id = ?").run(sesionId);

    const upsert = db.prepare(`
      INSERT INTO asistencias (sesion_id, estudiante_id, estado, registrado_por, actualizado_en)
      VALUES (?, ?, ?, ?, datetime('now'))
      ON CONFLICT(sesion_id, estudiante_id)
      DO UPDATE SET estado = excluded.estado, registrado_por = excluded.registrado_por, actualizado_en = datetime('now')
    `);

    for (const item of registros) {
      if (!['Presente', 'Ausente'].includes(item.estado)) {
        throw new Error('Estado de asistencia inválido: solo se permite Presente o Ausente');
      }
      upsert.run(sesionId, Number(item.estudianteId), item.estado, req.user.id);
    }
  });

  tx();

  for (const item of registros) {
    if (item.estado === 'Ausente') {
      const perdida = matriculaService.evaluarPerdidaCupoPorAusencias({
        estudianteId: Number(item.estudianteId),
        grupoId: sesion.grupo_id,
        actor: req.user
      });
      if (perdida) perdidasCupo.push(perdida);
    }
  }

  res.json({ ok: true, sesionId, registrosProcesados: registros.length, perdidasCupo });
});

export default router;