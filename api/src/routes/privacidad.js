import express from 'express';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES } from '../roles.js';
import { registrarAuditoria } from '../services/auditoria.js';

const router = express.Router();

router.get('/vigente', (_req, res) => {
  const politica = db.prepare('SELECT id, version, titulo, contenido_html, creado_en FROM politicas_privacidad WHERE vigente = 1 ORDER BY id DESC LIMIT 1').get();
  if (!politica) return res.status(404).json({ error: 'No hay política de privacidad vigente' });
  res.json(politica);
});

router.post('/', autenticar, autorizarRoles(ROLES.TI, ROLES.ADMINISTRATIVO), (req, res) => {
  const { version, titulo, contenidoHtml } = req.body || {};
  if (!version || !titulo || !contenidoHtml) {
    return res.status(400).json({ error: 'version, titulo y contenidoHtml son obligatorios' });
  }

  const tx = db.transaction(() => {
    db.prepare('UPDATE politicas_privacidad SET vigente = 0 WHERE vigente = 1').run();
    const info = db.prepare(`
      INSERT INTO politicas_privacidad (version, titulo, contenido_html, vigente)
      VALUES (?, ?, ?, 1)
    `).run(version.trim(), titulo.trim(), contenidoHtml);
    registrarAuditoria({
      usuarioId: req.user.id,
      rol: req.user.rol,
      accion: 'POLITICA_PRIVACIDAD_ACTUALIZADA',
      recurso: 'politicas_privacidad',
      recursoId: info.lastInsertRowid,
      resultado: 'EXITO',
      detalle: { version },
      ip: req.ip
    });
    return db.prepare('SELECT * FROM politicas_privacidad WHERE id = ?').get(info.lastInsertRowid);
  });

  res.status(201).json(tx());
});

export default router;