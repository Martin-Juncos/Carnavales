import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { crearRutasAdminEdiciones } from "../../../src/modules/ediciones/admin-ediciones.routes.js";
import { eliminarEdicion } from "../../../src/modules/ediciones/ediciones.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

// Riesgos de la eliminación completa: una edición retirada y una apertura concurrente.
// Necesita TEST_DATABASE_URL, igual que las demás pruebas de base de datos.
const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";

const admin = "u-admin";

async function preparar(pool) {
  await pool.query(
    "INSERT INTO usuario (id, nombre, correo, correo_verificado) VALUES ($1, 'Admin', 'admin@example.test', true)",
    [admin],
  );
  await pool.query(
    `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
     SELECT $1, id, NULL, true FROM rol WHERE codigo = 'ADMINISTRADOR'`,
    [admin],
  );
}

function appEdiciones(pool) {
  const app = express();
  app.use("/api/admin/ediciones", crearRutasAdminEdiciones({
    pool,
    obtenerSesion: async () => ({ user: { id: admin } }),
  }));
  return app;
}

async function conServidor(app, run) {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await run(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function pedir(base, { metodo = "GET", cuerpo, ruta = "" } = {}) {
  const respuesta = await fetch(`${base}/api/admin/ediciones${ruta}`, {
    method: metodo,
    headers: cuerpo === undefined ? {} : { "content-type": "application/json" },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  return { status: respuesta.status, cuerpo: respuesta.status === 204 ? null : await respuesta.json() };
}

async function contar(pool, tabla) {
  const { rows: [{ total }] } = await pool.query(`SELECT count(*)::int AS total FROM ${tabla}`);
  return total;
}

// Espera hasta que una sentencia de eliminación quede bloqueada por un candado, con tope de tiempo.
async function esperarEliminacionBloqueada(pool, limiteMs = 10000) {
  const inicio = Date.now();
  while (Date.now() - inicio < limiteMs) {
    const { rows: [{ total }] } = await pool.query(`
      SELECT count(*)::int AS total FROM pg_stat_activity
       WHERE wait_event_type = 'Lock' AND query LIKE '%eliminar_edicion_completa%'`);
    if (total > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error("La eliminación no quedó bloqueada a tiempo.");
}

test("una edición retirada se elimina por completo y no deja su reglamento", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appEdiciones(pool), async (base) => {
      const { cuerpo: creada } = await pedir(base, {
        metodo: "POST", cuerpo: { nombre: "Retirada", anio: 2027 },
      });
      const retiro = await pedir(base, {
        metodo: "POST", ruta: `/${creada.id}/retiro`, cuerpo: { confirmar: true },
      });
      assert.equal(retiro.status, 200);

      assert.deepEqual(await pedir(base, {
        metodo: "DELETE", ruta: `/${creada.id}`, cuerpo: { confirmar: true },
      }), { status: 204, cuerpo: null });
      assert.equal(await contar(pool, "edicion"), 0);
      assert.equal(await contar(pool, "version_reglamento"), 0);
    });
  });
});

test("una apertura concurrente de noche hace fallar la eliminación sin dejar la edición a medio borrar", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    let edicionId;
    let nocheId;
    await conServidor(appEdiciones(pool), async (base) => {
      edicionId = (await pedir(base, {
        metodo: "POST", cuerpo: { nombre: "Concurrente", anio: 2027 },
      })).cuerpo.id;
      nocheId = (await pedir(base, {
        metodo: "POST", ruta: `/${edicionId}/noches`,
        cuerpo: { nombre: "Primera", orden: 1, tipo: "COMPETENCIA" },
      })).cuerpo.id;
    });
    await pool.query(
      "UPDATE edicion SET estado = 'OPEN', abierta_en = now(), abierta_por = $2 WHERE id = $1",
      [edicionId, admin],
    );

    // La apertura toma el candado de la noche y todavía no confirma.
    const apertura = await pool.connect();
    try {
      await apertura.query("BEGIN");
      await apertura.query("UPDATE noche SET estado = 'OPEN', abierta_en = now() WHERE id = $1", [nocheId]);

      const eliminacion = eliminarEdicion(pool, { edicionId, actorId: admin }).then(
        () => null,
        (error) => error,
      );
      await esperarEliminacionBloqueada(pool);
      await apertura.query("COMMIT");

      const error = await eliminacion;
      assert.equal(error?.codigo, "edicion_en_votacion");
    } finally {
      apertura.release();
    }

    assert.equal(await contar(pool, "edicion"), 1);
    assert.equal(await contar(pool, "noche"), 1);
    assert.equal(
      (await pool.query("SELECT estado FROM noche WHERE id = $1", [nocheId])).rows[0].estado,
      "OPEN",
    );
  });
});

