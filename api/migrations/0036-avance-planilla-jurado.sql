-- Migración 0036: avance parcial en vivo de planillas del Jurado (sin puntajes, D15).
-- Tabla operativa separada de las tablas inmutables de recepción y votos.

CREATE TABLE avance_planilla_jurado (
  asignacion_id uuid PRIMARY KEY REFERENCES asignacion_jurado (id) ON DELETE CASCADE,
  version_id uuid NOT NULL REFERENCES version_reglamento (id) ON DELETE CASCADE,
  fila_ids_resueltas uuid[] NOT NULL DEFAULT '{}'::uuid[],
  actualizado_en timestamptz NOT NULL DEFAULT clock_timestamp()
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'carnavales_propietario_eliminacion') THEN
    GRANT SELECT, DELETE ON avance_planilla_jurado TO carnavales_propietario_eliminacion;
  END IF;
END
$$;
