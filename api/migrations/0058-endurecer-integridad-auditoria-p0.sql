-- Migración 0058: endurecimiento de integridad P0 tras auditoría integral.
-- 1. Bloquea emisiones y firmas de documentos del Comisario en ediciones CLOSED o RETIRADA.
-- 2. Corrige inversiones de orden de bloqueo (noche -> edición) en orden_desfile_comparsa
--    y reporte_problema_jurado para evitar deadlocks (40P01).
-- 3. Habilita empates encadenados en empate_resultado para podios multi-puesto (3+ empatados).
-- 4. Hace explícitos los DELETE de tablas de Comisario dentro de eliminar_edicion_completa.

-- ---------------------------------------------------------------------------
-- 1. Documentos y firmas de Comisario: bloquear ediciones CLOSED y RETIRADA
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION documento_comisario_validar_alta() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  fila_noche record;
  fila_edicion record;
  ultimo documento_comisario%ROWTYPE;
  hay_ultimo boolean;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    IF TG_OP = 'DELETE' AND edicion_eliminacion_autorizada(OLD.edicion_id) THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'DOCUMENTO_COMISARIO_INMODIFICABLE' USING ERRCODE = 'check_violation';
  END IF;

  -- Orden canónico de bloqueos: noche FOR SHARE -> edición FOR SHARE.
  SELECT n.tipo, n.estado INTO fila_noche
    FROM noche n
   WHERE n.id = NEW.noche_id AND n.edicion_id = NEW.edicion_id
   FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'DOCUMENTO_NOCHE_INVALIDA' USING ERRCODE = 'check_violation';
  END IF;

  SELECT e.estado, e.retirada_en INTO fila_edicion
    FROM edicion e
   WHERE e.id = NEW.edicion_id
   FOR SHARE;
  IF NOT FOUND OR fila_edicion.retirada_en IS NOT NULL OR fila_edicion.estado = 'CLOSED' THEN
    RAISE EXCEPTION 'DOCUMENTO_EDICION_NO_OPERATIVA' USING ERRCODE = 'check_violation';
  END IF;

  PERFORM 1
    FROM designacion_comisario d
   WHERE d.noche_id = NEW.noche_id AND d.edicion_id = NEW.edicion_id
     AND d.usuario_id = NEW.generado_por AND d.revocada_en IS NULL
   FOR SHARE OF d;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'DOCUMENTO_REQUIERE_COMISARIO' USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.tipo = 'PLANILLA_PASADA' THEN
    PERFORM 1
      FROM orden_presentacion p
     WHERE p.id = NEW.pasada_id AND p.noche_id = NEW.noche_id AND p.edicion_id = NEW.edicion_id
     FOR SHARE OF p;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'DOCUMENTO_PASADA_INVALIDA' USING ERRCODE = 'check_violation';
    END IF;
    SELECT * INTO ultimo FROM documento_comisario
     WHERE tipo = 'PLANILLA_PASADA' AND pasada_id = NEW.pasada_id
     ORDER BY version DESC LIMIT 1
     FOR UPDATE;
  ELSE
    SELECT * INTO ultimo FROM documento_comisario
     WHERE tipo = 'INFORME_NOCHE' AND noche_id = NEW.noche_id
     ORDER BY version DESC LIMIT 1
     FOR UPDATE;
  END IF;
  hay_ultimo := FOUND;

  IF NOT hay_ultimo THEN
    IF NEW.version <> 1 OR NEW.reemplaza_id IS NOT NULL THEN
      RAISE EXCEPTION 'DOCUMENTO_VERSION_INVALIDA' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF NEW.version <> ultimo.version + 1 OR NEW.reemplaza_id <> ultimo.id THEN
    RAISE EXCEPTION 'DOCUMENTO_VERSION_INVALIDA' USING ERRCODE = 'check_violation';
  END IF;

  NEW.generado_en := clock_timestamp();
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION firma_documento_comisario_validar_alta() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  documento record;
  fila_edicion record;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    IF TG_OP = 'DELETE' AND edicion_eliminacion_autorizada(OLD.edicion_id) THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'FIRMA_DOCUMENTO_INMODIFICABLE' USING ERRCODE = 'check_violation';
  END IF;

  SELECT d.noche_id, d.edicion_id INTO documento
    FROM documento_comisario d
   WHERE d.id = NEW.documento_id AND d.edicion_id = NEW.edicion_id
   FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'FIRMA_DOCUMENTO_INVALIDO' USING ERRCODE = 'check_violation';
  END IF;

  -- Orden canónico de bloqueos: noche FOR SHARE -> edición FOR SHARE.
  PERFORM 1
    FROM noche n
   WHERE n.id = documento.noche_id AND n.edicion_id = documento.edicion_id
   FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'FIRMA_DOCUMENTO_INVALIDO' USING ERRCODE = 'check_violation';
  END IF;

  SELECT e.estado, e.retirada_en INTO fila_edicion
    FROM edicion e
   WHERE e.id = documento.edicion_id
   FOR SHARE;
  IF NOT FOUND OR fila_edicion.retirada_en IS NOT NULL OR fila_edicion.estado = 'CLOSED' THEN
    RAISE EXCEPTION 'FIRMA_EDICION_NO_OPERATIVA' USING ERRCODE = 'check_violation';
  END IF;

  PERFORM 1
    FROM designacion_comisario d
   WHERE d.noche_id = documento.noche_id AND d.edicion_id = documento.edicion_id
     AND d.usuario_id = NEW.registrada_por AND d.revocada_en IS NULL
   FOR SHARE OF d;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'FIRMA_REQUIERE_COMISARIO' USING ERRCODE = 'check_violation';
  END IF;

  NEW.registrada_en := clock_timestamp();
  RETURN NEW;
