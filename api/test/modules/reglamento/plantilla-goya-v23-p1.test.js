import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { crearRutasAdminReglamento } from "../../../src/modules/reglamento/admin-reglamento.routes.js";
import { crearRutasJurado } from "../../../src/modules/votacion/jurado.routes.js";
import { manejarErrores } from "../../../src/http/manejo-errores.js";
import {
  contrastarMatrizPlantillaV23,
  resumenPlantillaGoya,
  FUENTE_GOYA_V2_3,
} from "../../../src/modules/reglamento/plantilla-goya.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";

const admin = "u-admin-p1";
const jBaile = "u-jurado-baile";
const jVestuario = "u-jurado-vestuario";
const jBateria = "u-jurado-bateria";

async function prepararActores(pool) {
  await pool.query(
    `INSERT INTO usuario (id, nombre, correo, correo_verificado) VALUES
       ($1, 'Admin', 'admin-p1@example.test', true),
       ($2, 'Jurado Baile', 'baile-p1@example.test', true),
       ($3, 'Jurado Vestuario', 'vestuario-p1@example.test', true),
       ($4, 'Jurado Batería', 'bateria-p1@example.test', true)`,
    [admin, jBaile, jVestuario, jBateria],
  );
  await pool.query(
    `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
     SELECT $1, id, NULL, true FROM rol WHERE codigo = 'ADMINISTRADOR'`,
    [admin],
  );
  for (const j of [jBaile, jVestuario, jBateria]) {
    await pool.query(
      `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
       SELECT $1, id, $2, false FROM rol WHERE codigo = 'JURADO'`,
      [j, admin],
    );
  }
}

async function crearEdicion(pool, { nombre, versionMotor, versionPlantilla }) {
  const edicionId = randomUUID();
  const versionId = randomUUID();
  await pool.query(
    `INSERT INTO edicion (id, nombre, anio, version_motor, version_plantilla, estado, creada_por)
     VALUES ($1, $2, 2027, $3, $4, 'CONFIGURING', $5)`,
    [edicionId, nombre, versionMotor, versionPlantilla, admin],
  );
  await pool.query(
    `INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por)
     VALUES ($1, $2, 1, 'BORRADOR', 'Borrador inicial', $3)`,
    [versionId, edicionId, admin],
  );
  return { edicionId, versionId };
}

function appP1(pool) {
  const obtenerSesion = async (request) => {
    const id = request.headers["x-usuario-prueba"];
    return id ? { user: { id } } : null;
  };
  const app = express();
  app.use("/api/admin/ediciones", crearRutasAdminReglamento({ pool, obtenerSesion }));
  app.use("/api/jurado", crearRutasJurado({ pool, obtenerSesion }));
  app.use(manejarErrores);
  return app;
}

