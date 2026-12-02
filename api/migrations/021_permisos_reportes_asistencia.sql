-- Up Migration
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'gea_reporter') THEN
    GRANT SELECT (id, grupo_id, fecha, estado) ON sesiones TO gea_reporter;
    GRANT SELECT (sesion_id, estudiante_id, estado) ON asistencias TO gea_reporter;
  END IF;
END;
$$;
