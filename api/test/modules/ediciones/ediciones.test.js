import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { crearRutasAdminEdiciones } from "../../../src/modules/ediciones/admin-ediciones.routes.js";
import { abrirNoche } from "../../../src/modules/ediciones/apertura-noche.js";
import { eliminarEdicion } from "../../../src/modules/ediciones/ediciones.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

// Necesita TEST_DATABASE_URL, igual que las demás pruebas de base de datos.
const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";

const admin = "u-admin";
const jurado = "u-jurado";

async function preparar(pool) {
  await pool.query(
    "INSERT INTO usuario (id, nombre, correo, correo_verificado) VALUES ($1, 'Admin', 'admin@example.test', true), ($2, 'Jurado', 'jurado@example.test', true)",
    [admin, jurado],
  );
  await pool.query(
    `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
     SELECT $1, id, NULL, true FROM rol WHERE codigo = 'ADMINISTRADOR'`,
    [admin],
  );
  await pool.query(
    `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
     SELECT $1, id, NULL, false FROM rol WHERE codigo = 'JURADO'`,
    [jurado],
  );
}

// Sesión simulada: la cabecera x-usuario-prueba indica quién llama; sin ella no hay sesión.
function appEdiciones(pool) {
  const app = express();
  app.use(
    "/api/admin/ediciones",
    crearRutasAdminEdiciones({
      pool,
      obtenerSesion: async (request) => {
        const usuarioId = request.headers["x-usuario-prueba"];
        return usuarioId ? { user: { id: usuarioId } } : null;
      },
    }),
  );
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

async function pedir(base, { metodo = "GET", usuario, cuerpo, ruta = "" } = {}) {
  const cabeceras = {};
  if (usuario) cabeceras["x-usuario-prueba"] = usuario;
  if (cuerpo !== undefined) cabeceras["content-type"] = "application/json";
  const respuesta = await fetch(`${base}/api/admin/ediciones${ruta}`, {
    method: metodo,
    headers: cabeceras,
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  return { status: respuesta.status, cuerpo: await respuesta.json().catch(() => null) };
}

test("el retiro confirmado conserva el reglamento publicado y bloquea cambios posteriores", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appEdiciones(pool), async (base) => {
      const post = (ruta, cuerpo, usuario = admin) => pedir(base, { metodo: "POST", usuario, ruta, cuerpo });
      const { cuerpo: edicion } = await post("", { nombre: "Carnaval", anio: 2027 });
      const ruta = `/${edicion.id}`;
      await pool.query(`UPDATE version_reglamento
        SET estado = 'PUBLICADA', publicada_por = $2, publicada_en = now() WHERE edicion_id = $1`, [edicion.id, admin]);
      await assert.rejects(pool.query("UPDATE edicion SET retirada_en = now(), retirada_por = $2 WHERE id = $1",
        [edicion.id, jurado]), { code: "23514", message: "RETIRO_REQUIERE_ADMINISTRADOR" });
      assert.equal((await post(`${ruta}/retiro`, { confirmar: true }, jurado)).status, 403);
      assert.equal((await pedir(base, { metodo: "POST", ruta: `${ruta}/retiro`, cuerpo: { confirmar: true } })).status, 401);
      assert.equal((await post(`${ruta}/retiro`, {})).status, 400);
      const [primera, repetida] = await Promise.all([
        post(`${ruta}/retiro`, { confirmar: true }), post(`${ruta}/retiro`, { confirmar: true }),
      ]);
      assert.equal(primera.status, 200);
      assert.deepEqual(repetida, primera);
      assert.deepEqual(await post(`${ruta}/retiro`, { confirmar: true }), primera);
      assert.deepEqual((await pedir(base, { usuario: admin })).cuerpo.items, []);
      const historial = await pedir(base, { usuario: admin, ruta: "/retiradas" });
      assert.equal(historial.cuerpo.items[0].id, edicion.id);
      assert.equal(historial.cuerpo.items[0].version.estado, "PUBLICADA");
      const alta = await post(`${ruta}/noches`, { nombre: "Primera", orden: 1, tipo: "COMPETENCIA" });
      assert.equal(alta.status, 409);
      assert.equal(alta.cuerpo.error, "edicion_retirada");
      assert.equal((await pool.query(`SELECT 1 FROM auditoria
        WHERE operacion = 'edicion_retirada' AND edicion_id = $1 AND actor_id = $2`, [edicion.id, admin])).rowCount, 1);
    });
  });
});

test("una jornada competitiva que entra en votación antes del retiro lo bloquea", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appEdiciones(pool), async (base) => {
      const post = (ruta, cuerpo) => pedir(base, { metodo: "POST", usuario: admin, ruta, cuerpo });
      const { cuerpo: edicion } = await post("", { nombre: "Carnaval", anio: 2027 });
      const ruta = `/${edicion.id}`;
      await pool.query("UPDATE edicion SET estado = 'OPEN', abierta_en = now(), abierta_por = $2 WHERE id = $1", [edicion.id, admin]);
      const { cuerpo: noche } = await post(`${ruta}/noches`, {
        nombre: "Primera", orden: 1, tipo: "COMPETENCIA",
      });
      await pool.query("UPDATE noche SET cuenta_para_puntaje = false WHERE id = $1", [noche.id]);
      const apertura = await pool.connect();
      let retiro;
      try {
        await apertura.query("BEGIN");
        await apertura.query("UPDATE noche SET estado = 'OPEN', abierta_en = now() WHERE id = $1", [noche.id]);
        retiro = post(`${ruta}/retiro`, { confirmar: true });
        for (let i = 0; ; i += 1) {
          const { rowCount } = await pool.query(`SELECT 1 FROM pg_stat_activity
            WHERE $1 = ANY(pg_blocking_pids(pid)) AND query LIKE 'SELECT retirada_en FROM edicion%'`, [apertura.processID]);
          if (rowCount) break;
          if (i >= 150) throw new Error("No se observó el retiro en espera");
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        await apertura.query("COMMIT");
        const respuesta = await retiro;
        assert.equal(respuesta.status, 409);
        assert.equal(respuesta.cuerpo.error, "edicion_en_votacion");
        assert.equal((await pedir(base, { usuario: admin })).cuerpo.items[0].id, edicion.id);
        assert.equal((await pool.query("SELECT 1 FROM auditoria WHERE operacion = 'edicion_retirada'")).rowCount, 0);
      } finally {
        await apertura.query("ROLLBACK");
        apertura.release();
        await retiro;
      }
    });
  });
});

