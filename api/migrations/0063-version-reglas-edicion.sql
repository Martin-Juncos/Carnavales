-- Migración 0063: versión explícita de motor y plantilla por edición (P0 Goya 2027 V2.3).
-- Permite que ediciones del mismo año conserven reglas distintas y congela la versión al abrir.
-- No modifica migraciones anteriores (0001-0062) ni altera resultados históricos.

-- ---------------------------------------------------------------------------
-- 1. Columnas version_motor y version_plantilla en edicion
-- ---------------------------------------------------------------------------

ALTER TABLE edicion
  ADD COLUMN version_motor text,
  ADD COLUMN version_plantilla text;

UPDATE edicion
   SET version_motor = CASE WHEN anio >= 2027 THEN 'GOYA_2027_V1' ELSE 'GOYA_2026_V1' END,
       version_plantilla = CASE WHEN anio >= 2027 THEN 'GOYA_PROYECTO_2027_V1' ELSE 'GOYA_BASE_V1' END
 WHERE version_motor IS NULL OR version_plantilla IS NULL;

ALTER TABLE edicion
  ALTER COLUMN version_motor SET NOT NULL,
  ALTER COLUMN version_plantilla SET NOT NULL,
  ADD CONSTRAINT edicion_version_motor_valida
    CHECK (version_motor IN ('GOYA_2026_V1', 'GOYA_2027_V1', 'GOYA_2027_V2_3')),
  ADD CONSTRAINT edicion_version_plantilla_valida
    CHECK (version_plantilla IN ('GOYA_BASE_V1', 'GOYA_PROYECTO_2027_V1', 'GOYA_2027_V2_3'));

-- ---------------------------------------------------------------------------
-- 2. Actualizar edicion_validar_cambio() (base: 0031) con defaults y congelamiento
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION edicion_validar_cambio() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  motivo text;
  noches_competencia integer;
  noches_premiacion integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.estado = 'CLOSED' OR NEW.cerrada_por IS NOT NULL OR NEW.cerrada_en IS NOT NULL THEN
      RAISE EXCEPTION 'EDICION_NO_CREABLE_CERRADA' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.version_motor IS NULL THEN
      NEW.version_motor := CASE WHEN NEW.anio >= 2027 THEN 'GOYA_2027_V1' ELSE 'GOYA_2026_V1' END;
    END IF;
    IF NEW.version_plantilla IS NULL THEN
      NEW.version_plantilla := CASE NEW.version_motor
        WHEN 'GOYA_2027_V2_3' THEN 'GOYA_2027_V2_3'
        WHEN 'GOYA_2027_V1' THEN 'GOYA_PROYECTO_2027_V1'
        ELSE 'GOYA_BASE_V1'
      END;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF edicion_eliminacion_autorizada(OLD.id) THEN RETURN OLD; END IF;
    IF OLD.estado <> 'CONFIGURING' THEN
      RAISE EXCEPTION 'EDICION_NO_BORRABLE' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.retirada_en IS NOT NULL THEN
    RAISE EXCEPTION 'EDICION_RETIRADA' USING ERRCODE = 'check_violation';
  END IF;

  IF OLD.estado = 'CLOSED' THEN
    RAISE EXCEPTION 'EDICION_CERRADA' USING ERRCODE = 'check_violation';
  END IF;

  IF (NEW.version_motor, NEW.version_plantilla) IS DISTINCT FROM (OLD.version_motor, OLD.version_plantilla) THEN
    IF OLD.estado <> 'CONFIGURING' OR NEW.estado <> 'CONFIGURING'
       OR EXISTS (SELECT 1 FROM noche WHERE edicion_id = OLD.id AND estado <> 'DRAFT') THEN
      RAISE EXCEPTION 'VERSION_REGLAS_CONGELADA' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.version_motor = 'GOYA_2027_V2_3' THEN
      IF EXISTS (SELECT 1 FROM noche WHERE edicion_id = OLD.id AND tipo = 'PREMIACION') THEN
        RAISE EXCEPTION 'PREMIACION_NO_ADMITIDA' USING ERRCODE = 'check_violation';
      END IF;
      IF (SELECT count(*) FROM noche WHERE edicion_id = OLD.id AND tipo = 'COMPETENCIA') > 3 THEN
        RAISE EXCEPTION 'LIMITE_NOCHES_COMPETITIVAS' USING ERRCODE = 'check_violation';
      END IF;
    END IF;
  END IF;

  IF OLD.estado = 'CONFIGURING' AND NEW.estado = 'OPEN' AND NEW.version_motor = 'GOYA_2027_V2_3' THEN
    SELECT count(*) FILTER (WHERE tipo = 'COMPETENCIA'),
           count(*) FILTER (WHERE tipo = 'PREMIACION')
      INTO noches_competencia, noches_premiacion
      FROM noche
     WHERE edicion_id = OLD.id;
    IF noches_premiacion > 0 THEN
      RAISE EXCEPTION 'PREMIACION_NO_ADMITIDA' USING ERRCODE = 'check_violation';
    END IF;
    IF noches_competencia <> 3 THEN
      RAISE EXCEPTION 'CALENDARIO_INCOMPLETO_2027' USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF OLD.estado = 'OPEN' AND NEW.estado = 'CLOSED' THEN
    IF NEW.retirada_en IS NOT NULL OR NEW.retirada_por IS NOT NULL THEN
      RAISE EXCEPTION 'EDICION_RETIRADA' USING ERRCODE = 'check_violation';
    END IF;
    IF (to_jsonb(NEW) - 'estado' - 'cerrada_por' - 'cerrada_en')
       IS DISTINCT FROM
       (to_jsonb(OLD) - 'estado' - 'cerrada_por' - 'cerrada_en') THEN
      RAISE EXCEPTION 'EDICION_INMODIFICABLE_EN_CIERRE' USING ERRCODE = 'check_violation';
    END IF;
    PERFORM 1 FROM usuario_rol ur JOIN rol r ON r.id = ur.rol_id
     WHERE ur.usuario_id = NEW.cerrada_por AND r.codigo = 'ESCRIBANO' FOR SHARE OF ur;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'CIERRE_REQUIERE_ESCRIBANO' USING ERRCODE = 'check_violation';
    END IF;
    SELECT motivo_bloqueo_cierre_total(OLD.id) INTO motivo;
    IF motivo IS NOT NULL THEN
      RAISE EXCEPTION 'CIERRE_TOTAL_BLOQUEADO' USING ERRCODE = 'check_violation';
    END IF;
    NEW.cerrada_en := clock_timestamp();
    RETURN NEW;
  END IF;

  IF OLD.estado = 'CONFIGURING' AND NEW.estado = 'CLOSED' THEN
    RAISE EXCEPTION 'CIERRE_TOTAL_BLOQUEADO' USING ERRCODE = 'check_violation';
  END IF;

  IF (NEW.cerrada_por, NEW.cerrada_en) IS DISTINCT FROM (OLD.cerrada_por, OLD.cerrada_en) THEN
    RAISE EXCEPTION 'EVIDENCIA_CIERRE_INMODIFICABLE' USING ERRCODE = 'check_violation';
  END IF;

  IF OLD.estado = 'OPEN' AND NEW.estado <> 'OPEN' THEN
    RAISE EXCEPTION 'EDICION_NO_REABRIBLE' USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END
