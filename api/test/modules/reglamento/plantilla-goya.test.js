import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { crearRutasAdminReglamento } from "../../../src/modules/reglamento/admin-reglamento.routes.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

// Plantilla Goya: precarga editable de un reglamento en BORRADOR.
// Requiere TEST_DATABASE_URL (base descartable); sin ella se omiten.

const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";

const admin = "u-admin";
const jurado = "u-jurado";
const edicion = "10000000-0000-0000-0000-000000000027";
const version = "30000000-0000-0000-0000-000000000001";
const ruta = `/${edicion}/versiones/${version}/plantilla-goya`;
const checklistRuta = `/${edicion}/versiones/${version}/checklist-publicacion`;

async function preparar(pool, { estado = "BORRADOR", fuente = "Borrador de prueba" } = {}) {
  await pool.query(
    `INSERT INTO usuario (id, nombre, correo, correo_verificado)
     VALUES ($1, 'Admin', 'admin@example.test', true), ($2, 'Jurado', 'jurado@example.test', true)`,
    [admin, jurado],
  );
  await pool.query(
    `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
     SELECT u.id, r.id, $1, false
       FROM (VALUES ($2::text, 'ADMINISTRADOR'), ($3::text, 'JURADO')) AS u(id, codigo)
       JOIN rol r ON r.codigo = u.codigo`,
    [admin, admin, jurado],
  );
  await pool.query(
    `INSERT INTO edicion (id, nombre, anio, estado, creada_por)
     VALUES ($1, 'Carnaval 2027', 2027, 'CONFIGURING', $2)`,
    [edicion, admin],
  );
  await pool.query(
    `INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por)
     VALUES ($1, $2, 1, 'BORRADOR', $3, $4)`,
    [version, edicion, fuente, admin],
  );
  if (estado === "PUBLICADA") {
    await pool.query(
      `UPDATE version_reglamento
          SET estado = 'PUBLICADA', publicada_por = $2, publicada_en = CURRENT_TIMESTAMP
        WHERE id = $1`,
      [version, admin],
    );
  }
}

function appReglamento(pool) {
  const app = express();
  app.use(
    "/api/admin/ediciones",
    crearRutasAdminReglamento({
      pool,
      obtenerSesion: async (request) => {
        const usuarioId = request.headers["x-usuario-prueba"];
        return usuarioId ? { user: { id: usuarioId } } : null;
      },
    }),
  );
  app.use((_error, _req, res, _next) => res.status(500).json({ error: "interno" }));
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

async function pedir(base, destino, { metodo = "GET", usuario = admin, cuerpo } = {}) {
  const cabeceras = {};
  if (usuario) cabeceras["x-usuario-prueba"] = usuario;
  if (cuerpo !== undefined) cabeceras["content-type"] = "application/json";
  const respuesta = await fetch(`${base}/api/admin/ediciones${destino}`, {
    method: metodo,
    headers: cabeceras,
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const texto = await respuesta.text();
  return { status: respuesta.status, cuerpo: texto === "" ? null : JSON.parse(texto) };
}

const resumenEsperado = {
  categorias: 3,
  rubrosGenerales: 8,
  subrubros: 23,
  premiaciones: 24,
  adicionales: 9,
  especialidades: 3,
};

test("un ADMINISTRADOR aplica la plantilla y recibe el resumen del catálogo", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appReglamento(pool), async (base) => {
      const respuesta = await pedir(base, ruta, { metodo: "POST", cuerpo: {} });
      assert.equal(respuesta.status, 200);
      assert.equal(respuesta.cuerpo.aplicada, true);
      assert.deepEqual(respuesta.cuerpo.resumen, resumenEsperado);

      const { rows: [datos] } = await pool.query(
        `SELECT
           (SELECT fuente FROM version_reglamento WHERE id = $1) AS fuente,
           (SELECT count(*)::int FROM categoria_rubro WHERE version_id = $1) AS categorias,
           (SELECT count(*)::int FROM rubro_version WHERE version_id = $1) AS rubros,
           (SELECT count(*)::int FROM rubro_version WHERE version_id = $1 AND padre_id IS NOT NULL) AS subrubros,
           (SELECT count(*)::int FROM rubro_especialidad re
              JOIN rubro_version rv ON rv.id = re.rubro_version_id
             WHERE rv.version_id = $1) AS asociaciones,
           (SELECT count(*)::int FROM auditoria
             WHERE operacion = 'plantilla_goya_aplicada' AND entidad_id = $2::text) AS auditorias`,
        [version, version],
      );
      assert.equal(datos.fuente, "GOYA_BASE_V1");
      assert.equal(datos.categorias, 3);
      assert.equal(datos.rubros, 62);
      assert.equal(datos.subrubros, 23);
      assert.equal(datos.asociaciones, 36 + 22 + 9);
      assert.equal(datos.auditorias, 1);

      const { rows: [escala] } = await pool.query(
        "SELECT minimo, maximo FROM escala_puntaje_version WHERE version_id = $1",
        [version],
      );
      assert.equal(escala.minimo, 1);
      assert.equal(escala.maximo, 5);
    });
  });
});

