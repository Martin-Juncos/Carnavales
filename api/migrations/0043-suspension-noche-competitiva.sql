-- Migración 0043: suspensión auditada de una jornada competitiva en curso (OPEN -> SUSPENDED).
-- Permite que el Escribano declare una noche abierta como no computable (p. ej. por razones climáticas)
-- conservando toda la evidencia recibida en solo lectura y habilitando la reprogramación o el cierre total.

DO $$
DECLARE restriccion record;
BEGIN
  FOR restriccion IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'noche'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) LIKE '%CLOSED%'
       AND pg_get_constraintdef(oid) LIKE '%DRAFT%'
  LOOP
    EXECUTE format('ALTER TABLE noche DROP CONSTRAINT %I', restriccion.conname);
  END LOOP;
END
$$;

ALTER TABLE noche
  ADD COLUMN suspendida_por text REFERENCES usuario(id) ON DELETE RESTRICT,
  ADD COLUMN suspendida_en timestamptz,
  ADD COLUMN motivo_suspension text CHECK (motivo_suspension IS NULL OR length(btrim(motivo_suspension)) > 0),
  ADD COLUMN referencia_acta_suspension text CHECK (referencia_acta_suspension IS NULL OR length(btrim(referencia_acta_suspension)) > 0),
  ADD CONSTRAINT noche_estado_check CHECK (estado IN ('DRAFT', 'OPEN', 'CLOSED', 'SUSPENDED')),
  ADD CONSTRAINT noche_suspension_completa_ck CHECK (
    (estado = 'SUSPENDED') = (
      suspendida_por IS NOT NULL
      AND suspendida_en IS NOT NULL
      AND motivo_suspension IS NOT NULL
      AND referencia_acta_suspension IS NOT NULL
    )
  );

CREATE OR REPLACE FUNCTION noche_validar_cambio() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  motivo text;
  fila_edicion record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.estado <> 'DRAFT'
       OR NEW.cerrada_por IS NOT NULL
       OR NEW.suspendida_por IS NOT NULL
       OR NEW.suspendida_en IS NOT NULL
       OR NEW.motivo_suspension IS NOT NULL
       OR NEW.referencia_acta_suspension IS NOT NULL THEN
      RAISE EXCEPTION 'NOCHE_DEBE_CREARSE_EN_DRAFT' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF edicion_eliminacion_autorizada(OLD.edicion_id) THEN RETURN OLD; END IF;
    IF OLD.estado <> 'DRAFT' THEN RAISE EXCEPTION 'NOCHE_NO_BORRABLE' USING ERRCODE = 'check_violation'; END IF;
    RETURN OLD;
  END IF;

  IF OLD.estado IS DISTINCT FROM NEW.estado
     AND NOT (
       (OLD.estado = 'DRAFT' AND NEW.estado = 'OPEN')
       OR (OLD.estado = 'OPEN' AND NEW.estado = 'CLOSED' AND OLD.tipo = 'COMPETENCIA')
       OR (OLD.estado = 'OPEN' AND NEW.estado = 'SUSPENDED' AND OLD.tipo = 'COMPETENCIA')
     ) THEN
    RAISE EXCEPTION 'TRANSICION_NOCHE_INVALIDA' USING ERRCODE = 'check_violation';
  END IF;

  IF OLD.estado <> 'DRAFT'
     AND (NEW.edicion_id, NEW.orden, NEW.nombre, NEW.fecha, NEW.tipo, NEW.cuenta_para_puntaje)
         IS DISTINCT FROM
         (OLD.edicion_id, OLD.orden, OLD.nombre, OLD.fecha, OLD.tipo, OLD.cuenta_para_puntaje) THEN
    RAISE EXCEPTION 'NOCHE_NO_EDITABLE' USING ERRCODE = 'check_violation';
  END IF;

  IF OLD.estado = 'OPEN' AND NEW.estado = 'CLOSED' THEN
    PERFORM 1 FROM usuario_rol ur JOIN rol r ON r.id = ur.rol_id
     WHERE ur.usuario_id = NEW.cerrada_por AND r.codigo = 'ESCRIBANO' FOR SHARE OF ur;
    IF NOT FOUND THEN RAISE EXCEPTION 'CIERRE_REQUIERE_ESCRIBANO' USING ERRCODE = 'check_violation'; END IF;
    SELECT motivo_bloqueo_cierre_noche(OLD.id, OLD.estado) INTO motivo;
    IF motivo IS NOT NULL THEN RAISE EXCEPTION 'CIERRE_NOCHE_BLOQUEADO' USING ERRCODE = 'check_violation'; END IF;
    NEW.cerrada_en := clock_timestamp();
  ELSIF (NEW.cerrada_por, NEW.cerrada_en) IS DISTINCT FROM (OLD.cerrada_por, OLD.cerrada_en) THEN
    RAISE EXCEPTION 'EVIDENCIA_CIERRE_INMODIFICABLE' USING ERRCODE = 'check_violation';
  END IF;

  IF OLD.estado = 'OPEN' AND NEW.estado = 'SUSPENDED' THEN
    IF NEW.cerrada_por IS NOT NULL OR NEW.cerrada_en IS NOT NULL THEN
      RAISE EXCEPTION 'EVIDENCIA_CIERRE_INMODIFICABLE' USING ERRCODE = 'check_violation';
    END IF;
    SELECT estado, retirada_en INTO fila_edicion
      FROM edicion WHERE id = OLD.edicion_id FOR SHARE;
    IF fila_edicion.retirada_en IS NOT NULL THEN
      RAISE EXCEPTION 'EDICION_RETIRADA' USING ERRCODE = 'check_violation';
    END IF;
    IF fila_edicion.estado = 'CLOSED' THEN
      RAISE EXCEPTION 'EDICION_CERRADA' USING ERRCODE = 'check_violation';
    END IF;
    IF fila_edicion.estado IS DISTINCT FROM 'OPEN' THEN
      RAISE EXCEPTION 'EDICION_NO_ABIERTA' USING ERRCODE = 'check_violation';
    END IF;
    PERFORM 1 FROM usuario_rol ur JOIN rol r ON r.id = ur.rol_id
     WHERE ur.usuario_id = NEW.suspendida_por AND r.codigo = 'ESCRIBANO' FOR SHARE OF ur;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'SUSPENSION_REQUIERE_ESCRIBANO' USING ERRCODE = 'check_violation';
    END IF;
    NEW.suspendida_en := clock_timestamp();
  ELSIF (NEW.suspendida_por, NEW.suspendida_en, NEW.motivo_suspension, NEW.referencia_acta_suspension)
        IS DISTINCT FROM
        (OLD.suspendida_por, OLD.suspendida_en, OLD.motivo_suspension, OLD.referencia_acta_suspension) THEN
    RAISE EXCEPTION 'EVIDENCIA_SUSPENSION_INMODIFICABLE' USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END
