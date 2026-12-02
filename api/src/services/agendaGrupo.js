export async function consultarAgendaGrupo(db, grupoId) {
  return db.all(`
    WITH grupo AS (
      SELECT g.id, g.codigo, g.salon, g.activo, p.nombre AS programa_nombre,
        per.fecha_inicio, per.fecha_fin, per.estado AS periodo_estado
      FROM grupos g JOIN programas p ON p.id=g.programa_id
      JOIN periodos per ON per.id=g.periodo_id WHERE g.id=$1
    ), dias AS (
      SELECT g.*, d::date AS fecha
      FROM grupo g CROSS JOIN LATERAL generate_series(
        GREATEST((now() AT TIME ZONE 'America/Bogota')::date,g.fecha_inicio)::timestamp,
        LEAST((now() AT TIME ZONE 'America/Bogota')::date+7,g.fecha_fin)::timestamp,
        interval '1 day') AS calendario(d)
      WHERE g.activo=1 AND g.periodo_estado<>'closed'
    ), ocurrencias AS (
      SELECT -(((d.id::bigint*1000000)+(d.fecha-DATE '2000-01-01'))%2147483647)::int AS id,
        d.fecha,h.inicio AS hora_inicio,h.fin AS hora_fin,'programada'::text AS estado,
        NULL::text AS motivo_cancelacion,d.codigo AS grupo_codigo,d.salon,d.programa_nombre,
        true AS horario_recurrente
      FROM dias d JOIN horarios_grupo h ON h.grupo_id=d.id AND h.dia=extract(isodow FROM d.fecha)
      WHERE d.fecha+h.inicio >= (now() AT TIME ZONE 'America/Bogota')
        AND d.fecha+h.inicio < (now() AT TIME ZONE 'America/Bogota')+interval '7 days'
        AND NOT EXISTS (SELECT 1 FROM sesiones s WHERE s.grupo_id=d.id
          AND coalesce(s.fecha_recurrencia,s.fecha)=d.fecha
          AND coalesce(s.inicio_recurrencia,s.hora_inicio)=h.inicio
          AND coalesce(s.fin_recurrencia,s.hora_fin)=h.fin)
    ), sesiones_reales AS (
      SELECT s.id,s.fecha,s.hora_inicio,s.hora_fin,s.estado,s.motivo_cancelacion,
        g.codigo AS grupo_codigo,g.salon,p.nombre AS programa_nombre,false AS horario_recurrente
      FROM sesiones s JOIN grupos g ON g.id=s.grupo_id JOIN programas p ON p.id=g.programa_id
      WHERE s.grupo_id=$1 AND s.estado='programada' AND g.activo=1
        AND s.fecha+s.hora_inicio >= (now() AT TIME ZONE 'America/Bogota')
        AND s.fecha+s.hora_inicio < (now() AT TIME ZONE 'America/Bogota')+interval '7 days'
    )
    SELECT * FROM sesiones_reales UNION ALL SELECT * FROM ocurrencias
    ORDER BY fecha,hora_inicio,id LIMIT 100
  `, grupoId);
}
