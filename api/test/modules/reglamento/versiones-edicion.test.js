import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { crearRutasAdminPlanilla } from "../../../src/modules/reglamento/admin-planilla.routes.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

// Verifica la creación de una versión nueva desde una publicada, con base descartable.
const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";

const admin = "u-admin";
const edicion = "10000000-0000-0000-0000-000000000027";
const publicada = "30000000-0000-0000-0000-000000000001";
const noche = "20000000-0000-0000-0000-000000000001";
const especialidad = "40000000-0000-0000-0000-000000000001";
const comparsa = "50000000-0000-0000-0000-000000000001";
const sujeto = "60000000-0000-0000-0000-000000000001";
const rubro = "70000000-0000-0000-0000-000000000001";
const categoria = "80000000-0000-0000-0000-000000000001";
const fila = "90000000-0000-0000-0000-000000000001";

async function preparar(pool) {
  await pool.query(
    `INSERT INTO usuario (id, nombre, correo, correo_verificado)
     VALUES ($1, 'Admin', 'admin@example.test', true)`,
    [admin],
  );
  await pool.query(
    `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
     SELECT $1, r.id, $1, false FROM rol r WHERE r.codigo = 'ADMINISTRADOR'`,
    [admin],
  );
  await pool.query(
    `INSERT INTO edicion (id, nombre, anio, estado, creada_por, abierta_por, abierta_en)
     VALUES ($1, 'Carnaval 2027', 2027, 'OPEN', $2, $2, CURRENT_TIMESTAMP)`,
    [edicion, admin],
  );
  await pool.query(
    `INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por)
     VALUES ($1, $2, 1, 'BORRADOR', 'Reglamento', $3)`,
    [publicada, edicion, admin],
  );
  await pool.query(
    `INSERT INTO escala_puntaje_version (version_id, edicion_id, minimo, maximo)
     VALUES ($1, $2, 1, 5)`,
    [publicada, edicion],
  );
  await pool.query(
    `INSERT INTO especialidad (id, edicion_id, nombre, codigo, orden)
     VALUES ($1, $2, 'Batería', 'J3', 1)`,
    [especialidad, edicion],
  );
  await pool.query(
    `INSERT INTO comparsa (id, edicion_id, nombre, categoria)
     VALUES ($1, $2, 'Alfa', 'PRIMERA')`,
    [comparsa, edicion],
  );
  await pool.query(
    `INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, nombre)
     VALUES ($1, $2, $3, 'BATERIA', 'Alfa')`,
    [sujeto, edicion, comparsa],
  );
  await pool.query(
    `INSERT INTO categoria_rubro (id, version_id, edicion_id, nombre, orden, es_infantil)
     VALUES ($1, $2, $3, 'Batería', 1, false),
            ('50000000-0000-0000-0000-000000000098', $2, $3, 'Menores', 2, true)`,
    [categoria, publicada, edicion],
  );
  await pool.query(
    `INSERT INTO rubro_version (id, version_id, edicion_id, codigo, nombre, tipo_sujeto, categoria_id, orden, modalidad_calculo)
     VALUES ($1, $2, $3, 'B1', 'Batería', 'BATERIA', $4, 1, 'FIJO_GENERAL')`,
    [rubro, publicada, edicion, categoria],
  );
  await pool.query(
    `INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id)
     VALUES ($1, $2, $3)`,
    [rubro, especialidad, edicion],
  );
  await pool.query(
    `INSERT INTO fila_planilla (id, edicion_id, rubro_version_id, sujeto_id, especialidad_id, origen, orden)
     VALUES ($1, $2, $3, $4, $5, 'GENERADA', 1)`,
    [fila, edicion, rubro, sujeto, especialidad],
  );
  await pool.query(
    `UPDATE version_reglamento
        SET estado = 'PUBLICADA', publicada_por = $2, publicada_en = CURRENT_TIMESTAMP
      WHERE id = $1`,
    [publicada, admin],
  );
}