test("una edición retirada bloquea cambios en categoria_rubro e integrante_grupo y se elimina por completo", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    let edicionId;
    await conServidor(appEdiciones(pool), async (base) => {
      edicionId = (await pedir(base, {
        metodo: "POST", cuerpo: { nombre: "Retirada categorías", anio: 2027 },
      })).cuerpo.id;
    });
    const { rows: [version] } = await pool.query(
      "SELECT id FROM version_reglamento WHERE edicion_id = $1",
      [edicionId],
    );
    const { rows: [categoria] } = await pool.query(
      `INSERT INTO categoria_rubro (edicion_id, version_id, nombre, orden)
       VALUES ($1, $2, 'General', 1) RETURNING id`,
      [edicionId, version.id],
    );
    const { rows: [comparsa] } = await pool.query(
      `INSERT INTO comparsa (edicion_id, nombre, categoria, activa)
       VALUES ($1, 'Poramba', 'PRIMERA', true) RETURNING id`,
      [edicionId],
    );
    const { rows: [participante] } = await pool.query(
      `INSERT INTO participante (edicion_id, nombre_completo)
       VALUES ($1, 'Participante Uno') RETURNING id`,
      [edicionId],
    );
    const { rows: [sujeto] } = await pool.query(
      `INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, participante_id, tipo_sujeto, nombre)
       VALUES ($1, $2, NULL, 'GRUPO', 'Grupo Uno') RETURNING id`,
      [edicionId, comparsa.id],
    );
    await pool.query(
      `INSERT INTO integrante_grupo (edicion_id, sujeto_id, participante_id)
       VALUES ($1, $2, $3)`,
      [edicionId, sujeto.id, participante.id],
    );

    await conServidor(appEdiciones(pool), async (base) => {
      assert.equal((await pedir(base, {
        metodo: "POST", ruta: `/${edicionId}/retiro`, cuerpo: { confirmar: true },
      })).status, 200);
    });

    await assert.rejects(
      pool.query(
        "INSERT INTO categoria_rubro (edicion_id, version_id, nombre, orden) VALUES ($1, $2, 'Extra', 2)",
        [edicionId, version.id],
      ),
      { code: "23514", message: "EDICION_RETIRADA" },
    );
    await assert.rejects(
      pool.query("DELETE FROM integrante_grupo WHERE edicion_id = $1 AND sujeto_id = $2", [edicionId, sujeto.id]),
      { code: "23514", message: "EDICION_RETIRADA" },
    );

    await conServidor(appEdiciones(pool), async (base) => {
      assert.equal((await pedir(base, {
        metodo: "DELETE", ruta: `/${edicionId}`, cuerpo: { confirmar: true },
      })).status, 204);
    });
    assert.equal(await contar(pool, "edicion"), 0);
    assert.equal(await contar(pool, "categoria_rubro"), 0);
    assert.equal(await contar(pool, "integrante_grupo"), 0);
  });
});

