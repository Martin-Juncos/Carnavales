-- Permite crear más de una edición en el mismo año (p. ej., ensayos o eventos del mismo calendario).
-- Se conserva `anio integer NOT NULL CHECK (anio > 0)` para preservar históricos y reglas 2027.
ALTER TABLE edicion DROP CONSTRAINT IF EXISTS edicion_anio_key;
