-- Endurecimiento tras auditoría completa de base de datos:
-- 1. Alcance por edición, inmutabilidad y limpieza de reporte_problema_jurado.
-- 2. Protección BEFORE TRUNCATE en tablas operativas de Comisario y reportes de jurado.
-- 3. Cobertura completa en auditoria_atribuible_a_edicion y eliminar_edicion_completa.
-- 4. Índices en claves foráneas operativas y de trazabilidad prioritarias.

-- ---------------------------------------------------------------------------
-- 1. reporte_problema_jurado: alcance por edición e inmutabilidad
-- ---------------------------------------------------------------------------

ALTER TABLE reporte_problema_jurado
  ADD COLUMN edicion_id uuid;

UPDATE reporte_problema_jurado r
   SET edicion_id = n.edicion_id
  FROM noche n
 WHERE n.id = r.noche_id
   AND r.edicion_id IS NULL;

ALTER TABLE reporte_problema_jurado
  DROP CONSTRAINT reporte_problema_jurado_noche_id_fkey;

ALTER TABLE reporte_problema_jurado
  ADD CONSTRAINT reporte_problema_jurado_noche_edicion_chk
  CHECK ((noche_id IS NULL AND edicion_id IS NULL) OR (noche_id IS NOT NULL AND edicion_id IS NOT NULL));

ALTER TABLE reporte_problema_jurado
  ADD CONSTRAINT reporte_problema_jurado_noche_edicion_fk
  FOREIGN KEY (noche_id, edicion_id) REFERENCES noche (id, edicion_id) ON DELETE RESTRICT;

CREATE FUNCTION reporte_problema_jurado_validar_cambio() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.noche_id IS NOT NULL AND NEW.edicion_id IS NULL THEN
      SELECT n.edicion_id INTO NEW.edicion_id
        FROM noche n
       WHERE n.id = NEW.noche_id;
    END IF;
    IF NEW.edicion_id IS NOT NULL THEN
      PERFORM exigir_edicion_operativa(NEW.edicion_id);
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD.edicion_id IS NOT NULL AND edicion_eliminacion_autorizada(OLD.edicion_id) THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'REPORTE_PROBLEMA_INMODIFICABLE' USING ERRCODE = 'check_violation';
  END IF;

  RAISE EXCEPTION 'REPORTE_PROBLEMA_INMODIFICABLE' USING ERRCODE = 'check_violation';
END
$$;

CREATE TRIGGER reporte_problema_jurado_validar_cambio_trg
  BEFORE INSERT OR UPDATE OR DELETE ON reporte_problema_jurado
  FOR EACH ROW EXECUTE FUNCTION reporte_problema_jurado_validar_cambio();

-- ---------------------------------------------------------------------------
-- 2. Protección BEFORE TRUNCATE faltante en Comisario y reporte_problema_jurado
-- ---------------------------------------------------------------------------

CREATE FUNCTION registro_operativo_impedir_truncate() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'REGISTRO_OPERATIVO_INMODIFICABLE' USING ERRCODE = 'check_violation';
END
$$;

CREATE TRIGGER designacion_comisario_impedir_truncate_trg
  BEFORE TRUNCATE ON designacion_comisario
  FOR EACH STATEMENT EXECUTE FUNCTION registro_operativo_impedir_truncate();

CREATE TRIGGER marca_desfile_impedir_truncate_trg
  BEFORE TRUNCATE ON marca_desfile
  FOR EACH STATEMENT EXECUTE FUNCTION registro_operativo_impedir_truncate();

CREATE TRIGGER control_desfile_impedir_truncate_trg
  BEFORE TRUNCATE ON control_desfile
  FOR EACH STATEMENT EXECUTE FUNCTION registro_operativo_impedir_truncate();

CREATE TRIGGER reporte_problema_jurado_impedir_truncate_trg
  BEFORE TRUNCATE ON reporte_problema_jurado
  FOR EACH STATEMENT EXECUTE FUNCTION registro_operativo_impedir_truncate();

-- ---------------------------------------------------------------------------
-- 3. Compatibilidad con eliminación completa de edición (0025/0041/0051)
-- ---------------------------------------------------------------------------

GRANT SELECT, DELETE ON designacion_comisario, marca_desfile, control_desfile, reporte_problema_jurado
  TO carnavales_propietario_eliminacion;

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

-- ---------------------------------------------------------------------------
-- 4. Índices en FKs operativas y de trazabilidad prioritarias
-- ---------------------------------------------------------------------------

CREATE INDEX puntaje_recibido_fila_id_idx
  ON puntaje_recibido (fila_id);

CREATE INDEX penalizacion_incidente_id_idx
  ON penalizacion (incidente_id);

CREATE INDEX penalizacion_informe_id_idx
  ON penalizacion (informe_id);

CREATE INDEX rubro_version_padre_version_idx
  ON rubro_version (padre_id, version_id);

CREATE INDEX rubro_version_categoria_version_edicion_idx
  ON rubro_version (categoria_id, version_id, edicion_id);

CREATE INDEX acta_resultado_calculo_edicion_idx
  ON acta_resultado (calculo_id, edicion_id);

CREATE INDEX acta_representacion_acta_edicion_idx
  ON acta_representacion (acta_id, edicion_id);

CREATE INDEX empate_resultado_calculo_edicion_idx
  ON empate_resultado (calculo_id, edicion_id);

CREATE INDEX documento_comisario_pasada_noche_idx
  ON documento_comisario (pasada_id, noche_id);

CREATE INDEX documento_comisario_reemplaza_id_idx
  ON documento_comisario (reemplaza_id);

CREATE INDEX firma_documento_comisario_doc_edicion_idx
  ON firma_documento_comisario (documento_id, edicion_id);

CREATE INDEX reporte_problema_jurado_noche_edicion_idx
  ON reporte_problema_jurado (noche_id, edicion_id);

CREATE INDEX reporte_problema_jurado_edicion_creado_idx
  ON reporte_problema_jurado (edicion_id, creado_en DESC);

CREATE INDEX auditoria_actor_id_idx
  ON auditoria (actor_id);

CREATE INDEX auditoria_entidad_idx
  ON auditoria (entidad_tipo, entidad_id);