test("la plantilla respeta las categorías, los tipos y los puestos del catálogo", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appReglamento(pool), async (base) => {
      const respuesta = await pedir(base, ruta, { metodo: "POST" });
      assert.equal(respuesta.status, 200);

      const { rows } = await pool.query(
        `SELECT rv.codigo, rv.nombre, rv.tipo_sujeto, rv.modalidad_calculo, rv.tipo_rubro,
                rv.suma_a_comparsa, rv.puestos_premiados, rv.nominados_maximos,
                rv.nominados_maximos_por_comparsa, c.nombre AS categoria
           FROM rubro_version rv
           JOIN categoria_rubro c ON c.id = rv.categoria_id
          WHERE rv.version_id = $1
          ORDER BY rv.orden`,
        [version],
      );
      const porCodigo = new Map(rows.map((fila) => [fila.codigo, fila]));
      assert.deepEqual(
        [...new Set(rows.map((fila) => fila.categoria))].sort(),
        ["A revisar", "Premiaciones individuales", "Rubros generales"],
      );

      assert.equal(porCodigo.get("vestuario").modalidad_calculo, "FIJO_GENERAL");
      assert.equal(porCodigo.get("vestuario").suma_a_comparsa, true);
      assert.equal(porCodigo.get("vestuario").tipo_sujeto, "COMPARSA");
      assert.equal(porCodigo.get("vestuario_diseno_general").modalidad_calculo, null);
      assert.equal(porCodigo.get("carro_alegorico").tipo_sujeto, "CARRO");
      assert.equal(porCodigo.get("bateria_armonia").tipo_sujeto, "BATERIA");
      assert.equal(rows.some(r => /princesa/i.test(r.nombre)), false);
      assert.equal(porCodigo.get("carro_alegorico_impacto_visual").tipo_sujeto, "CARRO");
      assert.equal(porCodigo.get("carroza_reina_impacto_visual").tipo_sujeto, "CARROZA_REINA");
      assert.equal(porCodigo.get("bateria_ecualizacion").tipo_sujeto, "BATERIA");
      assert.equal(porCodigo.get("tema_inedito_letra").tipo_sujeto, "TEMA_INEDITO");
      assert.equal(porCodigo.get("puesta_en_escena").modalidad_calculo, "FIJO_GENERAL");

      const reina = porCodigo.get("reina_del_carnaval");
      assert.equal(reina.modalidad_calculo, "ALEATORIO");
      assert.equal(reina.tipo_rubro, "ALEATORIO");
      assert.equal(reina.suma_a_comparsa, false);
      assert.equal(reina.nominados_maximos_por_comparsa, 1);
      assert.equal(reina.puestos_premiados, 3);
      assert.equal(porCodigo.get("pareja_de_baile").tipo_sujeto, "PAREJA");
      assert.equal(porCodigo.get("mejor_traje_femenino").tipo_sujeto, "TRAJE");
      assert.equal(porCodigo.get("mejor_grupo").tipo_sujeto, "GRUPO");
      assert.equal(porCodigo.get("rubro_aleatorio").nominados_maximos, 4);
      assert.equal(porCodigo.get("rubro_aleatorio").categoria, "A revisar");
    });
  });
});

test("un segundo POST no duplica la plantilla y devuelve ya_aplicada", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appReglamento(pool), async (base) => {
      const primera = await pedir(base, ruta, { metodo: "POST", cuerpo: {} });
      const segunda = await pedir(base, ruta, { metodo: "POST", cuerpo: {} });
      assert.equal(primera.status, 200);
      assert.equal(segunda.status, 200);
      assert.equal(segunda.cuerpo.aplicada, false);
      assert.equal(segunda.cuerpo.razon, "ya_aplicada");
      assert.deepEqual(segunda.cuerpo.resumen, resumenEsperado);

      const { rows: [datos] } = await pool.query(
        `SELECT (SELECT count(*)::int FROM rubro_version WHERE version_id = $1) AS rubros,
                (SELECT count(*)::int FROM auditoria
                  WHERE operacion = 'plantilla_goya_aplicada' AND entidad_id = $2::text) AS auditorias`,
        [version, version],
      );
      assert.equal(datos.rubros, 62);
      assert.equal(datos.auditorias, 1);
    });
  });
});

test("un visitante anónimo y un jurado no pueden aplicar la plantilla", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appReglamento(pool), async (base) => {
      const anonimo = await pedir(base, ruta, { metodo: "POST", usuario: null, cuerpo: {} });
      assert.equal(anonimo.status, 401);

      const juradoRespuesta = await pedir(base, ruta, { metodo: "POST", usuario: jurado, cuerpo: {} });
      assert.equal(juradoRespuesta.status, 403);

      const { rows: [datos] } = await pool.query(
        "SELECT fuente FROM version_reglamento WHERE id = $1",
        [version],
      );
      assert.notEqual(datos.fuente, "GOYA_BASE_V1");
    });
  });
});

