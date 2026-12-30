-- Migración 0070: cupos colectivos independientes (P19) e incidencias de asistencia contradictoria (P25).
-- Preserva intacto el comportamiento histórico de GOYA_2026_V1 y GOYA_2027_V1.

-- ---------------------------------------------------------------------------
-- 1. Cupo colectivo por comparsa independiente del personal (P19)
-- ---------------------------------------------------------------------------

ALTER TABLE rubro_version
  ADD COLUMN cupo_colectivo_por_comparsa integer
    CHECK (cupo_colectivo_por_comparsa IS NULL OR (cupo_colectivo_por_comparsa BETWEEN 1 AND 200));

ALTER TABLE rubro_version
  DROP CONSTRAINT rubro_version_check,
  ADD CONSTRAINT rubro_version_check
    CHECK (
      tipo_rubro IS DISTINCT FROM 'ALEATORIO'
      OR nominados_maximos IS NOT NULL
      OR nominados_maximos_por_comparsa IS NOT NULL
      OR cupo_colectivo_por_comparsa IS NOT NULL
    );

CREATE OR REPLACE FUNCTION fila_planilla_exigir_topes() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_version_id uuid;
  v_version_motor text;
  v_codigo_rubro text;
  v_tipo_rubro text;
  tope_edicion integer;
  tope_comparsa integer;
  tope_colectivo integer;
  v_tipo_sujeto text;
  comparsa_del_sujeto uuid;
  v_participante_id uuid;
  v_cantidad_integrantes integer;
  otros integer;
  otros_rubros integer;
BEGIN
  IF NEW.origen <> 'MANUAL' OR NEW.excluida THEN
    RETURN NEW;
  END IF;

  SELECT rv.version_id, e.version_motor
    INTO v_version_id, v_version_motor
    FROM rubro_version AS rv
    JOIN edicion AS e ON e.id = rv.edicion_id
   WHERE rv.id = NEW.rubro_version_id;

  IF v_version_motor = 'GOYA_2027_V2_3' THEN
    PERFORM 1 FROM version_reglamento WHERE id = v_version_id FOR UPDATE;
  END IF;

  SELECT rv.codigo, rv.tipo_rubro, rv.nominados_maximos, rv.nominados_maximos_por_comparsa, rv.cupo_colectivo_por_comparsa
    INTO v_codigo_rubro, v_tipo_rubro, tope_edicion, tope_comparsa, tope_colectivo
    FROM rubro_version AS rv
   WHERE rv.id = NEW.rubro_version_id
   FOR UPDATE;

  SELECT s.tipo_sujeto, s.comparsa_id, s.participante_id, s.cantidad_integrantes
    INTO v_tipo_sujeto, comparsa_del_sujeto, v_participante_id, v_cantidad_integrantes
    FROM sujeto_evaluable AS s
   WHERE s.id = NEW.sujeto_id;

  IF v_version_motor = 'GOYA_2027_V2_3' THEN
    IF v_tipo_sujeto = 'PAREJA' AND v_cantidad_integrantes IS DISTINCT FROM 2 THEN
      RAISE EXCEPTION 'CANTIDAD_INTEGRANTES_INVALIDA' USING ERRCODE = 'check_violation';
    END IF;

    IF v_tipo_sujeto = 'GRUPO' THEN
      IF v_codigo_rubro IN ('comision_de_frente', 'evolucion_de_grupos', 'mejor_grupo')
         AND (v_cantidad_integrantes IS NULL OR v_cantidad_integrantes < 5) THEN
        RAISE EXCEPTION 'CANTIDAD_INTEGRANTES_INVALIDA' USING ERRCODE = 'check_violation';
      END IF;
      IF v_cantidad_integrantes IS NULL OR v_cantidad_integrantes < 2 THEN
        RAISE EXCEPTION 'CANTIDAD_INTEGRANTES_INVALIDA' USING ERRCODE = 'check_violation';
      END IF;
    END IF;

    -- En V2.3 los rubros aleatorios personales mantienen máximo 4 por comparsa;
    -- los colectivos (PAREJA / GRUPO) usan cupo_colectivo_por_comparsa si está configurado.
    IF v_tipo_sujeto = 'PERSONA' AND v_tipo_rubro = 'ALEATORIO' THEN
      tope_comparsa := LEAST(COALESCE(tope_comparsa, 4), 4);
    ELSIF v_tipo_sujeto IN ('PAREJA', 'GRUPO') THEN
      tope_comparsa := COALESCE(tope_colectivo, tope_comparsa);
    END IF;

    -- V2.3 §V.3: máximo 3 candidaturas (rubros distintos) por persona en la versión.
    IF v_tipo_sujeto = 'PERSONA' AND v_participante_id IS NOT NULL THEN
      SELECT count(DISTINCT o.rubro_version_id) INTO otros_rubros
        FROM fila_planilla AS o
        JOIN rubro_version AS rv2 ON rv2.id = o.rubro_version_id
        JOIN sujeto_evaluable AS s2 ON s2.id = o.sujeto_id
       WHERE rv2.version_id = v_version_id
         AND s2.tipo_sujeto = 'PERSONA'
         AND s2.participante_id = v_participante_id
         AND NOT o.excluida
         AND o.rubro_version_id <> NEW.rubro_version_id
         AND o.id IS DISTINCT FROM NEW.id;
      IF otros_rubros + 1 > 3 THEN
        RAISE EXCEPTION 'NOMINACIONES_PERSONA_EXCEDIDAS' USING ERRCODE = 'check_violation';
      END IF;
    END IF;
  END IF;

  IF tope_edicion IS NOT NULL THEN
    SELECT count(DISTINCT o.sujeto_id) INTO otros
      FROM fila_planilla AS o
     WHERE o.rubro_version_id = NEW.rubro_version_id
       AND NOT o.excluida
       AND o.sujeto_id <> NEW.sujeto_id
       AND o.id IS DISTINCT FROM NEW.id;
    IF otros + 1 > tope_edicion THEN
      RAISE EXCEPTION 'NOMINADOS_EXCEDIDOS' USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF tope_comparsa IS NOT NULL THEN
    SELECT count(DISTINCT o.sujeto_id) INTO otros
      FROM fila_planilla AS o
      JOIN sujeto_evaluable AS s ON s.id = o.sujeto_id
     WHERE o.rubro_version_id = NEW.rubro_version_id
       AND NOT o.excluida
       AND o.sujeto_id <> NEW.sujeto_id
       AND o.id IS DISTINCT FROM NEW.id
       AND s.comparsa_id = comparsa_del_sujeto;
    IF otros + 1 > tope_comparsa THEN
      RAISE EXCEPTION 'NOMINADOS_COMPARSA_EXCEDIDOS' USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. Inconsistencias de asistencia entre jurados (P25)
