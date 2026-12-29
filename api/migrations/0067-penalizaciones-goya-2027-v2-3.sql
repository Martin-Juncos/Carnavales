-- Migración 0067: reglas de penalizaciones Goya 2027 V2.3 (P6).
-- - Elimina el tope de 15 pts (30 min) en RETRASO_INGRESO únicamente para GOYA_2027_V2_3.
-- - Preserva íntegramente el tope histórico en GOYA_2026_V1 y GOYA_2027_V1 y los registros previos.
-- - Agrega duracion_real_segundos opcional para separar cesión de turno (>30 min reales)
--   de minutos completos descontados (criterio provisional C4).
-- - Exige rubro Batería para EXCESO_SHOW_BATERIA en GOYA_2027_V2_3.

ALTER TABLE penalizacion
  ADD COLUMN duracion_real_segundos integer
    CHECK (duracion_real_segundos IS NULL OR (duracion_real_segundos > 0 AND duracion_real_segundos <= 599940));

ALTER TABLE penalizacion DROP CONSTRAINT penalizacion_reglas_tipo_ck;
ALTER TABLE penalizacion
  ADD CONSTRAINT penalizacion_reglas_tipo_ck CHECK (
    (tipo = 'RETRASO_INGRESO'
      AND minutos IS NOT NULL
      AND rubro_version_id IS NULL
      AND NOT impide_premios_comparsa
      AND (
        (duracion_real_segundos IS NULL AND cedio_turno = (minutos > 30))
        OR (duracion_real_segundos IS NOT NULL AND cedio_turno = (duracion_real_segundos > 1800))
      )
      AND (
        puntos_descuento = (LEAST(minutos, 30) * 0.50)::numeric(6,2)
        OR puntos_descuento = (minutos * 0.50)::numeric(6,2)
      ))
    OR
    (tipo = 'RETRASO_SALIDA'
      AND minutos IS NOT NULL
      AND rubro_version_id IS NULL
      AND NOT impide_premios_comparsa
      AND NOT cedio_turno
      AND puntos_descuento = (minutos * 0.50)::numeric(6,2))
    OR
    (tipo = 'EXCESO_SHOW_BATERIA'
      AND minutos IS NOT NULL
      AND rubro_version_id IS NOT NULL
      AND NOT impide_premios_comparsa
      AND NOT cedio_turno
      AND puntos_descuento = (minutos * 0.50)::numeric(6,2))
    OR
    (tipo = 'MINIMO_INTEGRANTES'
      AND minutos IS NULL
      AND duracion_real_segundos IS NULL
      AND rubro_version_id IS NULL
      AND impide_premios_comparsa
      AND NOT cedio_turno
      AND puntos_descuento = 0.00)
  );

