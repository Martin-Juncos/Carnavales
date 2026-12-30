import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { crearRutasComisario } from "../../../src/modules/comisario/comisario.routes.js";
import { crearRutasJurado } from "../../../src/modules/votacion/jurado.routes.js";
import { crearRutasEscribano } from "../../../src/modules/escribano/escribano.routes.js";
import { crearRutasResultados } from "../../../src/modules/resultados/resultados.routes.js";
import { crearRutasConsultaActas } from "../../../src/modules/actas/actas-resultados.routes.js";
import { manejarErrores } from "../../../src/http/manejo-errores.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";

const admin = "u-admin";
const comisario = "u-comisario";
const escribano = "u-escribano";
const jurado = "u-jurado";

// Rutas que, por diseño, solo puede alcanzar el Jurado (sus propias notas),
// el Escribano (supervisión, penalizaciones, actas) o Escribano/Administrador
// (resultados y puntajes). Ninguna debe ser alcanzable por el Comisario.
function rutasProtegidas(edicionId, nocheId) {
  const actaId = randomUUID();
  return [
    ["Jurado · contextos", `/api/jurado/contextos`],
    ["Jurado · planilla", `/api/jurado/planillas/${randomUUID()}`],
    ["Jurado · abrir edición", `/api/jurado/planillas/${randomUUID()}/abrir-edicion`, "POST"],
    ["Escribano · penalizaciones", `/api/escribano/ediciones/${edicionId}/penalizaciones`],
    ["Escribano · contexto de penalizaciones", `/api/escribano/ediciones/${edicionId}/penalizaciones/contexto`],
    ["Escribano · supervisión de noche", `/api/escribano/ediciones/${edicionId}/noches/${nocheId}/supervision`],
    ["Escribano · actas de jornada", `/api/escribano/ediciones/${edicionId}/noches/${nocheId}/actas`],
    ["Escribano · descarga de acta de jornada", `/api/escribano/ediciones/${edicionId}/noches/${nocheId}/actas/${actaId}/descargar`],
    ["Resultados · consulta", `/api/resultados/ediciones/${edicionId}`],
    ["Resultados · puntajes detallados", `/api/resultados/ediciones/${edicionId}/puntajes`],
    ["Resultados · actas", `/api/resultados/ediciones/${edicionId}/actas`],
    ["Resultados · descarga de acta PDF", `/api/resultados/ediciones/${edicionId}/actas/${actaId}/pdf/descargar`],
  ];
}

async function conApp(pool, run) {
  const app = express();
  const obtenerSesion = async (req) => {
    const id = req.get("x-usuario-prueba");
    return id ? { user: { id } } : null;
  };
  app.use("/api/comisario", crearRutasComisario({ pool, obtenerSesion }));
  app.use("/api/jurado", crearRutasJurado({ pool, obtenerSesion }));
  app.use("/api/escribano", crearRutasEscribano({ pool, obtenerSesion }));
  app.use("/api/resultados", crearRutasResultados({ pool, obtenerSesion }), crearRutasConsultaActas({ pool, obtenerSesion }));
  app.use(manejarErrores);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await run(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("Fase 07: el Comisario no obtiene notas ni PDF de jurados por URL directa", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    const edicionId = randomUUID();
    const nocheId = randomUUID();
    await pool.query(
      `INSERT INTO usuario (id, nombre, correo, correo_verificado) VALUES
         ($1,'Admin','admin@example.test',true),
         ($2,'Comisario','comisario@example.test',true),
         ($3,'Escribano','escribano@example.test',true),
         ($4,'Jurado','jurado@example.test',true)`,
      [admin, comisario, escribano, jurado],
    );
    await pool.query(
      `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
       SELECT $1, r.id, NULL, true FROM rol r WHERE r.codigo = 'ADMINISTRADOR'`,
      [admin],
    );
    for (const [usuario, rol] of [[comisario, "COMISARIO"], [escribano, "ESCRIBANO"], [jurado, "JURADO"]]) {
      await pool.query(
        `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
         SELECT $1, r.id, $3, false FROM rol r WHERE r.codigo = $2`,
        [usuario, rol, admin],
      );
    }
    await pool.query(
      "INSERT INTO edicion (id, nombre, anio, estado, creada_por) VALUES ($1,'Goya',2027,'CONFIGURING',$2)",
      [edicionId, admin],
    );
    await pool.query(
      "INSERT INTO noche (id, edicion_id, orden, nombre, tipo, cuenta_para_puntaje) VALUES ($1,$2,1,'Primera','COMPETENCIA',true)",
      [nocheId, edicionId],
    );
    await pool.query(
      "INSERT INTO designacion_comisario (edicion_id, noche_id, usuario_id, ayudantes) VALUES ($1,$2,$3,ARRAY['Eva','Luz','Leo'])",
      [edicionId, nocheId, comisario],
    );

    await conApp(pool, async (base) => {
      const pedir = (ruta, { actor, metodo = "GET" } = {}) => fetch(new URL(ruta, base), {
        method: metodo,
        headers: {
          ...(actor ? { "x-usuario-prueba": actor } : {}),
          ...(metodo === "POST" ? { "content-type": "application/json" } : {}),
        },
        ...(metodo === "POST" ? { body: "{}" } : {}),
      });

      // Sanidad: la sesión del Comisario es válida y su propia ruta funciona.
      const propia = await pedir("/api/comisario/noches", { actor: comisario });
      assert.equal(propia.status, 200);
      assert.equal((await propia.json()).items.length, 1);

      for (const [nombre, ruta, metodo] of rutasProtegidas(edicionId, nocheId)) {
        // Sin sesión: 401. Con sesión de Comisario: 403, sin contenido sensible.
        const anonima = await pedir(ruta, { metodo });
        assert.equal(anonima.status, 401, `${nombre} debería exigir sesión`);

        const respuesta = await pedir(ruta, { actor: comisario, metodo });
        assert.equal(respuesta.status, 403, `${nombre} no debería ser accesible para el Comisario`);
        assert.match(respuesta.headers.get("content-type") ?? "", /application\/json/);
        const texto = await respuesta.text();
        assert.deepEqual(JSON.parse(texto), { error: "sin_permiso" }, `${nombre} filtró contenido`);
        assert.ok(!texto.includes("%PDF"), `${nombre} filtró un PDF`);
      }

      // Sanidad: las mismas rutas no están muertas; otros roles sí las alcanzan.
      assert.equal((await pedir("/api/jurado/contextos", { actor: jurado })).status, 200);
      assert.equal((await pedir("/api/escribano/ediciones", { actor: escribano })).status, 200);
      assert.notEqual((await pedir("/api/resultados/ediciones/" + edicionId, { actor: admin })).status, 403);
    });
  });
});