-- Nunca guarda notas numéricas 1..5 (solo flags de no_presentado por especialidad).
-- ---------------------------------------------------------------------------

DO $$
DECLARE restriccion record;
BEGIN
  FOR restriccion IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'resolucion_coc'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) LIKE '%tipo%'
  LOOP
    EXECUTE format('ALTER TABLE resolucion_coc DROP CONSTRAINT %I', restriccion.conname);
  END LOOP;
END
$$;

ALTER TABLE resolucion_coc
  ADD CONSTRAINT resolucion_coc_tipo_check CHECK (
    tipo IN (
      'EMPATE',
      'EXCLUSION_COMPARSA',
      'IMPUGNACION',
      'ACLARACION_REGLAMENTO',
      'INCIDENCIA_ASISTENCIA',
      'OTRA'
    )
  );

CREATE TABLE incidencia_asistencia (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  edicion_id             uuid NOT NULL REFERENCES edicion (id) ON DELETE RESTRICT,
  noche_id               uuid NOT NULL,
  version_id             uuid NOT NULL,
  comparsa_id            uuid NOT NULL,
  sujeto_id              uuid NOT NULL,
  rubro_version_id       uuid NOT NULL,
  pasada_id              uuid REFERENCES pasada_desfile_comparsa (id) ON DELETE SET NULL,
  detalle_especialidades jsonb NOT NULL,
  estado                 text NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE', 'RESUELTA')),
  resolucion_coc_id      uuid REFERENCES resolucion_coc (id) ON DELETE RESTRICT,
  motivo_resolucion      text CHECK (motivo_resolucion IS NULL OR (length(btrim(motivo_resolucion)) > 0 AND length(motivo_resolucion) <= 2000)),
  referencia_acta        text CHECK (referencia_acta IS NULL OR (length(btrim(referencia_acta)) > 0 AND length(referencia_acta) <= 500)),
  efecto_autorizado      text CHECK (efecto_autorizado IS NULL OR (length(btrim(efecto_autorizado)) > 0 AND length(efecto_autorizado) <= 500)),
  detectada_en           timestamptz NOT NULL DEFAULT clock_timestamp(),
  actualizada_en         timestamptz NOT NULL DEFAULT clock_timestamp(),
  resuelta_por           text REFERENCES usuario (id) ON DELETE RESTRICT,
  resuelta_en            timestamptz,
  UNIQUE (noche_id, version_id, comparsa_id, sujeto_id, rubro_version_id),
  FOREIGN KEY (noche_id, edicion_id) REFERENCES noche (id, edicion_id) ON DELETE RESTRICT,
  FOREIGN KEY (version_id, edicion_id) REFERENCES version_reglamento (id, edicion_id) ON DELETE RESTRICT,
  FOREIGN KEY (comparsa_id, edicion_id) REFERENCES comparsa (id, edicion_id) ON DELETE RESTRICT,
  FOREIGN KEY (sujeto_id, edicion_id, comparsa_id) REFERENCES sujeto_evaluable (id, edicion_id, comparsa_id) ON DELETE RESTRICT,
  FOREIGN KEY (rubro_version_id, version_id, edicion_id) REFERENCES rubro_version (id, version_id, edicion_id) ON DELETE RESTRICT,
  CHECK (
    (estado = 'PENDIENTE' AND resolucion_coc_id IS NULL AND resuelta_por IS NULL AND resuelta_en IS NULL)
    OR (estado = 'RESUELTA' AND resolucion_coc_id IS NOT NULL AND motivo_resolucion IS NOT NULL AND referencia_acta IS NOT NULL AND resuelta_por IS NOT NULL AND resuelta_en IS NOT NULL)
  )
);