END
$$;

-- ---------------------------------------------------------------------------
-- 2. Orden canónico de bloqueos (noche -> edición)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION orden_desfile_comparsa_exigir_editable() RETURNS trigger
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

  -- Orden canónico de bloqueos: noche FOR SHARE -> edición FOR SHARE.
  PERFORM id
     FROM noche
    WHERE edicion_id = v_edicion AND tipo = 'COMPETENCIA'
    ORDER BY id
    FOR SHARE;

  SELECT estado, retirada_en INTO edicion_rec
    FROM edicion
   WHERE id = v_edicion
   FOR SHARE;

  IF NOT FOUND THEN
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

CREATE OR REPLACE FUNCTION reporte_problema_jurado_validar_cambio() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_noche_edicion uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Orden canónico de bloqueos: noche FOR SHARE -> edición FOR SHARE.
    IF NEW.noche_id IS NOT NULL THEN
      SELECT n.edicion_id INTO v_noche_edicion
        FROM noche n
       WHERE n.id = NEW.noche_id
       FOR SHARE;
      IF NEW.edicion_id IS NULL THEN
        NEW.edicion_id := v_noche_edicion;
      END IF;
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

-- ---------------------------------------------------------------------------
-- 3. Empates encadenados para podios multi-puesto (3+ candidatos empatados)
-- ---------------------------------------------------------------------------

CREATE UNIQUE INDEX empate_resultado_posicion_unica_uidx
  ON empate_resultado (
    calculo_id,
    ambito,
    COALESCE(rubro_version_id, '00000000-0000-0000-0000-000000000000'::uuid),
    posicion_empatada
  );