test("el retiro de una edición abierta con solo premiación impide abrir una jornada pendiente", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appEdiciones(pool), async (base) => {
      const post = (ruta, cuerpo) => pedir(base, { metodo: "POST", usuario: admin, ruta, cuerpo });
      const { cuerpo: edicion } = await post("", { nombre: "Carnaval", anio: 2027 });
      const ruta = `/${edicion.id}`;
      await pool.query("UPDATE edicion SET estado = 'OPEN', abierta_en = now(), abierta_por = $2 WHERE id = $1", [edicion.id, admin]);
      const noche = async (tipo, orden) => (await post(`${ruta}/noches`, { nombre: tipo, tipo, orden })).cuerpo.id;
      const premiacion = await noche("PREMIACION", 1);
      const competencia = await noche("COMPETENCIA", 2);
      const abrir = (id) => pool.query("UPDATE noche SET estado = 'OPEN', abierta_en = now() WHERE id = $1", [id]);
      await abrir(premiacion);
      await pool.query("ALTER TABLE auditoria ADD CONSTRAINT falla_retiro CHECK (operacion <> 'edicion_retirada')");
      assert.equal((await post(`${ruta}/retiro`, { confirmar: true })).status, 500);
      assert.equal((await pedir(base, { usuario: admin })).cuerpo.items[0].estado, "OPEN");
      await pool.query("ALTER TABLE auditoria DROP CONSTRAINT falla_retiro");
      assert.equal((await post(`${ruta}/retiro`, { confirmar: true })).status, 200);
      await assert.rejects(abrir(competencia), { code: "23514", message: "EDICION_RETIRADA" });
      await assert.rejects(pool.query("UPDATE edicion SET retirada_en = NULL, retirada_por = NULL WHERE id = $1",
        [edicion.id]), { code: "23514", message: "EDICION_RETIRADA" });
      assert.equal((await pedir(base, { usuario: admin, ruta: `${ruta}/noches` })).cuerpo.items.length, 2);
      const { rows: [persistida] } = await pool.query("SELECT estado, abierta_en FROM edicion WHERE id = $1", [edicion.id]);
      assert.equal(persistida.estado, "OPEN");
      assert.ok(persistida.abierta_en);
    });
  });
});

test("solo Administración elimina una edición tras confirmarla y no deja una constancia nueva", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appEdiciones(pool), async (base) => {
      const crear = (anio) => pedir(base, { metodo: "POST", usuario: admin, cuerpo: { nombre: "Carnaval", anio } });
      const { cuerpo: a } = await crear(2026);
      const { cuerpo: b } = await crear(2027);
      const borrar = (usuario) => pedir(base, {
        metodo: "DELETE", usuario, ruta: `/${a.id}`, cuerpo: { confirmar: true },
      });
      assert.equal((await borrar()).status, 401);
      assert.equal((await borrar(jurado)).status, 403);
      assert.deepEqual(await borrar(admin), { status: 204, cuerpo: null });
      assert.equal((await borrar(admin)).status, 404);
      const { cuerpo: { items } } = await pedir(base, { usuario: admin });
      assert.equal(items.length, 1);
      assert.match(items[0].version.id, /^[0-9a-f-]{36}$/i);
      assert.deepEqual(
        { ...items[0], version: { numero: items[0].version.numero, estado: items[0].version.estado } },
        { ...b, escrutinioAbierto: false },
      );
      assert.equal(await contar(pool, "version_reglamento"), 1);
      assert.equal(await pool.query(
        "SELECT 1 FROM auditoria WHERE operacion = 'edicion_eliminada'",
      ).then(({ rowCount }) => rowCount), 0);
    });
  });
});

test("el borrado completo exige confirmación explícita y no modifica datos si falta", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appEdiciones(pool), async (base) => {
      const creada = await pedir(base, {
        metodo: "POST", usuario: admin, cuerpo: { nombre: "Carnaval", anio: 2027 },
      });
      const { id } = creada.cuerpo;

      for (const cuerpo of [undefined, {}, { confirmar: false }, { confirmar: "true" }]) {
        const respuesta = await pedir(base, {
          metodo: "DELETE", usuario: admin, ruta: `/${id}`, cuerpo,
        });
        assert.equal(respuesta.status, 400);
        assert.equal(respuesta.cuerpo.error, "confirmacion_eliminacion_requerida");
        assert.equal(await contar(pool, "edicion"), 1);
        assert.equal(await contar(pool, "version_reglamento"), 1);
      }
    });
  });
});

test("el borrado completo elimina datos propios, conserva otra edición y desvincula reglamentos copiados", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appEdiciones(pool), async (base) => {
      const crear = (anio) => pedir(base, {
        metodo: "POST", usuario: admin, cuerpo: { nombre: "Carnaval", anio },
      });
      const objetivo = (await crear(2027)).cuerpo;
      const otra = (await crear(2028)).cuerpo;
      const night = await pedir(base, {
        metodo: "POST", usuario: admin, ruta: `/${objetivo.id}/noches`,
        cuerpo: { nombre: "Primera", orden: 1, tipo: "COMPETENCIA" },
      });
      const targetVersion = (await pool.query(
        "SELECT id FROM version_reglamento WHERE edicion_id = $1", [objetivo.id],
      )).rows[0].id;
      const otherVersion = (await pool.query(
        "SELECT id FROM version_reglamento WHERE edicion_id = $1", [otra.id],
      )).rows[0].id;
      await pool.query(
        "UPDATE version_reglamento SET estado = 'PUBLICADA', publicada_por = $2, publicada_en = now() WHERE id = $1",
        [targetVersion, admin],
      );
      await pool.query("UPDATE version_reglamento SET copiada_de_id = $2 WHERE id = $1", [otherVersion, targetVersion]);
      await pool.query(
        "UPDATE version_reglamento SET estado = 'PUBLICADA', publicada_por = $2, publicada_en = now() WHERE id = $1",
        [otherVersion, admin],
      );
      await pool.query(
        "INSERT INTO auditoria (actor_id, operacion, entidad_tipo, entidad_id, edicion_id) VALUES ($1, 'prueba_atribuible', 'edicion', $2::text, $2::uuid)",
        [admin, objetivo.id],
      );
      await pool.query(
        "INSERT INTO auditoria (actor_id, operacion, entidad_tipo, entidad_id) VALUES ($1, 'legacy_ambiguo', 'legacy', 'unknown')",
        [admin],
      );

      const eliminado = await pedir(base, {
        metodo: "DELETE", usuario: admin, ruta: `/${objetivo.id}`, cuerpo: { confirmar: true },
      });
      assert.deepEqual(eliminado, { status: 204, cuerpo: null });
      assert.equal(await contar(pool, "edicion"), 1);
      assert.equal(await contar(pool, "noche"), 0);
      assert.equal(await contar(pool, "version_reglamento"), 1);
      const { rows: [versionPreservada] } = await pool.query(
        "SELECT edicion_id, estado, copiada_de_id FROM version_reglamento WHERE id = $1", [otherVersion],
      );
      assert.deepEqual(versionPreservada, {
        edicion_id: otra.id, estado: "PUBLICADA", copiada_de_id: null,
      });
      assert.deepEqual((await pool.query("SELECT operacion, edicion_id FROM auditoria ORDER BY operacion")).rows, [
        { operacion: "edicion_creada", edicion_id: otra.id },
        { operacion: "legacy_ambiguo", edicion_id: null },
      ]);
      assert.equal(await contar(pool, "usuario"), 2);
      assert.equal(await contar(pool, "usuario_rol"), 2);
      assert.equal(night.status, 201);
    });
  });
});

