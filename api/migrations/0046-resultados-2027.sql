-- El detalle exacto se conserva junto al puntaje de presentación. Los
-- resultados anteriores siguen siendo inmutables y no requieren reconstrucción.
ALTER TABLE resultado_rubro_sujeto ADD COLUMN detalle jsonb
  CHECK (detalle IS NULL OR jsonb_typeof(detalle) = 'object');

ALTER TABLE rubro_version ADD COLUMN reina_infantil boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT reina_infantil_fija CHECK (
    NOT reina_infantil OR (padre_id IS NULL AND tipo_sujeto = 'PERSONA'
      AND modalidad_calculo IS NOT DISTINCT FROM 'FIJO_INDIVIDUAL')
  );

CREATE FUNCTION reina_infantil_valida(version_objetivo uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  WITH reinas AS (
    SELECT id FROM rubro_version WHERE version_id = version_objetivo AND reina_infantil
  ), trajes AS (
    SELECT h.id, h.tipo_sujeto, h.evaluable FROM rubro_version h JOIN reinas r ON r.id = h.padre_id
  )
  SELECT NOT EXISTS (SELECT FROM reinas) OR (
    (SELECT count(*) FROM reinas) = 1 AND (SELECT count(*) FROM trajes) BETWEEN 1 AND 2
    AND NOT EXISTS (SELECT FROM trajes WHERE tipo_sujeto <> 'PERSONA' OR NOT evaluable)
    AND NOT EXISTS (SELECT FROM rubro_version WHERE padre_id IN (SELECT id FROM trajes))
    AND NOT EXISTS (
      SELECT s.comparsa_id FROM fila_planilla f JOIN sujeto_evaluable s ON s.id = f.sujeto_id
       WHERE f.rubro_version_id IN (SELECT id FROM trajes) AND NOT f.excluida
       GROUP BY s.comparsa_id HAVING count(DISTINCT s.id) > 1
    )
  )
$$;

CREATE FUNCTION validar_reina_infantil_publicacion() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT reina_infantil_valida(NEW.id) THEN
    RAISE EXCEPTION 'Configuración de Reina Infantil inválida'
      USING ERRCODE = '23514', CONSTRAINT = 'publicacion_reina_infantil';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER validar_reina_infantil_publicacion
  BEFORE UPDATE OF estado ON version_reglamento
  FOR EACH ROW WHEN (OLD.estado = 'BORRADOR' AND NEW.estado = 'PUBLICADA')
  EXECUTE FUNCTION validar_reina_infantil_publicacion();
