-- Up Migration
CREATE TABLE sesiones_usuario (
  id UUID PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  mfa BOOLEAN NOT NULL,
  vence_en TIMESTAMPTZ NOT NULL,
  revocada_en TIMESTAMPTZ
);
CREATE INDEX sesiones_usuario_usuario ON sesiones_usuario(usuario_id);

CREATE TABLE credenciales_un_uso (
  huella TEXT PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  proposito TEXT NOT NULL CHECK (proposito IN ('activacion', 'recuperacion', 'mfa')),
  vence_en TIMESTAMPTZ NOT NULL,
  secreto_pendiente TEXT
);
CREATE INDEX credenciales_usuario ON credenciales_un_uso(usuario_id, proposito);

ALTER TABLE usuarios ADD COLUMN verificado_en TIMESTAMPTZ;
ALTER TABLE usuarios ADD COLUMN ultimo_totp BIGINT;
UPDATE usuarios SET verificado_en = creado_en WHERE activo = 1;

CREATE TABLE intentos_auth (
  clave TEXT PRIMARY KEY,
  ventana TIMESTAMPTZ NOT NULL,
  total INTEGER NOT NULL CHECK (total > 0)
);

CREATE TABLE aceptaciones_privacidad (
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  version TEXT NOT NULL REFERENCES politicas_privacidad(version),
  aceptado_en TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (usuario_id, version)
);

ALTER TABLE acudientes ADD COLUMN activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1));
ALTER TABLE estudiantes ADD COLUMN activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1));
