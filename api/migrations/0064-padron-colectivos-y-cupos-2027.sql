-- Migración 0064: padrón de colectivos por cantidad y límites de nominaciones Goya 2027 V2.3.
-- Preserva intacto el comportamiento histórico de GOYA_2026_V1 y GOYA_2027_V1.
-- No modifica migraciones anteriores ni datos existentes.

-- 1. Cantidad de integrantes para sujetos colectivos (PAREJA y GRUPO) sin exigir nómina individual.
ALTER TABLE sujeto_evaluable
  ADD COLUMN cantidad_integrantes integer,
  ADD CONSTRAINT sujeto_evaluable_cantidad_integrantes_chk CHECK (
    (tipo_sujeto NOT IN ('PAREJA', 'GRUPO') AND cantidad_integrantes IS NULL)
    OR (tipo_sujeto = 'PAREJA' AND (cantidad_integrantes IS NULL OR cantidad_integrantes = 2))
    OR (tipo_sujeto = 'GRUPO' AND (cantidad_integrantes IS NULL OR (cantidad_integrantes >= 2 AND cantidad_integrantes <= 500)))
  );

-- 2. Reemplazo de fila_planilla_exigir_topes() agregando reglas V2.3 sin afectar ediciones previas.
-- Orden canónico de bloqueos en V2.3: version_reglamento -> rubro_version (evita deadlocks con registrarCandidatura).
CREATE OR REPLACE FUNCTION fila_planilla_exigir_topes() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_version_id uuid;
  v_version_motor text;
  v_codigo_rubro text;
  v_tipo_rubro text;
  tope_edicion integer;
  tope_comparsa integer;
  v_tipo_sujeto text;
  comparsa_del_sujeto uuid;
  v_participante_id uuid;
  v_cantidad_integrantes integer;
  otros integer;
  otros_rubros integer;
BEGIN
  IF NEW.origen <> 'MANUAL' OR NEW.excluida THEN
    RETURN NEW;
  END IF;

  SELECT rv.version_id, e.version_motor
    INTO v_version_id, v_version_motor
    FROM rubro_version AS rv
    JOIN edicion AS e ON e.id = rv.edicion_id
   WHERE rv.id = NEW.rubro_version_id;

  IF v_version_motor = 'GOYA_2027_V2_3' THEN
    PERFORM 1 FROM version_reglamento WHERE id = v_version_id FOR UPDATE;
  END IF;

  SELECT rv.codigo, rv.tipo_rubro, rv.nominados_maximos, rv.nominados_maximos_por_comparsa
    INTO v_codigo_rubro, v_tipo_rubro, tope_edicion, tope_comparsa
    FROM rubro_version AS rv
   WHERE rv.id = NEW.rubro_version_id
   FOR UPDATE;

  SELECT s.tipo_sujeto, s.comparsa_id, s.participante_id, s.cantidad_integrantes
    INTO v_tipo_sujeto, comparsa_del_sujeto, v_participante_id, v_cantidad_integrantes
    FROM sujeto_evaluable AS s
   WHERE s.id = NEW.sujeto_id;

  IF v_version_motor = 'GOYA_2027_V2_3' THEN
    IF v_tipo_sujeto = 'PAREJA' AND v_cantidad_integrantes IS DISTINCT FROM 2 THEN
      RAISE EXCEPTION 'CANTIDAD_INTEGRANTES_INVALIDA' USING ERRCODE = 'check_violation';
    END IF;

    IF v_tipo_sujeto = 'GRUPO' THEN
      IF v_codigo_rubro IN ('comision_de_frente', 'evolucion_de_grupos', 'mejor_grupo')
         AND (v_cantidad_integrantes IS NULL OR v_cantidad_integrantes < 5) THEN
        RAISE EXCEPTION 'CANTIDAD_INTEGRANTES_INVALIDA' USING ERRCODE = 'check_violation';
      END IF;
      IF v_cantidad_integrantes IS NULL OR v_cantidad_integrantes < 2 THEN
        RAISE EXCEPTION 'CANTIDAD_INTEGRANTES_INVALIDA' USING ERRCODE = 'check_violation';
      END IF;
    END IF;

    -- En V2.3 los rubros aleatorios personales admiten como máximo 4 nominados por comparsa.
    IF v_tipo_sujeto = 'PERSONA' AND v_tipo_rubro = 'ALEATORIO' THEN
      tope_comparsa := LEAST(COALESCE(tope_comparsa, 4), 4);
    END IF;

    -- V2.3 §V.3: máximo 3 candidaturas (rubros distintos) por persona en la versión.
    IF v_tipo_sujeto = 'PERSONA' AND v_participante_id IS NOT NULL THEN
      SELECT count(DISTINCT o.rubro_version_id) INTO otros_rubros
        FROM fila_planilla AS o
        JOIN rubro_version AS rv2 ON rv2.id = o.rubro_version_id
        JOIN sujeto_evaluable AS s2 ON s2.id = o.sujeto_id
       WHERE rv2.version_id = v_version_id
         AND s2.tipo_sujeto = 'PERSONA'
         AND s2.participante_id = v_participante_id
         AND NOT o.excluida
         AND o.rubro_version_id <> NEW.rubro_version_id
         AND o.id IS DISTINCT FROM NEW.id;
      IF otros_rubros + 1 > 3 THEN
        RAISE EXCEPTION 'NOMINACIONES_PERSONA_EXCEDIDAS' USING ERRCODE = 'check_violation';
      END IF;
    END IF;
  END IF;

  IF tope_edicion IS NOT NULL THEN
    SELECT count(DISTINCT o.sujeto_id) INTO otros
      FROM fila_planilla AS o
     WHERE o.rubro_version_id = NEW.rubro_version_id
       AND NOT o.excluida
       AND o.sujeto_id <> NEW.sujeto_id
       AND o.id IS DISTINCT FROM NEW.id;
    IF otros + 1 > tope_edicion THEN
      RAISE EXCEPTION 'NOMINADOS_EXCEDIDOS' USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF tope_comparsa IS NOT NULL THEN
    SELECT count(DISTINCT o.sujeto_id) INTO otros
      FROM fila_planilla AS o
      JOIN sujeto_evaluable AS s ON s.id = o.sujeto_id
     WHERE o.rubro_version_id = NEW.rubro_version_id
       AND NOT o.excluida
       AND o.sujeto_id <> NEW.sujeto_id
       AND o.id IS DISTINCT FROM NEW.id
       AND s.comparsa_id = comparsa_del_sujeto;
    IF otros + 1 > tope_comparsa THEN
      RAISE EXCEPTION 'NOMINADOS_COMPARSA_EXCEDIDOS' USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 3. En GOYA_2027_V2_3 Primera y Segunda Princesa son puestos derivados de Reina del Carnaval,
-- sin rubro ni filas propias.
CREATE FUNCTION rubro_version_bloquear_princesas_v23() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_version_motor text;
BEGIN
  SELECT e.version_motor INTO v_version_motor
    FROM edicion AS e
   WHERE e.id = NEW.edicion_id;

  IF v_version_motor = 'GOYA_2027_V2_3'
     AND (
       lower(btrim(NEW.codigo)) IN ('primera_princesa', 'segunda_princesa')
       OR lower(NEW.nombre) ~ '\mprincesa\M'
     ) THEN
    RAISE EXCEPTION 'RUBRO_PREMIO_DERIVADO' USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER rubro_version_bloquear_princesas_v23_trg
  BEFORE INSERT OR UPDATE ON rubro_version
  FOR EACH ROW EXECUTE FUNCTION rubro_version_bloquear_princesas_v23();