CREATE INDEX incidencia_asistencia_edicion_estado_idx
  ON incidencia_asistencia (edicion_id, estado, noche_id);

CREATE FUNCTION incidencia_asistencia_validar_cambio() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF edicion_eliminacion_autorizada(OLD.edicion_id) THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'INCIDENCIA_ASISTENCIA_INMODIFICABLE' USING ERRCODE = 'check_violation';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.estado = 'RESUELTA' THEN
      RAISE EXCEPTION 'INCIDENCIA_ASISTENCIA_YA_RESUELTA' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.estado = 'RESUELTA' THEN
      PERFORM 1 FROM usuario_rol ur JOIN rol r ON r.id = ur.rol_id
       WHERE ur.usuario_id = NEW.resuelta_por AND r.codigo = 'ESCRIBANO' FOR SHARE OF ur;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'INCIDENCIA_ASISTENCIA_REQUIERE_ESCRIBANO' USING ERRCODE = 'check_violation';
      END IF;
      NEW.resuelta_en := clock_timestamp();
    END IF;
    NEW.actualizada_en := clock_timestamp();
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER incidencia_asistencia_validar_cambio_trg
  BEFORE UPDATE OR DELETE ON incidencia_asistencia
  FOR EACH ROW EXECUTE FUNCTION incidencia_asistencia_validar_cambio();

CREATE FUNCTION incidencia_asistencia_impedir_truncate() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'INCIDENCIA_ASISTENCIA_INMODIFICABLE' USING ERRCODE = 'check_violation';
END
$$;

CREATE TRIGGER incidencia_asistencia_impedir_truncate_trg
  BEFORE TRUNCATE ON incidencia_asistencia
  FOR EACH STATEMENT EXECUTE FUNCTION incidencia_asistencia_impedir_truncate();

GRANT SELECT, DELETE ON incidencia_asistencia TO carnavales_propietario_eliminacion;

-- Actualiza auditoria_atribuible_a_edicion y eliminar_edicion_completa (base 0069).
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
  IF tipo = 'incidencia_asistencia' AND EXISTS (
    SELECT 1 FROM incidencia_asistencia WHERE id::text = identificador AND edicion_id = objetivo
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
  DELETE FROM incidencia_asistencia WHERE edicion_id = objetivo;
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
