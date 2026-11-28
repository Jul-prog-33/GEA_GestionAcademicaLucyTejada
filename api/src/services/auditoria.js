import { db } from '../db/index.js';

export function registrarAuditoria(
  { usuarioId = null, rol = null, accion, recurso, recursoId = null, resultado = 'EXITO', detalle = null, ip = null },
  conexion = db
) {
  conexion.prepare(`
    INSERT INTO auditoria (usuario_id, rol, accion, recurso, recurso_id, resultado, detalle_json, ip)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    usuarioId,
    rol,
    accion,
    recurso,
    recursoId != null ? String(recursoId) : null,
    resultado,
    detalle ? JSON.stringify(detalle) : null,
    ip
  );
}