-- Migración 0057: orden de desfile interno por comparsa y versión de reglamento.
-- Permite definir la secuencia real de (sujeto, rubro) con la que desfila cada comparsa
-- (incluyendo pasadas separadas de un mismo sujeto en distintos rubros, como 1er y 2do traje).
-- Se congela por noche al abrirla; sigue editable mientras quede al menos una noche competitiva en DRAFT.

CREATE TABLE orden_desfile_comparsa (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  edicion_id        uuid NOT NULL,
  version_id        uuid NOT NULL,
  comparsa_id       uuid NOT NULL,
  sujeto_id         uuid NOT NULL,
  rubro_version_id  uuid NOT NULL,
  orden             integer NOT NULL CHECK (orden > 0),
  FOREIGN KEY (version_id, edicion_id) REFERENCES version_reglamento (id, edicion_id) ON DELETE RESTRICT,
  FOREIGN KEY (comparsa_id, edicion_id) REFERENCES comparsa (id, edicion_id) ON DELETE RESTRICT,
  FOREIGN KEY (sujeto_id, edicion_id, comparsa_id) REFERENCES sujeto_evaluable (id, edicion_id, comparsa_id) ON DELETE CASCADE,
  FOREIGN KEY (rubro_version_id, version_id, edicion_id) REFERENCES rubro_version (id, version_id, edicion_id) ON DELETE CASCADE,
  UNIQUE (version_id, comparsa_id, sujeto_id, rubro_version_id),
  CONSTRAINT orden_desfile_comparsa_posicion_uk UNIQUE (version_id, comparsa_id, orden)
    DEFERRABLE INITIALLY IMMEDIATE
);

CREATE INDEX orden_desfile_comparsa_version_comparsa_idx
  ON orden_desfile_comparsa (version_id, comparsa_id, orden);

CREATE INDEX orden_desfile_comparsa_edicion_idx
  ON orden_desfile_comparsa (edicion_id);

CREATE FUNCTION orden_desfile_comparsa_exigir_editable() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_edicion uuid;
  edicion_rec record;
  comparsa_activa boolean;
BEGIN
  IF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'ORDEN_DESFILE_NO_EDITABLE' USING ERRCODE = 'check_violation';
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF edicion_eliminacion_autorizada(OLD.edicion_id) THEN
      RETURN OLD;
    END IF;
    v_edicion := OLD.edicion_id;
  ELSE
    v_edicion := NEW.edicion_id;
  END IF;

  SELECT estado, retirada_en INTO edicion_rec
    FROM edicion
   WHERE id = v_edicion
   FOR SHARE;

  PERFORM id
     FROM noche
    WHERE edicion_id = v_edicion AND tipo = 'COMPETENCIA'
    ORDER BY id
    FOR SHARE;

  IF NOT FOUND AND edicion_rec IS NULL THEN
    RAISE EXCEPTION 'ORDEN_DESFILE_NO_EDITABLE' USING ERRCODE = 'check_violation';
  END IF;

  IF edicion_rec.estado = 'CLOSED' OR edicion_rec.retirada_en IS NOT NULL THEN
    RAISE EXCEPTION 'ORDEN_DESFILE_NO_EDITABLE' USING ERRCODE = 'check_violation';
  END IF;

  IF EXISTS (
       SELECT 1 FROM noche
        WHERE edicion_id = v_edicion AND tipo = 'COMPETENCIA' AND estado <> 'DRAFT'
     )
     AND NOT EXISTS (
       SELECT 1 FROM noche
        WHERE edicion_id = v_edicion AND tipo = 'COMPETENCIA' AND estado = 'DRAFT'
     ) THEN
    RAISE EXCEPTION 'ORDEN_DESFILE_NO_EDITABLE' USING ERRCODE = 'check_violation';
  END IF;

  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    SELECT activa INTO comparsa_activa
      FROM comparsa
     WHERE id = NEW.comparsa_id
     FOR SHARE;
    IF comparsa_activa IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'COMPARSA_INACTIVA' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;

  RETURN OLD;
END
$$;

