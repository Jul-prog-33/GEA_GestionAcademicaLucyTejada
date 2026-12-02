-- Up Migration
ALTER TABLE reportes_jobs ADD COLUMN tipo text NOT NULL DEFAULT 'detallado' CHECK (tipo IN ('detallado','agregado'));
ALTER TABLE reportes_jobs ADD COLUMN alcance_grupo integer REFERENCES grupos(id);
GRANT SELECT (tipo,alcance_grupo) ON reportes_jobs TO gea_reporter;
GRANT SELECT (cupos,activo,educador_id) ON grupos TO gea_reporter;
GRANT SELECT (codigo) ON programas TO gea_reporter;
GRANT SELECT (estado) ON periodos TO gea_reporter;
GRANT SELECT (id,grupo_id,estado) ON sesiones TO gea_reporter;
GRANT SELECT (estado,sesion_id,estudiante_id,matricula_id) ON asistencias TO gea_reporter;
UPDATE reportes_jobs j SET archivo=NULL,estado='fallido',lease_id=NULL,lease_hasta=NULL,error='El alcance anterior del reporte fue revocado'
FROM usuarios u WHERE u.id=j.solicitante_id AND u.rol='direccion';
