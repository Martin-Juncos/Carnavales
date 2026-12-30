-- Migración 0068: resoluciones de la COC y formatos del expediente documental (P7 Goya 2027 V2.3).
-- - Tabla append-only resolucion_coc (exclusiva de ESCRIBANO, sin editar planillas ni votos).
-- - Amplía formatos válidos de acta_representacion preservando PDF y CSV existentes.
-- - Actualiza validar_entrega_acta (base 0059) con las entregas de los nuevos formatos.
-- - Integra resolucion_coc en auditoria_atribuible_a_edicion y eliminar_edicion_completa (base 0065).

CREATE TABLE resolucion_coc (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operation_id    uuid NOT NULL UNIQUE,
  edicion_id      uuid NOT NULL REFERENCES edicion (id) ON DELETE RESTRICT,
  tipo            text NOT NULL CHECK (tipo IN (
                    'EMPATE',
                    'EXCLUSION_COMPARSA',
                    'IMPUGNACION',
                    'ACLARACION_REGLAMENTO',
                    'OTRA'
                  )),
  alcance         text NOT NULL CHECK (length(btrim(alcance)) > 0 AND length(alcance) <= 500),
  decision        text NOT NULL CHECK (length(btrim(decision)) > 0 AND length(decision) <= 2000),
  referencia_acta text NOT NULL CHECK (length(btrim(referencia_acta)) > 0 AND length(referencia_acta) <= 500),
  autoridad       text NOT NULL DEFAULT 'COC' CHECK (length(btrim(autoridad)) > 0 AND length(autoridad) <= 200),
  registrada_por  text NOT NULL REFERENCES usuario (id) ON DELETE RESTRICT,
  registrada_en   timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX resolucion_coc_edicion_idx
  ON resolucion_coc (edicion_id, registrada_en DESC, id);

CREATE FUNCTION resolucion_coc_validar_cambio() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  fila_edicion record;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF edicion_eliminacion_autorizada(OLD.edicion_id) THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'RESOLUCION_COC_INMODIFICABLE' USING ERRCODE = 'check_violation';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'RESOLUCION_COC_INMODIFICABLE' USING ERRCODE = 'check_violation';
  END IF;

  SELECT e.retirada_en INTO fila_edicion
    FROM edicion e
   WHERE e.id = NEW.edicion_id
   FOR SHARE;
  IF NOT FOUND OR fila_edicion.retirada_en IS NOT NULL THEN
    RAISE EXCEPTION 'EDICION_RETIRADA' USING ERRCODE = 'check_violation';
  END IF;

  PERFORM 1 FROM usuario_rol ur JOIN rol r ON r.id = ur.rol_id
   WHERE ur.usuario_id = NEW.registrada_por AND r.codigo = 'ESCRIBANO' FOR SHARE OF ur;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESOLUCION_COC_REQUIERE_ESCRIBANO' USING ERRCODE = 'check_violation';
  END IF;

  NEW.registrada_en := clock_timestamp();
  RETURN NEW;
END
$$;

CREATE TRIGGER resolucion_coc_validar_cambio_trg
  BEFORE INSERT OR UPDATE OR DELETE ON resolucion_coc
  FOR EACH ROW EXECUTE FUNCTION resolucion_coc_validar_cambio();

CREATE FUNCTION resolucion_coc_impedir_truncate() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'RESOLUCION_COC_INMODIFICABLE' USING ERRCODE = 'check_violation';
END
$$;

CREATE TRIGGER resolucion_coc_impedir_truncate_trg
  BEFORE TRUNCATE ON resolucion_coc
  FOR EACH STATEMENT EXECUTE FUNCTION resolucion_coc_impedir_truncate();

CREATE FUNCTION auditar_resolucion_coc() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO auditoria (actor_id, operacion, entidad_tipo, entidad_id, edicion_id)
  VALUES (NEW.registrada_por, 'resolucion_coc_registrada', 'resolucion_coc', NEW.id, NEW.edicion_id);
  RETURN NULL;
END
$$;

CREATE TRIGGER resolucion_coc_auditar_trg
  AFTER INSERT ON resolucion_coc
  FOR EACH ROW EXECUTE FUNCTION auditar_resolucion_coc();

-- ---------------------------------------------------------------------------
-- Ampliar formatos admitidos en acta_representacion preservando PDF y CSV
-- ---------------------------------------------------------------------------

DO $$
DECLARE restriccion record;
BEGIN
  FOR restriccion IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'acta_representacion'::regclass
       AND contype = 'c'
       AND (
         pg_get_constraintdef(oid) LIKE '%formato%'
         OR pg_get_constraintdef(oid) LIKE '%content_type%'
       )
  LOOP
    EXECUTE format('ALTER TABLE acta_representacion DROP CONSTRAINT %I', restriccion.conname);
  END LOOP;
END
$$;

ALTER TABLE acta_representacion
  ADD CONSTRAINT acta_representacion_formato_check CHECK (
    formato IN (
      'PDF',
      'CSV',
      'EXPEDIENTE_PDF',
      'CLASIFICACION_PDF',
      'PREMIOS_PDF',
      'PENALIZACIONES_PDF',
      'DESGLOSE_COMPARSA_PDF',
      'PLANILLAS_CUSTODIA_PDF'
    )
  ),
  ADD CONSTRAINT acta_representacion_content_type_check CHECK (
    (formato = 'CSV' AND content_type = 'text/csv; charset=utf-8')
    OR (formato <> 'CSV' AND content_type = 'application/pdf')
  );

-- ---------------------------------------------------------------------------
-- Actualizar trigger validar_entrega_acta (base 0059)
-- ---------------------------------------------------------------------------

DROP TRIGGER validar_entrega_acta ON auditoria;
CREATE TRIGGER validar_entrega_acta BEFORE INSERT ON auditoria
  FOR EACH ROW WHEN (NEW.operacion IN (
    'acta_jornada_descargada',
    'acta_jornada_descargada_lote',
    'acta_resultado_descargada_pdf',
    'acta_resultado_descargada_csv',
    'acta_resultado_descargada_expediente_pdf',
    'acta_resultado_descargada_clasificacion_pdf',
    'acta_resultado_descargada_premios_pdf',
    'acta_resultado_descargada_penalizaciones_pdf',
    'acta_resultado_descargada_desglose_comparsa_pdf',
    'acta_resultado_descargada_planillas_custodia_pdf',
    'documento_comisario_descargado'
  ))
  EXECUTE FUNCTION validar_entrega_acta();

-- ---------------------------------------------------------------------------
-- Compatibilidad con auditoria_atribuible_a_edicion y eliminar_edicion_completa (base 0065)
-- ---------------------------------------------------------------------------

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

GRANT SELECT, DELETE ON resolucion_coc TO carnavales_propietario_eliminacion;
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
