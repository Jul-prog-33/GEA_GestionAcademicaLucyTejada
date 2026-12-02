-- Up Migration
ALTER TABLE matriculas ALTER COLUMN creado_en SET DEFAULT clock_timestamp();
CREATE INDEX matriculas_vigencia_grupo ON matriculas(grupo_id,creado_en,estudiante_id);
