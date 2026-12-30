import assert from "node:assert/strict";
import test from "node:test";
import {
  asegurarOrdenPresentacionPorDefecto,
  listarOrdenPasadaEfectivo,
} from "../../../src/modules/padron/orden-pasada.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";

const admin = "u-admin-orden";
const edicion = "10000000-0000-4000-8000-000000000101";
const nocheDraft = "20000000-0000-4000-8000-000000000101";
const nocheAbierta = "20000000-0000-4000-8000-000000000102";
const comparsaTarde = "30000000-0000-4000-8000-000000000101";
const comparsaTemprana = "30000000-0000-4000-8000-000000000102";
const comparsaMedia = "30000000-0000-4000-8000-000000000103";

async function preparar(pool) {
  await pool.query(
    `INSERT INTO usuario (id, nombre, correo, correo_verificado)
     VALUES ($1, 'Admin', 'orden@example.test', true)`,
    [admin],
  );
  await pool.query(
    `INSERT INTO edicion (id, nombre, anio, estado, creada_por)
     VALUES ($1, 'Carnaval 2027', 2027, 'CONFIGURING', $2)`,
    [edicion, admin],
  );
  await pool.query(
    `INSERT INTO noche (id, edicion_id, orden, nombre, tipo, estado)
     VALUES ($1, $3, 1, 'Primera', 'COMPETENCIA', 'DRAFT'),
            ($2, $3, 2, 'Segunda', 'COMPETENCIA', 'DRAFT')`,
    [nocheDraft, nocheAbierta, edicion],
  );
  await pool.query(
    `INSERT INTO comparsa (id, edicion_id, nombre, categoria, creada_en)
     VALUES ($1, $4, 'Tarde', 'PRIMERA', '2027-01-02T10:00:00Z'),
            ($2, $4, 'Temprana', 'PRIMERA', '2027-01-01T10:00:00Z'),
            ($3, $4, 'Media', 'AGRUPACION', '2027-01-02T09:00:00Z')`,
    [comparsaTarde, comparsaTemprana, comparsaMedia, edicion],
  );
}

test("el orden por defecto se materializa por alta, conserva el orden explícito y es idempotente", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await pool.query(
      `INSERT INTO orden_presentacion (edicion_id, noche_id, comparsa_id, orden_presentacion)
       VALUES ($1, $2, $3, 1)`,
      [edicion, nocheDraft, comparsaTarde],
    );

    await asegurarOrdenPresentacionPorDefecto(pool, { edicionId: edicion, nocheId: nocheDraft });
    await asegurarOrdenPresentacionPorDefecto(pool, { edicionId: edicion, nocheId: nocheDraft });

    const { rows } = await pool.query(
      `SELECT comparsa_id, orden_presentacion
         FROM orden_presentacion
        WHERE noche_id = $1
        ORDER BY orden_presentacion`,
      [nocheDraft],
    );
    assert.deepEqual(rows, [
      { comparsa_id: comparsaTarde, orden_presentacion: 1 },
      { comparsa_id: comparsaTemprana, orden_presentacion: 2 },
      { comparsa_id: comparsaMedia, orden_presentacion: 3 },
    ]);

    const efectivo = await listarOrdenPasadaEfectivo(pool, { edicionId: edicion, nocheId: nocheDraft });
    assert.deepEqual(efectivo.map((item) => item.nombre), ["Tarde", "Temprana", "Media"]);
    assert.deepEqual(efectivo.map((item) => item.orden), [1, 2, 3]);
    assert.deepEqual(efectivo.map((item) => item.ordenPorDefecto), [false, false, false]);
  });
});

test("la vista efectiva calcula el orden por defecto sin modificar una noche fuera de DRAFT", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await pool.query(
      "UPDATE noche SET estado = 'OPEN', abierta_en = CURRENT_TIMESTAMP WHERE id = $1",
      [nocheAbierta],
    );

    await asegurarOrdenPresentacionPorDefecto(pool, { edicionId: edicion, nocheId: nocheAbierta });
    const { rows } = await pool.query(
      "SELECT 1 FROM orden_presentacion WHERE noche_id = $1",
      [nocheAbierta],
    );
    assert.equal(rows.length, 0);

    const efectivo = await listarOrdenPasadaEfectivo(pool, { edicionId: edicion, nocheId: nocheAbierta });
    assert.deepEqual(efectivo.map((item) => item.nombre), ["Temprana", "Media", "Tarde"]);
    assert.deepEqual(efectivo.map((item) => item.orden), [1, 2, 3]);
    assert.ok(efectivo.every((item) => item.ordenPorDefecto));
  });
});