async function conServidor(pool, run) {
  const server = appP1(pool).listen(0, "127.0.0.1");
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
  const respuesta = await fetch(`${base}${ruta}`, {
    method: metodo,
    headers: cabeceras,
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const texto = await respuesta.text();
  return { status: respuesta.status, cuerpo: texto === "" ? null : JSON.parse(texto) };
}

async function leerFilasMatriz(pool, versionId) {
  const { rows } = await pool.query(
    `SELECT r.codigo, r.nombre, r.tipo_sujeto AS "tipoSujeto", r.tipo_rubro AS "tipoRubro",
            r.modalidad_calculo AS "modalidadCalculo", r.suma_a_comparsa AS "sumaAComparsa",
            r.puestos_premiados AS "puestosPremiados",
            r.nominados_maximos_por_comparsa AS "nominadosMaximosPorComparsa",
            r.cupo_colectivo_por_comparsa AS "cupoColectivoPorComparsa",
            p.codigo AS "padreCodigo",
            c.nombre AS "categoriaNombre",
            COALESCE(c.es_infantil, false) AS "categoriaEsInfantil",
            COALESCE(
              array_agg(e.nombre ORDER BY e.orden) FILTER (WHERE e.id IS NOT NULL),
              ARRAY[]::text[]
            ) AS especialidades
       FROM rubro_version r
       LEFT JOIN rubro_version p ON p.id = r.padre_id
       LEFT JOIN categoria_rubro c ON c.id = r.categoria_id
       LEFT JOIN rubro_especialidad re ON re.rubro_version_id = r.id
       LEFT JOIN especialidad e ON e.id = re.especialidad_id
      WHERE r.version_id = $1
      GROUP BY r.id, p.codigo, c.nombre, c.es_infantil
      ORDER BY r.orden`,
    [versionId],
  );
  return rows;
}

test("P1-05/06/07: plantilla GOYA_2027_V2_3 aplica matriz exacta 60/60/60, Coreografía 20/10/0 y 11 infantiles sin J3", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararActores(pool);
    const v23 = await crearEdicion(pool, {
      nombre: "Goya V2.3",
      versionMotor: "GOYA_2027_V2_3",
      versionPlantilla: "GOYA_2027_V2_3",
    });
    const v1 = await crearEdicion(pool, {
      nombre: "Goya Proyecto V1",
      versionMotor: "GOYA_2027_V1",
      versionPlantilla: "GOYA_PROYECTO_2027_V1",
    });

    await conServidor(pool, async (base) => {
      const resV23 = await pedir(base, `/api/admin/ediciones/${v23.edicionId}/versiones/${v23.versionId}/plantilla-goya`, {
        metodo: "POST",
        cuerpo: {},
      });
      assert.equal(resV23.status, 200);
      assert.equal(resV23.cuerpo.aplicada, true);
      assert.deepEqual(resV23.cuerpo.resumen, {
        categorias: 4,
        rubrosGenerales: 7,
        subrubros: 24,
        individuales: 12,
        aleatorios: 11,
        infantiles: 11,
        premiaciones: 36,
        adicionales: 0,
        especialidades: 3,
      });
      assert.deepEqual(resumenPlantillaGoya(FUENTE_GOYA_V2_3), resV23.cuerpo.resumen);

      const { rows: [meta] } = await pool.query("SELECT fuente FROM version_reglamento WHERE id = $1", [v23.versionId]);
      assert.equal(meta.fuente, "GOYA_2027_V2_3");

      // Idempotencia: reenvío no duplica filas ni auditoría.
      const repeticion = await pedir(base, `/api/admin/ediciones/${v23.edicionId}/versiones/${v23.versionId}/plantilla-goya`, {
        metodo: "POST",
        cuerpo: {},
      });
      assert.equal(repeticion.status, 200);
      assert.equal(repeticion.cuerpo.aplicada, false);
      assert.equal(repeticion.cuerpo.razon, "ya_aplicada");
      assert.deepEqual(repeticion.cuerpo.resumen, resV23.cuerpo.resumen);
      assert.equal(
        (await pool.query("SELECT 1 FROM auditoria WHERE edicion_id = $1 AND operacion = 'plantilla_goya_aplicada'", [v23.edicionId])).rowCount,
        1,
      );

      // Contrastar matriz completa de 7 tablas de generales, Coreografía, J3 e infantiles.
      const filas = await leerFilasMatriz(pool, v23.versionId);
      const validacion = contrastarMatrizPlantillaV23(filas);
      assert.equal(validacion.valida, true, JSON.stringify(validacion.diferencias));
      assert.deepEqual(validacion.diferencias, []);
      assert.deepEqual(validacion.totalesGenerales, { Baile: 60, Vestuario: 60, Batería: 60, noche: 180 });
      assert.deepEqual(validacion.totalesCoreografia, { Baile: 20, Vestuario: 10, Batería: 0, total: 30 });

      const porCodigo = new Map(filas.map((f) => [f.codigo, f]));

      // J2 movido de Puesta en escena a Grupos.
      assert.deepEqual(porCodigo.get("coreografia_general").especialidades, ["Baile"]);
      assert.deepEqual(porCodigo.get("coreografia_comision_de_frente").especialidades, ["Baile", "Vestuario"]);
      assert.deepEqual(porCodigo.get("evolucion_de_grupos").especialidades, ["Baile", "Vestuario"]);
      assert.deepEqual(porCodigo.get("puesta_en_escena").especialidades, ["Baile"]);

      // Comisión de Frente individual NO vuelve a sumar.
      assert.equal(porCodigo.get("comision_de_frente").sumaAComparsa, false);

      // Aleatorios: 11 rubros (incluye elegancia, simpatia, mejor_grupo), cupo 4, trajes PERSONA, Reina 3 puestos.
      const aleatorios = filas.filter((f) => f.categoriaNombre === "Rubros aleatorios");
      assert.equal(aleatorios.length, 11);
      for (const a of aleatorios) {
        if (a.tipoSujeto === "PAREJA" || a.tipoSujeto === "GRUPO") {
          assert.equal(a.nominadosMaximosPorComparsa, null);
          assert.equal(a.cupoColectivoPorComparsa, 4);
        } else {
          assert.equal(a.nominadosMaximosPorComparsa, 4);
          assert.equal(a.cupoColectivoPorComparsa, null);
        }
      }
      assert.equal(porCodigo.get("reina_del_carnaval").puestosPremiados, 3);
      assert.equal(porCodigo.get("mejor_traje_femenino").tipoSujeto, "PERSONA");
      assert.equal(porCodigo.get("mejor_traje_masculino").tipoSujeto, "PERSONA");
      assert.equal(porCodigo.get("traje_femenino_infantil").tipoSujeto, "PERSONA");
      assert.equal(porCodigo.get("traje_masculino_infantil").tipoSujeto, "PERSONA");
      assert.ok(porCodigo.has("elegancia"));
      assert.ok(porCodigo.has("simpatia"));
      assert.ok(porCodigo.has("mejor_grupo"));
      assert.ok(!filas.some((f) => /princesa/i.test(f.codigo) || /princesa/i.test(f.nombre)));

      // J3 fuera de generales: únicamente Presentador, Reina del Carnaval y Rey del Carnaval.
      const conJ3Fuera = filas
        .filter((f) => !f.padreCodigo && f.especialidades.includes("Batería"))
        .map((f) => f.codigo)
        .sort();
      assert.deepEqual(conJ3Fuera, ["presentador", "reina_del_carnaval", "rey_del_carnaval"]);

      // 11 infantiles, es_infantil=true, sumaAComparsa=false, solo Baile y Vestuario.
      const infantiles = filas.filter((f) => f.categoriaEsInfantil);
      assert.equal(infantiles.length, 11);
      for (const inf of infantiles) {
        assert.equal(inf.sumaAComparsa, false);
        assert.deepEqual(inf.especialidades, ["Baile", "Vestuario"]);
      }

      // Intercambiar Grupos y Puesta en escena DEBE fallar aunque los totales sigan siendo 60/60/60 y 20/10/0.
      const intercambiadas = filas.map((f) => {
        if (f.codigo === "evolucion_de_grupos") return { ...f, especialidades: ["Baile"] };
        if (f.codigo === "puesta_en_escena") return { ...f, especialidades: ["Baile", "Vestuario"] };
        return f;
      });
      const falloIntercambio = contrastarMatrizPlantillaV23(intercambiadas);
      assert.equal(falloIntercambio.valida, false);
      assert.ok(falloIntercambio.diferencias.some((d) => d.includes("evolucion_de_grupos")));
      assert.ok(falloIntercambio.diferencias.some((d) => d.includes("puesta_en_escena")));

      // Coexistencia: edición del mismo año con GOYA_PROYECTO_2027_V1 conserva plantilla anterior intacta.
      const resV1 = await pedir(base, `/api/admin/ediciones/${v1.edicionId}/versiones/${v1.versionId}/plantilla-goya`, {
        metodo: "POST",
        cuerpo: {},
      });
      assert.equal(resV1.status, 200);
      assert.equal(resV1.cuerpo.resumen.individuales, 13);
      assert.equal(resV1.cuerpo.resumen.aleatorios, 8);
      assert.equal(resV1.cuerpo.resumen.infantiles, 9);
    });
  });
});

