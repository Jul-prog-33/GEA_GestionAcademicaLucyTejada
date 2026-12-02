import { z } from 'zod';
import { registrarAuditoria } from './auditoria.js';

export const paginacion = z.object({
  pagina: z.coerce.number().int().min(1).max(100000).default(1),
  limite: z.coerce.number().int().min(1).max(100).default(50),
  buscar: z.string().trim().max(120).default('')
});

export const offset = ({ pagina, limite }) => (pagina - 1) * limite;
export const estadoActivo = z.union([z.boolean(), z.literal(0), z.literal(1)]).transform(Number);

export function auditarGestion(req, accion, recurso, recursoId, detalle = null, resultado = 'EXITO') {
  return registrarAuditoria({ usuarioId: req.user.id, rol: req.user.rol, accion, recurso, recursoId, detalle, resultado, ip: req.ip });
}