CREATE OR REPLACE FUNCTION empate_resultado_validar_cambio() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  estado_calculo text;
  fila_calculo record;
  fila_edicion record;
  previo empate_resultado%ROWTYPE;
  puestos integer;
  restantes uuid[];
  distintos integer;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF edicion_eliminacion_autorizada(OLD.edicion_id) THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'RESULTADO_INMODIFICABLE' USING ERRCODE = 'check_violation';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.estado <> 'PENDIENTE' THEN
      RAISE EXCEPTION 'EMPATE_DEBE_CREARSE_PENDIENTE' USING ERRCODE = 'check_violation';
    END IF;

    SELECT estado, retirada_en INTO fila_edicion
      FROM edicion WHERE id = NEW.edicion_id FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'RESULTADO_INMODIFICABLE' USING ERRCODE = 'check_violation';
    END IF;

    SELECT estado, transaccion_creacion INTO fila_calculo
      FROM calculo_resultado
     WHERE id = NEW.calculo_id AND edicion_id = NEW.edicion_id
     FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'RESULTADO_INMODIFICABLE' USING ERRCODE = 'check_violation';
    END IF;

    IF fila_calculo.transaccion_creacion = pg_current_xact_id() THEN
      PERFORM resultado_calculo_exigir_contexto_insercion(NEW.calculo_id, NEW.edicion_id);
      RETURN NEW;
    END IF;

    -- Inserción encadenada válida al resolver un empate multi-puesto con 3+ candidatos.
    IF NEW.ambito <> 'RUBRO' OR NEW.rubro_version_id IS NULL OR NEW.posicion_empatada <= 1 THEN
      RAISE EXCEPTION 'RESULTADO_INMODIFICABLE' USING ERRCODE = 'check_violation';
    END IF;
    IF fila_edicion.retirada_en IS NOT NULL THEN
      RAISE EXCEPTION 'EDICION_RETIRADA' USING ERRCODE = 'check_violation';
    END IF;
    IF fila_edicion.estado IS DISTINCT FROM 'CLOSED' THEN
      RAISE EXCEPTION 'EDICION_NO_CERRADA' USING ERRCODE = 'check_violation';
    END IF;
    IF fila_calculo.estado IS DISTINCT FROM 'CALCULADO' THEN
      RAISE EXCEPTION 'RESULTADO_YA_PUBLICADO' USING ERRCODE = 'check_violation';
    END IF;

    SELECT puestos_premiados INTO puestos
      FROM rubro_version
     WHERE id = NEW.rubro_version_id AND edicion_id = NEW.edicion_id
     FOR SHARE;
    IF NOT FOUND OR NEW.posicion_empatada > COALESCE(puestos, 1) THEN
      RAISE EXCEPTION 'RESULTADO_INMODIFICABLE' USING ERRCODE = 'check_violation';
    END IF;

    SELECT * INTO previo
      FROM empate_resultado
     WHERE calculo_id = NEW.calculo_id
       AND edicion_id = NEW.edicion_id
       AND ambito = 'RUBRO'
       AND rubro_version_id = NEW.rubro_version_id
       AND posicion_empatada = NEW.posicion_empatada - 1
       AND estado = 'RESUELTO'
     FOR SHARE;
    IF NOT FOUND OR previo.puntaje_empatado IS DISTINCT FROM NEW.puntaje_empatado THEN
      RAISE EXCEPTION 'RESULTADO_INMODIFICABLE' USING ERRCODE = 'check_violation';
    END IF;

    PERFORM 1 FROM usuario_rol ur JOIN rol r ON r.id = ur.rol_id
     WHERE ur.usuario_id = previo.resuelto_por AND r.codigo = 'ESCRIBANO' FOR SHARE OF ur;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'RESULTADO_REQUIERE_ESCRIBANO' USING ERRCODE = 'check_violation';
    END IF;

    restantes := array_remove(previo.candidatos_ids, previo.ganador_sujeto_id);
    SELECT count(DISTINCT x) INTO distintos FROM unnest(NEW.candidatos_ids) AS x;
    IF cardinality(restantes) < 2
       OR cardinality(NEW.candidatos_ids) <> cardinality(restantes)
       OR distintos <> cardinality(NEW.candidatos_ids)
       OR NOT (NEW.candidatos_ids <@ restantes AND restantes <@ NEW.candidatos_ids) THEN
      RAISE EXCEPTION 'RESULTADO_INMODIFICABLE' USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
  END IF;

  IF OLD.estado <> 'PENDIENTE' OR NEW.estado <> 'RESUELTO' THEN
    RAISE EXCEPTION 'EMPATE_INMODIFICABLE' USING ERRCODE = 'check_violation';
  END IF;
  IF (to_jsonb(NEW) - 'estado' - 'ganador_comparsa_id' - 'ganador_sujeto_id'
      - 'motivo_resolucion' - 'referencia_acta' - 'resuelto_por' - 'resuelto_en')
     IS DISTINCT FROM
     (to_jsonb(OLD) - 'estado' - 'ganador_comparsa_id' - 'ganador_sujeto_id'
      - 'motivo_resolucion' - 'referencia_acta' - 'resuelto_por' - 'resuelto_en') THEN
    RAISE EXCEPTION 'EMPATE_INMODIFICABLE' USING ERRCODE = 'check_violation';
  END IF;

  SELECT estado, retirada_en INTO fila_edicion FROM edicion WHERE id = NEW.edicion_id FOR SHARE;
  IF fila_edicion.retirada_en IS NOT NULL THEN
    RAISE EXCEPTION 'EDICION_RETIRADA' USING ERRCODE = 'check_violation';
  END IF;
  IF fila_edicion.estado IS DISTINCT FROM 'CLOSED' THEN
    RAISE EXCEPTION 'EDICION_NO_CERRADA' USING ERRCODE = 'check_violation';
  END IF;

  SELECT estado INTO estado_calculo FROM calculo_resultado WHERE id = OLD.calculo_id FOR SHARE;
  IF estado_calculo IS DISTINCT FROM 'CALCULADO' THEN
    RAISE EXCEPTION 'RESULTADO_YA_PUBLICADO' USING ERRCODE = 'check_violation';
  END IF;

  PERFORM 1 FROM usuario_rol ur JOIN rol r ON r.id = ur.rol_id
   WHERE ur.usuario_id = NEW.resuelto_por AND r.codigo = 'ESCRIBANO' FOR SHARE OF ur;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESULTADO_REQUIERE_ESCRIBANO' USING ERRCODE = 'check_violation';
  END IF;

  NEW.resuelto_en := clock_timestamp();
  RETURN NEW;
END
$$;

-- ---------------------------------------------------------------------------
-- 4. DELETE explícitos de tablas de Comisario en eliminar_edicion_completa
-- ---------------------------------------------------------------------------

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
