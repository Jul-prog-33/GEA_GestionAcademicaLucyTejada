-- Up Migration
CREATE FUNCTION normalizar_documento(valor text) RETURNS text LANGUAGE sql IMMUTABLE STRICT
RETURN regexp_replace(upper(valor),'[[:space:].-]','','g');

CREATE INDEX documentos_persona_normalizados ON documentos_persona
 (upper(trim(tipo_doc)),normalizar_documento(numero_doc));

CREATE OR REPLACE FUNCTION registrar_documento_persona() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 tipo text;
 numero text;
BEGIN
 IF TG_OP <> 'DELETE' THEN
   tipo := upper(trim(NEW.tipo_doc));
   numero := normalizar_documento(NEW.numero_doc);
   IF numero = '' THEN RAISE EXCEPTION 'Documento inválido' USING ERRCODE='23514'; END IF;
   PERFORM pg_advisory_xact_lock(hashtextextended(tipo || ':' || numero,731045));
   IF EXISTS (SELECT 1 FROM documentos_persona d
     WHERE upper(trim(d.tipo_doc))=tipo AND normalizar_documento(d.numero_doc)=numero
       AND (d.origen<>TG_TABLE_NAME OR d.persona_id<>NEW.id)) THEN
       RAISE EXCEPTION 'Documento duplicado' USING ERRCODE='23505';
   END IF;
 END IF;
 IF TG_OP='INSERT' THEN
   INSERT INTO documentos_persona VALUES (NEW.tipo_doc,NEW.numero_doc,TG_TABLE_NAME,NEW.id);
 ELSIF TG_OP='UPDATE' THEN
   UPDATE documentos_persona SET tipo_doc=NEW.tipo_doc,numero_doc=NEW.numero_doc WHERE origen=TG_TABLE_NAME AND persona_id=NEW.id;
 ELSE
   DELETE FROM documentos_persona WHERE origen=TG_TABLE_NAME AND persona_id=OLD.id;
 END IF;
 RETURN NULL;
END;
$$;
