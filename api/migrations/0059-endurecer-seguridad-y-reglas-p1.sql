-- Migración 0059: endurecimiento de seguridad, reglas futuras y defensa en profundidad (Ola P1).
-- 1. Generaliza anio = 2027 -> anio >= 2027 en triggers de modalidades, escrutinio y custodia PDF.
-- 2. Incluye 'documento_comisario_descargado' en validar_entrega_acta.
-- 3. Endurece proteger_marca_desfile y proteger_control_desfile con validación de estado de noche
--    y designación activa de Comisario (y contenido no vacío en AMPLIACION).
-- 4. Agrega índices parciales en limite_envio_otp para purga eficiente de ventanas vencidas.

-- ---------------------------------------------------------------------------
-- 1. Generalización anio >= 2027 en triggers de 0045 y 0047
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION validar_modalidades_publicacion_2027() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM edicion WHERE id = NEW.edicion_id AND anio >= 2027)
     AND EXISTS (SELECT 1 FROM rubro_version
                  WHERE version_id = NEW.id AND padre_id IS NULL AND modalidad_calculo IS NULL) THEN
    RAISE EXCEPTION 'Hay rubros sin modalidad de cálculo'
      USING ERRCODE = '23514', CONSTRAINT = 'publicacion_modalidades_completas';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION validar_apertura_escrutinio() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM edicion
    WHERE id = NEW.edicion_id AND anio >= 2027 AND estado = 'CLOSED' AND retirada_en IS NULL
      AND NEW.entidad_tipo = 'edicion' AND NEW.entidad_id = id::text FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ESCRUTINIO_NO_HABILITADO' USING ERRCODE = '23514';
  END IF;
  PERFORM 1 FROM usuario_rol ur JOIN rol r ON r.id = ur.rol_id
    WHERE ur.usuario_id = NEW.actor_id AND r.codigo = 'ESCRIBANO' FOR SHARE OF ur;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ESCRUTINIO_REQUIERE_ESCRIBANO' USING ERRCODE = '23514';
  END IF;
  NEW.ocurrida_en := clock_timestamp();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION exigir_escrutinio_2027() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT FROM edicion WHERE id = NEW.edicion_id AND anio >= 2027 AND estado = 'CLOSED')
     AND NOT EXISTS (SELECT FROM auditoria WHERE edicion_id = NEW.edicion_id AND operacion = 'escrutinio_abierto') THEN
    RAISE EXCEPTION 'ESCRUTINIO_NO_ABIERTO' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION exigir_cierre_acta_jornada_2027() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT FROM edicion WHERE id = NEW.edicion_id AND anio >= 2027)
     AND NOT EXISTS (SELECT FROM noche WHERE id = NEW.noche_id AND edicion_id = NEW.edicion_id AND estado = 'CLOSED') THEN
    RAISE EXCEPTION 'ACTA_JORNADA_NOCHE_INVALIDA' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. Incluir descargas de documentos del Comisario en validar_entrega_acta
-- ---------------------------------------------------------------------------

DROP TRIGGER validar_entrega_acta ON auditoria;
CREATE TRIGGER validar_entrega_acta BEFORE INSERT ON auditoria
  FOR EACH ROW WHEN (NEW.operacion IN (
    'acta_jornada_descargada',
    'acta_jornada_descargada_lote',
    'acta_resultado_descargada_pdf',
    'acta_resultado_descargada_csv',
    'documento_comisario_descargado'
  ))
  EXECUTE FUNCTION validar_entrega_acta();