CREATE OR REPLACE FUNCTION penalizacion_validar_cambio() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  fila_noche record;
  fila_edicion record;
  rubro_es_bateria boolean;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF edicion_eliminacion_autorizada(OLD.edicion_id) THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'PENALIZACION_NO_BORRABLE' USING ERRCODE = 'check_violation';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.estado <> 'ACTIVA' OR NEW.estado <> 'ANULADA' THEN
      RAISE EXCEPTION 'PENALIZACION_INMODIFICABLE' USING ERRCODE = 'check_violation';
    END IF;
    IF (to_jsonb(NEW) - 'estado' - 'anulada_por' - 'anulada_en' - 'motivo_anulacion' - 'referencia_acta_anulacion')
       IS DISTINCT FROM
       (to_jsonb(OLD) - 'estado' - 'anulada_por' - 'anulada_en' - 'motivo_anulacion' - 'referencia_acta_anulacion') THEN
      RAISE EXCEPTION 'PENALIZACION_INMODIFICABLE' USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  -- Orden canónico de bloqueos: noche FOR SHARE -> edicion FOR SHARE (evita 40P01).
  SELECT tipo, estado INTO fila_noche
    FROM noche WHERE id = NEW.noche_id AND edicion_id = NEW.edicion_id FOR SHARE;
  PERFORM exigir_edicion_operativa(NEW.edicion_id);

  SELECT estado, version_motor INTO fila_edicion FROM edicion WHERE id = NEW.edicion_id;
  IF fila_edicion.estado IS DISTINCT FROM 'OPEN' THEN
    RAISE EXCEPTION 'EDICION_NO_ABIERTA' USING ERRCODE = 'check_violation';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.estado <> 'ACTIVA'
       OR NEW.anulada_por IS NOT NULL
       OR NEW.anulada_en IS NOT NULL
       OR NEW.motivo_anulacion IS NOT NULL
       OR NEW.referencia_acta_anulacion IS NOT NULL THEN
      RAISE EXCEPTION 'PENALIZACION_DEBE_CREARSE_ACTIVA' USING ERRCODE = 'check_violation';
    END IF;

    IF fila_noche.tipo IS DISTINCT FROM 'COMPETENCIA'
       OR fila_noche.estado NOT IN ('OPEN', 'CLOSED') THEN
      RAISE EXCEPTION 'NOCHE_NO_PENALIZABLE' USING ERRCODE = 'check_violation';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM orden_presentacion
       WHERE edicion_id = NEW.edicion_id
         AND noche_id = NEW.noche_id
         AND comparsa_id = NEW.comparsa_id
         AND estado = 'SCHEDULED'
    ) THEN
      RAISE EXCEPTION 'COMPARSA_NO_PROGRAMADA_EN_NOCHE' USING ERRCODE = 'check_violation';
    END IF;

    IF fila_edicion.version_motor = 'GOYA_2027_V2_3' THEN
      IF NEW.tipo = 'RETRASO_INGRESO' THEN
        IF NEW.puntos_descuento IS DISTINCT FROM (NEW.minutos * 0.50)::numeric(6,2) THEN
          RAISE EXCEPTION 'PENALIZACION_DESCUENTO_INVALIDO' USING ERRCODE = 'check_violation';
        END IF;
        IF NEW.duracion_real_segundos IS NOT NULL THEN
          IF NEW.duracion_real_segundos < 60
             OR NEW.minutos IS DISTINCT FROM floor(NEW.duracion_real_segundos / 60.0)::integer
             OR NEW.cedio_turno IS DISTINCT FROM (NEW.duracion_real_segundos > 1800) THEN
            RAISE EXCEPTION 'PENALIZACION_DURACION_INCOHERENTE' USING ERRCODE = 'check_violation';
          END IF;
        ELSIF NEW.cedio_turno IS DISTINCT FROM (NEW.minutos > 30) THEN
          RAISE EXCEPTION 'PENALIZACION_TURNO_INCOHERENTE' USING ERRCODE = 'check_violation';
        END IF;
      ELSIF NEW.tipo = 'RETRASO_SALIDA' AND NEW.duracion_real_segundos IS NOT NULL THEN
        IF NEW.duracion_real_segundos < 60
           OR NEW.minutos IS DISTINCT FROM floor(NEW.duracion_real_segundos / 60.0)::integer THEN
          RAISE EXCEPTION 'PENALIZACION_DURACION_INCOHERENTE' USING ERRCODE = 'check_violation';
        END IF;
      ELSIF NEW.tipo = 'EXCESO_SHOW_BATERIA' AND NEW.duracion_real_segundos IS NOT NULL THEN
        IF NEW.duracion_real_segundos <= 480
           OR NEW.minutos IS DISTINCT FROM floor((NEW.duracion_real_segundos - 480) / 60.0)::integer THEN
          RAISE EXCEPTION 'PENALIZACION_DURACION_INCOHERENTE' USING ERRCODE = 'check_violation';
        END IF;
      END IF;
    ELSE
      IF NEW.duracion_real_segundos IS NOT NULL THEN
        RAISE EXCEPTION 'PENALIZACION_DURACION_NO_ADMITIDA' USING ERRCODE = 'check_violation';
      END IF;
      IF NEW.tipo = 'RETRASO_INGRESO'
         AND NEW.puntos_descuento IS DISTINCT FROM (LEAST(NEW.minutos, 30) * 0.50)::numeric(6,2) THEN
        RAISE EXCEPTION 'PENALIZACION_DESCUENTO_INVALIDO' USING ERRCODE = 'check_violation';
      END IF;
    END IF;

    IF NEW.rubro_version_id IS NOT NULL THEN
      SELECT (
        lower(rv.codigo) = 'bateria'
        OR lower(rv.nombre) ~ 'bater[ií]a'
        OR lower(coalesce(padre.codigo, '')) = 'bateria'
        OR lower(coalesce(padre.nombre, '')) ~ 'bater[ií]a'
      ) INTO rubro_es_bateria
        FROM rubro_version rv
        JOIN version_reglamento v ON v.id = rv.version_id
        LEFT JOIN rubro_version padre ON padre.id = rv.padre_id
       WHERE rv.id = NEW.rubro_version_id
         AND rv.edicion_id = NEW.edicion_id
         AND v.estado IN ('PUBLICADA', 'CONGELADA')
         AND rv.evaluable
       FOR SHARE OF v;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'RUBRO_PENALIZACION_INVALIDO' USING ERRCODE = 'check_violation';
      END IF;
      IF fila_edicion.version_motor = 'GOYA_2027_V2_3'
         AND NEW.tipo = 'EXCESO_SHOW_BATERIA'
         AND NOT rubro_es_bateria THEN
        RAISE EXCEPTION 'RUBRO_PENALIZACION_INVALIDO' USING ERRCODE = 'check_violation';
      END IF;
    END IF;

    PERFORM 1 FROM usuario_rol ur JOIN rol r ON r.id = ur.rol_id
     WHERE ur.usuario_id = NEW.registrada_por AND r.codigo = 'ESCRIBANO' FOR SHARE OF ur;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'PENALIZACION_REQUIERE_ESCRIBANO' USING ERRCODE = 'check_violation';
    END IF;

    NEW.registrada_en := clock_timestamp();
    RETURN NEW;
  END IF;

  PERFORM 1 FROM usuario_rol ur JOIN rol r ON r.id = ur.rol_id
   WHERE ur.usuario_id = NEW.anulada_por AND r.codigo = 'ESCRIBANO' FOR SHARE OF ur;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PENALIZACION_REQUIERE_ESCRIBANO' USING ERRCODE = 'check_violation';
  END IF;

  NEW.anulada_en := clock_timestamp();
  RETURN NEW;
END
$$;
