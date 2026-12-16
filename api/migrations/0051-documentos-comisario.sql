-- Planillas de control e informes nocturnos del Comisario de Corsos.
-- Son muestras versionadas para validar el modelo con COC y Escribano antes de
-- considerarlas documentos oficiales. Cada versión conserva sus bytes y SHA-256.
-- No contienen calificaciones del jurado.

CREATE TABLE documento_comisario (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  edicion_id            uuid NOT NULL,
  noche_id              uuid NOT NULL,
  pasada_id             uuid,
  tipo                  text NOT NULL CHECK (tipo IN ('PLANILLA_PASADA', 'INFORME_NOCHE')),
  version               integer NOT NULL CHECK (version > 0),
  operacion_id          uuid NOT NULL UNIQUE,
  generado_por          text NOT NULL REFERENCES usuario (id) ON DELETE RESTRICT,
  generado_en           timestamptz NOT NULL DEFAULT clock_timestamp(),
  reemplaza_id          uuid REFERENCES documento_comisario (id) ON DELETE CASCADE,
  motivo_rectificacion  text,
  contenido             jsonb NOT NULL CHECK (jsonb_typeof(contenido) = 'object'),
  hash_contenido        text NOT NULL CHECK (hash_contenido ~ '^[0-9a-f]{64}$'),
  contenido_pdf         bytea NOT NULL,
  hash_sha256           text NOT NULL CHECK (hash_sha256 ~ '^[0-9a-f]{64}$'),
  tamanio_bytes         integer NOT NULL CHECK (tamanio_bytes > 0),
  content_type          text NOT NULL CHECK (content_type = 'application/pdf'),
  UNIQUE (id, edicion_id),
  FOREIGN KEY (noche_id, edicion_id) REFERENCES noche (id, edicion_id) ON DELETE CASCADE,
  FOREIGN KEY (pasada_id, noche_id) REFERENCES orden_presentacion (id, noche_id) ON DELETE CASCADE,
  CHECK ((tipo = 'PLANILLA_PASADA') = (pasada_id IS NOT NULL)),
  CHECK ((version = 1) = (reemplaza_id IS NULL)),
  CHECK (version > 1 OR motivo_rectificacion IS NULL),
  CHECK (version = 1 OR (motivo_rectificacion IS NOT NULL AND length(btrim(motivo_rectificacion)) > 0)),
  CHECK (motivo_rectificacion IS NULL OR length(motivo_rectificacion) <= 2000),
  CHECK (octet_length(contenido_pdf) = tamanio_bytes)
);

CREATE UNIQUE INDEX documento_comisario_planilla_version
  ON documento_comisario (pasada_id, version) WHERE tipo = 'PLANILLA_PASADA';
CREATE UNIQUE INDEX documento_comisario_informe_version
  ON documento_comisario (noche_id, version) WHERE tipo = 'INFORME_NOCHE';
CREATE UNIQUE INDEX documento_comisario_reemplazo
  ON documento_comisario (reemplaza_id) WHERE reemplaza_id IS NOT NULL;
CREATE INDEX documento_comisario_noche_idx
  ON documento_comisario (noche_id, tipo, version DESC);

CREATE TABLE firma_documento_comisario (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  documento_id    uuid NOT NULL,
  edicion_id      uuid NOT NULL,
  firmante        text NOT NULL CHECK (firmante IN ('COMISARIO', 'REPRESENTANTE_LEGAL')),
  referencia      text NOT NULL CHECK (length(btrim(referencia)) > 0 AND length(referencia) <= 500),
  operacion_id    uuid NOT NULL UNIQUE,
  registrada_por  text NOT NULL REFERENCES usuario (id) ON DELETE RESTRICT,
  registrada_en   timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (documento_id, firmante),
  FOREIGN KEY (documento_id, edicion_id)
    REFERENCES documento_comisario (id, edicion_id) ON DELETE CASCADE
);

CREATE INDEX firma_documento_comisario_documento_idx
  ON firma_documento_comisario (documento_id);

-- La versión se encadena a la anterior y el alta exige designación activa.
CREATE FUNCTION documento_comisario_validar_alta() RETURNS trigger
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

  SELECT e.retirada_en INTO fila_edicion
    FROM edicion e
   WHERE e.id = NEW.edicion_id
   FOR SHARE;
  IF NOT FOUND OR fila_edicion.retirada_en IS NOT NULL THEN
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

CREATE TRIGGER documento_comisario_validar_alta_trg
  BEFORE INSERT OR UPDATE OR DELETE ON documento_comisario
  FOR EACH ROW EXECUTE FUNCTION documento_comisario_validar_alta();

-- La referencia del ejemplar firmado también es inmutable y requiere Comisario.
CREATE FUNCTION firma_documento_comisario_validar_alta() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  documento record;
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

CREATE TRIGGER firma_documento_comisario_validar_alta_trg
  BEFORE INSERT OR UPDATE OR DELETE ON firma_documento_comisario
  FOR EACH ROW EXECUTE FUNCTION firma_documento_comisario_validar_alta();

CREATE FUNCTION auditar_documento_comisario() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO auditoria (actor_id, operacion, entidad_tipo, entidad_id, edicion_id)
  VALUES (NEW.generado_por, 'documento_comisario_emitido', 'documento_comisario', NEW.id, NEW.edicion_id);
  RETURN NULL;
END
$$;

CREATE TRIGGER documento_comisario_auditar_trg
  AFTER INSERT ON documento_comisario
  FOR EACH ROW EXECUTE FUNCTION auditar_documento_comisario();

CREATE FUNCTION auditar_firma_documento_comisario() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO auditoria (actor_id, operacion, entidad_tipo, entidad_id, edicion_id)
  VALUES (NEW.registrada_por, 'firma_documento_comisario_registrada',
          'firma_documento_comisario', NEW.id, NEW.edicion_id);
  RETURN NULL;
END
$$;

CREATE TRIGGER firma_documento_comisario_auditar_trg
  AFTER INSERT ON firma_documento_comisario
  FOR EACH ROW EXECUTE FUNCTION auditar_firma_documento_comisario();

CREATE FUNCTION documento_comisario_impedir_truncate() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'DOCUMENTO_COMISARIO_INMODIFICABLE' USING ERRCODE = 'check_violation';
END
$$;

CREATE TRIGGER documento_comisario_truncate_trg
  BEFORE TRUNCATE ON documento_comisario
  FOR EACH STATEMENT EXECUTE FUNCTION documento_comisario_impedir_truncate();

CREATE TRIGGER firma_documento_comisario_truncate_trg
  BEFORE TRUNCATE ON firma_documento_comisario
  FOR EACH STATEMENT EXECUTE FUNCTION documento_comisario_impedir_truncate();

-- ---------------------------------------------------------------------------
-- Compatibilidad con la eliminación completa de una edición (0025/0041).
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
  RETURN false;
END
$$;

GRANT SELECT, DELETE ON documento_comisario TO carnavales_propietario_eliminacion;
GRANT SELECT, DELETE ON firma_documento_comisario TO carnavales_propietario_eliminacion;
ALTER FUNCTION auditoria_atribuible_a_edicion(uuid, text, text) OWNER TO carnavales_propietario_eliminacion;
REVOKE ALL ON FUNCTION auditoria_atribuible_a_edicion(uuid, text, text) FROM PUBLIC;
DO $$
DECLARE nombre_esquema text := current_schema();
BEGIN
  EXECUTE format('ALTER FUNCTION %I.auditoria_atribuible_a_edicion(uuid, text, text) SET search_path TO pg_catalog, %I',
    nombre_esquema, nombre_esquema);
END
$$;