-- ---------------------------------------------------------------------------
-- 3. Defensa en profundidad en marca_desfile (0049) y control_desfile (0050)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION proteger_marca_desfile() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_noche_id uuid;
  v_estado_noche text;
  historial text[];
  ultima timestamptz;
  en_bateria boolean;
  interrumpida boolean;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    IF TG_OP = 'DELETE' AND edicion_eliminacion_autorizada(OLD.edicion_id) THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'Marca inmutable' USING ERRCODE = '23503';
  END IF;

  SELECT p.noche_id, p.programado_en INTO v_noche_id, NEW.programado_en
    FROM orden_presentacion p
   WHERE p.id = NEW.pasada_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pasada inexistente' USING ERRCODE = '23514';
  END IF;

  SELECT n.estado INTO v_estado_noche
    FROM noche n
   WHERE n.id = v_noche_id AND n.edicion_id = NEW.edicion_id
   FOR SHARE;
  IF NOT FOUND OR v_estado_noche IN ('CLOSED', 'SUSPENDED') THEN
    RAISE EXCEPTION 'NOCHE_NO_OPERATIVA' USING ERRCODE = '23514';
  END IF;

  PERFORM 1
    FROM designacion_comisario d
   WHERE d.noche_id = v_noche_id
     AND d.edicion_id = NEW.edicion_id
     AND d.usuario_id = NEW.actor_id
     AND d.revocada_en IS NULL
   FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'MARCA_REQUIERE_COMISARIO' USING ERRCODE = '23514';
  END IF;

  SELECT coalesce(array_agg(tipo), ARRAY[]::text[]), max(observada_en)
    INTO historial, ultima FROM marca_desfile WHERE pasada_id = NEW.pasada_id;
  en_bateria := 'INICIO_BATERIA' = ANY(historial) AND NOT 'FIN_BATERIA' = ANY(historial);
  interrumpida := cardinality(array_positions(historial, 'INTERRUPCION')) >
                   cardinality(array_positions(historial, 'REANUDACION'));
  IF NEW.version <> cardinality(historial) + 1 OR NEW.observada_en < ultima
     OR 'SALIDA' = ANY(historial)
     OR (NEW.tipo = 'PRESENCIA' AND cardinality(historial) > 0)
     OR (NEW.tipo NOT IN ('PRESENCIA','INGRESO') AND NOT 'INGRESO' = ANY(historial))
     OR (NEW.tipo = 'FIN_BATERIA' AND NOT en_bateria)
     OR (NEW.tipo = 'INTERRUPCION' AND interrumpida)
     OR (NEW.tipo = 'REANUDACION' AND NOT interrumpida)
     OR (NEW.tipo = 'SALIDA' AND (en_bateria OR interrumpida)) THEN
    RAISE EXCEPTION 'Secuencia de marcas incompatible' USING ERRCODE = '23514', CONSTRAINT = 'marca_secuencia';
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION proteger_control_desfile() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_estado_noche text;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    IF TG_OP = 'DELETE' AND edicion_eliminacion_autorizada(OLD.edicion_id) THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'Control inmutable' USING ERRCODE = '23503';
  END IF;

  SELECT n.estado INTO v_estado_noche
    FROM noche n
   WHERE n.id = NEW.noche_id AND n.edicion_id = NEW.edicion_id
   FOR SHARE;
  IF NOT FOUND OR v_estado_noche IN ('CLOSED', 'SUSPENDED') THEN
    RAISE EXCEPTION 'NOCHE_NO_OPERATIVA' USING ERRCODE = '23514';
  END IF;

  PERFORM 1
    FROM designacion_comisario d
   WHERE d.noche_id = NEW.noche_id
     AND d.edicion_id = NEW.edicion_id
     AND d.usuario_id = NEW.actor_id
     AND d.revocada_en IS NULL
   FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CONTROL_REQUIERE_COMISARIO' USING ERRCODE = '23514';
  END IF;

  IF NEW.tipo = 'AMPLIACION' THEN
    IF coalesce(btrim(NEW.datos->>'participantes'), '') = ''
       AND coalesce(btrim(NEW.datos->>'evidencia'), '') = ''
       AND coalesce(btrim(NEW.datos->>'servicio'), '') = ''
       AND coalesce(btrim(NEW.datos->>'coc'), '') = ''
       AND coalesce(btrim(NEW.datos->>'descargo'), '') = ''
       AND coalesce(btrim(NEW.datos->>'resolucion'), '') = '' THEN
      RAISE EXCEPTION 'AMPLIACION_VACIA' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM control_desfile i WHERE i.operacion_id = (NEW.datos->>'incidenteId')::uuid
        AND i.tipo = 'INCIDENTE' AND i.noche_id = NEW.noche_id
        AND i.pasada_id IS NOT DISTINCT FROM NEW.pasada_id
    ) THEN
      RAISE EXCEPTION 'Incidente ajeno al control' USING ERRCODE = '23514', CONSTRAINT = 'control_incidente_origen';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

-- ---------------------------------------------------------------------------
-- 4. Índices parciales para purga eficiente de limite_envio_otp
-- ---------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS limite_envio_otp_ventana_idx
  ON limite_envio_otp (ventana_inicio)
  WHERE ventana_inicio IS NOT NULL;

CREATE INDEX IF NOT EXISTS limite_envio_otp_ultimo_envio_idx
  ON limite_envio_otp (ultimo_envio)
  WHERE ultimo_envio IS NOT NULL;
