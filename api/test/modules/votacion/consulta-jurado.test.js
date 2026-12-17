import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { crearRutasJurado } from "../../../src/modules/votacion/jurado.routes.js";
import { manejarErrores } from "../../../src/http/manejo-errores.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";

const admin = "u-admin-consulta";
const jurado = "u-jurado-consulta";
const otroJurado = "u-jurado-ajeno";
const edicion = "10000000-0000-4000-8000-000000000201";
const version = "20000000-0000-4000-8000-000000000201";
const noche = "30000000-0000-4000-8000-000000000201";
const especialidad = "40000000-0000-4000-8000-000000000201";
const comparsaTemprana = "50000000-0000-4000-8000-000000000201";
const comparsaTarde = "50000000-0000-4000-8000-000000000202";
const rubro = "60000000-0000-4000-8000-000000000201";

async function preparar(pool) {
  await pool.query(
    `INSERT INTO usuario (id, nombre, correo, correo_verificado)
     VALUES ($1, 'Admin', 'admin-consulta@example.test', true),
            ($2, 'Jurado', 'jurado-consulta@example.test', true),
            ($3, 'Otro jurado', 'otro-consulta@example.test', true)`,
    [admin, jurado, otroJurado],
  );
  await pool.query(
    `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
     SELECT u.id, r.id, $1, false
       FROM (VALUES ($2::text, 'JURADO'), ($3::text, 'JURADO')) AS u(id, codigo)
       JOIN rol r ON r.codigo = u.codigo`,
    [admin, jurado, otroJurado],
  );
  await pool.query(
    `INSERT INTO edicion (id, nombre, anio, estado, creada_por)
     VALUES ($1, 'Carnaval 2027', 2027, 'CONFIGURING', $2)`,
    [edicion, admin],
  );
  await pool.query(
    `INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por)
     VALUES ($1, $2, 1, 'BORRADOR', 'reglamento aportado', $3)`,
    [version, edicion, admin],
  );
  await pool.query(
    `INSERT INTO noche (id, edicion_id, orden, nombre, fecha, tipo, estado)
     VALUES ($1, $2, 1, 'Primera noche', '2027-01-30', 'COMPETENCIA', 'DRAFT')`,
    [noche, edicion],
  );
  await pool.query(
    `INSERT INTO especialidad (id, edicion_id, nombre, codigo, orden)
     VALUES ($1, $2, 'Vestuario', 'J1', 1)`,
    [especialidad, edicion],
  );
  await pool.query(
    `INSERT INTO asignacion_jurado (edicion_id, jurado_id, noche_id, especialidad_id, creada_por)
     VALUES ($1, $2, $3, $4, $5)`,
    [edicion, jurado, noche, especialidad, admin],
  );
  await pool.query(
    `INSERT INTO comparsa (id, edicion_id, nombre, categoria, creada_en)
     VALUES ($1, $3, 'Tarde', 'PRIMERA', '2027-01-02T10:00:00Z'),
            ($2, $3, 'Temprana', 'AGRUPACION', '2027-01-01T10:00:00Z')`,
    [comparsaTarde, comparsaTemprana, edicion],
  );
  await pool.query(
    `INSERT INTO rubro_version
       (id, edicion_id, version_id, codigo, nombre, tipo_sujeto, tipo_rubro,
        nominados_maximos, evaluable, orden, modalidad_calculo, suma_a_comparsa)
     VALUES ($1, $2, $3, 'R1', 'Traje', 'TRAJE', 'ALEATORIO', 3, true, 1, 'ALEATORIO', false)`,
    [rubro, edicion, version],
  );
  await pool.query(
    `INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id)
     VALUES ($1, $2, $3)`,
    [rubro, especialidad, edicion],
  );
  await pool.query(
    `INSERT INTO escala_puntaje_version (version_id, edicion_id, minimo, maximo)
     VALUES ($1, $2, 1, 5)`,
    [version, edicion],
  );
  await pool.query(
    `UPDATE version_reglamento
        SET estado = 'PUBLICADA', publicada_por = $2, publicada_en = CURRENT_TIMESTAMP
      WHERE id = $1`,
    [version, admin],
  );
}

