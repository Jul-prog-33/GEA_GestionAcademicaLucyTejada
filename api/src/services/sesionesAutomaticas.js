export async function sincronizarSesionesAutomaticas(db, grupoId) {
  const grupo = await db.one(`SELECT g.id, g.activo, p.estado AS periodo_estado, p.fecha_inicio, p.fecha_fin
    FROM grupos g JOIN periodos p ON p.id = g.periodo_id WHERE g.id = $1`, grupoId);
  if (!grupo) return 0;

  // Quita ocurrencias futuras antiguas al cambiar el horario, conservando cancelaciones,
  // reprogramaciones manuales y cualquier sesión que ya tenga asistencia.
  await db.run(`DELETE FROM sesiones s WHERE s.grupo_id = $1 AND s.automatico
    AND s.estado = 'programada' AND s.fecha >= (now() AT TIME ZONE 'America/Bogota')::date
    AND s.fecha_recurrencia IS NULL
    AND NOT EXISTS (SELECT 1 FROM asistencias a WHERE a.sesion_id = s.id)
    AND NOT EXISTS (SELECT 1 FROM horarios_grupo h WHERE h.grupo_id = s.grupo_id
      AND h.dia = extract(isodow FROM s.fecha) AND h.inicio = s.hora_inicio AND h.fin = s.hora_fin)`, grupoId);

  if (grupo.activo !== 1 || grupo.periodo_estado === 'closed') return 0;
  const resultado = await db.run(`INSERT INTO sesiones (grupo_id, fecha, hora_inicio, hora_fin, automatico)
    SELECT g.id, calendario.fecha::date, h.inicio, h.fin, TRUE
    FROM grupos g JOIN periodos p ON p.id = g.periodo_id
    JOIN horarios_grupo h ON h.grupo_id = g.id
    CROSS JOIN LATERAL generate_series(
      GREATEST((now() AT TIME ZONE 'America/Bogota')::date, p.fecha_inicio)::timestamp,
      p.fecha_fin::timestamp, interval '1 day'
    ) AS calendario(fecha)
    WHERE g.id = $1 AND g.activo = 1 AND p.estado <> 'closed'
      AND extract(isodow FROM calendario.fecha) = h.dia
      AND (calendario.fecha::date + h.inicio) AT TIME ZONE 'America/Bogota' >= now()
      AND NOT EXISTS (SELECT 1 FROM sesiones s WHERE s.grupo_id = g.id
        AND coalesce(s.fecha_recurrencia, s.fecha) = calendario.fecha::date
        AND coalesce(s.inicio_recurrencia, s.hora_inicio) = h.inicio
        AND coalesce(s.fin_recurrencia, s.hora_fin) = h.fin)` , grupoId);
  return resultado.rowCount;
}
