-- Persist the event-level scoring-night count for 2027+ result calculations.
ALTER TABLE edicion
  ADD COLUMN noches_puntuables integer NOT NULL DEFAULT 3,
  ADD CONSTRAINT edicion_noches_puntuables_valido
    CHECK (noches_puntuables BETWEEN 1 AND 3);

CREATE OR REPLACE FUNCTION motivo_bloqueo_cierre_total(edicion_objetivo uuid)
RETURNS text LANGUAGE sql STABLE AS $$
  WITH noches_ordenadas AS (
    SELECT n.id, n.edicion_id, n.estado, n.cuenta_para_puntaje,
           e.anio, e.noches_puntuables,
           ROW_NUMBER() OVER (PARTITION BY n.edicion_id ORDER BY n.orden, n.id) AS posicion
      FROM noche n
      JOIN edicion e ON e.id = n.edicion_id
     WHERE n.tipo = 'COMPETENCIA'
  )
  SELECT CASE
    WHEN e.id IS NULL THEN 'edicion_inexistente'
    WHEN e.retirada_en IS NOT NULL THEN 'edicion_retirada'
    WHEN e.estado = 'CLOSED' THEN 'edicion_cerrada'
    WHEN e.estado <> 'OPEN' THEN 'edicion_no_abierta'
    WHEN NOT EXISTS (
      SELECT 1 FROM noches_ordenadas n
       WHERE n.edicion_id = e.id
         AND ((e.anio >= 2027 AND n.posicion <= e.noches_puntuables AND n.estado <> 'SUSPENDED')
           OR (e.anio < 2027 AND n.cuenta_para_puntaje AND n.estado <> 'SUSPENDED'))
    ) THEN 'sin_noches_puntuables'
    WHEN EXISTS (
      SELECT 1 FROM noche n
       WHERE n.edicion_id = e.id
         AND n.tipo = 'COMPETENCIA'
         AND n.estado = 'OPEN'
    ) THEN 'noches_en_votacion'
    WHEN EXISTS (
      SELECT 1 FROM noches_ordenadas n
       WHERE n.edicion_id = e.id
         AND ((e.anio >= 2027 AND n.posicion <= e.noches_puntuables)
           OR (e.anio < 2027 AND n.cuenta_para_puntaje))
         AND n.estado NOT IN ('CLOSED', 'SUSPENDED')
    ) THEN 'noches_puntuables_pendientes'
    WHEN NOT EXISTS (
      SELECT 1 FROM noches_ordenadas n
       WHERE n.edicion_id = e.id
         AND ((e.anio >= 2027 AND n.posicion <= e.noches_puntuables)
           OR (e.anio < 2027 AND n.cuenta_para_puntaje))
         AND n.estado = 'CLOSED'
    ) THEN 'sin_noches_puntuables'
    ELSE NULL
  END
  FROM (SELECT edicion_objetivo AS id) objetivo
  LEFT JOIN edicion e ON e.id = objetivo.id;
$$;
