-- Up Migration
ALTER TABLE sesiones
  ADD COLUMN fecha_recurrencia date,
  ADD COLUMN inicio_recurrencia time,
  ADD COLUMN fin_recurrencia time,
  ADD CHECK ((fecha_recurrencia IS NULL AND inicio_recurrencia IS NULL AND fin_recurrencia IS NULL)
    OR (fecha_recurrencia IS NOT NULL AND inicio_recurrencia IS NOT NULL AND fin_recurrencia IS NOT NULL
      AND inicio_recurrencia < fin_recurrencia));
CREATE INDEX sesiones_recurrencia_grupo ON sesiones(grupo_id,fecha_recurrencia) WHERE fecha_recurrencia IS NOT NULL;
