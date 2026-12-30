// Orden de pasada efectivo y orden por defecto compartido entre administración,
// jurado, comisario y actas. Cuando una noche no tiene orden explícito, el orden
// por defecto es el de creación/alta de las comparsas activas de la edición.

// Completa el orden de una noche en DRAFT con las comparsas activas que aún no
// tengan fila, conservando las posiciones ya definidas. Si la noche no está en
// DRAFT no modifica nada (el orden pudo quedar congelado).
export async function asegurarOrdenPresentacionPorDefecto(client, { edicionId, nocheId }) {
  const { rows: [noche] } = await client.query(
    "SELECT estado FROM noche WHERE id = $1 AND edicion_id = $2",
    [nocheId, edicionId],
  );
  if (!noche || noche.estado !== "DRAFT") return;

  const { rows: [maximo] } = await client.query(
    `SELECT COALESCE(MAX(orden_presentacion), 0)::int AS maximo
       FROM orden_presentacion WHERE noche_id = $1 AND edicion_id = $2`,
    [nocheId, edicionId],
  );
  const { rows: faltantes } = await client.query(
    `SELECT c.id
       FROM comparsa c
      WHERE c.edicion_id = $1 AND c.activa
        AND NOT EXISTS (
          SELECT 1 FROM orden_presentacion op
           WHERE op.edicion_id = c.edicion_id AND op.noche_id = $2 AND op.comparsa_id = c.id
        )
      ORDER BY c.creada_en, c.nombre, c.id`,
    [edicionId, nocheId],
  );
  let posicion = maximo.maximo;
  for (const comparsa of faltantes) {
    posicion += 1;
    await client.query(
      `INSERT INTO orden_presentacion (edicion_id, noche_id, comparsa_id, orden_presentacion, estado)
       VALUES ($1, $2, $3, $4, 'SCHEDULED')
       ON CONFLICT (noche_id, comparsa_id) DO NOTHING`,
      [edicionId, nocheId, comparsa.id, posicion],
    );
  }
}

// Lista las comparsas activas de la noche en el orden efectivo: primero las que
// tienen orden persistido y luego las faltantes en orden de alta (por defecto).
export async function listarOrdenPasadaEfectivo(client, { edicionId, nocheId }) {
  const { rows } = await client.query(
    `SELECT c.id, c.nombre, c.categoria, op.orden_presentacion AS orden
       FROM comparsa c
       LEFT JOIN orden_presentacion op
         ON op.edicion_id = c.edicion_id AND op.noche_id = $2
        AND op.comparsa_id = c.id AND op.estado = 'SCHEDULED'
      WHERE c.edicion_id = $1 AND c.activa
      ORDER BY COALESCE(op.orden_presentacion, 2147483647), c.creada_en, c.nombre, c.id`,
    [edicionId, nocheId],
  );
  let ultimo = 0;
  const items = rows.map((fila, indice) => {
    const orden = fila.orden ?? Math.max(ultimo, indice) + 1;
    ultimo = Math.max(ultimo, orden);
    return {
      comparsaId: fila.id,
      nombre: fila.nombre,
      categoria: fila.categoria,
      orden,
      ordenPorDefecto: fila.orden === null,
    };
  });
  // Reenumerar 1..n si hay huecos en el orden persistido para presentar una lista clara.
  return items.map((item, indice) => ({ ...item, orden: indice + 1 }));
}
