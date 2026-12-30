-- Migración 0065: sustituciones justificadas de participantes por jornada y rubro (P4).
-- Separa el registro de Administración y la supervisión del Escribano, preservando
-- el padrón histórico y la inmutabilidad de votos. Respeta C2 (solo PERSONA) y C5
-- (solo jornadas en DRAFT). Compatible con eliminar_edicion_completa (0058).

CREATE TABLE sustitucion_participante (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  edicion_id            uuid NOT NULL REFERENCES edicion (id) ON DELETE RESTRICT,
  noche_id              uuid NOT NULL,
  comparsa_id           uuid NOT NULL,
  rubro_version_id      uuid NOT NULL,
  titular_sujeto_id     uuid NOT NULL,
  sustituto_nombre      text NOT NULL CHECK (length(btrim(sustituto_nombre)) > 0 AND length(sustituto_nombre) <= 200),
  sustituto_sujeto_id   uuid,
  motivo                text NOT NULL CHECK (length(btrim(motivo)) > 0 AND length(motivo) <= 1000),
  respaldo              text NOT NULL CHECK (length(btrim(respaldo)) > 0 AND length(respaldo) <= 500),
  registrado_por        text NOT NULL REFERENCES usuario (id) ON DELETE RESTRICT,
  registrado_en         timestamptz NOT NULL DEFAULT clock_timestamp(),
  supervisado_por       text REFERENCES usuario (id) ON DELETE RESTRICT,
  supervisado_en        timestamptz,
  observacion_escribano text CHECK (
    observacion_escribano IS NULL
    OR (length(btrim(observacion_escribano)) > 0 AND length(observacion_escribano) <= 1000)
  ),
  FOREIGN KEY (noche_id, edicion_id) REFERENCES noche (id, edicion_id) ON DELETE RESTRICT,
  FOREIGN KEY (comparsa_id, edicion_id) REFERENCES comparsa (id, edicion_id) ON DELETE RESTRICT,
  FOREIGN KEY (rubro_version_id, edicion_id) REFERENCES rubro_version (id, edicion_id) ON DELETE RESTRICT,
  FOREIGN KEY (titular_sujeto_id, edicion_id, comparsa_id)
    REFERENCES sujeto_evaluable (id, edicion_id, comparsa_id) ON DELETE RESTRICT,
  FOREIGN KEY (sustituto_sujeto_id, edicion_id, comparsa_id)
    REFERENCES sujeto_evaluable (id, edicion_id, comparsa_id) ON DELETE RESTRICT,
  UNIQUE (noche_id, rubro_version_id, titular_sujeto_id),
  CONSTRAINT sustitucion_distinto_sujeto_ck CHECK (
    sustituto_sujeto_id IS NULL OR sustituto_sujeto_id <> titular_sujeto_id
  ),
  CONSTRAINT sustitucion_supervision_completa_ck CHECK (
    (supervisado_por IS NULL) = (supervisado_en IS NULL)
  )
);

CREATE INDEX sustitucion_participante_edicion_noche_idx
  ON sustitucion_participante (edicion_id, noche_id);
CREATE INDEX sustitucion_participante_edicion_titular_idx
  ON sustitucion_participante (edicion_id, titular_sujeto_id);

