import { z } from 'zod';
import { textoCorto, validar } from '../validators.js';
import { AppError } from '../errors.js';
import { asynchronous } from '../middleware/asynchronous.js';
import express from 'express';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';
import { registrarAuditoria } from '../services/auditoria.js';

const router = express.Router();

router.get('/vigente', asynchronous(async (_req, res) => {
  const politica = await db.one('SELECT id, version, titulo, contenido_html, creado_en FROM politicas_privacidad WHERE vigente = 1 ORDER BY id DESC LIMIT 1');
  if (!politica) return res.status(404).json({ error: 'No hay política de privacidad vigente' });
  res.json(politica);
}));

router.post('/', autenticar, autorizarRoles(ROLES.TI), asynchronous(async (req, res) => {
  const { version, titulo, contenidoHtml } = req.body || {};
  if (!version || !titulo || !contenidoHtml) {
    return res.status(400).json({ error: 'version, titulo y contenidoHtml son obligatorios' });
  }

  const tx = async () => db.transaction(async () => {
    await db.run('UPDATE politicas_privacidad SET vigente = 0 WHERE vigente = 1');
    const info = await db.one(`
      INSERT INTO politicas_privacidad (version, titulo, contenido_html, vigente)
      VALUES ($1, $2, $3, 1)
     RETURNING id`, version.trim(), titulo.trim(), contenidoHtml);
    await registrarAuditoria({
      usuarioId: req.user.id,
      rol: req.user.rol,
      accion: 'POLITICA_PRIVACIDAD_ACTUALIZADA',
      recurso: 'politicas_privacidad',
      recursoId: info.id,
      resultado: 'EXITO',
      detalle: { version },
      ip: req.ip
    });
    return await db.one('SELECT * FROM politicas_privacidad WHERE id = $1', info.id);
  });

  res.status(201).json(await tx());
}));

router.post('/aceptar', autenticar, asynchronous(async (req, res) => {
  const { version } = validar(z.object({ version: textoCorto, aceptaPrivacidad: z.literal(true) }), req.body);
  await db.transaction(async () => {
    if (!await db.one('SELECT version FROM politicas_privacidad WHERE version = $1 AND vigente = 1 FOR SHARE', version)) {
      throw new AppError(409, 'La política ya no está vigente');
    }
    const result = await db.run('INSERT INTO aceptaciones_privacidad (usuario_id, version) VALUES ($1, $2) ON CONFLICT DO NOTHING', req.user.id, version);
    if (result.rowCount) await registrarAuditoria({
      usuarioId: req.user.id, rol: req.user.rol, accion: 'POLITICA_ACEPTADA',
      recurso: 'politicas_privacidad', recursoId: version, resultado: 'EXITO', ip: req.ip
    });
  });
  res.status(204).end();
}));

export default router;