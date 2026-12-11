-- Recibo de una importación confirmada. No almacena documentos ni texto OCR.
-- La única cascada pertenece a la eliminación completa autorizada de la edición.
CREATE TABLE importacion_nomina (
  operation_id uuid PRIMARY KEY,
  edicion_id uuid NOT NULL REFERENCES edicion(id) ON DELETE CASCADE,
  comparsa_id uuid NOT NULL,
  version_id uuid NOT NULL,
  huella_archivo text NOT NULL CHECK (huella_archivo ~ '^[0-9a-f]{64}$'),
  huella_contenido text NOT NULL CHECK (huella_contenido ~ '^[0-9a-f]{64}$'),
  resultado jsonb NOT NULL,
  creada_por text NOT NULL REFERENCES usuario(id) ON DELETE RESTRICT,
  creada_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (edicion_id, comparsa_id, version_id, huella_archivo)
);
CREATE FUNCTION proteger_importacion_nomina() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND edicion_eliminacion_autorizada(OLD.edicion_id) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'IMPORTACION_NO_MODIFICABLE' USING ERRCODE = 'check_violation';
END;
$$;
CREATE TRIGGER importacion_nomina_inmutable
  BEFORE UPDATE OR DELETE ON importacion_nomina
  FOR EACH ROW EXECUTE FUNCTION proteger_importacion_nomina();
CREATE TRIGGER importacion_nomina_no_truncate
  BEFORE TRUNCATE ON importacion_nomina
  FOR EACH STATEMENT EXECUTE FUNCTION auditoria_impedir_truncate();
CREATE TRIGGER a_edicion_operativa_trg
  BEFORE INSERT ON importacion_nomina
  FOR EACH ROW EXECUTE FUNCTION impedir_cambios_edicion_retirada();
CREATE TRIGGER importacion_nomina_padron
  BEFORE INSERT ON importacion_nomina
  FOR EACH ROW EXECUTE FUNCTION exigir_padron_editable();
