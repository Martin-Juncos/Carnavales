CREATE TABLE resumen_nocturno (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  edicion_id uuid NOT NULL REFERENCES edicion(id) ON DELETE CASCADE,
  noche_id uuid NOT NULL REFERENCES noche(id) ON DELETE CASCADE,
  generado_por text NOT NULL REFERENCES usuario(id),
  generado_en timestamptz NOT NULL DEFAULT now(),
  contenido bytea NOT NULL,
  hash_sha256 char(64) NOT NULL,
  UNIQUE (noche_id)
);

CREATE FUNCTION proteger_resumen_nocturno() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND edicion_eliminacion_autorizada(OLD.edicion_id) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'RESUMEN_NOCTURNO_INMODIFICABLE' USING ERRCODE = 'check_violation';
END;
$$;

CREATE TRIGGER resumen_nocturno_inmutable
BEFORE UPDATE OR DELETE ON resumen_nocturno
FOR EACH ROW EXECUTE FUNCTION proteger_resumen_nocturno();
