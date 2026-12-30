// Ensayo operativo integral Fase 11 · Etapa P17 (tareas 77–82):
// Configura una edición GOYA_2027_V2_3 100% vía HTTP /api/admin/... (en SQL solo
// se siembran usuarios y roles), ejecuta las tres jornadas completas con Jurados,
// Comisario y Escribano, contrasta el resultado contra un oráculo aritmético
// racional independiente (BigInt, sin llamar al motor) y verifica premiación,
// expediente SHA-256, RBAC e inmutabilidad de votos.

import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { PDFDocument, decodePDFRawStream } from "pdf-lib";
import { requerirAdministrador, requerirAlgunRol } from "../../../src/http/autorizacion.js";
import { manejarErrores } from "../../../src/http/manejo-errores.js";
import { crearRutasConsultaActas } from "../../../src/modules/actas/actas-resultados.routes.js";
import { crearRutasComisario } from "../../../src/modules/comisario/comisario.routes.js";
import { crearRutasAdminComisarios } from "../../../src/modules/comisario/designaciones.js";
import { crearRutasAdminApertura } from "../../../src/modules/ediciones/admin-apertura.routes.js";
import { crearRutasAdminEdiciones } from "../../../src/modules/ediciones/admin-ediciones.routes.js";
import { crearRutasEscribano } from "../../../src/modules/escribano/escribano.routes.js";
import { crearRutasAdminPadron } from "../../../src/modules/padron/admin-padron.routes.js";
import { crearRutasAdminPlanilla } from "../../../src/modules/reglamento/admin-planilla.routes.js";
import { crearRutasAdminReglamento } from "../../../src/modules/reglamento/admin-reglamento.routes.js";
import { crearRutasResultados } from "../../../src/modules/resultados/resultados.routes.js";
import { crearRutasAdminAsignaciones } from "../../../src/modules/votacion/admin-asignaciones.routes.js";
import { crearRutasJurado } from "../../../src/modules/votacion/jurado.routes.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

const url = process.env.TEST_DATABASE_URL?.trim();

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

// Aritmética racional exacta completamente independiente del motor.
function gcd(a, b) {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) [x, y] = [y, x % y];
  return x || 1n;
}
function rat(num, den = 1n) {
  const n = BigInt(num);
  const d = BigInt(den);
  const g = gcd(n, d);
  return { n: (d < 0n ? -n : n) / g, d: (d < 0n ? -d : d) / g };
}
function ratAdd(a, b) {
  return rat(a.n * b.d + b.n * a.d, a.d * b.d);
}
function ratSub(a, b) {
  return rat(a.n * b.d - b.n * a.d, a.d * b.d);
}
function ratDiv(a, k) {
  return rat(a.n, a.d * BigInt(k));
}
function ratCmp(a, b) {
  const lhs = a.n * b.d;
  const rhs = b.n * a.d;
  return lhs < rhs ? -1 : lhs > rhs ? 1 : 0;
}
function ratTrunc2Number(a) {
  const esc = (a.n * 100n) / a.d;
  return Number(esc) / 100;
}

async function textoPdf(bytes) {
  const pdf = await PDFDocument.load(bytes);
  return pdf.getPages().map((page) => {
    const streams = page.node.Contents().asArray();
    return streams.flatMap((ref) => {
      const stream = decodePDFRawStream(pdf.context.lookup(ref)).decode();
      return [...Buffer.from(stream).toString("ascii").matchAll(/<([\da-f]+)> Tj/gi)]
        .map(([, hex]) => Buffer.from(hex, "hex").toString("latin1"));
    }).join(" ");
  }).join("\n");
}

function crearServidor(pool, reglasOficiales) {
  const envSimulacion = { NODE_ENV: "test", ENABLE_RESULT_SIMULATION: "true" };
  let actor = null;
  const obtenerSesion = () => (actor ? { user: { id: actor } } : null);
  const app = express();
  app.use(
    "/api/admin/ediciones",
    requerirAdministrador({ pool, obtenerSesion }),
    crearRutasAdminEdiciones({ pool, autenticar: false }),
    crearRutasAdminComisarios({ pool, autenticar: false }),
    crearRutasAdminPadron({ pool, autenticar: false }),
    crearRutasAdminReglamento({ pool, autenticar: false }),
    crearRutasAdminPlanilla({ pool, autenticar: false }),
    crearRutasAdminApertura({ pool, autenticar: false }),
  );
  app.use("/api/admin", crearRutasAdminAsignaciones({ pool, obtenerSesion }));
  app.use("/api/jurado", crearRutasJurado({ pool, obtenerSesion }));
  app.use("/api/comisario", crearRutasComisario({ pool, obtenerSesion }));
  app.use("/api/escribano", crearRutasEscribano({ pool, obtenerSesion, reglasOficiales }));
  app.use(
    "/api/resultados",
    requerirAlgunRol({ pool, obtenerSesion, codigos: ["ESCRIBANO", "ADMINISTRADOR"] }),
    crearRutasResultados({ pool, autenticar: false, reglasOficiales, env: envSimulacion }),
    crearRutasConsultaActas({ pool, autenticar: false }),
  );
  app.use(manejarErrores);
  return {
    app, envSimulacion,
    sesion: (id) => { actor = id; },
  };
}