test("una noche competitiva abierta bloquea el borrado y un fallo revierte la eliminación completa", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appEdiciones(pool), async (base) => {
      const crear = async (anio) => (await pedir(base, { metodo: "POST", usuario: admin, cuerpo: { nombre: "Carnaval", anio } })).cuerpo.id;
      const borrar = (id) => pedir(base, {
        metodo: "DELETE", usuario: admin, ruta: `/${id}`, cuerpo: { confirmar: true },
      });
      const abierta = await crear(2026);
      const { cuerpo: noche } = await pedir(base, {
        metodo: "POST", usuario: admin, ruta: `/${abierta}/noches`,
        cuerpo: { nombre: "Primera", orden: 1, tipo: "COMPETENCIA" },
      });
      await pool.query("UPDATE edicion SET estado = 'OPEN', abierta_en = now(), abierta_por = $2 WHERE id = $1", [abierta, admin]);
      await pool.query("UPDATE noche SET estado = 'OPEN', abierta_en = now() WHERE id = $1", [noche.id]);
      const bloqueada = await borrar(abierta);
      assert.equal(bloqueada.status, 409);
      assert.equal(bloqueada.cuerpo.error, "edicion_en_votacion");
      assert.equal(await contar(pool, "edicion"), 1);

      const conFallo = await crear(2027);
      const { rows: [version] } = await pool.query(
        "SELECT id FROM version_reglamento WHERE edicion_id = $1", [conFallo],
      );
      await pool.query(
        "INSERT INTO auditoria (actor_id, operacion, entidad_tipo, entidad_id, edicion_id) VALUES ($1, 'rollback_prueba', 'edicion', $2::text, $2::uuid)",
        [admin, conFallo],
      );
      await pool.query(`
        CREATE FUNCTION rechazar_borrado_edicion_prueba() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'FALLO_PRUEBA'; END $$;
        CREATE TRIGGER rechazar_borrado_edicion_prueba BEFORE DELETE ON edicion
        FOR EACH ROW EXECUTE FUNCTION rechazar_borrado_edicion_prueba()
      `);
      assert.equal((await borrar(conFallo)).status, 500);
      assert.equal(await contar(pool, "edicion"), 2);
      assert.equal(await contar(pool, "version_reglamento"), 2);
      assert.equal((await pool.query("SELECT 1 FROM version_reglamento WHERE id = $1", [version.id])).rowCount, 1);
      assert.equal((await pool.query("SELECT 1 FROM auditoria WHERE operacion = 'rollback_prueba' AND edicion_id = $1", [conFallo])).rowCount, 1);
    });
  });
});

test("la eliminación completa retira también el historial atribuible de una noche", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appEdiciones(pool), async (base) => {
      const post = (ruta, cuerpo) => pedir(base, { metodo: "POST", usuario: admin, ruta, cuerpo });
      const borrar = (ruta) => pedir(base, { metodo: "DELETE", usuario: admin, ruta });
      const { cuerpo: edicion } = await post("", { nombre: "Con historial", anio: 2027 });
      const { cuerpo: otra } = await post("", { nombre: "Sin historial", anio: 2028 });
      const { cuerpo: noche } = await post(`/${edicion.id}/noches`, { nombre: "Primera", orden: 1, tipo: "COMPETENCIA" });
      assert.equal((await borrar(`/${edicion.id}/noches/${noche.id}`)).status, 204);
      const respuesta = await pedir(base, {
        metodo: "DELETE", usuario: admin, ruta: `/${edicion.id}`, cuerpo: { confirmar: true },
      });
      assert.equal(respuesta.status, 204);
      assert.equal((await pool.query("SELECT 1 FROM auditoria WHERE edicion_id = $1", [edicion.id])).rowCount, 0);
      assert.deepEqual(await pedir(base, {
        metodo: "DELETE", usuario: admin, ruta: `/${otra.id}`, cuerpo: { confirmar: true },
      }), { status: 204, cuerpo: null });
      assert.deepEqual((await pedir(base, { usuario: admin })).cuerpo.items, []);
    });
  });
});

test("un alta de noche que espera a un borrado exitoso recibe 404 sin crear una noche", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appEdiciones(pool), async (base) => {
      const { cuerpo: edicion } = await pedir(base, { metodo: "POST", usuario: admin, cuerpo: { nombre: "Carrera", anio: 2027 } });
      const bloqueo = await pool.connect();
      const esperarBloqueo = async (pid, patron) => {
        for (let i = 0; i < 150; i += 1) {
          const { rows: [fila] } = await pool.query(
            "SELECT pid FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid)) AND query LIKE $2", [pid, patron],
          );
          if (fila) return fila.pid;
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        throw new Error(`No se observó el bloqueo: ${patron}`);
      };
      let borrado;
      let alta;
      try {
        await bloqueo.query("BEGIN");
        await bloqueo.query("SELECT id FROM edicion WHERE id = $1 FOR UPDATE", [edicion.id]);
        borrado = pedir(base, {
          metodo: "DELETE", usuario: admin, ruta: `/${edicion.id}`, cuerpo: { confirmar: true },
        });
        const pid = await esperarBloqueo(bloqueo.processID, "SELECT eliminar_edicion_completa%");
        alta = pedir(base, { metodo: "POST", usuario: admin, ruta: `/${edicion.id}/noches`,
          cuerpo: { nombre: "Primera", orden: 1, tipo: "COMPETENCIA" } });
        await esperarBloqueo(pid, "SELECT 1 FROM edicion%FOR KEY SHARE");
        await bloqueo.query("COMMIT");
        assert.equal((await borrado).status, 204);
        const respuesta = await alta;
        assert.equal(respuesta.status, 404);
        assert.equal(respuesta.cuerpo.error, "edicion_inexistente");
        assert.equal(await contar(pool, "noche"), 0);
      } finally {
        await bloqueo.query("ROLLBACK");
        bloqueo.release();
        await Promise.all([borrado, alta]);
      }
    });
  });
});

