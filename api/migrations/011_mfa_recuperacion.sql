-- Up Migration
CREATE TABLE mfa_recuperacion (
  huella TEXT PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX mfa_recuperacion_usuario ON mfa_recuperacion(usuario_id);
GRANT SELECT, INSERT, DELETE ON mfa_recuperacion TO gea_runtime;
