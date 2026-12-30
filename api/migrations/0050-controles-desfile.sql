-- El conteo refleja lo constatado, incluso cuando no alcanza los mínimos.
CREATE FUNCTION composicion_coherente(grupo jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE campo text;
BEGIN
  FOREACH campo IN ARRAY ARRAY['total','bailarines','menores','ritmistas','mayores11'] LOOP
    IF jsonb_typeof(grupo->campo) IS DISTINCT FROM 'number'
       OR (grupo->>campo) !~ '^[0-9]+$' THEN RETURN false; END IF;
  END LOOP;
  RETURN (grupo->>'bailarines')::numeric + (grupo->>'ritmistas')::numeric <= (grupo->>'total')::numeric
     AND (grupo->>'menores')::numeric <= (grupo->>'bailarines')::numeric
     AND (grupo->>'mayores11')::numeric <= (grupo->>'ritmistas')::numeric;
END
$$;

CREATE UNIQUE INDEX orden_presentacion_id_noche_idx ON orden_presentacion(id, noche_id);
CREATE TABLE control_desfile (
  operacion_id uuid PRIMARY KEY,
  edicion_id uuid NOT NULL,
  noche_id uuid NOT NULL,
  pasada_id uuid,
  actor_id text NOT NULL REFERENCES usuario(id) ON DELETE RESTRICT,
  version integer NOT NULL CHECK (version > 0),
  tipo text NOT NULL CHECK (tipo IN ('CONTEO','INCIDENTE','AMPLIACION')),
  observada_en timestamptz NOT NULL CHECK (isfinite(observada_en)),
  recibida_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  datos jsonb NOT NULL CHECK (jsonb_typeof(datos) = 'object'),
  FOREIGN KEY (noche_id, edicion_id) REFERENCES noche(id, edicion_id) ON DELETE CASCADE,
  FOREIGN KEY (pasada_id, noche_id) REFERENCES orden_presentacion(id, noche_id) ON DELETE CASCADE,
  CHECK (tipo <> 'CONTEO' OR (pasada_id IS NOT NULL
    AND composicion_coherente(datos->'declarado') AND composicion_coherente(datos->'observado')
    AND jsonb_typeof(datos->'listaConsultada') IS NOT DISTINCT FROM 'boolean')),
  CHECK (tipo <> 'INCIDENTE' OR coalesce(btrim(datos->>'descripcion'),'') <> '')
);
CREATE UNIQUE INDEX control_desfile_pasada_version ON control_desfile(pasada_id, version) WHERE pasada_id IS NOT NULL;
CREATE UNIQUE INDEX control_desfile_noche_version ON control_desfile(noche_id, version) WHERE pasada_id IS NULL;

CREATE TRIGGER a_edicion_operativa_trg BEFORE INSERT OR UPDATE OR DELETE ON control_desfile
  FOR EACH ROW EXECUTE FUNCTION impedir_cambios_edicion_retirada();

CREATE FUNCTION proteger_control_desfile() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    IF TG_OP = 'DELETE' AND edicion_eliminacion_autorizada(OLD.edicion_id) THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'Control inmutable' USING ERRCODE = '23503';
  END IF;
  IF NEW.tipo='AMPLIACION' AND NOT EXISTS (
    SELECT 1 FROM control_desfile i WHERE i.operacion_id=(NEW.datos->>'incidenteId')::uuid
      AND i.tipo='INCIDENTE' AND i.noche_id=NEW.noche_id
      AND i.pasada_id IS NOT DISTINCT FROM NEW.pasada_id
  ) THEN
    RAISE EXCEPTION 'Incidente ajeno al control' USING ERRCODE='23514', CONSTRAINT='control_incidente_origen';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER proteger_control_trg BEFORE INSERT OR UPDATE OR DELETE ON control_desfile
  FOR EACH ROW EXECUTE FUNCTION proteger_control_desfile();
