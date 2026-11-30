-- Up Migration
CREATE TABLE documentos_persona (
  tipo_doc TEXT NOT NULL,
  numero_doc TEXT NOT NULL,
  origen TEXT NOT NULL CHECK (origen IN ('estudiantes','acudientes')),
  persona_id INTEGER NOT NULL,
  PRIMARY KEY (tipo_doc, numero_doc),
  UNIQUE (origen, persona_id)
);
INSERT INTO documentos_persona (tipo_doc,numero_doc,origen,persona_id)
SELECT tipo_doc,numero_doc,'estudiantes',id FROM estudiantes
UNION ALL
SELECT tipo_doc,numero_doc,'acudientes',id FROM acudientes;

CREATE FUNCTION registrar_documento_persona() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO documentos_persona VALUES (NEW.tipo_doc,NEW.numero_doc,TG_TABLE_NAME,NEW.id);
  ELSIF TG_OP = 'UPDATE' THEN
    UPDATE documentos_persona SET tipo_doc = NEW.tipo_doc, numero_doc = NEW.numero_doc
      WHERE origen = TG_TABLE_NAME AND persona_id = NEW.id;
  ELSE
    DELETE FROM documentos_persona WHERE origen = TG_TABLE_NAME AND persona_id = OLD.id;
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER documento_estudiante AFTER INSERT OR UPDATE OF tipo_doc, numero_doc OR DELETE ON estudiantes
FOR EACH ROW EXECUTE FUNCTION registrar_documento_persona();
CREATE TRIGGER documento_acudiente AFTER INSERT OR UPDATE OF tipo_doc, numero_doc OR DELETE ON acudientes
FOR EACH ROW EXECUTE FUNCTION registrar_documento_persona();
GRANT SELECT, INSERT, UPDATE, DELETE ON documentos_persona TO gea_runtime;
