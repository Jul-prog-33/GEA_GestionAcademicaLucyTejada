-- Up Migration
CREATE TABLE autorizaciones_menor (
 estudiante_id integer NOT NULL REFERENCES estudiantes(id),
 acudiente_id integer NOT NULL REFERENCES acudientes(id),
 version text NOT NULL REFERENCES politicas_privacidad(version),
 autorizado_en timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(estudiante_id,acudiente_id,version)
);
GRANT SELECT, INSERT ON autorizaciones_menor TO gea_runtime;
GRANT SELECT (id,usuario_id,rol,accion,recurso,recurso_id,resultado,creado_en) ON auditoria TO gea_runtime;
