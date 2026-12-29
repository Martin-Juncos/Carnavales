-- Migración 0066: control de dimensiones de carros y carrozas con referencia al acta inicial (P5 Goya 2027 V2.3).
-- Extiende control_desfile para admitir tipo = 'DIMENSIONES' sin modificar migraciones anteriores ni triggers append-only.

CREATE FUNCTION dimensiones_coherentes(datos jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  elem jsonb;
  cantidad integer;
BEGIN
  IF jsonb_typeof(datos) IS DISTINCT FROM 'object' THEN
    RETURN false;
  END IF;

  IF jsonb_typeof(datos->'referenciaActaInicial') IS DISTINCT FROM 'string'
     OR coalesce(btrim(datos->>'referenciaActaInicial'), '') = ''
     OR length(datos->>'referenciaActaInicial') > 500 THEN
    RETURN false;
  END IF;

  IF datos ? 'cronometrosSincronizados'
     AND jsonb_typeof(datos->'cronometrosSincronizados') IS DISTINCT FROM 'boolean' THEN
    RETURN false;
  END IF;

  IF datos ? 'observaciones'
     AND (
       jsonb_typeof(datos->'observaciones') IS DISTINCT FROM 'string'
       OR coalesce(btrim(datos->>'observaciones'), '') = ''
       OR length(datos->>'observaciones') > 2000
     ) THEN
    RETURN false;
  END IF;

  IF jsonb_typeof(datos->'estructuras') IS DISTINCT FROM 'array' THEN
    RETURN false;
  END IF;

  cantidad := jsonb_array_length(datos->'estructuras');
  IF cantidad < 1 OR cantidad > 50 THEN
    RETURN false;
  END IF;

  FOR elem IN SELECT value FROM jsonb_array_elements(datos->'estructuras')
  LOOP
    IF jsonb_typeof(elem) IS DISTINCT FROM 'object' THEN
      RETURN false;
    END IF;
    IF coalesce(elem->>'tipo', '') NOT IN ('CARRO', 'CARROZA_REINA') THEN
      RETURN false;
    END IF;
    IF jsonb_typeof(elem->'nombre') IS DISTINCT FROM 'string'
       OR coalesce(btrim(elem->>'nombre'), '') = ''
       OR length(elem->>'nombre') > 200 THEN
      RETURN false;
    END IF;
    IF jsonb_typeof(elem->'anchoM') IS DISTINCT FROM 'number'
       OR (elem->>'anchoM')::numeric <= 0
       OR (elem->>'anchoM')::numeric > 50 THEN
      RETURN false;
    END IF;
    IF jsonb_typeof(elem->'largoM') IS DISTINCT FROM 'number'
       OR (elem->>'largoM')::numeric <= 0
       OR (elem->>'largoM')::numeric > 50 THEN
      RETURN false;
    END IF;
  END LOOP;

  RETURN true;
END
$$;

ALTER TABLE control_desfile DROP CONSTRAINT IF EXISTS control_desfile_tipo_check;
ALTER TABLE control_desfile
  ADD CONSTRAINT control_desfile_tipo_check
    CHECK (tipo IN ('CONTEO', 'INCIDENTE', 'AMPLIACION', 'DIMENSIONES')),
  ADD CONSTRAINT control_desfile_dimensiones_check
    CHECK (tipo <> 'DIMENSIONES' OR (pasada_id IS NOT NULL AND dimensiones_coherentes(datos)));
