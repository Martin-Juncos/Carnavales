-- NULL selects every competition night. Existing editions keep their limit.
ALTER TABLE edicion
  ALTER COLUMN noches_puntuables DROP NOT NULL,
  ALTER COLUMN noches_puntuables DROP DEFAULT;

CREATE OR REPLACE FUNCTION motivo_bloqueo_cierre_total(edicion_objetivo uuid)
RETURNS text LANGUAGE sql STABLE AS $$
  WITH noches_ordenadas AS (
    SELECT n.estado, n.cuenta_para_puntaje, e.anio, e.noches_puntuables,
           ROW_NUMBER() OVER (ORDER BY n.orden, n.id) AS posicion
      FROM noche n
      JOIN edicion e ON e.id = n.edicion_id
     WHERE n.edicion_id = edicion_objetivo AND n.tipo = 'COMPETENCIA'
  ), puntuables AS (
    SELECT estado FROM noches_ordenadas
     WHERE (anio >= 2027 AND (noches_puntuables IS NULL OR posicion <= noches_puntuables))
        OR (anio < 2027 AND cuenta_para_puntaje)
  )
  SELECT CASE
    WHEN e.id IS NULL THEN 'edicion_inexistente'
    WHEN e.retirada_en IS NOT NULL THEN 'edicion_retirada'
    WHEN e.estado = 'CLOSED' THEN 'edicion_cerrada'
    WHEN e.estado <> 'OPEN' THEN 'edicion_no_abierta'
    WHEN NOT EXISTS (SELECT 1 FROM puntuables WHERE estado <> 'SUSPENDED')
      THEN 'sin_noches_puntuables'
    WHEN EXISTS (SELECT 1 FROM noches_ordenadas WHERE estado = 'OPEN')
      THEN 'noches_en_votacion'
    WHEN EXISTS (SELECT 1 FROM puntuables WHERE estado NOT IN ('CLOSED', 'SUSPENDED'))
      THEN 'noches_puntuables_pendientes'
    WHEN NOT EXISTS (SELECT 1 FROM puntuables WHERE estado = 'CLOSED')
      THEN 'sin_noches_puntuables'
    ELSE NULL
  END
  FROM (SELECT edicion_objetivo AS id) objetivo
  LEFT JOIN edicion e ON e.id = objetivo.id;
$$;