$$;

CREATE FUNCTION auditar_suspension_noche() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO auditoria (actor_id, operacion, entidad_tipo, entidad_id, edicion_id)
  VALUES (NEW.suspendida_por, 'noche_suspendida', 'noche', NEW.id, NEW.edicion_id);
  RETURN NULL;
END
$$;

CREATE TRIGGER noche_auditar_suspension_trg
  AFTER UPDATE OF estado ON noche FOR EACH ROW
  WHEN (OLD.estado = 'OPEN' AND NEW.estado = 'SUSPENDED')
  EXECUTE FUNCTION auditar_suspension_noche();

CREATE OR REPLACE FUNCTION motivo_bloqueo_cierre_noche(noche_objetivo uuid, estado_noche text)
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN estado_noche = 'CLOSED' THEN 'noche_cerrada'
    WHEN estado_noche = 'SUSPENDED' THEN 'noche_suspendida'
    WHEN estado_noche <> 'OPEN' THEN 'noche_no_abierta'
    WHEN i.id IS NULL THEN 'instantanea_no_disponible'
    WHEN NOT EXISTS (
      SELECT 1 FROM instantanea_planilla_esperada_detalle d WHERE d.instantanea_id = i.id
    ) THEN 'sin_planillas_esperadas'
    WHEN EXISTS (
      SELECT 1
      FROM instantanea_planilla_esperada_detalle d
      LEFT JOIN suplentes_asignacion_jurado s ON s.detalle_esperado_id = d.id
      LEFT JOIN planilla_recibida p
        ON p.asignacion_id = COALESCE(s.asignacion_activa_id, d.asignacion_id)
        AND p.version_id = i.version_id
      WHERE d.instantanea_id = i.id AND p.id IS NULL
    ) THEN 'planillas_pendientes'
    ELSE NULL
  END
  FROM (SELECT noche_objetivo AS id) n
  LEFT JOIN instantanea_planillas_esperadas i ON i.noche_id = n.id;
$$;

CREATE OR REPLACE FUNCTION motivo_bloqueo_cierre_total(edicion_objetivo uuid)
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN e.id IS NULL THEN 'edicion_inexistente'
    WHEN e.retirada_en IS NOT NULL THEN 'edicion_retirada'
    WHEN e.estado = 'CLOSED' THEN 'edicion_cerrada'
    WHEN e.estado <> 'OPEN' THEN 'edicion_no_abierta'
    WHEN NOT EXISTS (
      SELECT 1 FROM noche n
       WHERE n.edicion_id = e.id
         AND n.tipo = 'COMPETENCIA'
         AND n.cuenta_para_puntaje = true
         AND n.estado <> 'SUSPENDED'
    ) THEN 'sin_noches_puntuables'
    WHEN EXISTS (
      SELECT 1 FROM noche n
       WHERE n.edicion_id = e.id
         AND n.tipo = 'COMPETENCIA'
         AND n.estado = 'OPEN'
    ) THEN 'noches_en_votacion'
    WHEN EXISTS (
      SELECT 1 FROM noche n
       WHERE n.edicion_id = e.id
         AND n.tipo = 'COMPETENCIA'
         AND n.cuenta_para_puntaje = true
         AND n.estado NOT IN ('CLOSED', 'SUSPENDED')
    ) THEN 'noches_puntuables_pendientes'
    WHEN NOT EXISTS (
      SELECT 1 FROM noche n
       WHERE n.edicion_id = e.id
         AND n.tipo = 'COMPETENCIA'
         AND n.cuenta_para_puntaje = true
         AND n.estado = 'CLOSED'
    ) THEN 'sin_noches_puntuables'
    ELSE NULL
  END
  FROM (SELECT edicion_objetivo AS id) objetivo
  LEFT JOIN edicion e ON e.id = objetivo.id;
$$;
