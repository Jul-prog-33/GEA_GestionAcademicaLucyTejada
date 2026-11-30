import { db } from '../db/index.js';

export async function registrarAuditoria(
  { usuarioId = null, rol = null, accion, recurso, recursoId = null, resultado = 'EXITO', detalle = null, ip = null },
  conexion = db
) {
  await conexion.run(`
    INSERT INTO auditoria (usuario_id, rol, accion, recurso, recurso_id, resultado, detalle_json, ip)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
  `, usuarioId,
    rol,
    accion,
    recurso,
    recursoId != null ? String(recursoId) : null,
    resultado,
    detalle ? JSON.stringify(detalle) : null,
    ip
  );
}