// Oráculo aritmético independiente de Goya 2027 V2.3 (escenario A: mejor por noche, media entre noches).
function oraculoIndependienteV23({ comparsas, rubros, noches, observaciones, penalizaciones }) {
  const rubroPorId = new Map(rubros.map((r) => [r.id, r]));
  const esSubrubro = (r) => Boolean(r.padreId);
  const padreDe = (r) => (r.padreId ? rubroPorId.get(r.padreId) : r);
  const esCarroAlegorico = (r) => padreDe(r).codigo === "carro_alegorico";
  const esGrupoCoreo = (r) => r.codigo === "evolucion_de_grupos";
  const esComisionCoreo = (r) => r.codigo === "coreografia_comision_de_frente";
  const esBateria = (r) => padreDe(r).codigo === "bateria";

  // Agrupar observaciones por (comparsaId, nocheId)
  const porComparsa = new Map();
  for (const c of comparsas) {
    let generalesBruto = rat(0);
    let descuentoRubros = rat(0);
    let descuentoGeneral = rat(0);
    const descalificada = penalizaciones.some((p) => p.comparsaId === c.id && p.tipo === "MINIMO_INTEGRANTES");

    for (const p of penalizaciones.filter((x) => x.comparsaId === c.id)) {
      if (p.tipo === "EXCESO_SHOW_BATERIA") {
        descuentoRubros = ratAdd(descuentoRubros, rat(Math.round(p.puntosDescuento * 100), 100));
      } else if (p.tipo === "RETRASO_INGRESO" || p.tipo === "RETRASO_SALIDA") {
        descuentoGeneral = ratAdd(descuentoGeneral, rat(Math.round(p.puntosDescuento * 100), 100));
      }
    }

    // 1) Generales por noche
    for (const nocheId of noches) {
      const obsNoche = observaciones.filter((o) => o.comparsaId === c.id && o.nocheId === nocheId);

      // Carro alegórico: mejor carro completo de la noche
      const sumaPorCarro = new Map();
      // Comisión de frente: reutiliza las notas de la candidatura comision_de_frente
      let sumaComision = rat(0);
      // Mejor grupo de pasistas para Coreografía: mayor media J1/J2, traslada suma original
      const porGrupo = new Map();

      for (const o of obsNoche) {
        const r = rubroPorId.get(o.rubroId);
        if (!r || r.categoriaEsInfantil) continue;
        const val = rat(o.valor);
        if (esCarroAlegorico(r)) {
          sumaPorCarro.set(o.sujetoId, ratAdd(sumaPorCarro.get(o.sujetoId) ?? rat(0), val));
        } else if (r.codigo === "comision_de_frente") {
          sumaComision = ratAdd(sumaComision, val);
        } else if (r.codigo === "mejor_grupo") {
          const prev = porGrupo.get(o.sujetoId) ?? { suma: rat(0), cnt: 0 };
          porGrupo.set(o.sujetoId, { suma: ratAdd(prev.suma, val), cnt: prev.cnt + 1 });
        } else if (esGrupoCoreo(r) || esComisionCoreo(r)) {
          // nunca se cargan duplicadas en V2.3
        } else if (padreDe(r).sumaAComparsa && (r.evaluable || esSubrubro(r)) && padreDe(r).modalidadCalculo === "FIJO_GENERAL") {
          generalesBruto = ratAdd(generalesBruto, val);
        }
      }

      if (sumaPorCarro.size > 0) {
        let mejor = null;
        for (const s of sumaPorCarro.values()) {
          if (!mejor || ratCmp(s, mejor) > 0) mejor = s;
        }
        generalesBruto = ratAdd(generalesBruto, mejor);
      }
      generalesBruto = ratAdd(generalesBruto, sumaComision);
      if (porGrupo.size > 0) {
        let mejorMedia = null;
        let mejorSuma = rat(0);
        for (const g of porGrupo.values()) {
          const media = ratDiv(g.suma, g.cnt);
          if (!mejorMedia || ratCmp(media, mejorMedia) > 0) {
            mejorMedia = media;
            mejorSuma = g.suma;
          }
        }
        generalesBruto = ratAdd(generalesBruto, mejorSuma);
      }
    }

    // 2) Individuales: 11 fijos (sin comision_de_frente, ya aporta en generales) + 11 aleatorios.
    // Por noche y rubro se toma la mejor media por sujeto entre jurados asignados; luego media entre noches.
    const rubrosIndividuales = rubros.filter((r) =>
      !r.categoriaEsInfantil && !r.padreId && r.codigo !== "comision_de_frente"
      && (r.modalidadCalculo === "FIJO_INDIVIDUAL" || r.modalidadCalculo === "ALEATORIO"));

    let individualesTotal = rat(0);
    for (const r of rubrosIndividuales) {
      let sumaNochesRubro = rat(0);
      let nochesConDato = 0;
      for (const nocheId of noches) {
        const obsRN = observaciones.filter((o) =>
          o.comparsaId === c.id && o.nocheId === nocheId && o.rubroId === r.id);
        if (obsRN.length === 0) continue;
        const porSujeto = new Map();
        for (const o of obsRN) {
          const prev = porSujeto.get(o.sujetoId) ?? { suma: rat(0), cnt: 0 };
          porSujeto.set(o.sujetoId, { suma: ratAdd(prev.suma, rat(o.valor)), cnt: prev.cnt + 1 });
        }
        let mejorMedia = null;
        for (const s of porSujeto.values()) {
          const media = ratDiv(s.suma, s.cnt);
          if (!mejorMedia || ratCmp(media, mejorMedia) > 0) mejorMedia = media;
        }
        sumaNochesRubro = ratAdd(sumaNochesRubro, mejorMedia);
        nochesConDato += 1;
      }
      if (nochesConDato > 0) {
        individualesTotal = ratAdd(individualesTotal, ratDiv(sumaNochesRubro, nochesConDato));
      }
    }

    const brutoTotal = ratAdd(generalesBruto, individualesTotal);
    const netoTotal = ratSub(ratSub(brutoTotal, descuentoRubros), descuentoGeneral);
    const generalesNeto = ratSub(generalesBruto, descuentoRubros);
    const bateriaHay = rubros.some(esBateria);
    assert.ok(bateriaHay);

    porComparsa.set(c.id, {
      nombre: c.nombre,
      descalificada,
      generalesBruto: ratTrunc2Number(generalesBruto),
      generalesNeto: ratTrunc2Number(generalesNeto),
      individuales: ratTrunc2Number(individualesTotal),
      descuentoRubros: ratTrunc2Number(descuentoRubros),
      descuentoGeneral: ratTrunc2Number(descuentoGeneral),
      totalExacto: netoTotal,
      puntajeTotal: ratTrunc2Number(netoTotal),
    });
  }
  return porComparsa;
}

