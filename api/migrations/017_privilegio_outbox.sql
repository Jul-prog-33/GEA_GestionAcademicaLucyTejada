-- Up Migration
DO $$
BEGIN
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='gea_worker') THEN CREATE ROLE gea_worker NOLOGIN; END IF;
END;
$$;
GRANT USAGE ON SCHEMA public TO gea_worker;
GRANT SELECT, INSERT, UPDATE ON outbox_notificaciones TO gea_worker;
GRANT USAGE ON SEQUENCE outbox_notificaciones_id_seq TO gea_worker;
GRANT SELECT (id,correo,activo,verificado_en) ON usuarios TO gea_worker;
GRANT SELECT (id,fecha_nacimiento,usuario_id,acudiente_id) ON estudiantes TO gea_worker;
GRANT SELECT (id,usuario_id,activo) ON acudientes TO gea_worker;
GRANT SELECT (id,grupo_id,fecha,hora_inicio,estado,revision_agenda) ON sesiones TO gea_worker;
GRANT SELECT (id,activo,salon_id,periodo_id,codigo,revision_agenda) ON grupos TO gea_worker;
GRANT SELECT (id,estado) ON periodos TO gea_worker;
GRANT SELECT (id,nombre) ON salones TO gea_worker;
GRANT SELECT (id,grupo_id,estado,estudiante_id) ON matriculas TO gea_worker;
GRANT SELECT (huella,usuario_id,proposito,vence_en), DELETE ON credenciales_un_uso TO gea_worker;
GRANT SELECT (id,vence_en), DELETE ON sesiones_usuario TO gea_worker;
GRANT SELECT (clave,ventana), DELETE ON intentos_auth TO gea_worker;
GRANT SELECT (id,creado_en,lease_hasta), DELETE ON reportes_jobs TO gea_worker;
REVOKE DELETE ON usuarios,estudiantes,acudientes,educadores,programas,salones,periodos,grupos,matriculas,
 sesiones,asistencias,evaluaciones,evaluaciones_historial,observaciones,politicas_privacidad,
 aceptaciones_privacidad,migracion_lotes,migracion_staging,historico_identidades,historico_academico FROM gea_runtime;