test("una edición OPEN se elimina si no hay una noche competitiva OPEN", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appEdiciones(pool), async (base) => {
      const creada = await pedir(base, {
        metodo: "POST", usuario: admin, cuerpo: { nombre: "Abierta", anio: 2027 },
      });
      const { id } = creada.cuerpo;
      await pool.query(
        "UPDATE edicion SET estado = 'OPEN', abierta_en = now(), abierta_por = $2 WHERE id = $1",
        [id, admin],
      );

      assert.deepEqual(await pedir(base, {
        metodo: "DELETE", usuario: admin, ruta: `/${id}`, cuerpo: { confirmar: true },
      }), { status: 204, cuerpo: null });
      assert.equal(await contar(pool, "edicion"), 0);
    });
  });
});

test("retirar una edición conserva sus datos y evidencia atribuible", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appEdiciones(pool), async (base) => {
      const creada = await pedir(base, {
        metodo: "POST", usuario: admin, cuerpo: { nombre: "Retirada", anio: 2027 },
      });
      const { id } = creada.cuerpo;
      await pool.query(
        "INSERT INTO auditoria (actor_id, operacion, entidad_tipo, entidad_id, edicion_id) VALUES ($1, 'evidencia_retirada', 'edicion', $2::text, $2::uuid)",
        [admin, id],
      );
      assert.equal((await pedir(base, {
        metodo: "POST", usuario: admin, ruta: `/${id}/retiro`, cuerpo: { confirmar: true },
      })).status, 200);

      assert.equal((await pool.query("SELECT 1 FROM edicion WHERE id = $1", [id])).rowCount, 1);
      assert.equal((await pool.query("SELECT 1 FROM version_reglamento WHERE edicion_id = $1", [id])).rowCount, 1);
      assert.equal((await pool.query(
        "SELECT 1 FROM auditoria WHERE operacion = 'evidencia_retirada' AND edicion_id = $1", [id],
      )).rowCount, 1);
    });
  });
});

test("un fallo durante el borrado completo preserva exactamente las filas afectadas", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appEdiciones(pool), async (base) => {
      const creada = await pedir(base, {
        metodo: "POST", usuario: admin, cuerpo: { nombre: "Atómica", anio: 2027 },
      });
      const { id } = creada.cuerpo;
      const noche = await pedir(base, {
        metodo: "POST", usuario: admin, ruta: `/${id}/noches`,
        cuerpo: { nombre: "Primera", orden: 1, tipo: "COMPETENCIA" },
      });
      await pool.query(
        "INSERT INTO auditoria (actor_id, operacion, entidad_tipo, entidad_id, edicion_id) VALUES ($1, 'rollback_exactitud', 'edicion', $2::text, $2::uuid)",
        [admin, id],
      );
      const estadoPersistido = async () => (await pool.query(
        `SELECT jsonb_build_object(
          'edicion', (SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id) FROM edicion e WHERE e.id = $1),
          'versiones', (SELECT jsonb_agg(to_jsonb(v) ORDER BY v.id) FROM version_reglamento v WHERE v.edicion_id = $1),
          'noches', (SELECT jsonb_agg(to_jsonb(n) ORDER BY n.id) FROM noche n WHERE n.edicion_id = $1),
          'auditoria', (SELECT jsonb_agg(to_jsonb(a) ORDER BY a.id) FROM auditoria a WHERE a.edicion_id = $1)
        ) AS estado`,
        [id],
      )).rows[0].estado;
      const antes = await estadoPersistido();
      await pool.query(`
        CREATE FUNCTION rechazar_borrado_atomico_probe() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'FALLO_ATOMICO_PROBE'; END $$;
        CREATE TRIGGER rechazar_borrado_atomico_probe BEFORE DELETE ON edicion
        FOR EACH ROW EXECUTE FUNCTION rechazar_borrado_atomico_probe()
      `);

      const fallida = await pedir(base, {
        metodo: "DELETE", usuario: admin, ruta: `/${id}`, cuerpo: { confirmar: true },
      });
      assert.equal(fallida.status, 500);
      assert.deepEqual(await estadoPersistido(), antes);
      assert.equal(noche.status, 201);
    });
  });
});

test("el borrado elimina auditoría atribuible, conserva la ambigua y no debilita append-only", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appEdiciones(pool), async (base) => {
      const crear = (anio) => pedir(base, {
        metodo: "POST", usuario: admin, cuerpo: { nombre: "Carnaval", anio },
      });
      const objetivo = (await crear(2027)).cuerpo;
      const otra = (await crear(2028)).cuerpo;
      await pool.query(
        "INSERT INTO auditoria (actor_id, operacion, entidad_tipo, entidad_id) VALUES ($1, 'auditoria_atribuible', 'edicion', $2)",
        [admin, objetivo.id],
      );
      await pool.query(
        "INSERT INTO auditoria (actor_id, operacion, entidad_tipo, entidad_id) VALUES ($1, 'auditoria_ambigua', 'legacy', 'desconocido')",
        [admin],
      );
      await pool.query(
        "INSERT INTO auditoria (actor_id, operacion, entidad_tipo, entidad_id, edicion_id) VALUES ($1, 'auditoria_otra_edicion', 'edicion', $2::text, $2::uuid)",
        [admin, otra.id],
      );

      assert.equal((await pedir(base, {
        metodo: "DELETE", usuario: admin, ruta: `/${objetivo.id}`, cuerpo: { confirmar: true },
      })).status, 204);
      assert.deepEqual((await pool.query(
        "SELECT operacion, edicion_id FROM auditoria ORDER BY operacion",
      )).rows, [
        { operacion: "auditoria_ambigua", edicion_id: null },
        { operacion: "auditoria_otra_edicion", edicion_id: otra.id },
        { operacion: "edicion_creada", edicion_id: otra.id },
      ]);
      await assert.rejects(
        pool.query("DELETE FROM auditoria WHERE operacion = 'auditoria_ambigua'"),
        { code: "23514", message: "AUDITORIA_NO_MODIFICABLE" },
      );
      await assert.rejects(
        pool.query("UPDATE auditoria SET operacion = 'alterada' WHERE operacion = 'auditoria_otra_edicion'"),
        { code: "23514", message: "AUDITORIA_NO_MODIFICABLE" },
      );
    });
  });
});

async function contar(pool, tabla) {
  const { rows } = await pool.query(`SELECT count(*)::int AS n FROM ${tabla}`);
  return rows[0].n;
}

