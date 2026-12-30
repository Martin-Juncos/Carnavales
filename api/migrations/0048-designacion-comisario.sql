-- El rol global no designa al operador. Sin altas implícitas ni cuentas para ayudantes.
CREATE TABLE designacion_comisario (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  edicion_id uuid NOT NULL,
  noche_id uuid NOT NULL,
  usuario_id text NOT NULL REFERENCES usuario(id) ON DELETE RESTRICT,
  ayudantes text[] NOT NULL CHECK (array_ndims(ayudantes) = 1 AND cardinality(ayudantes) >= 3
    AND array_position(ayudantes, NULL) IS NULL AND array_to_string(ayudantes, E'\n') !~ '(?n)^[[:blank:]]*$'),
  designada_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revocada_en timestamptz CHECK (revocada_en >= designada_en),
  FOREIGN KEY (noche_id, edicion_id) REFERENCES noche(id, edicion_id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX designacion_comisario_activa_idx ON designacion_comisario (noche_id)
  WHERE revocada_en IS NULL;
CREATE INDEX designacion_comisario_usuario_idx ON designacion_comisario (usuario_id);

CREATE TRIGGER a_edicion_operativa_trg BEFORE INSERT OR UPDATE OR DELETE ON designacion_comisario
  FOR EACH ROW EXECUTE FUNCTION impedir_cambios_edicion_retirada();

-- La cascada desde noche solo puede ejecutarse dentro de la eliminación completa.
CREATE FUNCTION proteger_designacion_comisario() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF edicion_eliminacion_autorizada(OLD.edicion_id) THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'La designación tiene historial' USING ERRCODE = '23503';
  END IF;
  IF OLD.revocada_en IS NOT NULL OR NEW.revocada_en IS NULL
     OR (to_jsonb(NEW) - 'revocada_en') <> (to_jsonb(OLD) - 'revocada_en') THEN
    RAISE EXCEPTION 'Solo se admite revocar la designación' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER proteger_designacion_trg BEFORE UPDATE OR DELETE ON designacion_comisario
  FOR EACH ROW EXECUTE FUNCTION proteger_designacion_comisario();
