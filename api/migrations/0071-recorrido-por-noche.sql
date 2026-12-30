-- Los identificadores del editor se pueden repetir entre noches, nunca dentro
-- de una misma instantánea. La eliminación completa ya elimina la cabecera.
CREATE TABLE instantanea_bloque_desfile_comparsa (
  noche_id uuid REFERENCES instantanea_planillas_esperadas (noche_id) ON DELETE CASCADE,
  LIKE bloque_desfile_comparsa,
  PRIMARY KEY (noche_id, id)
);
CREATE TABLE instantanea_pasada_desfile_comparsa (
  noche_id uuid REFERENCES instantanea_planillas_esperadas (noche_id) ON DELETE CASCADE,
  LIKE pasada_desfile_comparsa,
  PRIMARY KEY (noche_id, id)
);
CREATE TABLE instantanea_pasada_desfile_criterio (
  noche_id uuid REFERENCES instantanea_planillas_esperadas (noche_id) ON DELETE CASCADE,
  LIKE pasada_desfile_criterio,
  PRIMARY KEY (noche_id, id)
);
CREATE UNIQUE INDEX instantanea_criterio_obligacion_uk
  ON instantanea_pasada_desfile_criterio (noche_id, sujeto_id, rubro_version_id)
  WHERE es_obligacion;

-- La apertura y guardarOrdenDesfileComparsa ya se excluyen por bloqueo de noche.
CREATE FUNCTION congelar_recorrido_noche() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO instantanea_bloque_desfile_comparsa
    SELECT NEW.noche_id, b.* FROM bloque_desfile_comparsa b WHERE b.version_id = NEW.version_id;
  INSERT INTO instantanea_pasada_desfile_comparsa
    SELECT NEW.noche_id, p.* FROM pasada_desfile_comparsa p WHERE p.version_id = NEW.version_id;
  INSERT INTO instantanea_pasada_desfile_criterio
    SELECT NEW.noche_id, c.* FROM pasada_desfile_criterio c WHERE c.version_id = NEW.version_id;
  RETURN NEW;
END
$$;
CREATE TRIGGER congelar_recorrido_noche_trg
  AFTER INSERT ON instantanea_planillas_esperadas
  FOR EACH ROW EXECUTE FUNCTION congelar_recorrido_noche();

DO $$
DECLARE
  origen text;
  destino text;
BEGIN
  FOREACH origen IN ARRAY ARRAY['bloque_desfile_comparsa', 'pasada_desfile_comparsa', 'pasada_desfile_criterio']
  LOOP
    destino := 'instantanea_' || origen;
    -- Para aperturas previas solo se conoce la estructura aún disponible.
    EXECUTE format('INSERT INTO %I SELECT i.noche_id, d.* FROM instantanea_planillas_esperadas i
                    JOIN %I d ON d.version_id = i.version_id', destino, origen);
    EXECUTE format('CREATE TRIGGER solo_apertura BEFORE INSERT ON %I
                    FOR EACH ROW WHEN (pg_trigger_depth() = 0)
                    EXECUTE FUNCTION instantanea_planillas_esperadas_solo_registro()', destino);
    EXECUTE format('CREATE TRIGGER solo_registro BEFORE UPDATE OR DELETE ON %I
                    FOR EACH ROW EXECUTE FUNCTION instantanea_planillas_esperadas_solo_registro()', destino);
    EXECUTE format('CREATE TRIGGER impedir_truncate BEFORE TRUNCATE ON %I
                    FOR EACH STATEMENT EXECUTE FUNCTION registro_inmutable_0014_impedir_truncate()', destino);
    EXECUTE format('GRANT SELECT, INSERT ON %I TO carnavales_servicio_apertura', destino);
    EXECUTE format('GRANT SELECT, DELETE ON %I TO carnavales_propietario_eliminacion', destino);
    -- Una instantánea vacía no debe incorporar las primeras pasadas de otra noche.
    EXECUTE format('CREATE VIEW %I AS
                    SELECT * FROM %I
                    UNION ALL
                    SELECT n.id, d.* FROM noche n JOIN %I d ON d.edicion_id = n.edicion_id
                    WHERE n.estado = ''DRAFT''', origen || '_noche', destino, origen);
  END LOOP;
END
$$;

ALTER TABLE incidencia_asistencia
  DROP CONSTRAINT incidencia_asistencia_pasada_id_fkey,
  ADD FOREIGN KEY (noche_id, pasada_id)
    REFERENCES instantanea_pasada_desfile_comparsa (noche_id, id) ON DELETE RESTRICT;
