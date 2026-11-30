-- Up Migration
CREATE TABLE reportes_jobs (
  id UUID PRIMARY KEY,
  solicitante_id INTEGER NOT NULL REFERENCES usuarios(id),
  formato TEXT NOT NULL CHECK (formato IN ('csv', 'xlsx', 'pdf')),
  filtros JSONB NOT NULL,
  estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','procesando','listo','fallido')),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  intentos INTEGER NOT NULL DEFAULT 0,
  lease_hasta TIMESTAMPTZ,
  lease_id UUID,
  error TEXT,
  archivo BYTEA CHECK (octet_length(archivo) <= 2097152)
);
CREATE INDEX reportes_job_solicitante ON reportes_jobs(solicitante_id, creado_en DESC);
CREATE INDEX reportes_job_procesar ON reportes_jobs(creado_en) WHERE estado IN ('pendiente','procesando');

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'gea_reporter') THEN
    CREATE ROLE gea_reporter NOLOGIN;
  END IF;
END;
$$;

GRANT USAGE ON SCHEMA public TO gea_reporter;
GRANT SELECT (id, estudiante_id, grupo_id, periodo_id, estado) ON matriculas TO gea_reporter;
GRANT SELECT (id, nombre) ON programas, periodos TO gea_reporter;
GRANT SELECT (id, codigo, periodo_id, programa_id) ON grupos TO gea_reporter;
GRANT SELECT (id, nombres, apellidos, genero, barrio_zona, ciudad_origen) ON estudiantes TO gea_reporter;
GRANT SELECT (matricula_id, nivel) ON evaluaciones TO gea_reporter;
GRANT SELECT (id, formato, filtros, creado_en, estado, intentos, lease_hasta, lease_id),
  UPDATE (estado, intentos, lease_hasta, lease_id, actualizado_en, error, archivo) ON reportes_jobs TO gea_reporter;
