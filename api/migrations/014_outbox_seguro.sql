-- Up Migration
ALTER TABLE outbox_notificaciones ADD COLUMN protegido boolean NOT NULL DEFAULT false;
ALTER TABLE grupos ADD COLUMN revision_agenda integer NOT NULL DEFAULT 0;
ALTER TABLE sesiones ADD COLUMN revision_agenda integer NOT NULL DEFAULT 0;
DELETE FROM credenciales_un_uso WHERE proposito IN ('activacion','recuperacion');
UPDATE outbox_notificaciones SET cuerpo='', estado='fallido',reintentos=5,lease_id=NULL,lease_hasta=NULL,
 ultimo_error='CREDENCIAL_REEMPLAZADA' WHERE evento_tipo IN ('ACTIVACION','RECUPERACION','CLAVE_TEMPORAL') AND estado<>'enviado';
UPDATE outbox_notificaciones SET cuerpo='' WHERE evento_tipo IN ('ACTIVACION','RECUPERACION','CLAVE_TEMPORAL');
