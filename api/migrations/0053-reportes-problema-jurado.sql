-- Reportes simples de problemas enviados por el Jurado desde su menú lateral.
-- No contienen puntajes ni modifican la votación.
CREATE TABLE reporte_problema_jurado (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  jurado_id   text NOT NULL REFERENCES usuario (id) ON DELETE RESTRICT,
  noche_id    uuid REFERENCES noche (id) ON DELETE SET NULL,
  descripcion text NOT NULL CHECK (length(btrim(descripcion)) > 0 AND length(descripcion) <= 2000),
  creado_en   timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX reporte_problema_jurado_jurado_idx ON reporte_problema_jurado (jurado_id, creado_en DESC);