$$;

-- ---------------------------------------------------------------------------
-- 3. Trigger dedicado de calendario en noche para GOYA_2027_V2_3
-- ---------------------------------------------------------------------------

CREATE FUNCTION noche_validar_calendario_reglas() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_edicion_id uuid;
  v_estado text;
  v_version_motor text;
  v_cantidad integer;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF edicion_eliminacion_autorizada(OLD.edicion_id) THEN RETURN OLD; END IF;
    v_edicion_id := OLD.edicion_id;
  ELSE
    v_edicion_id := NEW.edicion_id;
  END IF;

  SELECT estado, version_motor INTO v_estado, v_version_motor
    FROM edicion
   WHERE id = v_edicion_id
   FOR KEY SHARE;

  IF v_version_motor = 'GOYA_2027_V2_3' THEN
    IF TG_OP IN ('INSERT', 'UPDATE') THEN
      IF NEW.tipo = 'PREMIACION' THEN
        RAISE EXCEPTION 'PREMIACION_NO_ADMITIDA' USING ERRCODE = 'check_violation';
      END IF;
      IF NEW.tipo = 'COMPETENCIA' AND (TG_OP = 'INSERT' OR OLD.tipo <> 'COMPETENCIA' OR OLD.edicion_id IS DISTINCT FROM NEW.edicion_id) THEN
        SELECT count(*) INTO v_cantidad
          FROM noche
         WHERE edicion_id = v_edicion_id
           AND tipo = 'COMPETENCIA'
           AND (TG_OP = 'INSERT' OR id <> OLD.id);
        IF v_cantidad >= 3 THEN
          RAISE EXCEPTION 'LIMITE_NOCHES_COMPETITIVAS' USING ERRCODE = 'check_violation';
        END IF;
      END IF;
    ELSIF TG_OP = 'DELETE' THEN
      IF OLD.tipo = 'COMPETENCIA' AND v_estado = 'OPEN' THEN
        RAISE EXCEPTION 'CALENDARIO_INCOMPLETO_2027' USING ERRCODE = 'check_violation';
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER noche_validar_calendario_reglas_trg
  BEFORE INSERT OR UPDATE OR DELETE ON noche
  FOR EACH ROW EXECUTE FUNCTION noche_validar_calendario_reglas();