test("el borrado de edición revalida la auditoría tras un borrado concurrente de noche", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appEdiciones(pool), async (base) => {
      const post = (ruta, cuerpo) => pedir(base, { metodo: "POST", usuario: admin, ruta, cuerpo });
      const borrar = (ruta) => pedir(base, { metodo: "DELETE", usuario: admin, ruta });
      const { cuerpo: edicion } = await post("", { nombre: "Historial concurrente", anio: 2027 });
      const { cuerpo: noche } = await post(`/${edicion.id}/noches`, { nombre: "Primera", orden: 1, tipo: "COMPETENCIA" });
      await pool.query(`CREATE FUNCTION pausar_noche() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN PERFORM pg_advisory_xact_lock(8744, current_schema()::regnamespace::oid::int); RETURN NEW; END; $$;
        CREATE TRIGGER pausa BEFORE INSERT ON auditoria FOR EACH ROW
        WHEN (NEW.operacion = 'noche_eliminada') EXECUTE FUNCTION pausar_noche()`);
      const bloqueo = await pool.connect();
      async function esperar(pid, patron) {
        for (let i = 0; i < 150; i += 1) {
          const { rows: [fila] } = await pool.query(
            "SELECT pid FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid)) AND query LIKE $2", [pid, patron],
          );
          if (fila) return fila.pid;
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        throw new Error(`No se observó el bloqueo: ${patron}`);
      }
      let borradoNoche;
      let borradoEdicion;
      try {
        await bloqueo.query("BEGIN");
        await bloqueo.query("SELECT pg_advisory_xact_lock(8744, current_schema()::regnamespace::oid::int)");
        borradoNoche = borrar(`/${edicion.id}/noches/${noche.id}`);
        const pid = await esperar(bloqueo.processID, "INSERT INTO auditoria%");
        borradoEdicion = pedir(base, {
          metodo: "DELETE", usuario: admin, ruta: `/${edicion.id}`, cuerpo: { confirmar: true },
        });
        await esperar(pid, "SELECT eliminar_edicion_completa%");
        await bloqueo.query("COMMIT");
        assert.equal((await borradoNoche).status, 204);
        const respuesta = await borradoEdicion;
        assert.deepEqual(respuesta, { status: 204, cuerpo: null });
        assert.deepEqual((await pedir(base, { usuario: admin })).cuerpo.items, []);
        assert.equal(await contar(pool, "version_reglamento"), 0);
        assert.equal((await pool.query(
          "SELECT 1 FROM auditoria WHERE edicion_id = $1", [edicion.id],
        )).rowCount, 0);
      } finally {
        await bloqueo.query("ROLLBACK");
        bloqueo.release();
        await Promise.all([borradoNoche, borradoEdicion]);
      }
    });
  });
});

test("un administrador crea una edición en CONFIGURING con su primera versión en BORRADOR", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appEdiciones(pool), async (base) => {
      const respuesta = await pedir(base, {
        metodo: "POST",
        usuario: admin,
        cuerpo: { nombre: "  Carnaval 2027  ", anio: 2027 },
      });

      assert.equal(respuesta.status, 201);
      assert.equal(respuesta.cuerpo.nombre, "Carnaval 2027");
      assert.equal(respuesta.cuerpo.anio, 2027);
      assert.equal(respuesta.cuerpo.estado, "CONFIGURING");
      assert.deepEqual(respuesta.cuerpo.version, { numero: 1, estado: "BORRADOR" });
    });

    // Persistencia: una edición y una versión, creadas por el administrador.
    const { rows } = await pool.query(
      `SELECT e.estado, e.creada_por, v.numero, v.estado AS version_estado, v.creada_por AS version_creada_por
         FROM edicion e JOIN version_reglamento v ON v.edicion_id = e.id`,
    );
    assert.deepEqual(rows, [
      {
        estado: "CONFIGURING",
        creada_por: admin,
        numero: 1,
        version_estado: "BORRADOR",
        version_creada_por: admin,
      },
    ]);
  });
});

test("crear ediciones sin año asigna 2027 por defecto y permite repetir el mismo año", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appEdiciones(pool), async (base) => {
      const primera = await pedir(base, { metodo: "POST", usuario: admin, cuerpo: { nombre: "Original" } });
      assert.equal(primera.status, 201);
      assert.equal(primera.cuerpo.anio, 2027);

      const segunda = await pedir(base, { metodo: "POST", usuario: admin, cuerpo: { nombre: "Segunda" } });
      assert.equal(segunda.status, 201);
      assert.equal(segunda.cuerpo.anio, 2027);

      const tercera = await pedir(base, { metodo: "POST", usuario: admin, cuerpo: { nombre: "Tercera", anio: "2027" } });
      assert.equal(tercera.status, 201);
      assert.equal(tercera.cuerpo.anio, 2027);

      const listado = await pedir(base, { usuario: admin });
      assert.equal(listado.status, 200);
      assert.equal(listado.cuerpo.items.length, 3);
    });

    assert.equal(await contar(pool, "edicion"), 3, "deben persistirse todas las ediciones");
    assert.equal(await contar(pool, "version_reglamento"), 3, "cada edición debe tener su versión");
  });
});

test("la creación de ediciones 2027 configura entre una y tres noches puntuables", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appEdiciones(pool), async (base) => {
      const predeterminada = await pedir(base, {
        metodo: "POST", usuario: admin, cuerpo: { nombre: "Predeterminada", anio: 2027 },
      });
      assert.equal(predeterminada.status, 201);
      assert.equal(predeterminada.cuerpo.nochesPuntuables, 3);

      const configurada = await pedir(base, {
        metodo: "POST", usuario: admin, cuerpo: { nombre: "Dos noches", anio: 2027, nochesPuntuables: 2 },
      });
      assert.equal(configurada.status, 201);
      assert.equal(configurada.cuerpo.nochesPuntuables, 2);
      const listado = await pedir(base, { usuario: admin });
      assert.equal(
        listado.cuerpo.items.find((edicion) => edicion.nombre === "Dos noches").nochesPuntuables,
        2,
      );

      for (const nochesPuntuables of [0, 4, 1.5, "2"]) {
        const respuesta = await pedir(base, {
          metodo: "POST",
          usuario: admin,
          cuerpo: { nombre: `Inválida ${nochesPuntuables}`, anio: 2027, nochesPuntuables },
        });
        assert.equal(respuesta.status, 400, `cantidad ${JSON.stringify(nochesPuntuables)}`);
        assert.equal(respuesta.cuerpo.error, "noches_puntuables_invalidas");
      }

      const legado = await pedir(base, {
        metodo: "POST", usuario: admin, cuerpo: { nombre: "Legado", anio: 2026 },
      });
      assert.equal(legado.status, 201);
      assert.equal(legado.cuerpo.nochesPuntuables, undefined);
      const { rows: [edicion] } = await pool.query("SELECT id FROM edicion WHERE nombre = 'Dos noches'");
      await assert.rejects(
        pool.query("UPDATE edicion SET noches_puntuables = 4 WHERE id = $1", [edicion.id]),
        { code: "23514", constraint: "edicion_noches_puntuables_valido" },
      );
    });
  });
});