function appVersiones(pool) {
  const app = express();
  app.use(
    "/api/admin/ediciones",
    crearRutasAdminPlanilla({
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

async function pedir(base, ruta, { metodo = "GET", usuario = admin, cuerpo } = {}) {
  const cabeceras = {};
  if (usuario) cabeceras["x-usuario-prueba"] = usuario;
  if (cuerpo !== undefined) cabeceras["content-type"] = "application/json";
  const respuesta = await fetch(`${base}/api/admin/ediciones${ruta}`, {
    method: metodo,
    headers: cabeceras,
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const texto = await respuesta.text();
  return { status: respuesta.status, cuerpo: texto === "" ? null : JSON.parse(texto) };
}

test(
  "crea un borrador copiando la versión publicada y bloquea una segunda copia",
  { skip },
  async () => withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    const app = appVersiones(pool);
    await conServidor(app, async (base) => {
      const primera = await pedir(base, `/${edicion}/versiones`, {
        metodo: "POST", cuerpo: { fuenteVersionId: publicada },
      });
      assert.equal(primera.status, 201);
      assert.equal(primera.cuerpo.numero, 2);
      assert.equal(primera.cuerpo.estado, "BORRADOR");
      assert.equal(primera.cuerpo.copiadaDe, publicada);
      assert.equal(primera.cuerpo.resumen.rubros, 1);
      assert.equal(primera.cuerpo.resumen.filas, 1);
      assert.equal(primera.cuerpo.resumen.escalas, 1);

      const { rows: [nueva] } = await pool.query(
        "SELECT id FROM version_reglamento WHERE numero = 2 AND edicion_id = $1",
        [edicion],
      );
      const { rows: rubros } = await pool.query(
        "SELECT id, categoria_id, modalidad_calculo FROM rubro_version WHERE version_id = $1", [nueva.id],
      );
      assert.equal(rubros.length, 1);
      assert.notEqual(rubros[0].id, rubro);
      assert.equal(rubros[0].modalidad_calculo, "FIJO_GENERAL");
      assert.notEqual(rubros[0].categoria_id, categoria);
      const { rows: catsCopiadas } = await pool.query(
        "SELECT nombre, es_infantil FROM categoria_rubro WHERE version_id = $1 ORDER BY orden",
        [nueva.id],
      );
      assert.deepEqual(catsCopiadas, [
        { nombre: "Batería", es_infantil: false },
        { nombre: "Menores", es_infantil: true },
      ]);
      const { rows: filas } = await pool.query(
        "SELECT id FROM fila_planilla WHERE rubro_version_id = $1", [rubros[0].id],
      );
      assert.equal(filas.length, 1);
      assert.notEqual(filas[0].id, fila);
      const { rows: [original] } = await pool.query(
        "SELECT estado FROM version_reglamento WHERE id = $1", [publicada],
      );
      assert.equal(original.estado, "PUBLICADA");

      const segunda = await pedir(base, `/${edicion}/versiones`, {
        metodo: "POST", cuerpo: { fuenteVersionId: publicada },
      });
      assert.equal(segunda.status, 409);
      assert.equal(segunda.cuerpo.error, "borrador_existente");
    });
  }),
);

test(
  "bloquea la copia con una jornada abierta y con un identificador inválido",
  { skip },
  async () => withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await pool.query(
      `INSERT INTO noche (id, edicion_id, orden, nombre, tipo, estado)
       VALUES ($1, $2, 1, 'Primera noche', 'COMPETENCIA', 'DRAFT')`,
      [noche, edicion],
    );
    await pool.query(
      `UPDATE noche SET estado = 'OPEN', abierta_en = CURRENT_TIMESTAMP WHERE id = $1`,
      [noche],
    );
    const app = appVersiones(pool);
    await conServidor(app, async (base) => {
      const abierta = await pedir(base, `/${edicion}/versiones`, {
        metodo: "POST", cuerpo: { fuenteVersionId: publicada },
      });
      assert.equal(abierta.status, 409);
      assert.equal(abierta.cuerpo.error, "noche_abierta");

      const invalida = await pedir(base, `/${edicion}/versiones`, {
        metodo: "POST", cuerpo: { fuenteVersionId: "no-uuid" },
      });
      assert.equal(invalida.status, 400);
      assert.equal(invalida.cuerpo.error, "fuente_invalida");
    });
  }),
);

test(
  "preserva la jerarquía padre_id y el indicador evaluable al copiar una versión",
  { skip },
  async () => withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    const rubroPadre = "70000000-0000-0000-0000-000000000010";
    const rubroHijo = "70000000-0000-0000-0000-000000000011";
    const rubroInfo = "70000000-0000-0000-0000-000000000012";
    await pool.query("ALTER TABLE rubro_version DISABLE TRIGGER ALL");
    await pool.query(
      `INSERT INTO rubro_version (id, version_id, edicion_id, codigo, nombre, tipo_sujeto, evaluable, orden)
       VALUES
         ($1, $4, $5, 'PADRE', 'Rubro Padre', 'BATERIA', false, 2),
         ($2, $4, $5, 'HIJO', 'Subítem Hijo', 'BATERIA', true, 3),
         ($3, $4, $5, 'INFO', 'Fila informativa', 'BATERIA', false, 4)`,
      [rubroPadre, rubroHijo, rubroInfo, publicada, edicion],
    );
    await pool.query("UPDATE rubro_version SET padre_id = $1 WHERE id = $2", [rubroPadre, rubroHijo]);
    await pool.query("ALTER TABLE rubro_version ENABLE TRIGGER ALL");

    const app = appVersiones(pool);
    await conServidor(app, async (base) => {
      const res = await pedir(base, `/${edicion}/versiones`, {
        metodo: "POST", cuerpo: { fuenteVersionId: publicada },
      });
      assert.equal(res.status, 201);

      const { rows: [nueva] } = await pool.query(
        "SELECT id FROM version_reglamento WHERE numero = 2 AND edicion_id = $1",
        [edicion],
      );
      const { rows: copiados } = await pool.query(
        "SELECT id, codigo, padre_id, evaluable FROM rubro_version WHERE version_id = $1 ORDER BY orden",
        [nueva.id],
      );
      const porCodigo = new Map(copiados.map((r) => [r.codigo, r]));
      assert.equal(porCodigo.get("PADRE").evaluable, false);
      assert.equal(porCodigo.get("PADRE").padre_id, null);
      assert.equal(porCodigo.get("HIJO").evaluable, true);
      assert.equal(porCodigo.get("HIJO").padre_id, porCodigo.get("PADRE").id);
      assert.equal(porCodigo.get("INFO").evaluable, false);
    });
  }),
);
