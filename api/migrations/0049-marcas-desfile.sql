CREATE TABLE marca_desfile (
  operacion_id uuid PRIMARY KEY,
  edicion_id uuid NOT NULL,
  pasada_id uuid NOT NULL,
  comparsa_id uuid NOT NULL,
  actor_id text NOT NULL REFERENCES usuario(id) ON DELETE RESTRICT,
  version integer NOT NULL CHECK (version > 0),
  tipo text NOT NULL CHECK (tipo IN ('PRESENCIA','INGRESO','INICIO_BATERIA','FIN_BATERIA',
    'INTERRUPCION','REANUDACION','SALIDA')),
  observada_en timestamptz NOT NULL CHECK (isfinite(observada_en)),
  recibida_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  fuente text NOT NULL DEFAULT 'DISPOSITIVO' CHECK (fuente = 'DISPOSITIVO'),
  programado_en timestamptz,
  UNIQUE (pasada_id, version),
  FOREIGN KEY (pasada_id, edicion_id, comparsa_id)
    REFERENCES orden_presentacion(id, edicion_id, comparsa_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX marca_desfile_hito_unico ON marca_desfile(pasada_id, tipo)
  WHERE tipo NOT IN ('INTERRUPCION', 'REANUDACION');

CREATE TRIGGER a_edicion_operativa_trg BEFORE INSERT OR UPDATE OR DELETE ON marca_desfile
  FOR EACH ROW EXECUTE FUNCTION impedir_cambios_edicion_retirada();

CREATE FUNCTION proteger_marca_desfile() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  historial text[];
  ultima timestamptz;
  en_bateria boolean;
  interrumpida boolean;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    IF TG_OP = 'DELETE' AND edicion_eliminacion_autorizada(OLD.edicion_id) THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'Marca inmutable' USING ERRCODE = '23503';
  END IF;

  SELECT p.programado_en INTO NEW.programado_en FROM orden_presentacion p
    WHERE p.id = NEW.pasada_id FOR UPDATE;
  SELECT coalesce(array_agg(tipo), ARRAY[]::text[]), max(observada_en)
    INTO historial, ultima FROM marca_desfile WHERE pasada_id = NEW.pasada_id;
  en_bateria := 'INICIO_BATERIA' = ANY(historial) AND NOT 'FIN_BATERIA' = ANY(historial);
  interrumpida := cardinality(array_positions(historial, 'INTERRUPCION')) >
                   cardinality(array_positions(historial, 'REANUDACION'));
  IF NEW.version <> cardinality(historial) + 1 OR NEW.observada_en < ultima
     OR 'SALIDA' = ANY(historial)
     OR (NEW.tipo = 'PRESENCIA' AND cardinality(historial) > 0)
     OR (NEW.tipo NOT IN ('PRESENCIA','INGRESO') AND NOT 'INGRESO' = ANY(historial))
     OR (NEW.tipo = 'FIN_BATERIA' AND NOT en_bateria)
     OR (NEW.tipo = 'INTERRUPCION' AND interrumpida)
     OR (NEW.tipo = 'REANUDACION' AND NOT interrumpida)
     OR (NEW.tipo = 'SALIDA' AND (en_bateria OR interrumpida)) THEN
    RAISE EXCEPTION 'Secuencia de marcas incompatible' USING ERRCODE = '23514', CONSTRAINT = 'marca_secuencia';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER proteger_marca_trg BEFORE INSERT OR UPDATE OR DELETE ON marca_desfile
  FOR EACH ROW EXECUTE FUNCTION proteger_marca_desfile();