CREATE FUNCTION sustitucion_participante_validar_cambio() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  fila_noche record;
  fila_edicion record;
  v_tipo_sujeto text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF edicion_eliminacion_autorizada(OLD.edicion_id) THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'SUSTITUCION_INMODIFICABLE' USING ERRCODE = 'check_violation';
  END IF;

  -- Orden canónico de bloqueos (0058): noche FOR SHARE -> edición FOR SHARE.
  SELECT n.tipo, n.estado INTO fila_noche
    FROM noche n
   WHERE n.id = NEW.noche_id AND n.edicion_id = NEW.edicion_id
   FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SUSTITUCION_NOCHE_INVALIDA' USING ERRCODE = 'check_violation';
  END IF;

  SELECT e.estado, e.retirada_en INTO fila_edicion
    FROM edicion e
   WHERE e.id = NEW.edicion_id
   FOR SHARE;
  IF fila_edicion.retirada_en IS NOT NULL THEN
    RAISE EXCEPTION 'EDICION_RETIRADA' USING ERRCODE = 'check_violation';
  END IF;
  IF fila_edicion.estado = 'CLOSED' THEN
    RAISE EXCEPTION 'EDICION_CERRADA' USING ERRCODE = 'check_violation';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.supervisado_por IS NOT NULL OR NEW.supervisado_en IS NOT NULL THEN
      RAISE EXCEPTION 'SUSTITUCION_INMODIFICABLE' USING ERRCODE = 'check_violation';
    END IF;
    IF fila_noche.tipo <> 'COMPETENCIA' OR fila_noche.estado <> 'DRAFT' THEN
      RAISE EXCEPTION 'SUSTITUCION_NOCHE_NO_DRAFT' USING ERRCODE = 'check_violation';
    END IF;
    SELECT s.tipo_sujeto INTO v_tipo_sujeto
      FROM sujeto_evaluable s
     WHERE s.id = NEW.titular_sujeto_id AND s.edicion_id = NEW.edicion_id;
    IF v_tipo_sujeto IS DISTINCT FROM 'PERSONA' THEN
      RAISE EXCEPTION 'SUSTITUCION_SOLO_PERSONA' USING ERRCODE = 'check_violation';
    END IF;
    PERFORM 1 FROM usuario_rol ur JOIN rol r ON r.id = ur.rol_id
     WHERE ur.usuario_id = NEW.registrado_por AND r.codigo = 'ADMINISTRADOR' FOR SHARE OF ur;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'SUSTITUCION_REQUIERE_ADMINISTRADOR' USING ERRCODE = 'check_violation';
    END IF;
    NEW.registrado_en := clock_timestamp();
    RETURN NEW;
  END IF;

  -- UPDATE: solo supervisión única por ESCRIBANO sin mutar evidencia base.
  IF OLD.supervisado_por IS NOT NULL OR NEW.supervisado_por IS NULL THEN
    RAISE EXCEPTION 'SUSTITUCION_INMODIFICABLE' USING ERRCODE = 'check_violation';
  END IF;
  IF (to_jsonb(NEW) - 'supervisado_por' - 'supervisado_en' - 'observacion_escribano')
     IS DISTINCT FROM
     (to_jsonb(OLD) - 'supervisado_por' - 'supervisado_en' - 'observacion_escribano') THEN
    RAISE EXCEPTION 'SUSTITUCION_INMODIFICABLE' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM 1 FROM usuario_rol ur JOIN rol r ON r.id = ur.rol_id
   WHERE ur.usuario_id = NEW.supervisado_por AND r.codigo = 'ESCRIBANO' FOR SHARE OF ur;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SUSTITUCION_REQUIERE_ESCRIBANO' USING ERRCODE = 'check_violation';
  END IF;
  NEW.supervisado_en := clock_timestamp();
  RETURN NEW;
END
$$;

CREATE TRIGGER sustitucion_participante_validar_cambio_trg
  BEFORE INSERT OR UPDATE OR DELETE ON sustitucion_participante
  FOR EACH ROW EXECUTE FUNCTION sustitucion_participante_validar_cambio();

CREATE FUNCTION sustitucion_participante_impedir_truncate() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'SUSTITUCION_INMODIFICABLE' USING ERRCODE = 'check_violation';
END
$$;

CREATE TRIGGER sustitucion_participante_impedir_truncate_trg
  BEFORE TRUNCATE ON sustitucion_participante
  FOR EACH STATEMENT EXECUTE FUNCTION sustitucion_participante_impedir_truncate();

CREATE FUNCTION auditar_sustitucion_participante() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO auditoria (actor_id, operacion, entidad_tipo, entidad_id, edicion_id)
    VALUES (NEW.registrado_por, 'sustitucion_participante_registrada', 'sustitucion_participante', NEW.id, NEW.edicion_id);
  ELSIF OLD.supervisado_por IS NULL AND NEW.supervisado_por IS NOT NULL THEN
    INSERT INTO auditoria (actor_id, operacion, entidad_tipo, entidad_id, edicion_id)
    VALUES (NEW.supervisado_por, 'sustitucion_participante_supervisada', 'sustitucion_participante', NEW.id, NEW.edicion_id);
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER sustitucion_participante_auditar_trg
  AFTER INSERT OR UPDATE OF supervisado_por ON sustitucion_participante
  FOR EACH ROW EXECUTE FUNCTION auditar_sustitucion_participante();

