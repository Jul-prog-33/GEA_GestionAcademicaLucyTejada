import { db } from '../db/index.js';
import { AppError } from '../errors.js';
export const contexto = `FROM matriculas m JOIN estudiantes e ON e.id=m.estudiante_id
 JOIN grupos g ON g.id=m.grupo_id JOIN programas p ON p.id=g.programa_id JOIN periodos per ON per.id=m.periodo_id
 JOIN salones s ON s.id=g.salon_id LEFT JOIN acudientes a ON a.id=e.acudiente_id`;
export const alcance = `($1='administrativo' OR ($1='educador' AND g.educador_id=$2)
 OR ($1='estudiante' AND e.usuario_id=$2)
 OR ($1='acudiente' AND a.usuario_id=$2 AND a.activo=1 AND e.usuario_id IS NULL
 AND e.fecha_nacimiento > current_date - interval '18 years'))`;
export async function exigirMatricula(req,id) {
 const row=await db.one(`SELECT m.id,m.grupo_id ${contexto} WHERE ${alcance} AND m.id=$3`,req.user.rol,req.user.id,id);
 if (!row) throw new AppError(403,'No tiene acceso a la matrícula');
 return row;
}
export const vigenciaEnSesion = `m.creado_en <= (s.fecha+s.hora_inicio) AT TIME ZONE 'America/Bogota'
 AND (m.estado='activa' OR m.actualizado_en > (s.fecha+s.hora_inicio) AT TIME ZONE 'America/Bogota')`;
