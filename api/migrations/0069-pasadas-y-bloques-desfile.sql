-- Migración 0069: modelo de pasadas y bloques informativos del desfile por comparsa (Fase 12 · P18 y P21).
-- Permite que una misma persona/sujeto aparezca en posiciones distintas con representaciones
-- diferentes sin duplicar su identidad ni duplicar obligaciones de voto.
-- Coexiste intacta con orden_desfile_comparsa y con ediciones históricas sin pasadas explícitas.

CREATE TABLE bloque_desfile_comparsa (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  edicion_id       uuid NOT NULL,
  version_id       uuid NOT NULL,
  comparsa_id      uuid NOT NULL,
  titulo           text NOT NULL CHECK (length(btrim(titulo)) > 0 AND length(titulo) <= 200),
  descripcion      text CHECK (descripcion IS NULL OR length(descripcion) <= 1000),
  tipo             text NOT NULL DEFAULT 'BLOQUE'
                     CHECK (tipo IN ('BLOQUE', 'SEPARADOR', 'INICIO_BLOQUE', 'FIN_BLOQUE')),
  posicion_desfile integer NOT NULL CHECK (posicion_desfile > 0),
  UNIQUE (id, edicion_id, version_id, comparsa_id),
  FOREIGN KEY (version_id, edicion_id) REFERENCES version_reglamento (id, edicion_id) ON DELETE RESTRICT,
  FOREIGN KEY (comparsa_id, edicion_id) REFERENCES comparsa (id, edicion_id) ON DELETE RESTRICT
);

CREATE INDEX bloque_desfile_comparsa_version_comparsa_idx
  ON bloque_desfile_comparsa (version_id, comparsa_id, posicion_desfile);

CREATE TABLE pasada_desfile_comparsa (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  edicion_id       uuid NOT NULL,
  version_id       uuid NOT NULL,
  comparsa_id      uuid NOT NULL,
  sujeto_id        uuid NOT NULL,
  bloque_id        uuid,
  orden            integer NOT NULL CHECK (orden > 0),
  posicion_desfile integer NOT NULL CHECK (posicion_desfile > 0),
  representacion   text CHECK (representacion IS NULL OR length(representacion) <= 1000),
  es_informativa   boolean NOT NULL DEFAULT false,
  UNIQUE (id, edicion_id, version_id, comparsa_id),
  CONSTRAINT pasada_desfile_comparsa_orden_uk
    UNIQUE (version_id, comparsa_id, orden) DEFERRABLE INITIALLY IMMEDIATE,
  FOREIGN KEY (version_id, edicion_id) REFERENCES version_reglamento (id, edicion_id) ON DELETE RESTRICT,
  FOREIGN KEY (comparsa_id, edicion_id) REFERENCES comparsa (id, edicion_id) ON DELETE RESTRICT,
  FOREIGN KEY (sujeto_id, edicion_id, comparsa_id) REFERENCES sujeto_evaluable (id, edicion_id, comparsa_id) ON DELETE CASCADE,
  FOREIGN KEY (bloque_id, edicion_id, version_id, comparsa_id)
    REFERENCES bloque_desfile_comparsa (id, edicion_id, version_id, comparsa_id) ON DELETE SET NULL
);

CREATE INDEX pasada_desfile_comparsa_version_comparsa_idx
  ON pasada_desfile_comparsa (version_id, comparsa_id, orden);

CREATE INDEX pasada_desfile_comparsa_sujeto_idx
  ON pasada_desfile_comparsa (sujeto_id);

