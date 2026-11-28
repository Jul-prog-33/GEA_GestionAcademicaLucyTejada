import express from 'express';
import { db } from '../db/index.js';
import { autenticar, autorizarRoles } from '../middleware/auth.js';
import { ROLES, ROLES_MFA_OBLIGATORIO } from '../roles.js';
import { hashPassword, generarClaveTemporal } from '../services/passwords.js';
import { generarSecretoMFA } from '../services/mfa.js';
import { registrarAuditoria } from '../services/auditoria.js';

const router = express.Router();

router.get('/', autenticar, autorizarRoles(ROLES.TI, ROLES.ADMINISTRATIVO), (_req, res) => {
  const usuarios = db.prepare(`
    SELECT id, correo, rol, nombres, apellidos, activo, debe_cambiar_clave, mfa_habilitado, creado_en
    FROM usuarios ORDER BY id DESC
  `).all();
  res.json(usuarios);
});

router.post('/', autenticar, autorizarRoles(ROLES.TI, ROLES.ADMINISTRATIVO), (req, res) => {
  const { correo, rol, nombres, apellidos } = req.body || {};
  if (!correo || !rol || !nombres || !apellidos) {
    return res.status(400).json({ error: 'correo, rol, nombres y apellidos son obligatorios' });
  }

  if (req.user.rol === ROLES.ADMINISTRATIVO && rol !== ROLES.EDUCADOR) {
    registrarAuditoria({
      usuarioId: req.user.id,
      rol: req.user.rol,
      accion: 'CREACION_USUARIO_DENEGADA',
      recurso: 'usuario',
      resultado: 'DENEGADO',
      detalle: { rolSolicitado: rol },
      ip: req.ip
    });
    return res.status(403).json({ error: 'El rol administrativo solo puede crear cuentas de educador' });
  }

  const claveTemporal = generarClaveTemporal();
  const requiereMfa = ROLES_MFA_OBLIGATORIO.has(rol) ? 1 : 0;
  const secretoMfa = requiereMfa ? generarSecretoMFA() : null;

  try {
    const info = db.prepare(`
      INSERT INTO usuarios (correo, password_hash, rol, nombres, apellidos, activo, debe_cambiar_clave, mfa_habilitado, mfa_secreto)
      VALUES (?, ?, ?, ?, ?, 1, 1, ?, ?)
    `).run(correo.trim().toLowerCase(), hashPassword(claveTemporal), rol, nombres.trim(), apellidos.trim(), requiereMfa, secretoMfa);

    registrarAuditoria({
      usuarioId: req.user.id,
      rol: req.user.rol,
      accion: 'USUARIO_CREADO',
      recurso: 'usuario',
      recursoId: info.lastInsertRowid,
      resultado: 'EXITO',
      detalle: { correo, rol },
      ip: req.ip
    });

    res.status(201).json({
      id: info.lastInsertRowid,
      correo: correo.trim().toLowerCase(),
      rol,
      claveTemporal,
      mfaSecreto: secretoMfa
    });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'Ya existe un usuario con ese correo electrónico' });
    }
    throw err;
  }
});

export default router;