test("P17-77..82: ensayo operativo integral Goya 2027 V2.3 configurado desde Administración HTTP con oráculo independiente", { skip: !url }, async () => {
  await withIsolatedSchema(url, async (pool) => {
    // Bootstrap mínimo en SQL: solo usuarios y roles.
    await pool.query(`
      INSERT INTO usuario (id, nombre, correo, correo_verificado) VALUES
        ('admin', 'Admin P17', 'admin@p17.test', true),
        ('esc', 'Escribano P17', 'esc@p17.test', true),
        ('com', 'Comisario P17', 'com@p17.test', true),
        ('jur1', 'Jurado Baile P17', 'j1@p17.test', true),
        ('jur2', 'Jurado Vestuario P17', 'j2@p17.test', true),
        ('jur3', 'Jurado Batería P17', 'j3@p17.test', true);
      INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por)
      SELECT u.id, r.id, 'admin'
        FROM usuario u
        JOIN rol r ON r.codigo = CASE u.id
          WHEN 'admin' THEN 'ADMINISTRADOR'
          WHEN 'esc' THEN 'ESCRIBANO'
          WHEN 'com' THEN 'COMISARIO'
          ELSE 'JURADO'
        END;
    `);

    // Reglas oficiales vacías al inicio: se inyecta fixture solo en memoria tras probar el 409 real.
    const reglasOficiales = [];
    const { app, sesion, envSimulacion } = crearServidor(pool, reglasOficiales);
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}`;
    const req = async (metodo, ruta, body) => {
      const res = await fetch(`${base}${ruta}`, {
        method: metodo,
        headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      return res;
    };
    const json = async (metodo, ruta, body, expected) => {
      const res = await req(metodo, ruta, body);
      const data = res.headers.get("content-type")?.includes("application/json") ? await res.json() : null;
      if (expected !== undefined) {
        assert.equal(res.status, expected, `${metodo} ${ruta} esperaba ${expected}, recibió ${res.status}: ${JSON.stringify(data)}`);
      }
      return { status: res.status, data, headers: res.headers };
    };

    try {
      // === 77–78: CONFIGURACIÓN 100% VÍA HTTP /api/admin ===
      sesion("admin");
      const { data: edicion } = await json("POST", "/api/admin/ediciones", {
        nombre: "Goya 2027 Ensayo Fase 11",
        anio: 2027,
        versionMotor: "GOYA_2027_V2_3",
        versionPlantilla: "GOYA_2027_V2_3",
      }, 201);
      const edId = edicion.id;
      assert.equal(edicion.versionMotor, "GOYA_2027_V2_3");

      const { data: versiones } = await json("GET", `/api/admin/ediciones/${edId}/versiones`, undefined, 200);
      const versionId = versiones.items[0].id;

      // Aplicar plantilla oficial Goya 2027 V2.3
      const { data: plantillaRes } = await json(
        "POST",
        `/api/admin/ediciones/${edId}/versiones/${versionId}/plantilla-goya`,
        {},
        200,
      );
      assert.equal(plantillaRes.aplicada, true);

      const { data: espsRes } = await json("GET", `/api/admin/ediciones/${edId}/especialidades`, undefined, 200);
      const espByCodigo = new Map(espsRes.items.map((e) => [e.codigo, e]));
      const espJ1 = espByCodigo.get("GOYA_CORE");
      const espJ2 = espByCodigo.get("GOYA_VEST");
      const espJ3 = espByCodigo.get("GOYA_MUSI");
      assert.ok(espJ1 && espJ2 && espJ3);

      const { data: categoriasRes } = await json(
        "GET",
        `/api/admin/ediciones/${edId}/versiones/${versionId}/categorias`,
        undefined,
        200,
      );
      const categoriasInfantiles = new Set(
        categoriasRes.items.filter((c) => c.esInfantil).map((c) => c.id),
      );
      const { data: rubrosRes } = await json(
        "GET",
        `/api/admin/ediciones/${edId}/versiones/${versionId}/rubros`,
        undefined,
        200,
      );
      const rubros = rubrosRes.items.map((r) => ({
        ...r,
        categoriaEsInfantil: Boolean(r.categoriaId && categoriasInfantiles.has(r.categoriaId)),
      }));
      const rubroPorCodigo = new Map(rubros.map((r) => [r.codigo, r]));
      const grupo = rubroPorCodigo.get("mejor_grupo");
      await json("PATCH", `/api/admin/ediciones/${edId}/versiones/${versionId}/rubros/${grupo.id}`,
        { cupoColectivoPorComparsa: 12 }, 200);

      // Crear las 6 comparsas de referencia para el ensayo de Goya 2027.
      const comparsas = [];
      for (const nombre of ["Aramí", "Aymará", "Porambá", "Itá Verá", "Oh Bahía", "Tropical"]) {
        const { data: comp } = await json("POST", `/api/admin/ediciones/${edId}/comparsas`, {
          nombre, categoria: "PRIMERA",
        }, 201);
        comparsas.push(comp);
      }
      const [arami, aymara, poramba] = comparsas;

      // Crear sujetos y candidaturas requeridos por V2.3 para las 3 comparsas
      const reinaPorComparsa = new Map();
      for (const comp of comparsas) {
        await json("POST", `/api/admin/ediciones/${edId}/comparsas/${comp.id}/sujetos`, {
          tipoSujeto: "COMPARSA", nombre: comp.nombre,
        }, 201);
        // Dos carros en Aramí para verificar mejor carro completo por noche; uno en las demás.
        const carros = comp.id === arami.id ? ["Carro Sol", "Carro Luna"] : [`Carro ${comp.nombre}`];
        for (const nombreCarro of carros) {
          await json("POST", `/api/admin/ediciones/${edId}/comparsas/${comp.id}/sujetos`, {
            tipoSujeto: "CARRO", nombre: nombreCarro,
          }, 201);
        }
        await json("POST", `/api/admin/ediciones/${edId}/comparsas/${comp.id}/sujetos`, {
          tipoSujeto: "CARROZA_REINA", nombre: `Carroza ${comp.nombre}`,
        }, 201);
        await json("POST", `/api/admin/ediciones/${edId}/comparsas/${comp.id}/sujetos`, {
          tipoSujeto: "BATERIA", nombre: `Batería ${comp.nombre}`,
        }, 201);
        await json("POST", `/api/admin/ediciones/${edId}/comparsas/${comp.id}/sujetos`, {
          tipoSujeto: "BANDA_MUSICAL", nombre: `Banda ${comp.nombre}`,
        }, 201);
        await json("POST", `/api/admin/ediciones/${edId}/comparsas/${comp.id}/sujetos`, {
          tipoSujeto: "TEMA_INEDITO", nombre: `Tema ${comp.nombre}`,
        }, 201);

        // Registrar candidaturas para cada rubro hoja de PERSONA / PAREJA / GRUPO
        const rubrosHoja = rubros.filter((r) => !rubros.some((h) => h.padreId === r.id));
        const rubrosPersona = rubrosHoja.filter((r) => r.tipoSujeto === "PERSONA");
        const rubrosPareja = rubrosHoja.filter((r) => r.tipoSujeto === "PAREJA");
        const rubrosGrupo = rubrosHoja.filter((r) => r.tipoSujeto === "GRUPO");

        // PERSONA: un sujeto por rubro (para no exceder el cupo de 3 nominaciones por persona)
        for (const r of rubrosPersona) {
          const { data: cand } = await json(
            "POST",
            `/api/admin/ediciones/${edId}/versiones/${versionId}/comparsas/${comp.id}/candidaturas`,
            {
              sujeto: {
                tipoSujeto: "PERSONA",
                nombreCompleto: `${r.nombre} ${comp.nombre}`,
                esMenor: Boolean(r.categoriaEsInfantil || /infantil/i.test(r.nombre)),
              },
              rubroIds: [r.id],
            },
            201,
          );
          if (r.codigo === "reina_del_carnaval") {
            reinaPorComparsa.set(comp.id, { sujetoId: cand.sujeto.id, rubroId: r.id });
          }
        }
        // PAREJA: 2 integrantes colectivos
        for (const r of rubrosPareja) {
          await json(
            "POST",
            `/api/admin/ediciones/${edId}/versiones/${versionId}/comparsas/${comp.id}/candidaturas`,
            {
              sujeto: { tipoSujeto: "PAREJA", nombre: `${r.nombre} ${comp.nombre}`, cantidadIntegrantes: 2 },
              rubroIds: [r.id],
            },
            201,
          );
        }
        // Doce grupos por comparsa como escenario de carga, no como cupo oficial.
        for (const r of rubrosGrupo) {
          const cantidad = r.codigo === "mejor_grupo" ? 12 : 1;
          for (let g = 1; g <= cantidad; g += 1) {
            await json(
              "POST",
              `/api/admin/ediciones/${edId}/versiones/${versionId}/comparsas/${comp.id}/candidaturas`,
              {
                sujeto: { tipoSujeto: "GRUPO", nombre: `${r.nombre} ${comp.nombre} #${g}`, cantidadIntegrantes: 6 },
                rubroIds: [r.id],
              },
              201,
            );
          }
        }
      }

      // Crear 3 jornadas COMPETENCIA (requeridas por el checklist V2.3 antes de publicar)
      const noches = [];
      for (const [orden, nombre] of [[1, "Primera"], [2, "Segunda"], [3, "Tercera"]]) {
        const { data: n } = await json("POST", `/api/admin/ediciones/${edId}/noches`, {
          orden, nombre, tipo: "COMPETENCIA", fecha: `2027-02-0${orden}`,
        }, 201);
        noches.push(n);
      }

      // Generar planilla, verificar checklist sin bloqueantes y publicar
      await json("POST", `/api/admin/ediciones/${edId}/versiones/${versionId}/planilla/generar`, {}, 200);
      const { data: checklist } = await json(
        "GET",
        `/api/admin/ediciones/${edId}/versiones/${versionId}/checklist-publicacion`,
        undefined,
        200,
      );
      assert.deepEqual(checklist.bloqueantes, [], `Checklist con bloqueantes: ${JSON.stringify(checklist.bloqueantes)}`);
      await json("POST", `/api/admin/ediciones/${edId}/versiones/${versionId}/publicar`, {}, 200);

      // Orden de presentación, asignaciones J1/J2/J3 y designación de Comisario en las 3 noches
      const asigsPorNoche = [];
      for (const noche of noches) {
        await json("PUT", `/api/admin/ediciones/${edId}/noches/${noche.id}/orden`, {
          items: comparsas.map((c, idx) => ({ comparsaId: c.id, orden: idx + 1 })),
        }, 200);
        const asigs = [];
        for (const [juradoId, esp] of [["jur1", espJ1], ["jur2", espJ2], ["jur3", espJ3]]) {
          const { data: asig } = await json("POST", "/api/admin/asignaciones", {
            juradoId, nocheId: noche.id, especialidadId: esp.id,
          }, 201);
          asigs.push(asig);
        }
        asigsPorNoche.push(asigs);
        await json("POST", `/api/admin/ediciones/${edId}/noches/${noche.id}/comisario`, {
          usuarioId: "com",
          operationId: randomUUID(),
          ayudantes: ["Eva Ayudante", "Luz Ayudante", "Leo Ayudante"],
          confirmar: true,
        }, 201);
        // Configurar planillas por especialidad para la jornada (todas las filas candidatas)
        for (const esp of [espJ1, espJ2, espJ3]) {
          const { data: cand } = await json(
            "GET",
            `/api/admin/ediciones/${edId}/versiones/${versionId}/noches/${noche.id}/planilla/${esp.id}/candidatas`,
            undefined,
            200,
          );
          const filaIds = cand.items.map((f) => f.id);
          await json(
            "PUT",
            `/api/admin/ediciones/${edId}/versiones/${versionId}/noches/${noche.id}/planilla/${esp.id}`,
            { filaIds },
            200,
          );
        }
      }

      // Orden de desfile por comparsa (antes de abrir jornadas)
      for (const comp of comparsas) {
        const { data: ordenDesfile } = await json(
          "GET",
          `/api/admin/ediciones/${edId}/versiones/${versionId}/comparsas/${comp.id}/orden-desfile`,
          undefined,
          200,
        );
        const reina = ordenDesfile.items.find((i) => i.rubroCodigo === "reina_de_comparsa");
        const porSujeto = new Map();
        for (const { sujetoId, rubroId } of ordenDesfile.items) {
          if (!porSujeto.has(sujetoId)) porSujeto.set(sujetoId, []);
          porSujeto.get(sujetoId).push({ rubroId });
        }
        const infantil = ([, criterios]) => criterios.some((c) => rubros.some(
          (r) => r.id === c.rubroId && r.categoriaEsInfantil,
        ));
        const resto = [...porSujeto].filter(([id]) => id !== reina.sujetoId);
        const menores = resto.filter(infantil);
        assert.ok(menores.length);
        const bloques = [
          { id: "inicio", titulo: "Bloque infantil", tipo: "INICIO_BLOQUE", posicionDesfile: 2 },
          { id: "fin", titulo: "Fin del bloque infantil", tipo: "FIN_BLOQUE", posicionDesfile: menores.length + 3 },
        ];
        const pasadas = [
          { sujetoId: reina.sujetoId, criterios: porSujeto.get(reina.sujetoId), representacion: "Primer traje" },
          ...menores.map(([sujetoId, criterios]) => ({ sujetoId, criterios, bloqueId: "inicio" })),
          ...resto.filter((item) => !infantil(item)).map(([sujetoId, criterios]) => ({ sujetoId, criterios })),
          { sujetoId: reina.sujetoId, esInformativa: true, representacion: "Segundo traje",
            criterios: [{ rubroId: reina.rubroId, esObligacion: false }] },
        ].map((p, i) => ({ ...p, orden: i + 1, posicionDesfile: i === 0 ? 1 : i <= menores.length ? i + 2 : i + 3 }));
        await json(
          "PUT",
          `/api/admin/ediciones/${edId}/versiones/${versionId}/comparsas/${comp.id}/orden-desfile`,
          { bloques, pasadas },
          200,
        );
      }

      // Sustitución justificada en Noche 1 (DRAFT) sobre Reina del Carnaval de Aramí
      const reinaArami = reinaPorComparsa.get(arami.id);
      const { data: sustitucion } = await json("POST", `/api/admin/ediciones/${edId}/sustituciones`, {
        nocheId: noches[0].id,
        comparsaId: arami.id,
        rubroVersionId: reinaArami.rubroId,
        titularSujetoId: reinaArami.sujetoId,
        sustitutoNombre: "Reemplazo Reina Aramí",
        motivo: "Fuerza mayor",
        respaldo: "Cert. Médico 11/2027",
      }, 201);

      // Abrir edición
      await json("POST", `/api/admin/ediciones/${edId}/apertura`, { claveOperacion: randomUUID() }, 200);

      // Escribano supervisa sustitución
      sesion("esc");
      await json("POST", `/api/escribano/ediciones/${edId}/sustituciones/${sustitucion.id}/supervisar`, {
        confirmar: true, observacion: "Respaldo verificado",
      }, 200);

      // === 79–80: OPERACIÓN DE LAS 3 JORNADAS ===
      const observaciones = [];
      const declarado = { total: 120, bailarines: 90, menores: 30, ritmistas: 30, mayores11: 25 };
      const observadoIncumple = { ...declarado, total: 119, bailarines: 89 };
      const rubBatId = rubroPorCodigo.get("bateria").id;
      const reinaPoramba = reinaPorComparsa.get(poramba.id);
      const reinaAymara = reinaPorComparsa.get(aymara.id);

      for (let nIdx = 0; nIdx < 3; nIdx += 1) {
        const noche = noches[nIdx];
        // Abrir jornada secuencialmente
        sesion("admin");
        await json("POST", `/api/admin/ediciones/${edId}/noches/${noche.id}/apertura`, {
          claveOperacion: randomUUID(),
        }, 200);

        // Obtener pasadas programadas para Comisario
        sesion("com");
        const { data: jornadaCom } = await json("GET", `/api/comisario/noches/${noche.id}`, undefined, 200);
        const pasadaPorNombre = new Map(jornadaCom.pasadas.map((p) => [p.comparsa, p]));
        const pArami = pasadaPorNombre.get("Aramí");
        const pPoramba = pasadaPorNombre.get("Porambá");

        // Marcas de desfile y show de batería (9:00 en Noche 1 para Aramí)
        const baseTs = Date.parse(`2027-02-0${nIdx + 1}T02:00:00.000Z`);
        const marcar = async (pasadaId, tipo, version, offsetSeg) => {
          await json("POST", `/api/comisario/noches/${noche.id}/pasadas/${pasadaId}/marcas`, {
            tipo, version, operationId: randomUUID(),
            observadaEn: new Date(baseTs + offsetSeg * 1000).toISOString(),
          }, 201);
        };
        await marcar(pArami.id, "INGRESO", 0, 0);
        await marcar(pArami.id, "INICIO_BATERIA", 1, 60);
        await marcar(pArami.id, "FIN_BATERIA", 2, nIdx === 0 ? 600 : 420); // 9:00 en N1; 6:00 en N2/N3
        await marcar(pArami.id, "SALIDA", 3, 3000);

        // Conteo de integrantes: Porambá incumple igual en las 3 jornadas
        await json("POST", `/api/comisario/noches/${noche.id}/pasadas/${pPoramba.id}/controles`, {
          operationId: randomUUID(), version: 0, tipo: "CONTEO",
          observadaEn: new Date(baseTs + 120_000).toISOString(),
          datos: { declarado, observado: observadoIncumple, listaConsultada: true, observaciones: "Falta 1 bailarín" },
        }, 201);
        // Dimensiones e incidente en Noche 1
        if (nIdx === 0) {
          await json("POST", `/api/comisario/noches/${noche.id}/pasadas/${pArami.id}/controles`, {
            operationId: randomUUID(), version: 0, tipo: "DIMENSIONES",
            observadaEn: new Date(baseTs + 10_000).toISOString(),
            datos: {
              referenciaActaInicial: "Acta Inicial Fase 11",
              cronometrosSincronizados: true,
              estructuras: [{ tipo: "CARRO", nombre: "Carro Sol", anchoM: 2, largoM: 3 }],
              observaciones: "Medidas reglamentarias verificadas",
            },
          }, 201);
          await json("POST", `/api/comisario/noches/${noche.id}/pasadas/${pArami.id}/controles`, {
            operationId: randomUUID(), version: 1, tipo: "INCIDENTE",
            observadaEn: new Date(baseTs + 20_000).toISOString(),
            datos: { descripcion: "Demora leve en ingreso" },
          }, 201);
        }

        // Jurados envían sus planillas con notas deterministas
        const jurados = ["jur1", "jur2", "jur3"];
        for (let j = 0; j < 3; j += 1) {
          sesion(jurados[j]);
          const asig = asigsPorNoche[nIdx][j];
          const { data: planilla } = await json("GET", `/api/jurado/planillas/${asig.id}`, undefined, 200);
          const evaluables = planilla.filas.filter((f) => f.evaluable);
          assert.equal(planilla.recorrido.length, 6);
          const obligaciones = [];
          for (const { elementos } of planilla.recorrido) {
            assert.ok(elementos.some((e) => e.tipo === "BLOQUE" && e.titulo === "Bloque infantil"));
            const pasadas = elementos.filter((e) => e.tipo === "PASADA");
            assert.ok(pasadas.some((p) => p.esInformativa));
            assert.ok(pasadas.some((p) => p.criterios.length > 1));
            const criterios = pasadas.flatMap((p) => p.criterios);
            assert.equal(criterios.filter((c) => c.rubro.codigo === "mejor_grupo").length, 12);
            for (const c of criterios) {
              if (c.corresponde && !c.esInformativo) obligaciones.push(c.filaId);
              else assert.equal(c.filaId, null);
            }
          }
          assert.deepEqual(obligaciones.sort(), evaluables.map((f) => f.id).sort());

          const puntajes = evaluables.map((f) => {
            const compId = f.sujeto.comparsa.id;
            const rubroId = f.rubro.id;
            let valor = 4;
            let noPresentado = false;
            if (compId === comparsas[3].id) valor = 3;
            if (compId === comparsas[5].id) valor = 5;

            // Alternancia de carros en Aramí: Carro Sol gana N1/N3 (5 vs 2), Carro Luna gana N2 (5 vs 2)
            if (compId === arami.id && f.sujeto.nombre.startsWith("Carro ")) {
              const solGana = nIdx !== 1;
              valor = f.sujeto.nombre === "Carro Sol" ? (solGana ? 5 : 2) : (solGana ? 2 : 5);
            }
            // El primero supera a los otros once.
            if (f.rubro.codigo === "mejor_grupo") {
              valor = f.sujeto.nombre.endsWith("#1") ? 5 : 3;
            }
            // Ausencia explícita (0) de la Reina de Porambá en Noche 2 si el rubro lo permite
            if (nIdx === 1 && j === 0 && f.sujeto.id === reinaPoramba.sujetoId && f.rubro.permiteNoPresentado) {
              valor = 0;
              noPresentado = true;
            }
            // Reina Aymará con 5/5/5 para quedar 1ra en Reina (Princesas derivadas de las demás)
            if (f.sujeto.id === reinaAymara.sujetoId) valor = 5;

            observaciones.push({
              comparsaId: compId,
              nocheId: noche.id,
              rubroId,
              sujetoId: f.sujeto.id,
              valor,
              noPresentado,
            });
            return { filaId: f.id, valor, noPresentado };
          });

          const payload = { operationId: randomUUID(), asignacionId: asig.id, versionId, puntajes };
          await json("POST", "/api/jurado/planillas", payload, 201);

          // Simular desconexión/reenvío idempotente y conflicto 409 en Noche 1 J1
          if (nIdx === 0 && j === 0) {
            await json("POST", "/api/jurado/planillas", payload, 200);
            const alterado = {
              ...payload,
              puntajes: puntajes.map((p, idx) => (idx === 0 ? { ...p, valor: 1, noPresentado: false } : p)),
            };
            await json("POST", "/api/jurado/planillas", alterado, 409);
          }

          // Antes de enviar la última planilla, el cierre de noche debe bloquearse con 409
          if (j === 1) {
            sesion("esc");
            const { data: bloq } = await json(
              "POST",
              `/api/escribano/ediciones/${edId}/noches/${noche.id}/cierre`,
              { confirmar: true },
              409,
            );
            assert.equal(bloq.error, "planillas_pendientes");
          }
        }

        // Escribano intenta excluir a Porambá tras N1 y N2 -> 409; tras N3 -> 201
        sesion("esc");
        if (nIdx < 2) {
          const { data: rechazo } = await json("POST", `/api/escribano/ediciones/${edId}/penalizaciones`, {
            confirmar: true, operationId: randomUUID(), nocheId: noche.id, comparsaId: poramba.id,
            tipo: "MINIMO_INTEGRANTES", motivo: "Intento prematuro", referenciaActa: `Acta Prem-${nIdx + 1}`,
          }, 409);
          assert.equal(rechazo.error, "incumplimiento_integrantes_insuficiente");
        } else {
          await json("POST", `/api/escribano/ediciones/${edId}/penalizaciones`, {
            confirmar: true, operationId: randomUUID(), nocheId: noche.id, comparsaId: poramba.id,
            tipo: "MINIMO_INTEGRANTES", motivo: "Tres jornadas con incumplimiento", referenciaActa: "Acta Exclusión 3/2027",
          }, 201);
        }

        // Cierre de jornada exitosa una vez recibidas todas las planillas
        await json("POST", `/api/escribano/ediciones/${edId}/noches/${noche.id}/cierre`, {
          confirmar: true,
        }, 200);
      }

      // Penalizaciones de tiempo real sobre edición OPEN (después de cerrar las 3 noches, antes del cierre total)
      sesion("esc");
      // 30:01 en Aramí -> 15.00 pts y cede turno
      const { data: p3001 } = await json("POST", `/api/escribano/ediciones/${edId}/penalizaciones`, {
        confirmar: true, operationId: randomUUID(), nocheId: noches[0].id, comparsaId: arami.id,
        tipo: "RETRASO_INGRESO", minutos: 30, duracionRealSegundos: 1801,
        motivo: "Retraso 30:01", referenciaActa: "Acta Ing-3001",
      }, 201);
      assert.equal(p3001.puntosDescuento, 15);
      assert.equal(p3001.cedioTurno, true);

      // 45:00 en Aymará -> 22.50 pts sin tope y cede turno
      const { data: p4500 } = await json("POST", `/api/escribano/ediciones/${edId}/penalizaciones`, {
        confirmar: true, operationId: randomUUID(), nocheId: noches[1].id, comparsaId: aymara.id,
        tipo: "RETRASO_INGRESO", minutos: 45, duracionRealSegundos: 2700,
        motivo: "Retraso 45:00", referenciaActa: "Acta Ing-4500",
      }, 201);
      assert.equal(p4500.puntosDescuento, 22.5);
      assert.equal(p4500.cedioTurno, true);

      // Exceso show de batería 9:00 en Aramí -> 0.50 pts solo sobre Batería
      const { data: pBat } = await json("POST", `/api/escribano/ediciones/${edId}/penalizaciones`, {
        confirmar: true, operationId: randomUUID(), nocheId: noches[0].id, comparsaId: arami.id,
        tipo: "EXCESO_SHOW_BATERIA", minutos: 1, duracionRealSegundos: 540,
        rubroVersionId: rubBatId, motivo: "Show de 9:00", referenciaActa: "Acta Bat-900",
      }, 201);
      assert.equal(pBat.puntosDescuento, 0.5);

      // Verificar consolidado multinoche del Escribano
      const { data: consolidado } = await json(
        "GET",
        `/api/escribano/ediciones/${edId}/incidencias-desfile`,
        undefined,
        200,
      );
      const porambaCons = consolidado.comparsas.find((c) => c.id === poramba.id);
      assert.equal(porambaCons.nochesConIncumplimientoIntegrantes, 3);
      assert.equal(porambaCons.requiereResolucionExclusion, true);
      assert.equal(porambaCons.excluidaAutomaticamente, false);

      // === 81–82: CIERRE TOTAL, SECRETO PRE-APERTURA, ORÁCULO, PREMIACIÓN Y EXPEDIENTE ===
      await json("POST", `/api/escribano/ediciones/${edId}/cierre`, { confirmar: true }, 200);

      // Confidencialidad pre-apertura para Escribano y Admin
      for (const actor of ["esc", "admin"]) {
        sesion(actor);
        assert.equal((await req("GET", `/api/resultados/ediciones/${edId}`)).status, 409);
        assert.equal((await req("GET", `/api/resultados/ediciones/${edId}/puntajes`)).status, 409);
        await json("POST", `/api/resultados/ediciones/${edId}/simulaciones`, {}, 409);
      }

      // Apertura explícita del escrutinio
      sesion("esc");
      await json("POST", `/api/escribano/ediciones/${edId}/escrutinio`, { confirmar: true }, 200);

      // Sin reglas oficiales ratificadas -> 409 motor_no_habilitado + impedimentosCalculo visible
      const { data: bloqCalc } = await json(
        "POST",
        `/api/escribano/ediciones/${edId}/resultados/calcular`,
        { confirmar: true },
        409,
      );
      assert.equal(bloqCalc.error, "motor_no_habilitado");
      const { data: vistaBloq } = await json("GET", `/api/resultados/ediciones/${edId}`, undefined, 200);
      assert.ok(vistaBloq.impedimentosCalculo?.length > 0);

      // La simulaci?n compara sin crear evidencia publicable ni modificar votos.
      const votosIniciales = (await pool.query("SELECT count(*)::int AS cantidad, sum(valor)::int AS suma FROM puntaje_recibido")).rows;
      const rutaSimulacion = `/api/resultados/ediciones/${edId}/simulaciones`;
      for (const actor of [null, "jur1", "com"]) {
        sesion(actor);
        await json("POST", rutaSimulacion, {}, actor ? 403 : 401);
      }
      sesion("esc");
      await json("POST", rutaSimulacion, { escenarioC1: {} }, 400);
      envSimulacion.NODE_ENV = "production";
      await json("POST", rutaSimulacion, {}, 404);
      envSimulacion.NODE_ENV = "test";
      envSimulacion.ENABLE_RESULT_SIMULATION = "false";
      await json("POST", rutaSimulacion, {}, 404);
      envSimulacion.ENABLE_RESULT_SIMULATION = "true";
      assert.equal(vistaBloq.simulacionDisponible, true);
      const { data: simulacion } = await json("POST", rutaSimulacion, {}, 200);
      assert.equal(simulacion.oficial, false);
      assert.equal(simulacion.escenarios.length, 4);
      assert.equal(simulacion.escenarios[0].comparsas.length, 6);
      assert.equal(simulacion.calculoId, undefined);
      sesion("admin");
      const { data: simulacionAdmin } = await json("POST", rutaSimulacion, {}, 200);
      assert.deepEqual(simulacionAdmin.escenarios, simulacion.escenarios);
      assert.deepEqual((await pool.query("SELECT count(*)::int AS cantidad, sum(valor)::int AS suma FROM puntaje_recibido")).rows, votosIniciales);
      assert.equal((await pool.query("SELECT count(*)::int AS cantidad FROM calculo_resultado WHERE edicion_id=$1", [edId])).rows[0].cantidad, 0);
      assert.equal((await pool.query("SELECT count(*)::int AS cantidad FROM auditoria WHERE edicion_id=$1 AND operacion='simulacion_resultados_consultada'", [edId])).rows[0].cantidad, 2);
      sesion("esc");
      await json("POST", `/api/escribano/ediciones/${edId}/resultados/calcular`, { confirmar: true }, 409);

      // Inyectar fixture solo en memoria del test (reglas-oficiales.js permanece vacío en producción)
      reglasOficiales.push({
        edicionId: edId,
        versionId,
        motor: "GOYA_2027_V2_3",
        revision: "ensayo-P17",
        autoridad: "COC simulada", fechaRatificacion: "2027-01-01", referenciaActa: "Prueba P17",
        escenarioC1: { seleccionNominado: "MEJOR_POR_NOCHE", acumulacionIndividuales: "PROMEDIO_NOCHES" },
      });

      const { data: calc } = await json(
        "POST",
        `/api/escribano/ediciones/${edId}/resultados/calcular`,
        { confirmar: true },
        201,
      );
      assert.equal(calc.algoritmo, "GOYA_2027_V2_3");
      for (const c of calc.comparsas) {
        assert.equal(simulacion.escenarios[0].comparsas.find((s) => s.comparsaId === c.comparsa.id).total, c.puntajeTotal);
      }

      // Registrar resolución COC y publicar (resolviendo empates si los hay)
      await json("POST", `/api/escribano/ediciones/${edId}/resoluciones-coc`, {
        confirmar: true,
        operationId: randomUUID(),
        tipo: "EXCLUSION_COMPARSA",
        alcance: "Porambá",
        decision: "Confirmar exclusión del campeonato manteniendo premios individuales elegibles",
        referenciaActa: "Acta COC P17-01",
      }, 201);

      assert.ok(
        calc.empates.some((e) => e.estado === "PENDIENTE"),
        "Debe existir al menos un empate pendiente para validar su resolución",
      );
      const resolverPorNombre = (empate) => {
        // Selección explícita e independiente del orden de candidatos (nunca candidatos[0]).
        const ordenados = [...empate.candidatos].sort((a, b) =>
          String(a.nombre ?? a.id).localeCompare(String(b.nombre ?? b.id), "es"),
        );
        return ordenados[ordenados.length - 1].id;
      };
      for (const empate of calc.empates.filter((e) => e.estado === "PENDIENTE")) {
        const ganadorExplicito = resolverPorNombre(empate);
        const invertidos = [...empate.candidatos].reverse();
        assert.equal(
          resolverPorNombre({ ...empate, candidatos: invertidos }),
          ganadorExplicito,
          "La resolución explícita debe ser invariante a la permutación de candidatos",
        );
        await json(
          "POST",
          `/api/escribano/ediciones/${edId}/resultados/${calc.id}/empates/${empate.id}/resolver`,
          {
            confirmar: true,
            ganadorId: ganadorExplicito,
            motivoResolucion: "Resolución COC de ensayo por criterio explícito",
            referenciaActa: "Acta COC P17-02",
          },
          200,
        );
      }

      const { data: publicado } = await json(
        "POST",
        `/api/escribano/ediciones/${edId}/resultados/${calc.id}/publicar`,
        { confirmar: true },
        200,
      );
      assert.equal(publicado.estado, "PUBLICADO");

      // Contraste contra oráculo aritmético independiente (BigInt)
      const esperado = oraculoIndependienteV23({
        comparsas,
        rubros,
        noches: noches.map((n) => n.id),
        observaciones,
        penalizaciones: [
          { comparsaId: arami.id, tipo: "RETRASO_INGRESO", puntosDescuento: 15 },
          { comparsaId: aymara.id, tipo: "RETRASO_INGRESO", puntosDescuento: 22.5 },
          { comparsaId: arami.id, tipo: "EXCESO_SHOW_BATERIA", puntosDescuento: 0.5 },
          { comparsaId: poramba.id, tipo: "MINIMO_INTEGRANTES", puntosDescuento: 0 },
        ],
      });

      for (const filaApi of publicado.comparsas) {
        const esp = esperado.get(filaApi.comparsa.id);
        const detalle = `api=${JSON.stringify({
          fijos: filaApi.puntajeFijos, nom: filaApi.puntajeNominativos,
          carros: filaApi.puntajeCarros, descR: filaApi.descuentoRubros,
          descG: filaApi.descuentoGeneral, total: filaApi.puntajeTotal,
        })} esp=${JSON.stringify({
          genB: esp.generalesBruto, ind: esp.individuales,
          descR: esp.descuentoRubros, descG: esp.descuentoGeneral, total: esp.puntajeTotal,
        })}`;
        assert.equal(filaApi.descalificadaComparsa, esp.descalificada, `descalificada ${esp.nombre} ${detalle}`);
        assert.equal(filaApi.descuentoRubros, esp.descuentoRubros, `descuentoRubros ${esp.nombre} ${detalle}`);
        assert.equal(filaApi.descuentoGeneral, esp.descuentoGeneral, `descuentoGeneral ${esp.nombre} ${detalle}`);
        assert.equal(filaApi.puntajeTotal, esp.puntajeTotal, `puntajeTotal ${esp.nombre} ${detalle}`);
      }

      // Verificar totales exactos truncados (incluye 8/3 en Reina de Porambá -> .66 sin redondear)
      const porNombre = new Map(publicado.comparsas.map((f) => [f.comparsa.nombre, f]));
      const resumenComparsas = JSON.stringify([...porNombre.entries()].map(([n, f]) => ({
        n,
        genB: esperado.get(f.comparsa.id).generalesBruto,
        ind: esperado.get(f.comparsa.id).individuales,
        descR: f.descuentoRubros,
        descG: f.descuentoGeneral,
        total: f.puntajeTotal,
        pos: f.posicion,
        desc: f.descalificadaComparsa,
      })));
      assert.equal(porNombre.get("Aramí").puntajeTotal, 526.5, resumenComparsas);
      assert.equal(porNombre.get("Aymará").puntajeTotal, 505.5, resumenComparsas);
      assert.equal(porNombre.get("Porambá").puntajeTotal, 526.55, resumenComparsas);
      assert.equal(porNombre.get("Itá Verá").puntajeTotal, 404, resumenComparsas);
      assert.equal(porNombre.get("Oh Bahía").puntajeTotal, 527, resumenComparsas);
      assert.equal(porNombre.get("Tropical").puntajeTotal, 650, resumenComparsas);
      assert.equal(porNombre.get("Porambá").descalificadaComparsa, true, resumenComparsas);
      assert.equal(porNombre.get("Aramí").posicion, 3, resumenComparsas);
      assert.equal(porNombre.get("Aymará").posicion, 4, resumenComparsas);
      assert.equal(porNombre.get("Itá Verá").descalificadaComparsa, false, resumenComparsas);
      assert.equal(porNombre.get("Oh Bahía").descalificadaComparsa, false, resumenComparsas);
      assert.equal(porNombre.get("Tropical").descalificadaComparsa, false, resumenComparsas);
      assert.equal(porNombre.get("Tropical").posicion, 1, resumenComparsas);
      assert.equal(porNombre.get("Oh Bahía").posicion, 2, resumenComparsas);
      assert.equal(porNombre.get("Itá Verá").posicion, 5, resumenComparsas);
      assert.equal(porNombre.size, 6, "El escrutinio debe incluir las seis comparsas del escenario.");

      // Verificar elegibilidad individual: Reina de Aramí (sustituida) y Reina de Porambá (ausente en N2) -> false
      const bloqueReina = publicado.rubros.find((b) => b.rubro.codigo === "reina_del_carnaval");
      const rArami = bloqueReina.resultados.find((r) => r.sujeto.id === reinaArami.sujetoId);
      assert.equal(rArami.detalle.elegiblePremio, false);
      const rPoramba = bloqueReina.resultados.find((r) => r.sujeto.id === reinaPoramba.sujetoId);
      assert.equal(rPoramba.detalle.elegiblePremio, false);

      // Premiación en orden inverso (campeona al final)
      const { data: prem } = await json("GET", `/api/resultados/ediciones/${edId}/premiacion`, undefined, 200);
      assert.equal(prem.ordenPremiacionInverso.at(-1).ambito, "COMPARSA");
      assert.equal(prem.ordenPremiacionInverso.at(-1).posicion, 1);

      // Contar puntajes originales antes de emitir actas
      const { rows: [antesPuntajes] } = await pool.query("SELECT count(*)::int AS n FROM puntaje_recibido");

      // Emisión del expediente completo y las 8 representaciones V2.3
      const { data: acta } = await json(
        "POST",
        `/api/escribano/ediciones/${edId}/resultados/${calc.id}/actas`,
        { confirmar: true, operationId: randomUUID() },
        201,
      );
      assert.deepEqual(
        acta.representaciones.map((r) => r.formato).sort(),
        [
          "CLASIFICACION_PDF",
          "CSV",
          "DESGLOSE_COMPARSA_PDF",
          "EXPEDIENTE_PDF",
          "PDF",
          "PENALIZACIONES_PDF",
          "PLANILLAS_CUSTODIA_PDF",
          "PREMIOS_PDF",
        ],
      );

      for (const rep of acta.representaciones) {
        const slug = rep.formato.toLowerCase();
        const desc = await req("GET", `/api/resultados/ediciones/${edId}/actas/${acta.id}/${slug}/descargar`);
        assert.equal(desc.status, 200);
        const bytes = Buffer.from(await desc.arrayBuffer());
        assert.equal(sha256(bytes), rep.sha256);
        assert.equal(desc.headers.get("x-acta-sha256"), rep.sha256);
        if (rep.formato === "PDF" || rep.formato === "EXPEDIENTE_PDF") {
          const txt = await textoPdf(bytes);
          assert.ok(!txt.includes("Jurado Baile P17"));
        }
      }

      // ADMIN no ve, no descarga y no verifica PLANILLAS_CUSTODIA_PDF
      sesion("admin");
      const { data: actasAdmin } = await json("GET", `/api/resultados/ediciones/${edId}/actas`, undefined, 200);
      assert.ok(!actasAdmin.items[0].representaciones.some((r) => r.formato === "PLANILLAS_CUSTODIA_PDF"));
      assert.equal((await req("GET", `/api/resultados/ediciones/${edId}/actas/${acta.id}/pdf/descargar`)).status, 200);
      assert.equal((await req("GET", `/api/resultados/ediciones/${edId}/actas/${acta.id}/planillas_custodia_pdf/descargar`)).status, 403);
      assert.equal((await req("GET", `/api/resultados/ediciones/${edId}/actas/${acta.id}/planillas_custodia_pdf/verificar`)).status, 403);

      // Inmutabilidad de puntajes confirmados
      const { rows: [despuesPuntajes] } = await pool.query("SELECT count(*)::int AS n FROM puntaje_recibido");
      assert.equal(despuesPuntajes.n, antesPuntajes.n);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