CREATE TABLE pasada_desfile_criterio (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  edicion_id       uuid NOT NULL,
  version_id       uuid NOT NULL,
  comparsa_id      uuid NOT NULL,
  pasada_id        uuid NOT NULL,
  sujeto_id        uuid NOT NULL,
  rubro_version_id uuid NOT NULL,
  es_obligacion    boolean NOT NULL DEFAULT true,
  orden            integer NOT NULL CHECK (orden > 0),
  UNIQUE (pasada_id, rubro_version_id),
  FOREIGN KEY (pasada_id, edicion_id, version_id, comparsa_id)
    REFERENCES pasada_desfile_comparsa (id, edicion_id, version_id, comparsa_id) ON DELETE CASCADE,
  FOREIGN KEY (sujeto_id, edicion_id, comparsa_id)
    REFERENCES sujeto_evaluable (id, edicion_id, comparsa_id) ON DELETE CASCADE,
  FOREIGN KEY (rubro_version_id, version_id, edicion_id)
    REFERENCES rubro_version (id, version_id, edicion_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX pasada_desfile_criterio_obligacion_uk
  ON pasada_desfile_criterio (version_id, comparsa_id, sujeto_id, rubro_version_id)
  WHERE es_obligacion;

CREATE INDEX pasada_desfile_criterio_pasada_idx
  ON pasada_desfile_criterio (pasada_id, orden);

CREATE INDEX pasada_desfile_criterio_rubro_sujeto_idx
  ON pasada_desfile_criterio (version_id, comparsa_id, sujeto_id, rubro_version_id);

CREATE FUNCTION pasada_desfile_criterio_validar() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_sujeto_pasada uuid;
BEGIN
  SELECT p.sujeto_id INTO v_sujeto_pasada
    FROM pasada_desfile_comparsa p
   WHERE p.id = NEW.pasada_id
     AND p.edicion_id = NEW.edicion_id
     AND p.version_id = NEW.version_id
     AND p.comparsa_id = NEW.comparsa_id;
  IF NOT FOUND OR v_sujeto_pasada IS DISTINCT FROM NEW.sujeto_id THEN
    RAISE EXCEPTION 'PASADA_CRITERIO_SUJETO_INCOHERENTE' USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.es_obligacion AND NOT EXISTS (
    SELECT 1
      FROM fila_planilla f
     WHERE f.edicion_id = NEW.edicion_id
       AND f.rubro_version_id = NEW.rubro_version_id
       AND f.sujeto_id = NEW.sujeto_id
       AND NOT f.excluida
  ) THEN
    RAISE EXCEPTION 'PASADA_CRITERIO_SIN_FILA_ACTIVA' USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END
$$;

CREATE TRIGGER pasada_desfile_criterio_validar_trg
  BEFORE INSERT OR UPDATE ON pasada_desfile_criterio
  FOR EACH ROW EXECUTE FUNCTION pasada_desfile_criterio_validar();

-- Editabilidad alineada con orden_desfile_comparsa: editable mientras haya al menos una noche DRAFT.
CREATE TRIGGER bloque_desfile_comparsa_exigir_editable_trg
  BEFORE INSERT OR UPDATE OR DELETE ON bloque_desfile_comparsa
  FOR EACH ROW EXECUTE FUNCTION orden_desfile_comparsa_exigir_editable();

CREATE TRIGGER bloque_desfile_comparsa_no_truncar_trg
  BEFORE TRUNCATE ON bloque_desfile_comparsa
  FOR EACH STATEMENT EXECUTE FUNCTION orden_desfile_comparsa_exigir_editable();

CREATE TRIGGER pasada_desfile_comparsa_exigir_editable_trg
  BEFORE INSERT OR UPDATE OR DELETE ON pasada_desfile_comparsa
  FOR EACH ROW EXECUTE FUNCTION orden_desfile_comparsa_exigir_editable();

CREATE TRIGGER pasada_desfile_comparsa_no_truncar_trg
  BEFORE TRUNCATE ON pasada_desfile_comparsa
  FOR EACH STATEMENT EXECUTE FUNCTION orden_desfile_comparsa_exigir_editable();

CREATE TRIGGER pasada_desfile_criterio_exigir_editable_trg
  BEFORE INSERT OR UPDATE OR DELETE ON pasada_desfile_criterio
  FOR EACH ROW EXECUTE FUNCTION orden_desfile_comparsa_exigir_editable();

CREATE TRIGGER pasada_desfile_criterio_no_truncar_trg
  BEFORE TRUNCATE ON pasada_desfile_criterio
  FOR EACH STATEMENT EXECUTE FUNCTION orden_desfile_comparsa_exigir_editable();

GRANT SELECT, DELETE ON bloque_desfile_comparsa, pasada_desfile_comparsa, pasada_desfile_criterio
  TO carnavales_propietario_eliminacion;
GRANT SELECT ON bloque_desfile_comparsa, pasada_desfile_comparsa, pasada_desfile_criterio
  TO carnavales_servicio_apertura;

-- Actualiza auditoria_atribuible_a_edicion y eliminar_edicion_completa (base 0068).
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
  IF tipo = 'bloque_desfile_comparsa' AND EXISTS (
    SELECT 1 FROM bloque_desfile_comparsa WHERE id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'pasada_desfile_comparsa' AND EXISTS (
    SELECT 1 FROM pasada_desfile_comparsa WHERE id::text = identificador AND edicion_id = objetivo
  ) THEN RETURN true; END IF;
  IF tipo = 'pasada_desfile_criterio' AND EXISTS (
    SELECT 1 FROM pasada_desfile_criterio WHERE id::text = identificador AND edicion_id = objetivo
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
  IF tipo = 'resolucion_coc' AND EXISTS (
    SELECT 1 FROM resolucion_coc WHERE id::text = identificador AND edicion_id = objetivo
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
  DELETE FROM resolucion_coc WHERE edicion_id = objetivo;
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
  DELETE FROM pasada_desfile_criterio WHERE edicion_id = objetivo;
  DELETE FROM pasada_desfile_comparsa WHERE edicion_id = objetivo;
  DELETE FROM bloque_desfile_comparsa WHERE edicion_id = objetivo;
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
