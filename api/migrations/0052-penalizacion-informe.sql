-- El acta sigue siendo obligatoria. La muestra solo identifica la evidencia revisada.
ALTER TABLE penalizacion
  ADD COLUMN informe_id uuid REFERENCES documento_comisario(id) ON DELETE RESTRICT,
  ADD COLUMN incidente_id uuid REFERENCES control_desfile(operacion_id) ON DELETE RESTRICT,
  ADD CONSTRAINT penalizacion_origen_completo CHECK ((informe_id IS NULL) = (incidente_id IS NULL));

-- Versionar el informe no convierte el mismo hecho en otro incidente.
CREATE UNIQUE INDEX penalizacion_incidente_activa ON penalizacion(incidente_id, tipo)
  WHERE incidente_id IS NOT NULL AND estado = 'ACTIVA';

CREATE FUNCTION validar_incidente_penalizacion() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM documento_comisario d
    JOIN control_desfile i ON i.noche_id = d.noche_id AND i.edicion_id = d.edicion_id
    JOIN orden_presentacion p ON p.id = i.pasada_id AND p.noche_id = i.noche_id AND p.edicion_id = i.edicion_id
    WHERE d.id = NEW.informe_id AND d.tipo = 'INFORME_NOCHE'
      AND d.edicion_id = NEW.edicion_id AND d.noche_id = NEW.noche_id
      AND i.operacion_id = NEW.incidente_id AND i.tipo = 'INCIDENTE'
      AND p.comparsa_id = NEW.comparsa_id AND p.estado = 'SCHEDULED'
      AND d.contenido->'pasadas' @> jsonb_build_array(jsonb_build_object(
        'pasada', jsonb_build_object('id', p.id),
        'incidentes', jsonb_build_array(jsonb_build_object('operacionId', i.operacion_id))))
    FOR SHARE OF p
  ) THEN
    RAISE EXCEPTION 'INCIDENTE_AJENO_AL_INFORME'
      USING ERRCODE='23514', CONSTRAINT='penalizacion_incidente_invalido';
  END IF;
  RETURN NEW;
END
$$;

-- El trigger de 0027 ya impide modificar el vínculo durante una anulación.
CREATE TRIGGER penalizacion_validar_incidente_trg BEFORE INSERT ON penalizacion
  FOR EACH ROW WHEN (NEW.informe_id IS NOT NULL) EXECUTE FUNCTION validar_incidente_penalizacion();
