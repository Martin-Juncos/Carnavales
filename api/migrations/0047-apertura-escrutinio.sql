-- El acto de apertura es el propio evento de auditoría inmutable. La purga
-- completa de una edición ya contempla su auditoría por edicion_id.
CREATE UNIQUE INDEX escrutinio_apertura_unica ON auditoria (edicion_id)
  WHERE operacion = 'escrutinio_abierto';

CREATE FUNCTION validar_apertura_escrutinio() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM edicion
    WHERE id = NEW.edicion_id AND anio = 2027 AND estado = 'CLOSED' AND retirada_en IS NULL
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

CREATE TRIGGER validar_apertura_escrutinio BEFORE INSERT ON auditoria
  FOR EACH ROW WHEN (NEW.operacion = 'escrutinio_abierto')
  EXECUTE FUNCTION validar_apertura_escrutinio();

CREATE FUNCTION exigir_escrutinio_2027() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT FROM edicion WHERE id = NEW.edicion_id AND anio = 2027 AND estado = 'CLOSED')
     AND NOT EXISTS (SELECT FROM auditoria WHERE edicion_id = NEW.edicion_id AND operacion = 'escrutinio_abierto') THEN
    RAISE EXCEPTION 'ESCRUTINIO_NO_ABIERTO' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER validar_escrutinio_calculo BEFORE INSERT OR UPDATE ON calculo_resultado
  FOR EACH ROW EXECUTE FUNCTION exigir_escrutinio_2027();
CREATE TRIGGER validar_escrutinio_empate BEFORE UPDATE ON empate_resultado
  FOR EACH ROW EXECUTE FUNCTION exigir_escrutinio_2027();
CREATE TRIGGER validar_escrutinio_acta BEFORE INSERT ON acta_resultado
  FOR EACH ROW EXECUTE FUNCTION exigir_escrutinio_2027();

CREATE FUNCTION exigir_cierre_acta_jornada_2027() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT FROM edicion WHERE id = NEW.edicion_id AND anio = 2027)
     AND NOT EXISTS (SELECT FROM noche WHERE id = NEW.noche_id AND edicion_id = NEW.edicion_id AND estado = 'CLOSED') THEN
    RAISE EXCEPTION 'ACTA_JORNADA_NOCHE_INVALIDA' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER validar_cierre_acta_jornada BEFORE INSERT ON acta_planilla_jornada
  FOR EACH ROW EXECUTE FUNCTION exigir_cierre_acta_jornada_2027();

-- No dejar una entrega huérfana si una eliminación completa se interpone
-- entre la lectura del archivo y el registro previo al envío.
CREATE FUNCTION validar_entrega_acta() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM edicion WHERE id = NEW.edicion_id FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'EDICION_INEXISTENTE' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER validar_entrega_acta BEFORE INSERT ON auditoria
  FOR EACH ROW WHEN (NEW.operacion IN ('acta_jornada_descargada', 'acta_jornada_descargada_lote',
                                       'acta_resultado_descargada_pdf', 'acta_resultado_descargada_csv'))
  EXECUTE FUNCTION validar_entrega_acta();