test("una versión que no está en BORRADOR responde 409 version_no_borrador", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool, { estado: "PUBLICADA", fuente: "Publicada" });
    await conServidor(appReglamento(pool), async (base) => {
      const respuesta = await pedir(base, ruta, { metodo: "POST", cuerpo: {} });
      assert.equal(respuesta.status, 409);
      assert.equal(respuesta.cuerpo.error, "version_no_borrador");
    });
  });
});

test("un borrador no vacío queda intacto y sin auditoría de plantilla", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await pool.query(
      `INSERT INTO rubro_version (id, version_id, edicion_id, codigo, nombre, tipo_sujeto, orden, modalidad_calculo)
       VALUES ('70000000-0000-0000-0000-000000000001', $1, $2, 'vestuario', 'Vestuario previo', 'COMPARSA', 100, 'FIJO_GENERAL')`,
      [version, edicion],
    );
    await conServidor(appReglamento(pool), async (base) => {
      const respuesta = await pedir(base, ruta, { metodo: "POST", cuerpo: {} });
      assert.equal(respuesta.status, 409);
      assert.equal(respuesta.cuerpo.error, "plantilla_no_vacia");

      const { rows: [datos] } = await pool.query(
        `SELECT
           (SELECT fuente FROM version_reglamento WHERE id = $1) AS fuente,
           (SELECT count(*)::int FROM categoria_rubro WHERE version_id = $1) AS categorias,
           (SELECT count(*)::int FROM rubro_version WHERE version_id = $1) AS rubros,
           (SELECT count(*)::int FROM escala_puntaje_version WHERE version_id = $1) AS escalas,
           (SELECT count(*)::int FROM auditoria
             WHERE operacion = 'plantilla_goya_aplicada' AND entidad_id = $2::text) AS auditorias`,
        [version, version],
      );
      assert.equal(datos.fuente, "Borrador de prueba");
      assert.equal(datos.categorias, 0);
      assert.equal(datos.rubros, 1);
      assert.equal(datos.escalas, 0);
      assert.equal(datos.auditorias, 0);
    });
  });
});

test("un fallo de inserción posterior a las categorías revierte toda la carga", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async pool => {
    await preparar(pool);
    await pool.query(`ALTER TABLE rubro_version ADD CONSTRAINT fallo_prueba CHECK (codigo <> 'bateria')`);
    await conServidor(appReglamento(pool), async base => {
      const respuesta = await fetch(`${base}/api/admin/ediciones${ruta}`, {
        method: "POST", headers: { "x-usuario-prueba": admin },
      });
      assert.equal(respuesta.status, 500);
      for (const tabla of ["categoria_rubro", "rubro_version", "auditoria"]) {
        assert.equal((await pool.query(`SELECT 1 FROM ${tabla} WHERE edicion_id=$1`, [edicion])).rowCount, 0);
      }
    });
  });
});

test("la plantilla reutiliza especialidades existentes de la edición", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await pool.query(
      `INSERT INTO especialidad (id, edicion_id, nombre, codigo, orden)
       VALUES ('40000000-0000-0000-0000-000000000001', $1, 'Vestuario', 'J1', 1),
              ('40000000-0000-0000-0000-000000000002', $1, 'Coreografía', 'J2', 2),
              ('40000000-0000-0000-0000-000000000003', $1, 'Música', 'J3', 3)`,
      [edicion],
    );
    await conServidor(appReglamento(pool), async (base) => {
      const respuesta = await pedir(base, ruta, { metodo: "POST", cuerpo: {} });
      assert.equal(respuesta.status, 200);

      const { rows: [datos] } = await pool.query(
        `SELECT (SELECT count(*)::int FROM especialidad WHERE edicion_id = $1) AS especialidades,
                (SELECT count(DISTINCT re.especialidad_id)::int
                   FROM rubro_especialidad re
                   JOIN rubro_version rv ON rv.id = re.rubro_version_id
                  WHERE rv.version_id = $2) AS vinculadas`,
        [edicion, version],
      );
      assert.equal(datos.especialidades, 3);
      assert.equal(datos.vinculadas, 3);
    });
  });
});

test("el checklist advierte sobre los rubros a revisar sin bloquear la publicación", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appReglamento(pool), async (base) => {
      const aplicada = await pedir(base, ruta, { metodo: "POST", cuerpo: {} });
      assert.equal(aplicada.status, 200);

      const checklist = await pedir(base, checklistRuta);
      assert.equal(checklist.status, 200);
      assert.deepEqual(checklist.cuerpo.bloqueantes.map(item => item.codigo), []);
      assert.ok(checklist.cuerpo.advertencias.some(item => item.codigo === "plantilla_goya_sin_nominados"));
      const advertencia = checklist.cuerpo.advertencias.find(
        (item) => item.codigo === "plantilla_goya_pendiente_revision",
      );
      assert.ok(advertencia, "debe existir la advertencia de rubros pendientes");
      assert.match(advertencia.mensaje, /9 rubros/);
      assert.match(advertencia.mensaje, /premios derivados|competencias separadas/);
      assert.ok(
        checklist.cuerpo.bloqueantes.every(
          (item) => item.codigo !== "plantilla_goya_pendiente_revision",
        ),
      );
    });
  });
});
