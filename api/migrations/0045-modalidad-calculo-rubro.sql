-- Las versiones históricas no se reclasifican. Un borrador puede quedar
-- pendiente de revisión; los hijos solo alimentan el cálculo de su raíz.
ALTER TABLE rubro_version
  ADD COLUMN modalidad_calculo text,
  ADD CONSTRAINT rubro_modalidad_calculo_valida CHECK (
    modalidad_calculo IS NULL OR (
      padre_id IS NULL AND (
        (modalidad_calculo IN ('FIJO_INDIVIDUAL', 'FIJO_GENERAL')
          AND tipo_rubro IS DISTINCT FROM 'ALEATORIO' AND suma_a_comparsa)
        OR (modalidad_calculo = 'ALEATORIO'
          AND tipo_rubro IS NOT DISTINCT FROM 'ALEATORIO' AND NOT suma_a_comparsa)
      )
    )
  );

CREATE FUNCTION validar_modalidades_publicacion_2027() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM edicion WHERE id = NEW.edicion_id AND anio = 2027)
     AND EXISTS (SELECT 1 FROM rubro_version
                  WHERE version_id = NEW.id AND padre_id IS NULL AND modalidad_calculo IS NULL) THEN
    RAISE EXCEPTION 'Hay rubros sin modalidad de cálculo'
      USING ERRCODE = '23514', CONSTRAINT = 'publicacion_modalidades_completas';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER validar_modalidades_publicacion_2027
  BEFORE UPDATE OF estado ON version_reglamento
  FOR EACH ROW WHEN (OLD.estado = 'BORRADOR' AND NEW.estado = 'PUBLICADA')
  EXECUTE FUNCTION validar_modalidades_publicacion_2027();
