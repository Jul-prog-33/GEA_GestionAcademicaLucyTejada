import { db } from '../db/index.js';
import { AppError } from '../errors.js';

export const bloquearOcupacion = () => db.run('SELECT pg_advisory_xact_lock(731040)');

export async function validarOcupacion({ salonId, grupoId, desde, hasta, dia, inicio, fin, sesionId=null, recurrente=false }) {
  const conflicto = await db.one(`WITH franjas AS (
    SELECT h.dia,h.inicio,h.fin,g.id,GREATEST(p.fecha_inicio,$2::date) AS desde,LEAST(p.fecha_fin,$3::date) AS hasta
    FROM horarios_grupo h JOIN grupos g ON g.id=h.grupo_id JOIN periodos p ON p.id=g.periodo_id
    WHERE g.salon_id=$1 AND g.activo=1 AND p.estado<>'closed' AND g.id IS DISTINCT FROM $7::int
      AND h.dia=$4 AND h.inicio<$6::time AND h.fin>$5::time
  )
  SELECT 1 FROM franjas
  WHERE desde+((dia-extract(isodow FROM desde)::int+7)%7)<=hasta
  UNION ALL
  SELECT 1 FROM sesiones s JOIN grupos g ON g.id=s.grupo_id JOIN periodos p ON p.id=g.periodo_id
  WHERE g.salon_id=$1 AND g.activo=1 AND p.estado<>'closed' AND s.estado<>'cancelada'
    AND s.fecha BETWEEN $2::date AND $3::date AND extract(isodow FROM s.fecha)=$4
    AND s.hora_inicio<$6::time AND s.hora_fin>$5::time AND s.id IS DISTINCT FROM $8::int
    AND (NOT $9::boolean OR g.id IS DISTINCT FROM $7::int) LIMIT 1`,
    salonId,desde,hasta,dia,inicio,fin,grupoId,sesionId,recurrente);
  if (conflicto) throw new AppError(409,'El salón ya está ocupado en esa franja');
}

export async function validarSesion(grupo,periodo,fecha,inicio,fin,id=null) {
  if (fecha<periodo.fecha_inicio || fecha>periodo.fecha_fin) throw new AppError(400,'La sesión está fuera del periodo');
  if (!grupo.activo) throw new AppError(409,'El grupo está inactivo');
  const dia=new Date(fecha+'T00:00:00Z').getUTCDay() || 7;
  await validarOcupacion({ salonId:grupo.salon_id,grupoId:grupo.id,desde:fecha,hasta:fecha,dia,inicio,fin,sesionId:id });
}

export async function validarAgenda(grupo,periodo,horarios) {
  if (!grupo.activo) return;
  for (const h of horarios) {
    await validarOcupacion({ salonId:grupo.salon_id,grupoId:grupo.id ?? null,
      desde:periodo.fecha_inicio,hasta:periodo.fecha_fin,...h,recurrente:true });
  }
  const sesiones = grupo.id ? await db.all("SELECT * FROM sesiones WHERE grupo_id=$1 AND estado<>'cancelada' ORDER BY id",grupo.id) : [];
  for (const s of sesiones) await validarSesion(grupo,periodo,s.fecha,s.hora_inicio,s.hora_fin,s.id);
}