CREATE TRIGGER orden_desfile_comparsa_exigir_editable_trg
  BEFORE INSERT OR UPDATE OR DELETE ON orden_desfile_comparsa
  FOR EACH ROW EXECUTE FUNCTION orden_desfile_comparsa_exigir_editable();

CREATE TRIGGER orden_desfile_comparsa_no_truncar_trg
  BEFORE TRUNCATE ON orden_desfile_comparsa
  FOR EACH STATEMENT EXECUTE FUNCTION orden_desfile_comparsa_exigir_editable();

GRANT SELECT, DELETE ON orden_desfile_comparsa TO carnavales_propietario_eliminacion;
GRANT SELECT ON orden_desfile_comparsa TO carnavales_servicio_apertura;

-- Actualiza eliminar_edicion_completa (desde 0054) para limpiar orden_desfile_comparsa.
CREATE OR REPLACE FUNCTION eliminar_edicion_completa(objetivo uuid, actor text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
DECLARE edicion_estado text;
DECLARE eliminadas integer;
BEGIN
  IF actor IS NULL OR NOT EXISTS (
    SELECT 1 FROM usuario_rol ur JOIN rol r ON r.id = ur.rol_id
     WHERE ur.usuario_id = actor AND r.codigo = 'ADMINISTRADOR' FOR SHARE OF ur
  ) THEN
    RAISE EXCEPTION 'ELIMINACION_REQUIERE_ADMINISTRADOR' USING ERRCODE = 'check_violation';
  END IF;

  PERFORM id FROM noche WHERE edicion_id = objetivo ORDER BY id FOR UPDATE;
  SELECT estado INTO edicion_estado FROM edicion WHERE id = objetivo FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'EDICION_INEXISTENTE' USING ERRCODE = 'check_violation'; END IF;
  IF EXISTS (SELECT 1 FROM noche WHERE edicion_id = objetivo AND tipo = 'COMPETENCIA' AND estado = 'OPEN') THEN
    RAISE EXCEPTION 'EDICION_EN_VOTACION' USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO edicion_eliminacion_scope (transaction_id, edicion_id)
    VALUES (txid_current(), objetivo);

  PERFORM v.id FROM version_reglamento v
   WHERE v.copiada_de_id IN (SELECT id FROM version_reglamento WHERE edicion_id = objetivo)
     AND v.edicion_id <> objetivo
   ORDER BY v.id FOR UPDATE;
  UPDATE version_reglamento v SET copiada_de_id = NULL
   WHERE v.edicion_id <> objetivo
     AND v.copiada_de_id IN (SELECT id FROM version_reglamento WHERE edicion_id = objetivo);

  DELETE FROM auditoria a
   WHERE a.edicion_id = objetivo
      OR auditoria_atribuible_a_edicion(objetivo, a.entidad_tipo, a.entidad_id);

  DELETE FROM acta_representacion WHERE edicion_id = objetivo;
  DELETE FROM acta_resultado WHERE edicion_id = objetivo;
  DELETE FROM acta_planilla_jornada WHERE edicion_id = objetivo;
  DELETE FROM empate_resultado WHERE edicion_id = objetivo;
  DELETE FROM resultado_rubro_sujeto WHERE edicion_id = objetivo;
  DELETE FROM resultado_comparsa WHERE edicion_id = objetivo;
  DELETE FROM calculo_resultado WHERE edicion_id = objetivo;
  DELETE FROM penalizacion WHERE edicion_id = objetivo;
  DELETE FROM puntaje_recibido p USING planilla_recibida pr, asignacion_jurado a
   WHERE p.planilla_id = pr.id AND pr.asignacion_id = a.id AND a.edicion_id = objetivo;
  DELETE FROM planilla_recibida pr USING asignacion_jurado a
   WHERE pr.asignacion_id = a.id AND a.edicion_id = objetivo;
  DELETE FROM avance_planilla_jurado av USING asignacion_jurado a
   WHERE av.asignacion_id = a.id AND a.edicion_id = objetivo;
  DELETE FROM suplentes_asignacion_jurado s USING asignacion_jurado a
   WHERE (s.asignacion_id = a.id OR s.asignacion_activa_id = a.id) AND a.edicion_id = objetivo;
  DELETE FROM borrador_traspaso_jurado b USING asignacion_jurado a
   WHERE b.asignacion_id = a.id AND a.edicion_id = objetivo;
  DELETE FROM relevo_asignacion_jurado r USING asignacion_jurado a
   WHERE (r.anterior_id = a.id OR r.sucesora_id = a.id) AND a.edicion_id = objetivo;
  DELETE FROM instantanea_planilla_esperada_detalle WHERE edicion_id = objetivo;
  DELETE FROM instantanea_planillas_esperadas WHERE edicion_id = objetivo;
  DELETE FROM configuracion_planilla_noche_fila WHERE edicion_id = objetivo;
  DELETE FROM configuracion_planilla_noche WHERE edicion_id = objetivo;
  DELETE FROM pasada WHERE edicion_id = objetivo;
  DELETE FROM orden_presentacion WHERE edicion_id = objetivo;
  DELETE FROM orden_desfile_comparsa WHERE edicion_id = objetivo;
  DELETE FROM fila_planilla WHERE edicion_id = objetivo;
  DELETE FROM rubro_especialidad WHERE edicion_id = objetivo;
  DELETE FROM asignacion_jurado WHERE edicion_id = objetivo;
  DELETE FROM operacion_apertura WHERE edicion_id = objetivo;
  IF to_regclass('enmienda_reglamento') IS NOT NULL THEN
    EXECUTE 'DELETE FROM enmienda_reglamento WHERE edicion_id = $1' USING objetivo;
  END IF;
  DELETE FROM escala_puntaje_version WHERE edicion_id = objetivo;
  DELETE FROM premio_version WHERE edicion_id = objetivo;
  DELETE FROM requisito_version WHERE edicion_id = objetivo;
  LOOP
    DELETE FROM rubro_version parent
     WHERE parent.edicion_id = objetivo
       AND NOT EXISTS (SELECT 1 FROM rubro_version child WHERE child.padre_id = parent.id);
    GET DIAGNOSTICS eliminadas = ROW_COUNT;
    EXIT WHEN eliminadas = 0;
  END LOOP;
  IF EXISTS (SELECT 1 FROM rubro_version WHERE edicion_id = objetivo) THEN
    RAISE EXCEPTION 'EDICION_CON_DEPENDENCIAS' USING ERRCODE = 'foreign_key_violation';
  END IF;
  DELETE FROM categoria_rubro WHERE edicion_id = objetivo;
  DELETE FROM integrante_grupo WHERE edicion_id = objetivo;
  DELETE FROM sujeto_evaluable WHERE edicion_id = objetivo;
  DELETE FROM participante WHERE edicion_id = objetivo;
  DELETE FROM comparsa WHERE edicion_id = objetivo;
  DELETE FROM especialidad WHERE edicion_id = objetivo;
  DELETE FROM reporte_problema_jurado WHERE edicion_id = objetivo;
  DELETE FROM noche WHERE edicion_id = objetivo;
  DELETE FROM version_reglamento WHERE edicion_id = objetivo;
  DELETE FROM edicion WHERE id = objetivo;
  DELETE FROM edicion_eliminacion_scope WHERE transaction_id = txid_current() AND edicion_id = objetivo;
END
$$;

ALTER FUNCTION eliminar_edicion_completa(uuid, text) OWNER TO carnavales_propietario_eliminacion;
REVOKE ALL ON FUNCTION eliminar_edicion_completa(uuid, text) FROM PUBLIC;
DO $$
DECLARE nombre_esquema text := current_schema();
BEGIN
  EXECUTE format('ALTER FUNCTION %I.eliminar_edicion_completa(uuid, text) SET search_path TO pg_catalog, %I',
    nombre_esquema, nombre_esquema);
  EXECUTE format('GRANT EXECUTE ON FUNCTION %I.eliminar_edicion_completa(uuid, text) TO %I',
    nombre_esquema, current_user);
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'carnavales_servicio_eliminar_edicion') THEN
    EXECUTE format('GRANT EXECUTE ON FUNCTION %I.eliminar_edicion_completa(uuid, text) TO carnavales_servicio_eliminar_edicion',
      nombre_esquema);
  END IF;
END
$$;