test("rechaza valores explícitos nulos o vacíos para noches puntuables sin persistir", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appEdiciones(pool), async (base) => {
      for (const nochesPuntuables of [null, ""]) {
        const { rows: [antes] } = await pool.query(
          "SELECT md5(coalesce(string_agg(row_to_json(e)::text, ',' ORDER BY id), '')) AS hash FROM edicion e",
        );
        const respuesta = await pedir(base, {
          metodo: "POST",
          usuario: admin,
          cuerpo: { nombre: "Inválida", anio: 2027, nochesPuntuables },
        });
        const { rows: [despues] } = await pool.query(
          "SELECT md5(coalesce(string_agg(row_to_json(e)::text, ',' ORDER BY id), '')) AS hash FROM edicion e",
        );
        assert.equal(respuesta.status, 400);
        assert.equal(respuesta.cuerpo.error, "noches_puntuables_invalidas");
        assert.equal(despues.hash, antes.hash);
      }
    });
  });
});

test("un año explícito que no es entero positivo se rechaza sin crear nada", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appEdiciones(pool), async (base) => {
      for (const anio of [0, -1, 2027.5, "abc", "2027a", 99999999999]) {
        const respuesta = await pedir(base, { metodo: "POST", usuario: admin, cuerpo: { nombre: "Edición", anio } });
        assert.equal(respuesta.status, 400, `año ${JSON.stringify(anio)}`);
        assert.equal(respuesta.cuerpo.error, "anio_invalido", `año ${JSON.stringify(anio)}`);
      }
    });

    assert.equal(await contar(pool, "edicion"), 0);
    assert.equal(await contar(pool, "version_reglamento"), 0);
  });
});

test("el nombre de la edición es obligatorio", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appEdiciones(pool), async (base) => {
      for (const nombre of ["", "   ", undefined]) {
        const respuesta = await pedir(base, { metodo: "POST", usuario: admin, cuerpo: { nombre, anio: 2027 } });
        assert.equal(respuesta.status, 400);
        assert.equal(respuesta.cuerpo.error, "nombre_invalido");
      }
    });

    assert.equal(await contar(pool, "edicion"), 0);
  });
});

test("el listado muestra cada edición con su estado y su versión vigente, de la más reciente a la más antigua", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appEdiciones(pool), async (base) => {
      await pedir(base, { metodo: "POST", usuario: admin, cuerpo: { nombre: "Carnaval 2026", anio: 2026 } });
      await pedir(base, { metodo: "POST", usuario: admin, cuerpo: { nombre: "Carnaval 2027", anio: 2027 } });

      const respuesta = await pedir(base, { usuario: admin });
      assert.equal(respuesta.status, 200);
      assert.deepEqual(
        respuesta.cuerpo.items.map((item) => ({
          anio: item.anio,
          nombre: item.nombre,
          estado: item.estado,
          version: { numero: item.version.numero, estado: item.version.estado },
        })),
        [
          { anio: 2027, nombre: "Carnaval 2027", estado: "CONFIGURING", version: { numero: 1, estado: "BORRADOR" } },
          { anio: 2026, nombre: "Carnaval 2026", estado: "CONFIGURING", version: { numero: 1, estado: "BORRADOR" } },
        ],
      );
      for (const item of respuesta.cuerpo.items) {
        assert.match(item.version.id, /^[0-9a-f-]{36}$/i);
      }
    });
  });
});

test("sin rol de administrador no se crean ni se listan ediciones", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appEdiciones(pool), async (base) => {
      const sinSesion = await pedir(base, { metodo: "POST", cuerpo: { nombre: "Anónima", anio: 2027 } });
      assert.equal(sinSesion.status, 401);

      const comoJurado = await pedir(base, { metodo: "POST", usuario: jurado, cuerpo: { nombre: "De jurado", anio: 2027 } });
      assert.equal(comoJurado.status, 403);

      const listadoJurado = await pedir(base, { usuario: jurado });
      assert.equal(listadoJurado.status, 403);
    });

    assert.equal(await contar(pool, "edicion"), 0);
    assert.equal(await contar(pool, "version_reglamento"), 0);
  });
});

