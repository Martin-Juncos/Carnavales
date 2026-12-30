-- Migración 0061: marca explícita de categoría infantil en categoria_rubro.
-- Regla confirmada: ningún rubro infantil aporta al puntaje general de comparsa ni usa
-- modalidad FIJO_GENERAL. Se protege a nivel de base de datos para rubros raíz, subrubros
-- y cambios de categoría o de flag sobre categorías en borrador.

ALTER TABLE categoria_rubro
  ADD COLUMN es_infantil boolean NOT NULL DEFAULT false;

-- Backfill seguro únicamente sobre borradores de ediciones no retiradas sin rubros incompatibles,
-- para no disparar los triggers de inmutabilidad en versiones publicadas/congeladas ni ediciones retiradas.
UPDATE categoria_rubro c
   SET es_infantil = true
  FROM version_reglamento v
  JOIN edicion e ON e.id = v.edicion_id
 WHERE c.version_id = v.id
   AND v.estado = 'BORRADOR'
   AND e.retirada_en IS NULL
   AND c.nombre ~* 'infantil'
   AND NOT EXISTS (
     SELECT 1 FROM rubro_version rv
      WHERE rv.categoria_id = c.id
        AND (rv.suma_a_comparsa OR rv.modalidad_calculo = 'FIJO_GENERAL')
   );

CREATE OR REPLACE FUNCTION validar_rubro_categoria_infantil() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  es_infantil_actual boolean := false;
BEGIN
  IF NEW.reina_infantil THEN
    es_infantil_actual := true;
  ELSIF NEW.categoria_id IS NOT NULL THEN
    SELECT COALESCE(c.es_infantil, false)
      INTO es_infantil_actual
      FROM categoria_rubro c
     WHERE c.id = NEW.categoria_id;
  END IF;

  IF NOT es_infantil_actual AND NEW.padre_id IS NOT NULL THEN
    WITH RECURSIVE ancestros AS (
      SELECT rv.id, rv.padre_id, rv.reina_infantil, rv.categoria_id
        FROM rubro_version rv
       WHERE rv.id = NEW.padre_id
      UNION
      SELECT p.id, p.padre_id, p.reina_infantil, p.categoria_id
        FROM rubro_version p
        JOIN ancestros a ON a.padre_id = p.id
    )
    SELECT EXISTS (
      SELECT 1
        FROM ancestros a
        LEFT JOIN categoria_rubro c ON c.id = a.categoria_id
       WHERE a.reina_infantil OR COALESCE(c.es_infantil, false)
    ) INTO es_infantil_actual;
  END IF;

  IF es_infantil_actual AND (NEW.suma_a_comparsa OR NEW.modalidad_calculo = 'FIJO_GENERAL') THEN
    RAISE EXCEPTION 'RUBRO_INFANTIL_NO_SUMA_A_COMPARSA' USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'UPDATE' AND es_infantil_actual THEN
    IF EXISTS (
      WITH RECURSIVE descendientes AS (
        SELECT rv.id, rv.suma_a_comparsa, rv.modalidad_calculo
          FROM rubro_version rv
         WHERE rv.padre_id = NEW.id
        UNION
        SELECT h.id, h.suma_a_comparsa, h.modalidad_calculo
          FROM rubro_version h
          JOIN descendientes d ON h.padre_id = d.id
      )
      SELECT 1
        FROM descendientes
       WHERE suma_a_comparsa OR modalidad_calculo = 'FIJO_GENERAL'
    ) THEN
      RAISE EXCEPTION 'RUBRO_INFANTIL_NO_SUMA_A_COMPARSA' USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER rubro_version_validar_infantil_trg
  BEFORE INSERT OR UPDATE ON rubro_version
  FOR EACH ROW EXECUTE FUNCTION validar_rubro_categoria_infantil();

CREATE OR REPLACE FUNCTION validar_categoria_infantil_rubros() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.es_infantil AND NOT OLD.es_infantil THEN
    IF EXISTS (
      WITH RECURSIVE arbol AS (
        SELECT rv.id, rv.suma_a_comparsa, rv.modalidad_calculo
          FROM rubro_version rv
         WHERE rv.categoria_id = NEW.id
        UNION
        SELECT h.id, h.suma_a_comparsa, h.modalidad_calculo
          FROM rubro_version h
          JOIN arbol a ON h.padre_id = a.id
      )
      SELECT 1
        FROM arbol
       WHERE suma_a_comparsa OR modalidad_calculo = 'FIJO_GENERAL'
    ) THEN
      RAISE EXCEPTION 'CATEGORIA_INFANTIL_CON_RUBROS_INCOMPATIBLES' USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER categoria_rubro_validar_infantil_trg
  BEFORE UPDATE OF es_infantil ON categoria_rubro
  FOR EACH ROW EXECUTE FUNCTION validar_categoria_infantil_rubros();