test("eliminar_edicion_completa también depura auditoría de rubros_reordenados y planilla_rechazada", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    let edicionId;
    await conServidor(appEdiciones(pool), async (base) => {
      edicionId = (await pedir(base, {
        metodo: "POST", cuerpo: { nombre: "Auditoría completa", anio: 2027 },
      })).cuerpo.id;
    });
    const { rows: [version] } = await pool.query(
      "SELECT id FROM version_reglamento WHERE edicion_id = $1",
      [edicionId],
    );
    const { rows: [noche] } = await pool.query(
      `INSERT INTO noche (edicion_id, orden, nombre, tipo, estado)
       VALUES ($1, 1, 'Noche 1', 'COMPETENCIA', 'DRAFT') RETURNING id`,
      [edicionId],
    );
    const { rows: [esp] } = await pool.query(
      `INSERT INTO especialidad (edicion_id, nombre, codigo, orden, activa)
       VALUES ($1, 'Vestuario', 'J1', 1, true) RETURNING id`,
      [edicionId],
    );
    const { rows: [asignacion] } = await pool.query(
      `INSERT INTO asignacion_jurado (edicion_id, jurado_id, noche_id, especialidad_id, creada_por)
       VALUES ($1, $2, $3, $4, $2) RETURNING id`,
      [edicionId, admin, noche.id, esp.id],
    );
    await pool.query(
      `INSERT INTO auditoria (actor_id, operacion, entidad_tipo, entidad_id)
       VALUES ($1, 'rubros_reordenados', 'rubro_version', $2),
              ($1, 'planilla_rechazada', 'planilla', $3),
              ($1, 'auditoria_ambigua', 'legacy', 'desconocido')`,
      [admin, version.id, asignacion.id],
    );

    await conServidor(appEdiciones(pool), async (base) => {
      assert.equal((await pedir(base, {
        metodo: "DELETE", ruta: `/${edicionId}`, cuerpo: { confirmar: true },
      })).status, 204);
    });
    const { rows } = await pool.query("SELECT operacion FROM auditoria");
    assert.deepEqual(rows, [{ operacion: "auditoria_ambigua" }]);
  });
});