test("eliminación completa con rol no-superusuario limpia tablas 0001-0061, desvincula copia y conserva auditoría ambigua", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    const comisario = "u-comisario-p4";
    await pool.query(
      "INSERT INTO usuario (id, nombre, correo, correo_verificado) VALUES ($1, 'Comisario', 'comisario-p4@example.test', true)",
      [comisario],
    );
    await pool.query(
      `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
       SELECT $1, id, $2, false FROM rol WHERE codigo = 'COMISARIO'`,
      [comisario, admin],
    );

    const edObjetivo = randomUUID();
    const edHermana = randomUUID();
    const verObjetivo = randomUUID();
    const verHermana = randomUUID();
    const nocheId = randomUUID();
    const comparsaId = randomUUID();
    const participanteId = randomUUID();
    const sujetoId = randomUUID();
    const catInfId = randomUUID();
    const rubroPadreId = randomUUID();
    const rubroHijoId = randomUUID();
    const pasadaId = randomUUID();
    const docId = randomUUID();
    const hash = "a".repeat(64);
    const pdf = Buffer.from("%PDF-1.4\n%p4\n");

    await pool.query(
      "INSERT INTO edicion (id, nombre, anio, noches_puntuables, estado, creada_por, abierta_en, abierta_por) VALUES ($1, 'Objetivo P4', 2027, 2, 'OPEN', $2, now(), $2)",
      [edObjetivo, admin],
    );
    await pool.query(
      "INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por) VALUES ($1, $2, 1, 'BORRADOR', 'Base', $3)",
      [verObjetivo, edObjetivo, admin],
    );
    await pool.query(
      "INSERT INTO edicion (id, nombre, anio, noches_puntuables, estado, creada_por) VALUES ($1, 'Hermana P4', 2028, 3, 'CONFIGURING', $2)",
      [edHermana, admin],
    );
    await pool.query(
      "INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por, copiada_de_id) VALUES ($1, $2, 1, 'BORRADOR', 'Copia', $3, $4)",
      [verHermana, edHermana, admin, verObjetivo],
    );
    await pool.query(
      "INSERT INTO categoria_rubro (id, version_id, edicion_id, nombre, orden, es_infantil) VALUES ($1, $2, $3, 'Infantil', 1, true)",
      [catInfId, verObjetivo, edObjetivo],
    );
    await pool.query(
      `INSERT INTO rubro_version (id, version_id, edicion_id, codigo, nombre, tipo_sujeto, suma_a_comparsa, orden, categoria_id, modalidad_calculo)
       VALUES ($1, $2, $3, 'INF_P', 'Padre Infantil', 'PERSONA', false, 1, $4, 'FIJO_INDIVIDUAL')`,
      [rubroPadreId, verObjetivo, edObjetivo, catInfId],
    );
    await pool.query(
      `INSERT INTO rubro_version (id, version_id, edicion_id, codigo, nombre, tipo_sujeto, suma_a_comparsa, orden, categoria_id, padre_id)
       VALUES ($1, $2, $3, 'INF_H', 'Hijo Infantil', 'PERSONA', false, 2, $4, $5)`,
      [rubroHijoId, verObjetivo, edObjetivo, catInfId, rubroPadreId],
    );
    await pool.query(
      "INSERT INTO comparsa (id, edicion_id, categoria, nombre) VALUES ($1, $2, 'PRIMERA', 'Comparsa P4')",
      [comparsaId, edObjetivo],
    );
    await pool.query(
      "INSERT INTO participante (id, edicion_id, nombre_completo, es_menor) VALUES ($1, $2, 'Persona P4', true)",
      [participanteId, edObjetivo],
    );
    await pool.query(
      "INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, participante_id) VALUES ($1, $2, $3, 'PERSONA', $4)",
      [sujetoId, edObjetivo, comparsaId, participanteId],
    );
    await pool.query(
      "INSERT INTO noche (id, edicion_id, orden, nombre, tipo, estado) VALUES ($1, $2, 1, 'Noche 1', 'COMPETENCIA', 'DRAFT')",
      [nocheId, edObjetivo],
    );
    await pool.query(
      "INSERT INTO orden_presentacion (id, edicion_id, noche_id, comparsa_id, orden_presentacion) VALUES ($1, $2, $3, $4, 1)",
      [pasadaId, edObjetivo, nocheId, comparsaId],
    );
    await pool.query(
      `INSERT INTO orden_desfile_comparsa (edicion_id, version_id, comparsa_id, sujeto_id, rubro_version_id, orden)
       VALUES ($1, $2, $3, $4, $5, 1)`,
      [edObjetivo, verObjetivo, comparsaId, sujetoId, rubroHijoId],
    );
    await pool.query(
      "INSERT INTO designacion_comisario (edicion_id, noche_id, usuario_id, ayudantes) VALUES ($1, $2, $3, ARRAY['Uno','Dos','Tres'])",
      [edObjetivo, nocheId, comisario],
    );
    await pool.query(
      `INSERT INTO marca_desfile (operacion_id, edicion_id, pasada_id, comparsa_id, actor_id, version, tipo, observada_en)
       VALUES ($1, $2, $3, $4, $5, 1, 'PRESENCIA', now())`,
      [randomUUID(), edObjetivo, pasadaId, comparsaId, comisario],
    );
    await pool.query(
      `INSERT INTO control_desfile (operacion_id, edicion_id, noche_id, pasada_id, actor_id, version, tipo, observada_en, datos)
       VALUES ($1, $2, $3, $4, $5, 1, 'INCIDENTE', now(), '{"descripcion":"Prueba P4"}')`,
      [randomUUID(), edObjetivo, nocheId, pasadaId, comisario],
    );
    await pool.query(
      `INSERT INTO documento_comisario (id, edicion_id, noche_id, tipo, version, operacion_id, generado_por, contenido, hash_contenido, contenido_pdf, hash_sha256, tamanio_bytes, content_type)
       VALUES ($1, $2, $3, 'INFORME_NOCHE', 1, $4, $5, '{}'::jsonb, $6, $7, $6, $8, 'application/pdf')`,
      [docId, edObjetivo, nocheId, randomUUID(), comisario, hash, pdf, pdf.length],
    );
    await pool.query(
      `INSERT INTO firma_documento_comisario (documento_id, edicion_id, firmante, referencia, operacion_id, registrada_por)
       VALUES ($1, $2, 'COMISARIO', 'Acta física P4', $3, $4)`,
      [docId, edObjetivo, randomUUID(), comisario],
    );
    await pool.query(
      "INSERT INTO reporte_problema_jurado (jurado_id, noche_id, edicion_id, descripcion) VALUES ($1, $2, $3, 'Prueba P4')",
      [jurado, nocheId, edObjetivo],
    );
    await pool.query(
      "INSERT INTO auditoria (actor_id, operacion, entidad_tipo, entidad_id, edicion_id) VALUES ($1, 'evidencia_p4', 'edicion', $2::text, $2::uuid)",
      [admin, edObjetivo],
    );
    await pool.query(
      "INSERT INTO auditoria (actor_id, operacion, entidad_tipo, entidad_id) VALUES ($1, 'ambigua_p4', 'legacy', 'sin-edicion')",
      [admin],
    );

    const rolEjecutor = `carnavales_p4_del_${randomBytes(6).toString("hex")}`;
    await pool.query(`CREATE ROLE ${rolEjecutor} NOLOGIN IN ROLE carnavales_servicio_eliminar_edicion`);
    await pool.query(`DO $$ BEGIN EXECUTE format('GRANT USAGE ON SCHEMA %I TO ${rolEjecutor}', current_schema()); END $$`);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(`SET LOCAL ROLE ${rolEjecutor}`);
      await client.query("SELECT eliminar_edicion_completa($1::uuid, $2::text)", [edObjetivo, admin]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
      await pool.query(`DO $$ BEGIN EXECUTE format('REVOKE USAGE ON SCHEMA %I FROM ${rolEjecutor}', current_schema()); END $$`).catch(() => {});
      await pool.query(`DROP ROLE IF EXISTS ${rolEjecutor}`).catch(() => {});
    }

    for (const tabla of [
      "categoria_rubro", "rubro_version", "comparsa", "participante", "sujeto_evaluable",
      "orden_presentacion", "orden_desfile_comparsa", "designacion_comisario",
      "marca_desfile", "control_desfile", "documento_comisario",
      "firma_documento_comisario", "reporte_problema_jurado", "noche",
    ]) {
      assert.equal(await contar(pool, tabla), 0, `${tabla} no debe conservar filas de la edición eliminada`);
    }
    const { rows: [hermana] } = await pool.query(
      "SELECT copiada_de_id, fuente FROM version_reglamento WHERE id = $1",
      [verHermana],
    );
    assert.deepEqual(hermana, { copiada_de_id: null, fuente: "Copia" });
    assert.deepEqual(
      (await pool.query("SELECT operacion, edicion_id FROM auditoria ORDER BY operacion")).rows,
      [{ operacion: "ambigua_p4", edicion_id: null }],
    );
    await assert.rejects(
      pool.query("UPDATE auditoria SET operacion = 'alterada' WHERE operacion = 'ambigua_p4'"),
      { code: "23514", message: "AUDITORIA_NO_MODIFICABLE" },
    );
    await assert.rejects(
      pool.query("DELETE FROM auditoria WHERE operacion = 'ambigua_p4'"),
      { code: "23514", message: "AUDITORIA_NO_MODIFICABLE" },
    );
    await assert.rejects(
      pool.query("TRUNCATE TABLE auditoria"),
      { code: "23514", message: "AUDITORIA_NO_TRUNCABLE" },
    );
  });
});