async function conServidor(pool, run) {
  const app = express();
  const obtenerSesion = async (request) => {
    const id = request.headers["x-usuario-prueba"];
    return id ? { user: { id } } : null;
  };
  app.use("/api/jurado", crearRutasJurado({ pool, obtenerSesion }));
  app.use(manejarErrores);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}/api/jurado`;
  try {
    await run(base);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
}

async function pedir(base, ruta, { actor = jurado, metodo = "GET", cuerpo } = {}) {
  const headers = {};
  if (actor) headers["x-usuario-prueba"] = actor;
  if (cuerpo !== undefined) headers["content-type"] = "application/json";
  const respuesta = await fetch(`${base}${ruta}`, {
    method: metodo,
    headers,
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const texto = await respuesta.text();
  return { status: respuesta.status, cuerpo: texto ? JSON.parse(texto) : null, headers: respuesta.headers };
}

test("contextos incluye la fecha de la noche para ocultar jornadas pasadas", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(pool, async (base) => {
      const respuesta = await pedir(base, "/contextos");
      assert.equal(respuesta.status, 200);
      assert.equal(respuesta.headers.get("cache-control"), "no-store");
      assert.equal(respuesta.cuerpo.items[0].noche.fecha, "2027-01-30");
    });
  });
});

test("el jurado consulta el orden efectivo y el reglamento solo si tiene asignación activa", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(pool, async (base) => {
      const orden = await pedir(base, `/orden-pasada/${noche}`);
      assert.equal(orden.status, 200);
      assert.equal(orden.cuerpo.nocheNombre, "Primera noche");
      assert.deepEqual(orden.cuerpo.items.map((item) => item.nombre), ["Temprana", "Tarde"]);
      assert.ok(orden.cuerpo.items.every((item) => item.ordenPorDefecto));

      assert.equal((await pedir(base, `/orden-pasada/${noche}`, { actor: otroJurado })).status, 404);
      assert.equal((await pedir(base, "/orden-pasada/no-es-uuid")).status, 404);
      assert.equal((await pedir(base, `/orden-pasada/${noche}`, { actor: null })).status, 401);

      const reglamento = await pedir(base, `/reglamento/${edicion}`);
      assert.equal(reglamento.status, 200);
      assert.equal(reglamento.cuerpo.version.estado, "PUBLICADA");
      assert.deepEqual(reglamento.cuerpo.rubros.map((item) => item.nombre), ["Traje"]);
      assert.deepEqual(reglamento.cuerpo.escala, { minimo: 1, maximo: 5 });
      assert.equal((await pedir(base, `/reglamento/${edicion}`, { actor: otroJurado })).status, 404);
    });
  });
});

test("el reporte de problema exige descripción válida y queda asociado al jurado de la sesión", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(pool, async (base) => {
      const invalido = await pedir(base, "/reportes-problema", {
        metodo: "POST",
        cuerpo: { descripcion: "   " },
      });
      assert.equal(invalido.status, 400);
      assert.equal(invalido.cuerpo.error, "descripcion_invalida");

      const creado = await pedir(base, "/reportes-problema", {
        metodo: "POST",
        cuerpo: { descripcion: "  No carga la planilla  ", nocheId: noche, juradoId: "otro" },
      });
      assert.equal(creado.status, 201);
      assert.ok(creado.cuerpo.id);

      const { rows } = await pool.query(
        "SELECT jurado_id, noche_id, descripcion FROM reporte_problema_jurado WHERE id = $1",
        [creado.cuerpo.id],
      );
      assert.deepEqual(rows, [{
        jurado_id: jurado,
        noche_id: noche,
        descripcion: "No carga la planilla",
      }]);
      assert.equal((await pedir(base, "/reportes-problema", {
        metodo: "POST",
        actor: null,
        cuerpo: { descripcion: "sin sesión" },
      })).status, 401);
    });
  });
});
