-- Migración 0040: impedir la revocación directa de asignaciones cuando la noche ya salió de DRAFT.
-- Después de abrir la noche (OPEN/CLOSED), solo se admiten relevos mediante suplencias registradas.

CREATE OR REPLACE FUNCTION asignacion_jurado_validar_cambio() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF edicion_eliminacion_autorizada(OLD.edicion_id) THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'ASIGNACION_NO_BORRABLE' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.estado <> 'ACTIVA' OR NEW.estado <> 'REVOCADA' THEN
    RAISE EXCEPTION 'TRANSICION_ASIGNACION_INVALIDA' USING ERRCODE = 'check_violation';
  END IF;
  IF (NEW.id, NEW.edicion_id, NEW.jurado_id, NEW.noche_id, NEW.especialidad_id, NEW.creada_por, NEW.creada_en)
     IS DISTINCT FROM
     (OLD.id, OLD.edicion_id, OLD.jurado_id, OLD.noche_id, OLD.especialidad_id, OLD.creada_por, OLD.creada_en) THEN
    RAISE EXCEPTION 'ASIGNACION_INMUTABLE' USING ERRCODE = 'check_violation';
  END IF;

  PERFORM 1 FROM noche n
   WHERE n.id = OLD.noche_id AND n.estado <> 'DRAFT'
     FOR SHARE OF n;
  IF FOUND AND NOT EXISTS (
    SELECT 1 FROM suplentes_asignacion_jurado s WHERE s.asignacion_activa_id = OLD.id
  ) THEN
    RAISE EXCEPTION 'NOCHE_ABIERTA' USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END
$$;
