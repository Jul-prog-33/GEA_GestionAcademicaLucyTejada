-- Up Migration
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'gea_runtime') THEN
    CREATE ROLE gea_runtime NOLOGIN;
  END IF;
END;
$$;

GRANT USAGE ON SCHEMA public TO gea_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  usuarios, estudiantes, acudientes, educadores, programas, salones, periodos, grupos, horarios_grupo,
  matriculas, sesiones, asistencias, evaluaciones, evaluaciones_historial, observaciones, politicas_privacidad,
  aceptaciones_privacidad, sesiones_usuario, credenciales_un_uso, intentos_auth, outbox_notificaciones,
  reportes_jobs, migracion_lotes, migracion_staging, historico_identidades, historico_academico
TO gea_runtime;
GRANT SELECT ON matriculas_analiticas TO gea_runtime;
GRANT INSERT ON auditoria TO gea_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO gea_runtime;