test("concurrencia: abrirNoche y eliminarEdicion sobre la misma edición nunca producen deadlock", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    const edicionId = randomUUID();
    const versionId = randomUUID();
    const espId = randomUUID();
    const comparsaId = randomUUID();
    const sujetoId = randomUUID();
    const rubroId = randomUUID();
    const filaId = randomUUID();
    const nocheId = randomUUID();
    const asigId = randomUUID();

    await pool.query(
      "INSERT INTO edicion (id, nombre, anio, noches_puntuables, estado, creada_por, abierta_en, abierta_por) VALUES ($1, 'Carrera Apertura', 2027, 1, 'OPEN', $2, now(), $2)",
      [edicionId, admin],
    );
    await pool.query(
      "INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por) VALUES ($1, $2, 1, 'BORRADOR', 'Base', $3)",
      [versionId, edicionId, admin],
    );
    await pool.query(
      "INSERT INTO escala_puntaje_version (edicion_id, version_id, minimo, maximo) VALUES ($1, $2, 1, 5)",
      [edicionId, versionId],
    );
    await pool.query(
      "INSERT INTO especialidad (id, edicion_id, codigo, nombre, orden) VALUES ($1, $2, 'E1', 'Baile', 1)",
      [espId, edicionId],
    );
    await pool.query(
      "INSERT INTO comparsa (id, edicion_id, categoria, nombre) VALUES ($1, $2, 'PRIMERA', 'Comparsa 1')",
      [comparsaId, edicionId],
    );
    await pool.query(
      "INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, nombre) VALUES ($1, $2, $3, 'COMPARSA', 'Comparsa 1')",
      [sujetoId, edicionId, comparsaId],
    );
    await pool.query(
      `INSERT INTO rubro_version (id, edicion_id, version_id, codigo, nombre, tipo_sujeto, orden, evaluable, suma_a_comparsa, modalidad_calculo)
       VALUES ($1, $2, $3, 'R1', 'Rubro 1', 'COMPARSA', 1, true, true, 'FIJO_GENERAL')`,
      [rubroId, edicionId, versionId],
    );
    await pool.query(
      "INSERT INTO rubro_especialidad (edicion_id, rubro_version_id, especialidad_id) VALUES ($1, $2, $3)",
      [edicionId, rubroId, espId],
    );
    await pool.query(
      "INSERT INTO fila_planilla (id, edicion_id, especialidad_id, rubro_version_id, sujeto_id, orden, origen) VALUES ($1, $2, $3, $4, $5, 1, 'GENERADA')",
      [filaId, edicionId, espId, rubroId, sujetoId],
    );
    await pool.query(
      "UPDATE version_reglamento SET estado = 'PUBLICADA', publicada_por = $2, publicada_en = now() WHERE id = $1",
      [versionId, admin],
    );
    await pool.query(
      "INSERT INTO noche (id, edicion_id, orden, nombre, tipo, estado) VALUES ($1, $2, 1, 'N1', 'COMPETENCIA', 'DRAFT')",
      [nocheId, edicionId],
    );
    await pool.query(
      "INSERT INTO orden_presentacion (edicion_id, noche_id, comparsa_id, orden_presentacion) VALUES ($1, $2, $3, 1)",
      [edicionId, nocheId, comparsaId],
    );
    await pool.query(
      "INSERT INTO configuracion_planilla_noche (edicion_id, version_id, noche_id, especialidad_id) VALUES ($1, $2, $3, $4)",
      [edicionId, versionId, nocheId, espId],
    );
    await pool.query(
      "INSERT INTO configuracion_planilla_noche_fila (edicion_id, version_id, noche_id, especialidad_id, fila_id, rubro_id, orden) VALUES ($1, $2, $3, $4, $5, $6, 1)",
      [edicionId, versionId, nocheId, espId, filaId, rubroId],
    );
    await pool.query(
      "INSERT INTO asignacion_jurado (id, edicion_id, jurado_id, noche_id, especialidad_id, creada_por) VALUES ($1, $2, $3, $4, $5, $6)",
      [asigId, edicionId, jurado, nocheId, espId, admin],
    );
    await pool.query(
      "INSERT INTO usuario (id, nombre, correo, correo_verificado) VALUES ('u-com-p4-race', 'Comisario', 'com-race@example.test', true)",
    );
    await pool.query(
      "INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial) SELECT 'u-com-p4-race', id, $1, false FROM rol WHERE codigo = 'COMISARIO'",
      [admin],
    );
    await pool.query(
      "INSERT INTO designacion_comisario (edicion_id, noche_id, usuario_id, ayudantes) VALUES ($1, $2, 'u-com-p4-race', ARRAY['Uno','Dos','Tres'])",
      [edicionId, nocheId],
    );

    const [resAbrir, resEliminar] = await Promise.allSettled([
      abrirNoche(pool, { edicionId, nocheId, claveOperacion: randomUUID(), versionId, actorId: admin }),
      eliminarEdicion(pool, { edicionId, actorId: admin }),
    ]);

    for (const r of [resAbrir, resEliminar]) {
      if (r.status === "rejected") assert.notEqual(r.reason?.code, "40P01", "no debe ocurrir deadlock");
    }
    assert.notEqual(resAbrir.status, resEliminar.status, "exactamente una operación debe ganar");

    if (resAbrir.status === "fulfilled") {
      assert.equal(resEliminar.reason?.codigo, "edicion_en_votacion");
      const { rows: [noche] } = await pool.query("SELECT estado FROM noche WHERE id = $1", [nocheId]);
      assert.equal(noche.estado, "OPEN");
      assert.equal(await contar(pool, "instantanea_planillas_esperadas"), 1);
    } else {
      assert.ok(
        ["edicion_inexistente", "noche_inexistente"].includes(resAbrir.reason?.codigo),
        `error inesperado de abrirNoche: ${resAbrir.reason?.codigo}`,
      );
      assert.equal(await contar(pool, "edicion"), 0);
      assert.equal(await contar(pool, "noche"), 0);
      assert.equal(await contar(pool, "instantanea_planillas_esperadas"), 0);
      assert.equal((await pool.query("SELECT 1 FROM auditoria WHERE edicion_id = $1", [edicionId])).rowCount, 0);
    }
  });
});