test("P1-08: API del Jurado expone escala, especialidades y únicamente las filas asignadas", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararActores(pool);
    const { edicionId, versionId } = await crearEdicion(pool, {
      nombre: "Goya V2.3 Jurado",
      versionMotor: "GOYA_2027_V2_3",
      versionPlantilla: "GOYA_2027_V2_3",
    });

    await conServidor(pool, async (base) => {
      const aplicada = await pedir(base, `/api/admin/ediciones/${edicionId}/versiones/${versionId}/plantilla-goya`, {
        metodo: "POST",
        cuerpo: {},
      });
      assert.equal(aplicada.status, 200);

      await pool.query(
        "UPDATE version_reglamento SET estado = 'PUBLICADA', publicada_por = $2, publicada_en = now() WHERE id = $1",
        [versionId, admin],
      );

      const { rows: especialidades } = await pool.query(
        "SELECT id, nombre FROM especialidad WHERE edicion_id = $1",
        [edicionId],
      );
      const espPorNombre = new Map(especialidades.map((e) => [e.nombre, e.id]));

      const nocheId = randomUUID();
      await pool.query(
        "INSERT INTO noche (id, edicion_id, orden, nombre, tipo) VALUES ($1, $2, 1, 'Noche 1', 'COMPETENCIA')",
        [nocheId, edicionId],
      );

      const asigBateria = randomUUID();
      const asigBaile = randomUUID();
      await pool.query(
        `INSERT INTO asignacion_jurado (id, edicion_id, jurado_id, noche_id, especialidad_id, creada_por) VALUES
           ($1, $3, $4, $5, $6, $7),
           ($2, $3, $8, $5, $9, $7)`,
        [asigBateria, asigBaile, edicionId, jBateria, nocheId, espPorNombre.get("Batería"), admin, jBaile, espPorNombre.get("Baile")],
      );

      const comparsaId = randomUUID();
      await pool.query("INSERT INTO comparsa (id, edicion_id, categoria, nombre) VALUES ($1, $2, 'PRIMERA', 'Aramí')", [comparsaId, edicionId]);
      const sujetoComparsa = randomUUID();
      await pool.query("INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, nombre) VALUES ($1, $2, $3, 'COMPARSA', 'Aramí')", [sujetoComparsa, edicionId, comparsaId]);
      const personaId = randomUUID();
      await pool.query("INSERT INTO participante (id, edicion_id, nombre_completo) VALUES ($1, $2, 'Ana Prueba')", [personaId, edicionId]);
      const sujetoPersona = randomUUID();
      await pool.query("INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, participante_id) VALUES ($1, $2, $3, 'PERSONA', $4)", [sujetoPersona, edicionId, comparsaId, personaId]);

      const { rows: rubros } = await pool.query(
        `SELECT r.id, r.codigo, re.especialidad_id
           FROM rubro_version r
           JOIN rubro_especialidad re ON re.rubro_version_id = r.id
          WHERE r.version_id = $1
            AND r.codigo IN ('puesta_en_escena', 'evolucion_de_grupos', 'reina_del_carnaval', 'bailarina_infantil')`,
        [versionId],
      );
      let orden = 1;
      for (const r of rubros) {
        const sujeto = r.codigo === "reina_del_carnaval" || r.codigo === "bailarina_infantil" ? sujetoPersona : sujetoComparsa;
        await pool.query(
          `INSERT INTO fila_planilla (edicion_id, rubro_version_id, sujeto_id, especialidad_id, origen, orden)
           VALUES ($1, $2, $3, $4, 'GENERADA', $5)`,
          [edicionId, r.id, sujeto, r.especialidad_id, orden++],
        );
      }

      // Planilla de Batería: tiene escala 1..5, incluye reina_del_carnaval, NO incluye puesta_en_escena, evolucion_de_grupos ni bailarina_infantil.
      const planillaBat = await pedir(base, `/api/jurado/planillas/${asigBateria}`, { usuario: jBateria });
      assert.equal(planillaBat.status, 200);
      assert.deepEqual(planillaBat.cuerpo.escala, { minimo: 1, maximo: 5 });
      const codigosBat = planillaBat.cuerpo.filas.map((f) => f.rubro.codigo);
      assert.deepEqual(codigosBat, ["reina_del_carnaval"]);

      // Planilla de Baile: incluye puesta_en_escena, evolucion_de_grupos, reina_del_carnaval y bailarina_infantil.
      const planillaBaile = await pedir(base, `/api/jurado/planillas/${asigBaile}`, { usuario: jBaile });
      assert.equal(planillaBaile.status, 200);
      assert.deepEqual(planillaBaile.cuerpo.escala, { minimo: 1, maximo: 5 });
      const codigosBaile = planillaBaile.cuerpo.filas.map((f) => f.rubro.codigo).sort();
      assert.deepEqual(codigosBaile, ["bailarina_infantil", "evolucion_de_grupos", "puesta_en_escena", "reina_del_carnaval"]);

      // Reglamento de consulta del jurado de Batería incluye escala, especialidadesAsignadas y especialidades por rubro.
      const reglamentoBat = await pedir(base, `/api/jurado/reglamento/${edicionId}`, { usuario: jBateria });
      assert.equal(reglamentoBat.status, 200);
      assert.deepEqual(reglamentoBat.cuerpo.escala, { minimo: 1, maximo: 5 });
      assert.deepEqual(
        reglamentoBat.cuerpo.especialidadesAsignadas.map((e) => e.nombre),
        ["Batería"],
      );
      const rubroInf = reglamentoBat.cuerpo.rubros.find((r) => r.codigo === "bailarina_infantil");
      assert.deepEqual(rubroInf.especialidades.map((e) => e.nombre), ["Baile", "Vestuario"]);
    });
  });
});
