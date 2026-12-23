import { guardarOrdenDesfileComparsa, listarOrdenDesfileComparsa } from "../../src/modules/reglamento/orden-desfile.js";

export async function confirmarDesfile(pool, edicionId, versionId, actorId) {
  const { rows } = await pool.query("SELECT id FROM comparsa WHERE edicion_id = $1 AND activa", [edicionId]);
  for (const { id: comparsaId } of rows) {
    const contexto = { edicionId, versionId, comparsaId };
    const { items } = await listarOrdenDesfileComparsa(pool, contexto);
    if (items.length) await guardarOrdenDesfileComparsa(pool, {
      ...contexto, actorId, items: items.map(({ sujetoId, rubroId }) => ({ sujetoId, rubroId })),
    });
  }
}
