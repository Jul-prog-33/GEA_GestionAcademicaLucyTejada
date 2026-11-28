import express from 'express';
import jwt from 'jsonwebtoken';
import { db } from '../db/index.js';
import { ROLES_MFA_OBLIGATORIO } from '../roles.js';
import { verifyPassword, hashPassword } from '../services/passwords.js';
import { verificarCodigoTOTP } from '../services/mfa.js';
import { registrarAuditoria } from '../services/auditoria.js';
import { autenticar, JWT_SECRET } from '../middleware/auth.js';

const router = express.Router();

router.post('/login', (req, res) => {
  const { correo, password } = req.body || {};
  if (!correo || !password) {
    return res.status(400).json({ error: 'Correo y contraseña requeridos' });
  }

  const user = db.prepare('SELECT * FROM usuarios WHERE lower(correo) = lower(?)').get(correo.trim());
  if (!user || !user.activo || !verifyPassword(password, user.password_hash)) {
    registrarAuditoria({
      usuarioId: user?.id || null,
      rol: user?.rol || null,
      accion: 'LOGIN_FALLIDO',
      recurso: 'auth',
      resultado: 'DENEGADO',
      detalle: { correo },
      ip: req.ip
    });
    return res.status(401).json({ error: 'Credenciales inválidas' });
  }

  if (ROLES_MFA_OBLIGATORIO.has(user.rol) || user.mfa_habilitado) {
    const mfaToken = jwt.sign({ sub: user.id, mfaPendiente: true }, JWT_SECRET, { expiresIn: '5m' });
    return res.json({ mfaRequerido: true, mfaToken });
  }

  const token = jwt.sign({ sub: user.id, rol: user.rol, mfaVerificado: false }, JWT_SECRET, { expiresIn: '8h' });
  registrarAuditoria({ usuarioId: user.id, rol: user.rol, accion: 'LOGIN_EXITOSO', recurso: 'auth', resultado: 'EXITO', ip: req.ip });

  return res.json({
    token,
    debeCambiarClave: Boolean(user.debe_cambiar_clave),
    usuario: { id: user.id, correo: user.correo, rol: user.rol, nombres: user.nombres, apellidos: user.apellidos }
  });
});

router.post('/mfa/verificar', (req, res) => {
  const { mfaToken, codigo } = req.body || {};
  if (!mfaToken || !codigo) {
    return res.status(400).json({ error: 'Token temporal y código MFA requeridos' });
  }

  try {
    const payload = jwt.verify(mfaToken, JWT_SECRET);
    if (!payload.mfaPendiente) {
      return res.status(400).json({ error: 'Token MFA inválido' });
    }

    const user = db.prepare('SELECT * FROM usuarios WHERE id = ? AND activo = 1').get(payload.sub);
    if (!user || !verificarCodigoTOTP(user.mfa_secreto, codigo)) {
      registrarAuditoria({
        usuarioId: user?.id || null,
        rol: user?.rol || null,
        accion: 'MFA_FALLIDO',
        recurso: 'auth',
        resultado: 'DENEGADO',
        ip: req.ip
      });
      return res.status(401).json({ error: 'Código MFA inválido' });
    }

    const token = jwt.sign({ sub: user.id, rol: user.rol, mfaVerificado: true }, JWT_SECRET, { expiresIn: '8h' });
    registrarAuditoria({ usuarioId: user.id, rol: user.rol, accion: 'LOGIN_MFA_EXITOSO', recurso: 'auth', resultado: 'EXITO', ip: req.ip });

    return res.json({
      token,
      debeCambiarClave: Boolean(user.debe_cambiar_clave),
      usuario: { id: user.id, correo: user.correo, rol: user.rol, nombres: user.nombres, apellidos: user.apellidos }
    });
  } catch {
    return res.status(401).json({ error: 'Token MFA expirado o inválido' });
  }
});

router.post('/cambiar-clave', autenticar, (req, res) => {
  const { claveActual, claveNueva } = req.body || {};
  if (!claveActual || !claveNueva || claveNueva.length < 8) {
    return res.status(400).json({ error: 'La nueva contraseña debe tener al menos 8 caracteres' });
  }

  const user = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(req.user.id);
  if (!verifyPassword(claveActual, user.password_hash)) {
    return res.status(400).json({ error: 'La contraseña actual no coincide' });
  }

  db.prepare('UPDATE usuarios SET password_hash = ?, debe_cambiar_clave = 0 WHERE id = ?')
    .run(hashPassword(claveNueva), req.user.id);

  registrarAuditoria({ usuarioId: req.user.id, rol: req.user.rol, accion: 'CAMBIO_CLAVE', recurso: 'usuario', recursoId: req.user.id, resultado: 'EXITO', ip: req.ip });
  return res.json({ ok: true, mensaje: 'Contraseña actualizada correctamente' });
});

export default router;