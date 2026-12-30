import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { copyFile, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { migrate } from "../../src/cli/migrate.js";
import { withIsolatedSchema } from "../helpers/isolated-schema.js";

const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";
const directory = fileURLToPath(new URL("../../migrations/", import.meta.url));

// Comprueba la actualización de una base con datos, además de la instalación desde cero.
test("0034 a 0035 conserva los registros existentes y se aplica una sola vez", { skip }, async () => {
  const prefix = await mkdtemp(join(tmpdir(), "carnavales-pre-actas-"));
  try {
    const files = (await readdir(directory)).filter(name => /^\d{4}-.+\.sql$/.test(name) && name < "0035-");
    for (const name of files) await copyFile(join(directory, name), join(prefix, name));
    await withIsolatedSchema(databaseUrl, async pool => {
      const actor = "admin-upgrade-actas";
      const edition = randomUUID();
      await pool.query("INSERT INTO usuario (id, nombre, correo, correo_verificado) VALUES ($1, 'Admin', 'upgrade-actas@example.test', true)", [actor]);
      await pool.query("INSERT INTO usuario_rol (usuario_id, rol_id, es_inicial) SELECT $1, id, true FROM rol WHERE codigo = 'ADMINISTRADOR'", [actor]);
      await pool.query("INSERT INTO edicion (id, nombre, anio, estado, creada_por) VALUES ($1, 'Edición previa', 2027, 'CONFIGURING', $2)", [edition, actor]);
      await pool.query("INSERT INTO comparsa (id, edicion_id, categoria, nombre) VALUES ($1, $2, 'PRIMERA', 'Comparsa previa')", [randomUUID(), edition]);
      const snapshot = async () => {
        const result = {};
        for (const table of ["usuario", "usuario_rol", "edicion", "comparsa", "auditoria"]) {
          const { rows } = await pool.query(`SELECT to_jsonb(t) AS contenido FROM ${table} t ORDER BY to_jsonb(t)::text`);
          result[table] = rows;
        }
        return result;
      };
      const before = await snapshot();
      const { rows: previous } = await pool.query("SELECT nombre_archivo FROM migracion ORDER BY nombre_archivo");
      assert.equal(previous.length, 34);
      assert.equal((await pool.query("SELECT to_regclass('acta_resultado') AS tabla")).rows[0].tabla, null);
      await copyFile(join(directory, "0035-actas-oficiales.sql"), join(prefix, "0035-actas-oficiales.sql"));
      assert.deepEqual(await migrate(pool, prefix), ["0035-actas-oficiales.sql"]);
      assert.deepEqual(await snapshot(), before);
      const { rows: counts } = await pool.query("SELECT (SELECT count(*)::int FROM acta_resultado) AS actas, (SELECT count(*)::int FROM acta_representacion) AS archivos");
      assert.deepEqual(counts[0], { actas: 0, archivos: 0 });
      assert.deepEqual(await migrate(pool, prefix), []);
      assert.deepEqual(await snapshot(), before);
      assert.equal((await pool.query("SELECT count(*)::int AS total FROM migracion")).rows[0].total, 35);
    }, { migrationsDirectory: prefix });
  } finally {
    await rm(prefix, { recursive: true, force: true });
  }
});