-- ---------------------------------------------------------------------------
-- 4. Despacho por version_motor en funciones existentes (0059 y 0062)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION validar_modalidades_publicacion_2027() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM edicion WHERE id = NEW.edicion_id AND version_motor <> 'GOYA_2026_V1')
     AND EXISTS (SELECT 1 FROM rubro_version
                  WHERE version_id = NEW.id AND padre_id IS NULL AND modalidad_calculo IS NULL) THEN
    RAISE EXCEPTION 'Hay rubros sin modalidad de cálculo'
      USING ERRCODE = '23514', CONSTRAINT = 'publicacion_modalidades_completas';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION validar_apertura_escrutinio() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM edicion
    WHERE id = NEW.edicion_id AND version_motor <> 'GOYA_2026_V1' AND estado = 'CLOSED' AND retirada_en IS NULL
      AND NEW.entidad_tipo = 'edicion' AND NEW.entidad_id = id::text FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ESCRUTINIO_NO_HABILITADO' USING ERRCODE = '23514';
  END IF;
  PERFORM 1 FROM usuario_rol ur JOIN rol r ON r.id = ur.rol_id
    WHERE ur.usuario_id = NEW.actor_id AND r.codigo = 'ESCRIBANO' FOR SHARE OF ur;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ESCRUTINIO_REQUIERE_ESCRIBANO' USING ERRCODE = '23514';
  END IF;
  NEW.ocurrida_en := clock_timestamp();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION exigir_escrutinio_2027() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT FROM edicion WHERE id = NEW.edicion_id AND version_motor <> 'GOYA_2026_V1' AND estado = 'CLOSED')
     AND NOT EXISTS (SELECT FROM auditoria WHERE edicion_id = NEW.edicion_id AND operacion = 'escrutinio_abierto') THEN
    RAISE EXCEPTION 'ESCRUTINIO_NO_ABIERTO' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION exigir_cierre_acta_jornada_2027() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT FROM edicion WHERE id = NEW.edicion_id AND version_motor <> 'GOYA_2026_V1')
     AND NOT EXISTS (SELECT FROM noche WHERE id = NEW.noche_id AND edicion_id = NEW.edicion_id AND estado = 'CLOSED') THEN
    RAISE EXCEPTION 'ACTA_JORNADA_NOCHE_INVALIDA' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION motivo_bloqueo_cierre_total(edicion_objetivo uuid)
RETURNS text LANGUAGE sql STABLE AS $$
  WITH noches_ordenadas AS (
    SELECT n.estado, n.cuenta_para_puntaje, e.version_motor, e.noches_puntuables,
           ROW_NUMBER() OVER (ORDER BY n.orden, n.id) AS posicion
      FROM noche n
      JOIN edicion e ON e.id = n.edicion_id
     WHERE n.edicion_id = edicion_objetivo AND n.tipo = 'COMPETENCIA'
  ), puntuables AS (
    SELECT estado FROM noches_ordenadas
     WHERE (version_motor <> 'GOYA_2026_V1' AND (noches_puntuables IS NULL OR posicion <= noches_puntuables))
        OR (version_motor = 'GOYA_2026_V1' AND cuenta_para_puntaje)
  )
  SELECT CASE
    WHEN e.id IS NULL THEN 'edicion_inexistente'
    WHEN e.retirada_en IS NOT NULL THEN 'edicion_retirada'
    WHEN e.estado = 'CLOSED' THEN 'edicion_cerrada'
    WHEN e.estado <> 'OPEN' THEN 'edicion_no_abierta'
    WHEN NOT EXISTS (SELECT 1 FROM puntuables WHERE estado <> 'SUSPENDED')
      THEN 'sin_noches_puntuables'
    WHEN EXISTS (SELECT 1 FROM noches_ordenadas WHERE estado = 'OPEN')
      THEN 'noches_en_votacion'
    WHEN EXISTS (SELECT 1 FROM puntuables WHERE estado NOT IN ('CLOSED', 'SUSPENDED'))
      THEN 'noches_puntuables_pendientes'
    WHEN NOT EXISTS (SELECT 1 FROM puntuables WHERE estado = 'CLOSED')
      THEN 'sin_noches_puntuables'
    ELSE NULL
  END
  FROM (SELECT edicion_objetivo AS id) objetivo
  LEFT JOIN edicion e ON e.id = objetivo.id;
$$;
