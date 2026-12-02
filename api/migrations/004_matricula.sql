-- Up Migration
ALTER TABLE grupos DROP COLUMN cupos_ocupados;
ALTER TABLE grupos ADD UNIQUE (id, periodo_id);
ALTER TABLE matriculas ADD FOREIGN KEY (grupo_id, periodo_id) REFERENCES grupos(id, periodo_id);
CREATE INDEX matriculas_estudiante_periodo ON matriculas(estudiante_id, periodo_id, estado);
