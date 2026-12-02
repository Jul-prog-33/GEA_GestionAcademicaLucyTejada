-- Up Migration
ALTER TABLE sesiones ADD COLUMN automatico BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE observaciones ADD COLUMN visible_acudiente BOOLEAN NOT NULL DEFAULT TRUE;
GRANT SELECT (fecha) ON sesiones TO gea_reporter;

-- Materializa las ocurrencias futuras de los grupos que ya existen.
INSERT INTO sesiones (grupo_id, fecha, hora_inicio, hora_fin, automatico)
SELECT g.id, calendario.fecha::date, h.inicio, h.fin, TRUE
FROM grupos g
JOIN periodos p ON p.id = g.periodo_id
JOIN horarios_grupo h ON h.grupo_id = g.id
CROSS JOIN LATERAL generate_series(
  GREATEST((now() AT TIME ZONE 'America/Bogota')::date, p.fecha_inicio)::timestamp,
  p.fecha_fin::timestamp,
  interval '1 day'
) AS calendario(fecha)
WHERE g.activo = 1 AND p.estado <> 'closed'
  AND extract(isodow FROM calendario.fecha) = h.dia
  AND (calendario.fecha::date + h.inicio) AT TIME ZONE 'America/Bogota' >= now()
  AND NOT EXISTS (
    SELECT 1 FROM sesiones s WHERE s.grupo_id = g.id
      AND coalesce(s.fecha_recurrencia, s.fecha) = calendario.fecha::date
      AND coalesce(s.inicio_recurrencia, s.hora_inicio) = h.inicio
      AND coalesce(s.fin_recurrencia, s.hora_fin) = h.fin
  );

CREATE INDEX sesiones_automaticas_futuras
  ON sesiones (grupo_id, fecha) WHERE automatico AND estado = 'programada';
