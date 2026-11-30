-- Up Migration
ALTER TABLE reportes_jobs ADD COLUMN rol_solicitante text CHECK (rol_solicitante IN ('administrativo','direccion','educador'));
UPDATE reportes_jobs j SET rol_solicitante=u.rol FROM usuarios u
 WHERE u.id=j.solicitante_id AND u.rol IN ('administrativo','direccion');
GRANT SELECT (solicitante_id,rol_solicitante) ON reportes_jobs TO gea_reporter;
GRANT SELECT (id,rol,activo,verificado_en) ON usuarios TO gea_reporter;