test("0041 protege avance_planilla_jurado, fija search_path, restaura EXECUTE a PUBLIC y depura entidades borradas en DRAFT", { skip }, async () => {
  const { randomBytes } = await import("node:crypto");
  const rolSinPrivilegios = `carnavales_sin_priv_${randomBytes(6).toString("hex")}`;
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    let edicionId;
    await conServidor(appEdiciones(pool), async (base) => {
      edicionId = (await pedir(base, {
        metodo: "POST", cuerpo: { nombre: "Edición 0041", anio: 2027 },
      })).cuerpo.id;
    });

    const { rows: [version] } = await pool.query(
      "SELECT id FROM version_reglamento WHERE edicion_id = $1",
      [edicionId],
    );
    const { rows: [noche] } = await pool.query(
      `INSERT INTO noche (edicion_id, orden, nombre, tipo, estado)
       VALUES ($1, 1, 'Noche 1', 'COMPETENCIA', 'DRAFT') RETURNING id`,
      [edicionId],
    );
    const { rows: [esp] } = await pool.query(
      `INSERT INTO especialidad (edicion_id, nombre, codigo, orden, activa)
       VALUES ($1, 'Vestuario', 'J1', 1, true) RETURNING id`,
      [edicionId],
    );
    const { rows: [asignacion] } = await pool.query(
      `INSERT INTO asignacion_jurado (edicion_id, jurado_id, noche_id, especialidad_id, creada_por)
       VALUES ($1, $2, $3, $4, $2) RETURNING id`,
      [edicionId, admin, noche.id, esp.id],
    );
    await pool.query(
      "INSERT INTO avance_planilla_jurado (asignacion_id, version_id) VALUES ($1, $2)",
      [asignacion.id, version.id],
    );

    // Simula entidad creada, modificada y borrada en DRAFT dejando auditoría con edicion_id.
    const { rows: [comparsa] } = await pool.query(
      `INSERT INTO comparsa (edicion_id, nombre, categoria) VALUES ($1, 'Temporal', 'PRIMERA') RETURNING id`,
      [edicionId],
    );
    await pool.query(
      `INSERT INTO auditoria (actor_id, operacion, entidad_tipo, entidad_id, edicion_id)
       VALUES ($1, 'comparsa_creada', 'comparsa', $2, $3),
              ($1, 'comparsa_eliminada', 'comparsa', $2, $3)`,
      [admin, comparsa.id, edicionId],
    );
    await pool.query("DELETE FROM comparsa WHERE id = $1", [comparsa.id]);

    // Retira la edición: avance_planilla_jurado debe quedar bloqueada en BD.
    await conServidor(appEdiciones(pool), async (base) => {
      assert.equal((await pedir(base, {
        metodo: "POST", ruta: `/${edicionId}/retiro`, cuerpo: { confirmar: true },
      })).status, 200);
    });
    await assert.rejects(
      pool.query("UPDATE avance_planilla_jurado SET actualizado_en = now() WHERE asignacion_id = $1", [asignacion.id]),
      { code: "23514", message: "EDICION_RETIRADA" },
    );

    // Verifica search_path fijado en ambas funciones SECURITY DEFINER.
    const { rows: procs } = await pool.query(
      `SELECT proname, proconfig
         FROM pg_proc
        WHERE pronamespace = current_schema()::regnamespace
          AND proname IN ('auditoria_atribuible_a_edicion', 'eliminar_edicion_completa')`,
    );
    assert.equal(procs.length, 2);
    for (const proc of procs) {
      assert.ok(
        Array.isArray(proc.proconfig) && proc.proconfig.some((c) => c.startsWith("search_path=pg_catalog,")),
        `${proc.proname} debe fijar search_path=pg_catalog,<esquema>`,
      );
    }

    // Verifica que PUBLIC no pueda ejecutar funciones de purga, y que el rol de servicio sí pueda invocarla chocando con RBAC interno.
    const { rows: [privs] } = await pool.query(
      `SELECT
         has_function_privilege('public', format('%I.auditoria_atribuible_a_edicion(uuid, text, text)', current_schema()), 'EXECUTE') AS attr_public,
         has_function_privilege('public', format('%I.eliminar_edicion_completa(uuid, text)', current_schema()), 'EXECUTE') AS elim_public`,
    );
    assert.deepEqual(privs, { attr_public: false, elim_public: false });

    const client = await pool.connect();
    try {
      await pool.query(`CREATE ROLE ${rolSinPrivilegios} NOLOGIN`);
      await pool.query(`DO $$ BEGIN EXECUTE format('GRANT USAGE ON SCHEMA %I TO ${rolSinPrivilegios}', current_schema()); END $$`);
      await client.query("BEGIN");
      await client.query(`SET LOCAL ROLE ${rolSinPrivilegios}`);
      await assert.rejects(
        client.query("SELECT eliminar_edicion_completa($1, $2)", [edicionId, "no-admin"]),
        { code: "42501" },
      );
      await client.query("ROLLBACK");

      await pool.query(`GRANT carnavales_servicio_eliminar_edicion TO ${rolSinPrivilegios}`);
      await client.query("BEGIN");
      await client.query(`SET LOCAL ROLE ${rolSinPrivilegios}`);
      await assert.rejects(
        client.query("SELECT eliminar_edicion_completa($1, $2)", [edicionId, "no-admin"]),
        { code: "23514", message: "ELIMINACION_REQUIERE_ADMINISTRADOR" },
      );
      await client.query("ROLLBACK");
    } finally {
      client.release();
      await pool.query(`DO $$ BEGIN EXECUTE format('REVOKE ALL ON SCHEMA %I FROM ${rolSinPrivilegios}', current_schema()); END $$`);
      await pool.query(`DROP ROLE IF EXISTS ${rolSinPrivilegios}`);
    }

    // Eliminación completa limpia avance_planilla_jurado y toda la auditoría de la edición sin errores de cascada.
    await conServidor(appEdiciones(pool), async (base) => {
      assert.equal((await pedir(base, {
        metodo: "DELETE", ruta: `/${edicionId}`, cuerpo: { confirmar: true },
      })).status, 204);
    });
    assert.equal(await contar(pool, "edicion"), 0);
    assert.equal(await contar(pool, "avance_planilla_jurado"), 0);
    assert.equal(await contar(pool, "auditoria"), 0);
  });
});