-- Compatibilidad con auditoria_atribuible_a_edicion y eliminar_edicion_completa (0058).
CREATE OR REPLACE FUNCTION auditoria_atribuible_a_edicion(objetivo uuid, tipo text, identificador text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
BEGIN
  IF tipo = 'edicion' AND identificador = objetivo::text THEN RETURN true; END IF;
  IF tipo = 'version_reglamento' AND EXISTS (
    SELECT 1 FROM version_reglamento WHERE id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'noche' AND EXISTS (
    SELECT 1 FROM noche WHERE id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'especialidad' AND EXISTS (
    SELECT 1 FROM especialidad WHERE id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'asignacion_jurado' AND EXISTS (
    SELECT 1 FROM asignacion_jurado WHERE id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'comparsa' AND EXISTS (
    SELECT 1 FROM comparsa WHERE id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'participante' AND EXISTS (
    SELECT 1 FROM participante WHERE id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'sujeto_evaluable' AND EXISTS (
    SELECT 1 FROM sujeto_evaluable WHERE id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'orden_presentacion' AND EXISTS (
    SELECT 1 FROM orden_presentacion WHERE id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'pasada' AND EXISTS (
    SELECT 1 FROM pasada WHERE id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'rubro_version' AND (
    EXISTS (SELECT 1 FROM rubro_version WHERE id::text = identificador AND edicion_id = objetivo)
    OR EXISTS (SELECT 1 FROM version_reglamento WHERE id::text = identificador AND edicion_id = objetivo)
  ) THEN RETURN true; END IF;
  IF tipo = 'categoria_rubro' AND EXISTS (
    SELECT 1 FROM categoria_rubro WHERE id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'escala_puntaje_version' AND EXISTS (
    SELECT 1 FROM escala_puntaje_version WHERE version_id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'premio_version' AND EXISTS (
    SELECT 1 FROM premio_version WHERE id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'requisito_version' AND EXISTS (
    SELECT 1 FROM requisito_version WHERE id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'fila_planilla' AND EXISTS (
    SELECT 1 FROM fila_planilla WHERE id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'sustitucion_participante' AND EXISTS (
    SELECT 1 FROM sustitucion_participante WHERE id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'planilla' AND (
    EXISTS (
      SELECT 1 FROM planilla_recibida p JOIN asignacion_jurado a ON a.id = p.asignacion_id
       WHERE p.id::text = identificador AND a.edicion_id = objetivo
    )
    OR EXISTS (
      SELECT 1 FROM asignacion_jurado a
       WHERE a.id::text = identificador AND a.edicion_id = objetivo
    )
  ) THEN RETURN true; END IF;
  IF tipo = 'penalizacion' AND EXISTS (
    SELECT 1 FROM penalizacion WHERE id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'calculo_resultado' AND EXISTS (
    SELECT 1 FROM calculo_resultado WHERE id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'empate_resultado' AND EXISTS (
    SELECT 1 FROM empate_resultado WHERE id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'acta_resultado' AND EXISTS (
    SELECT 1 FROM acta_resultado WHERE id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'acta_representacion' AND EXISTS (
    SELECT 1 FROM acta_representacion WHERE id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'acta_planilla_jornada' AND EXISTS (
    SELECT 1 FROM acta_planilla_jornada WHERE id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'documento_comisario' AND EXISTS (
    SELECT 1 FROM documento_comisario WHERE id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'firma_documento_comisario' AND EXISTS (
    SELECT 1 FROM firma_documento_comisario WHERE id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'designacion_comisario' AND EXISTS (
    SELECT 1 FROM designacion_comisario WHERE id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'marca_desfile' AND EXISTS (
    SELECT 1 FROM marca_desfile WHERE operacion_id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'control_desfile' AND EXISTS (
    SELECT 1 FROM control_desfile WHERE operacion_id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'reporte_problema_jurado' AND EXISTS (
    SELECT 1 FROM reporte_problema_jurado WHERE id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  RETURN false;
END
$$;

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
  DELETE FROM firma_documento_comisario WHERE edicion_id = objetivo;
  DELETE FROM documento_comisario WHERE edicion_id = objetivo;
  DELETE FROM control_desfile WHERE edicion_id = objetivo;
  DELETE FROM marca_desfile WHERE edicion_id = objetivo;
  DELETE FROM designacion_comisario WHERE edicion_id = objetivo;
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
  DELETE FROM sustitucion_participante WHERE edicion_id = objetivo;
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

GRANT SELECT, DELETE ON sustitucion_participante TO carnavales_propietario_eliminacion;
ALTER FUNCTION auditoria_atribuible_a_edicion(uuid, text, text) OWNER TO carnavales_propietario_eliminacion;
ALTER FUNCTION eliminar_edicion_completa(uuid, text) OWNER TO carnavales_propietario_eliminacion;
REVOKE ALL ON FUNCTION auditoria_atribuible_a_edicion(uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION eliminar_edicion_completa(uuid, text) FROM PUBLIC;
DO $$
DECLARE nombre_esquema text := current_schema();
BEGIN
  EXECUTE format('ALTER FUNCTION %I.auditoria_atribuible_a_edicion(uuid, text, text) SET search_path TO pg_catalog, %I',
    nombre_esquema, nombre_esquema);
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
