-- Up Migration
ALTER TABLE outbox_notificaciones ADD COLUMN clave_evento TEXT UNIQUE;
ALTER TABLE outbox_notificaciones ADD COLUMN lease_id UUID;
ALTER TABLE outbox_notificaciones ADD COLUMN lease_hasta TIMESTAMPTZ;
ALTER TABLE outbox_notificaciones ADD COLUMN vence_en TIMESTAMPTZ;
