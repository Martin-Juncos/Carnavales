// Ensayo integral de aceptación · Etapa P8 (tareas 37–40):
// 37. Tres noches ficticias y resultados esperados calculados independientemente fuera del motor.
// 38. Desconexiones, reenvíos idempotentes y bloqueo de cierre por faltantes.
// 39. Contraste de clasificación, premios, sanciones, copias y auditoría con los parciales.
// 40. Reproducción de ediciones históricas GOYA_2027_V1 y GOYA_2026_V1 sobre esquema 0068.

import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { PDFDocument, decodePDFRawStream } from "pdf-lib";
import { manejarErrores } from "../../../src/http/manejo-errores.js";
import { crearRutasConsultaActas } from "../../../src/modules/actas/actas-resultados.routes.js";
import { crearRutasComisario } from "../../../src/modules/comisario/comisario.routes.js";
import { crearRutasEscribano } from "../../../src/modules/escribano/escribano.routes.js";
import { crearRutasResultados } from "../../../src/modules/resultados/resultados.routes.js";
import { crearRutasJurado } from "../../../src/modules/votacion/jurado.routes.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

const url = process.env.TEST_DATABASE_URL?.trim();

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const truncar2 = (num, den) => Math.floor((num * 100) / den) / 100;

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
  let actor = null;
  const obtenerSesion = () => (actor ? { user: { id: actor } } : null);
  const app = express();
  app.use("/api/jurado", crearRutasJurado({ pool, obtenerSesion }));
  app.use("/api/comisario", crearRutasComisario({ pool, obtenerSesion }));
  app.use("/api/escribano", crearRutasEscribano({ pool, obtenerSesion, reglasOficiales }));
  app.use("/api/resultados", crearRutasResultados({ pool, obtenerSesion, reglasOficiales }));
  app.use("/api/resultados", crearRutasConsultaActas({ pool, obtenerSesion }));
  app.use(manejarErrores);
  return {
    app,
    sesion: (id) => { actor = id; },
  };
}

async function sembrarActores(pool) {
  await pool.query(`
    INSERT INTO usuario (id, nombre, correo, correo_verificado) VALUES
      ('admin', 'Admin P8', 'admin@p8.test', true),
      ('esc', 'Escribano P8', 'esc@p8.test', true),
      ('com', 'Comisario P8', 'com@p8.test', true),
      ('jur1', 'Jurado Baile P8', 'j1@p8.test', true),
      ('jur2', 'Jurado Vestuario P8', 'j2@p8.test', true),
      ('jur3', 'Jurado Bateria P8', 'j3@p8.test', true);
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
}

test("P8-37/38/39: ensayo integral GOYA_2027_V2_3 con verificación independiente, empate truncado, expediente SHA-256 y RBAC", { skip: !url }, async () => {
  await withIsolatedSchema(url, async (pool) => {
    await sembrarActores(pool);
    const edicion = randomUUID();
    const version = randomUUID();
    const [espJ1, espJ2, espJ3] = [randomUUID(), randomUUID(), randomUUID()];
    const catInf = randomUUID();
    const [compArami, compAymara, compPoramba] = [randomUUID(), randomUUID(), randomUUID()];
    const noches = [randomUUID(), randomUUID(), randomUUID()];

    await pool.query(
      `INSERT INTO edicion (id, nombre, anio, estado, creada_por, version_motor, version_plantilla)
       VALUES ($1, 'Goya 2027 Ensayo Integral', 2027, 'CONFIGURING', 'admin', 'GOYA_2027_V2_3', 'GOYA_2027_V2_3')`,
      [edicion],
    );
    await pool.query(
      "INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por) VALUES ($1, $2, 1, 'BORRADOR', 'V2.3', 'admin')",
      [version, edicion],
    );
    await pool.query(
      "INSERT INTO categoria_rubro (id, version_id, edicion_id, nombre, orden, es_infantil) VALUES ($1, $2, $3, 'Infantil', 1, true)",
      [catInf, version, edicion],
    );
    await pool.query(
      `INSERT INTO especialidad (id, edicion_id, codigo, nombre, orden) VALUES
         ($1, $4, 'J1', 'Baile', 1),
         ($2, $4, 'J2', 'Vestuario', 2),
         ($3, $4, 'J3', 'Batería', 3)`,
      [espJ1, espJ2, espJ3, edicion],
    );
    await pool.query(
      `INSERT INTO comparsa (id, edicion_id, categoria, nombre) VALUES
         ($1, $4, 'PRIMERA', 'Aramí'),
         ($2, $4, 'PRIMERA', 'Aymará'),
         ($3, $4, 'PRIMERA', 'Porambá')`,
      [compArami, compAymara, compPoramba, edicion],
    );

    // Rubros V2.3
    const rub = {
      diseno: randomUUID(),
      carro: randomUUID(),
      carroDiseno: randomUUID(),
      carroReal: randomUUID(),
      carroImp: randomUUID(),
      coreo: randomUUID(),
      comision: randomUUID(),
      mejorGrupo: randomUUID(),
      bateria: randomUUID(),
      reina: randomUUID(),
      reinaInf: randomUUID(),
    };
    await pool.query(
      `INSERT INTO rubro_version
         (id, edicion_id, version_id, codigo, nombre, tipo_sujeto, tipo_rubro, orden, evaluable, suma_a_comparsa, modalidad_calculo, puestos_premiados, nominados_maximos_por_comparsa, categoria_id, permite_no_presentado)
       VALUES
         ($1, $9, $10, 'diseno_e_interpretacion', 'Diseño e Interpretación', 'COMPARSA', 'NOMINATIVO', 1,  true,  true,  'FIJO_GENERAL',    1, NULL, NULL, true),
         ($2, $9, $10, 'carro_alegorico',         'Carro Alegórico',         'CARRO',    'NOMINATIVO', 2,  false, true,  'FIJO_GENERAL',    1, NULL, NULL, true),
         ($3, $9, $10, 'coreografia',             'Coreografía',             'COMPARSA', 'NOMINATIVO', 6,  false, true,  'FIJO_GENERAL',    1, NULL, NULL, true),
         ($4, $9, $10, 'comision_de_frente',      'Comisión de Frente',      'GRUPO',    'NOMINATIVO', 7,  true,  false, 'FIJO_INDIVIDUAL', 1, NULL, NULL, true),
         ($5, $9, $10, 'mejor_grupo',             'Mejor Grupo de Pasistas', 'GRUPO',    'ALEATORIO',  8,  true,  false, 'ALEATORIO',       1, 4,    NULL, true),
         ($6, $9, $10, 'bateria',                 'Batería',                 'BATERIA',  'NOMINATIVO', 9,  true,  true,  'FIJO_GENERAL',    1, NULL, NULL, true),
         ($7, $9, $10, 'reina_del_carnaval',      'Reina del Carnaval',      'PERSONA',  'ALEATORIO',  10, true,  false, 'ALEATORIO',       3, 4,    NULL, true),
         ($8, $9, $10, 'reina_infantil',          'Reina Infantil',          'PERSONA',  'NOMINATIVO', 11, true,  false, 'FIJO_INDIVIDUAL', 1, NULL, $11,  true)`,
      [
        rub.diseno, rub.carro, rub.coreo, rub.comision,
        rub.mejorGrupo, rub.bateria, rub.reina, rub.reinaInf,
        edicion, version, catInf,
      ],
    );
    await pool.query(
      `INSERT INTO rubro_version
         (id, edicion_id, version_id, codigo, nombre, tipo_sujeto, tipo_rubro, orden, evaluable, suma_a_comparsa, padre_id)
       VALUES
         ($1, $4, $5, 'carro_diseno', 'Diseño del carro', 'CARRO', 'NOMINATIVO', 3, true, true, $6),
         ($2, $4, $5, 'carro_realizacion', 'Realización y acabados', 'CARRO', 'NOMINATIVO', 4, true, true, $6),
         ($3, $4, $5, 'carro_impacto', 'Impacto visual', 'CARRO', 'NOMINATIVO', 5, true, true, $6)`,
      [rub.carroDiseno, rub.carroReal, rub.carroImp, edicion, version, rub.carro],
    );

    const vincularEsp = async (rubroId, esps) => {
      for (const e of esps) {
        await pool.query("INSERT INTO rubro_especialidad (edicion_id, rubro_version_id, especialidad_id) VALUES ($1, $2, $3)", [edicion, rubroId, e]);
      }
    };
    await vincularEsp(rub.diseno, [espJ1, espJ2, espJ3]);
    await vincularEsp(rub.carroDiseno, [espJ2]);
    await vincularEsp(rub.carroReal, [espJ1, espJ2]);
    await vincularEsp(rub.carroImp, [espJ1, espJ3]);
    await vincularEsp(rub.comision, [espJ1, espJ2]);
    await vincularEsp(rub.mejorGrupo, [espJ1, espJ2]);
    await vincularEsp(rub.bateria, [espJ1, espJ2, espJ3]);
    await vincularEsp(rub.reina, [espJ1, espJ2, espJ3]);
    await vincularEsp(rub.reinaInf, [espJ1, espJ2]);

    // Participantes PERSONA y sujetos evaluables
    const personas = {};
    for (const [k, nom] of [
      ["luciaA1", "Lucía A1"], ["anaA2", "Ana A2"], ["sofiaB1", "Sofía B1"],
      ["elenaC1", "Elena C1"], ["claraC2", "Clara C2"], ["ninaA", "Nina Infantil"],
    ]) {
      const id = randomUUID();
      personas[k] = id;
      await pool.query("INSERT INTO participante (id, edicion_id, nombre_completo) VALUES ($1, $2, $3)", [id, edicion, nom]);
    }
    const mkSuj = async (comparsaId, tipo, { nombre = null, part = null, cant = null } = {}) => {
      const id = randomUUID();
      await pool.query(
        "INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, participante_id, nombre, cantidad_integrantes) VALUES ($1, $2, $3, $4, $5, $6, $7)",
        [id, edicion, comparsaId, tipo, part, nombre, cant],
      );
      return id;
    };
    const suj = {
      arami: {
        comp: await mkSuj(compArami, "COMPARSA", { nombre: "Aramí" }),
        bat: await mkSuj(compArami, "BATERIA", { nombre: "Batería Aramí" }),
        carroA: await mkSuj(compArami, "CARRO", { nombre: "Carro A Aramí" }),
        carroB: await mkSuj(compArami, "CARRO", { nombre: "Carro B Aramí" }),
        comision: await mkSuj(compArami, "GRUPO", { nombre: "Comisión Aramí", cant: 6 }),
        g1: await mkSuj(compArami, "GRUPO", { nombre: "Grupo 1 Aramí", cant: 8 }),
        g2: await mkSuj(compArami, "GRUPO", { nombre: "Grupo 2 Aramí", cant: 7 }),
        luciaA1: await mkSuj(compArami, "PERSONA", { part: personas.luciaA1 }),
        anaA2: await mkSuj(compArami, "PERSONA", { part: personas.anaA2 }),
        ninaA: await mkSuj(compArami, "PERSONA", { part: personas.ninaA }),
      },
      aymara: {
        comp: await mkSuj(compAymara, "COMPARSA", { nombre: "Aymará" }),
        bat: await mkSuj(compAymara, "BATERIA", { nombre: "Batería Aymará" }),
        carroA: await mkSuj(compAymara, "CARRO", { nombre: "Carro A Aymará" }),
        carroB: await mkSuj(compAymara, "CARRO", { nombre: "Carro B Aymará" }),
        comision: await mkSuj(compAymara, "GRUPO", { nombre: "Comisión Aymará", cant: 6 }),
        g1: await mkSuj(compAymara, "GRUPO", { nombre: "Grupo 1 Aymará", cant: 8 }),
        g2: await mkSuj(compAymara, "GRUPO", { nombre: "Grupo 2 Aymará", cant: 7 }),
        sofiaB1: await mkSuj(compAymara, "PERSONA", { part: personas.sofiaB1 }),
      },
      poramba: {
        comp: await mkSuj(compPoramba, "COMPARSA", { nombre: "Porambá" }),
        bat: await mkSuj(compPoramba, "BATERIA", { nombre: "Batería Porambá" }),
        carroA: await mkSuj(compPoramba, "CARRO", { nombre: "Carro A Porambá" }),
        carroB: await mkSuj(compPoramba, "CARRO", { nombre: "Carro B Porambá" }),
        comision: await mkSuj(compPoramba, "GRUPO", { nombre: "Comisión Porambá", cant: 6 }),
        g1: await mkSuj(compPoramba, "GRUPO", { nombre: "Grupo 1 Porambá", cant: 8 }),
        g2: await mkSuj(compPoramba, "GRUPO", { nombre: "Grupo 2 Porambá", cant: 7 }),
        elenaC1: await mkSuj(compPoramba, "PERSONA", { part: personas.elenaC1 }),
        claraC2: await mkSuj(compPoramba, "PERSONA", { part: personas.claraC2 }),
      },
    };

    // Generar filas por especialidad y guardar mapa de puntajes esperados por (nocheIdx, espId, filaId)
    const filas = [];
    const notasPorNocheEsp = [[new Map(), new Map(), new Map()], [new Map(), new Map(), new Map()], [new Map(), new Map(), new Map()]];
    const espIdx = new Map([[espJ1, 0], [espJ2, 1], [espJ3, 2]]);
    let ordenFila = 0;

    const addFila = async (espId, rubroId, sujetoId, notas3) => {
      const id = randomUUID();
      ordenFila += 1;
      await pool.query(
        "INSERT INTO fila_planilla (id, edicion_id, especialidad_id, rubro_version_id, sujeto_id, orden, origen) VALUES ($1, $2, $3, $4, $5, $6, 'GENERADA')",
        [id, edicion, espId, rubroId, sujetoId, ordenFila],
      );
      filas.push({ id, espId, rubroId, orden: ordenFila });
      for (let n = 0; n < 3; n += 1) {
        const valor = notas3[n];
        notasPorNocheEsp[n][espIdx.get(espId)].set(id, {
          filaId: id,
          valor,
          noPresentado: valor === 0,
        });
      }
    };

    // Diseño e Interpretación (J1,J2,J3): Aramí/Porambá = 15/noche (45); Aymará = 13,15,15 (43)
    for (const e of [espJ1, espJ2, espJ3]) {
      await addFila(e, rub.diseno, suj.arami.comp, [5, 5, 5]);
      await addFila(e, rub.diseno, suj.poramba.comp, [5, 5, 5]);
      await addFila(e, rub.diseno, suj.aymara.comp, e === espJ3 ? [5, 5, 5] : [4, 5, 5]);
    }
    for (const c of [suj.arami, suj.aymara, suj.poramba]) {
      for (const e of [espJ1, espJ2, espJ3]) await addFila(e, rub.bateria, c.bat, [5, 5, 5]);
    }
    // Carros: Aramí A=(25,12,25) y B=(12,22,12) => mejor por noche = 25+22+25 = 72!
    await addFila(espJ2, rub.carroDiseno, suj.arami.carroA, [5, 2, 5]);
    await addFila(espJ1, rub.carroReal, suj.arami.carroA, [5, 2, 5]);
    await addFila(espJ2, rub.carroReal, suj.arami.carroA, [5, 2, 5]);
    await addFila(espJ1, rub.carroImp, suj.arami.carroA, [5, 3, 5]);
    await addFila(espJ3, rub.carroImp, suj.arami.carroA, [5, 3, 5]);
    await addFila(espJ2, rub.carroDiseno, suj.arami.carroB, [2, 4, 2]);
    await addFila(espJ1, rub.carroReal, suj.arami.carroB, [2, 4, 2]);
    await addFila(espJ2, rub.carroReal, suj.arami.carroB, [2, 4, 2]);
    await addFila(espJ1, rub.carroImp, suj.arami.carroB, [3, 5, 3]);
    await addFila(espJ3, rub.carroImp, suj.arami.carroB, [3, 5, 3]);

    for (const c of [suj.aymara, suj.poramba]) {
      await addFila(espJ2, rub.carroDiseno, c.carroA, [5, 5, 5]);
      await addFila(espJ1, rub.carroReal, c.carroA, [5, 5, 5]);
      await addFila(espJ2, rub.carroReal, c.carroA, [5, 5, 5]);
      await addFila(espJ1, rub.carroImp, c.carroA, [5, 5, 5]);
      await addFila(espJ3, rub.carroImp, c.carroA, [5, 5, 5]);
      await addFila(espJ2, rub.carroDiseno, c.carroB, [1, 1, 1]);
      await addFila(espJ1, rub.carroReal, c.carroB, [1, 1, 1]);
      await addFila(espJ2, rub.carroReal, c.carroB, [1, 1, 1]);
      await addFila(espJ1, rub.carroImp, c.carroB, [1, 1, 1]);
      await addFila(espJ3, rub.carroImp, c.carroB, [1, 1, 1]);
    }

    // Coreografía: Comisión J1+J2 + mejor Grupo J1+J2 (notas originales sin promediar!)
    await addFila(espJ1, rub.comision, suj.arami.comision, [5, 5, 5]);
    await addFila(espJ2, rub.comision, suj.arami.comision, [5, 5, 5]);
    await addFila(espJ1, rub.mejorGrupo, suj.arami.g1, [5, 5, 5]);
    await addFila(espJ2, rub.mejorGrupo, suj.arami.g1, [4, 4, 4]); // 5+4 = 9/noche => 27
    await addFila(espJ1, rub.mejorGrupo, suj.arami.g2, [3, 3, 3]);
    await addFila(espJ2, rub.mejorGrupo, suj.arami.g2, [4, 4, 4]);

    await addFila(espJ1, rub.comision, suj.aymara.comision, [5, 5, 5]);
    await addFila(espJ2, rub.comision, suj.aymara.comision, [5, 5, 5]);
    await addFila(espJ1, rub.mejorGrupo, suj.aymara.g1, [5, 5, 5]);
    await addFila(espJ2, rub.mejorGrupo, suj.aymara.g1, [4, 4, 4]); // 5+4 = 9/noche => 27 (empate exacto con Aramí)
    await addFila(espJ1, rub.mejorGrupo, suj.aymara.g2, [3, 3, 3]);
    await addFila(espJ2, rub.mejorGrupo, suj.aymara.g2, [3, 3, 3]);

    await addFila(espJ1, rub.comision, suj.poramba.comision, [5, 5, 5]);
    await addFila(espJ2, rub.comision, suj.poramba.comision, [5, 5, 5]);
    await addFila(espJ1, rub.mejorGrupo, suj.poramba.g1, [5, 5, 5]);
    await addFila(espJ2, rub.mejorGrupo, suj.poramba.g1, [5, 5, 5]); // 10/noche => 30
    await addFila(espJ1, rub.mejorGrupo, suj.poramba.g2, [2, 2, 2]);
    await addFila(espJ2, rub.mejorGrupo, suj.poramba.g2, [2, 2, 2]);

    // Individuales: Reina del Carnaval (J1,J2,J3) y Reina Infantil (J1,J2 sin J3)
    for (const e of [espJ1, espJ2, espJ3]) {
      await addFila(e, rub.reina, suj.arami.luciaA1, [5, 1, 5]); // sustituida en N1 -> inelegible
      await addFila(e, rub.reina, suj.arami.anaA2, [4, 4, 4]);   // elegible: 4.00
      await addFila(e, rub.reina, suj.aymara.sofiaB1, [5, 4, 5]); // elegible: 14/3 = 4.66
      await addFila(e, rub.reina, suj.poramba.elenaC1, [3, 3, 3]); // elegible: 3.00
      await addFila(e, rub.reina, suj.poramba.claraC2, [0, 1, 1]); // 0 «No se presentó» en N1
    }
    await addFila(espJ1, rub.reinaInf, suj.arami.ninaA, [5, 5, 5]);
    await addFila(espJ2, rub.reinaInf, suj.arami.ninaA, [5, 5, 5]);

    // Noches, orden de presentación, configuración de planillas, comisario y sustitución
    await pool.query(
      `INSERT INTO noche (id, edicion_id, orden, nombre, tipo, estado, cuenta_para_puntaje) VALUES
         ($1, $4, 1, 'Primera', 'COMPETENCIA', 'DRAFT', true),
         ($2, $4, 2, 'Segunda', 'COMPETENCIA', 'DRAFT', true),
         ($3, $4, 3, 'Tercera', 'COMPETENCIA', 'DRAFT', true)`,
      [noches[0], noches[1], noches[2], edicion],
    );
    const pasadasN1 = [randomUUID(), randomUUID(), randomUUID()];
    for (let n = 0; n < 3; n += 1) {
      const pIds = n === 0 ? pasadasN1 : [randomUUID(), randomUUID(), randomUUID()];
      await pool.query(
        `INSERT INTO orden_presentacion (id, edicion_id, noche_id, comparsa_id, orden_presentacion, programado_en) VALUES
           ($1, $4, $5, $6, 1, '2027-01-31T02:30:00.000Z'),
           ($2, $4, $5, $7, 2, '2027-01-31T03:30:00.000Z'),
           ($3, $4, $5, $8, 3, '2027-01-31T04:30:00.000Z')`,
        [pIds[0], pIds[1], pIds[2], edicion, noches[n], compArami, compAymara, compPoramba],
      );
      await pool.query(
        "INSERT INTO designacion_comisario (edicion_id, noche_id, usuario_id, ayudantes) VALUES ($1, $2, 'com', ARRAY['Eva','Luz','Leo'])",
        [edicion, noches[n]],
      );
      for (const e of [espJ1, espJ2, espJ3]) {
        await pool.query(
          "INSERT INTO configuracion_planilla_noche (edicion_id, version_id, noche_id, especialidad_id) VALUES ($1, $2, $3, $4)",
          [edicion, version, noches[n], e],
        );
        for (const f of filas.filter((x) => x.espId === e)) {
          await pool.query(
            `INSERT INTO configuracion_planilla_noche_fila (edicion_id, version_id, noche_id, especialidad_id, fila_id, rubro_id, orden)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [edicion, version, noches[n], e, f.id, f.rubroId, f.orden],
          );
        }
      }
    }

    // Sustitución justificada en Noche 1 DRAFT sobre Lucía A1 (supervisada luego por Escribano)
    const { rows: [sub] } = await pool.query(
      `INSERT INTO sustitucion_participante
         (edicion_id, noche_id, comparsa_id, rubro_version_id, titular_sujeto_id, sustituto_nombre, motivo, respaldo, registrado_por)
       VALUES ($1, $2, $3, $4, $5, 'Reemplazo Lucía', 'Fuerza mayor', 'Cert. Médico 1', 'admin')
       RETURNING id`,
      [edicion, noches[0], compArami, rub.reina, suj.arami.luciaA1],
    );

    await pool.query("UPDATE version_reglamento SET estado = 'PUBLICADA', publicada_por = 'admin', publicada_en = now() WHERE id = $1", [version]);
    await pool.query("UPDATE edicion SET estado = 'OPEN', abierta_en = now(), abierta_por = 'admin' WHERE id = $1", [edicion]);
    await pool.query("UPDATE version_reglamento SET estado = 'CONGELADA', congelada_en = now() WHERE id = $1", [version]);

    const reglas = [];
    const { app, sesion } = crearServidor(pool, reglas);
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}`;
    const api = (ruta, opts) => fetch(`${base}${ruta}`, opts);
    const post = (ruta, body) => api(ruta, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    try {
      // Escribano supervisa sustitución
      sesion("esc");
      assert.equal((await post(`/api/escribano/ediciones/${edicion}/sustituciones/${sub.id}/supervisar`, {
        confirmar: true,
        observacion: "Documentación verificada",
      })).status, 200);

      // Procesar las 3 noches con reenvíos idempotentes, bloqueo de cierre y controles de Comisario
      for (let n = 0; n < 3; n += 1) {
        await pool.query("UPDATE noche SET estado = 'OPEN', abierta_en = now() WHERE id = $1", [noches[n]]);
        const asigs = [randomUUID(), randomUUID(), randomUUID()];
        const instId = randomUUID();
        const jurados = ["jur1", "jur2", "jur3"];
        const esps = [espJ1, espJ2, espJ3];
        for (let j = 0; j < 3; j += 1) {
          await pool.query(
            "INSERT INTO asignacion_jurado (id, edicion_id, jurado_id, noche_id, especialidad_id, creada_por) VALUES ($1, $2, $3, $4, $5, 'admin')",
            [asigs[j], edicion, jurados[j], noches[n], esps[j]],
          );
        }
        await pool.query(
          "INSERT INTO instantanea_planillas_esperadas (id, edicion_id, noche_id, version_id, congelada_en, filas_configuradas) VALUES ($1, $2, $3, $4, now(), true)",
          [instId, edicion, noches[n], version],
        );
        for (let j = 0; j < 3; j += 1) {
          await pool.query(
            "INSERT INTO instantanea_planilla_esperada_detalle (instantanea_id, edicion_id, noche_id, asignacion_id) VALUES ($1, $2, $3, $4)",
            [instId, edicion, noches[n], asigs[j]],
          );
        }

        // Enviar J1 y J2
        for (let j = 0; j < 2; j += 1) {
          sesion(jurados[j]);
          const payload = {
            operationId: randomUUID(),
            asignacionId: asigs[j],
            versionId: version,
            puntajes: [...notasPorNocheEsp[n][j].values()],
          };
          assert.equal((await post("/api/jurado/planillas", payload)).status, 201);
          if (n === 0 && j === 0) {
            // Reenvío idempotente y conflicto por cambio de puntaje
            assert.equal((await post("/api/jurado/planillas", payload)).status, 200);
            const alterado = {
              ...payload,
              puntajes: payload.puntajes.map((p, idx) => (idx === 0 ? { ...p, valor: 1, noPresentado: false } : p)),
            };
            assert.equal((await post("/api/jurado/planillas", alterado)).status, 409);
          }
        }

        // Noche 1: cierre bloqueado mientras falta J3
        if (n === 0) {
          sesion("esc");
          const rBloq = await post(`/api/escribano/ediciones/${edicion}/noches/${noches[0]}/cierre`, { confirmar: true });
          assert.equal(rBloq.status, 409);
          assert.equal((await rBloq.json()).error, "planillas_pendientes");

          // Comisario registra marcas (idempotente), conteo y dimensiones, sin acceso a otros roles
          sesion("com");
          assert.equal((await api("/api/jurado/contextos")).status, 403);
          assert.equal((await api(`/api/resultados/ediciones/${edicion}`)).status, 403);
          assert.equal((await api("/api/escribano/ediciones")).status, 403);

          const marca = { operationId: randomUUID(), tipo: "INGRESO", observadaEn: "2027-01-31T02:30:00.000Z", version: 0 };
          assert.equal((await post(`/api/comisario/noches/${noches[0]}/pasadas/${pasadasN1[0]}/marcas`, marca)).status, 201);
          assert.equal((await post(`/api/comisario/noches/${noches[0]}/pasadas/${pasadasN1[0]}/marcas`, marca)).status, 200);
          assert.equal((await post(`/api/comisario/noches/${noches[0]}/pasadas/${pasadasN1[0]}/controles`, {
            operationId: randomUUID(),
            observadaEn: "2027-01-31T03:00:00.000Z",
            version: 0,
            tipo: "CONTEO",
            datos: {
              declarado: { total: 120, bailarines: 90, menores: 30, ritmistas: 30, mayores11: 25 },
              observado: { total: 120, bailarines: 90, menores: 30, ritmistas: 30, mayores11: 25 },
              listaConsultada: true,
            },
          })).status, 201);
          assert.equal((await post(`/api/comisario/noches/${noches[0]}/pasadas/${pasadasN1[0]}/controles`, {
            operationId: randomUUID(),
            observadaEn: "2027-01-31T02:15:00.000Z",
            version: 1,
            tipo: "DIMENSIONES",
            datos: {
              referenciaActaInicial: "Acta Inicial Ensayo 1",
              cronometrosSincronizados: true,
              estructuras: [
                { tipo: "CARRO", nombre: "Carro A", anchoM: 2, largoM: 3 },
                { tipo: "CARROZA_REINA", nombre: "Carroza", anchoM: 2, largoM: 4 },
              ],
            },
          })).status, 201);
        }

        // Enviar J3 y cerrar la noche
        sesion(jurados[2]);
        assert.equal((await post("/api/jurado/planillas", {
          operationId: randomUUID(),
          asignacionId: asigs[2],
          versionId: version,
          puntajes: [...notasPorNocheEsp[n][2].values()],
        })).status, 201);
        sesion("esc");
        assert.equal((await post(`/api/escribano/ediciones/${edicion}/noches/${noches[n]}/cierre`, { confirmar: true })).status, 200);
      }

      // Penalizaciones V2.3 + anulación
      sesion("esc");
      assert.equal((await post(`/api/escribano/ediciones/${edicion}/penalizaciones`, {
        confirmar: true,
        operationId: randomUUID(),
        nocheId: noches[0],
        comparsaId: compPoramba,
        tipo: "RETRASO_INGRESO",
        minutos: 40,
        duracionRealSegundos: 2400,
        motivo: "Retraso 40 min",
        referenciaActa: "Acta P8-1",
      })).status, 201);
      assert.equal((await post(`/api/escribano/ediciones/${edicion}/penalizaciones`, {
        confirmar: true,
        operationId: randomUUID(),
        nocheId: noches[0],
        comparsaId: compAymara,
        tipo: "EXCESO_SHOW_BATERIA",
        minutos: 2,
        duracionRealSegundos: 600,
        rubroVersionId: rub.bateria,
        motivo: "Show 10 min",
        referenciaActa: "Acta P8-2",
      })).status, 201);
      const rPenArami = await post(`/api/escribano/ediciones/${edicion}/penalizaciones`, {
        confirmar: true,
        operationId: randomUUID(),
        nocheId: noches[0],
        comparsaId: compArami,
        tipo: "RETRASO_SALIDA",
        minutos: 6,
        motivo: "Error cronómetro",
        referenciaActa: "Acta P8-3",
      });
      const penArami = await rPenArami.json();
      assert.equal((await post(`/api/escribano/ediciones/${edicion}/penalizaciones/${penArami.id}/anular`, {
        confirmar: true,
        motivoAnulacion: "Anulada tras revisión",
        referenciaActaAnulacion: "Acta P8-4",
      })).status, 200);

      // Snapshot de votos recibidos antes de cierre, escrutinio y resoluciones COC
      const { rows: [votosAntes] } = await pool.query(
        "SELECT count(*)::int AS cnt, sum(valor)::int AS suma FROM puntaje_recibido",
      );

      // Cierre total y secreto estricto pre-apertura
      assert.equal((await post(`/api/escribano/ediciones/${edicion}/cierre`, { confirmar: true })).status, 200);
      sesion("admin");
      assert.equal((await api(`/api/resultados/ediciones/${edicion}`)).status, 409);
      assert.equal((await api(`/api/resultados/ediciones/${edicion}/puntajes`)).status, 409);
      assert.equal((await api(`/api/resultados/ediciones/${edicion}/actas`)).status, 409);
      assert.equal((await api(`/api/resultados/ediciones/${edicion}/premiacion`)).status, 409);
      assert.equal((await post(`/api/escribano/ediciones/${edicion}/escrutinio`, { confirmar: true })).status, 403);

      // Apertura explícita del escrutinio
      sesion("esc");
      assert.equal((await post(`/api/escribano/ediciones/${edicion}/escrutinio`, { confirmar: true })).status, 200);
      const calcular = (datos = {}) => post(`/api/escribano/ediciones/${edicion}/resultados/calcular`, { confirmar: true, ...datos });
      const consultar = async () => (await api(`/api/resultados/ediciones/${edicion}`)).json();
      const fixture = {
        edicionId: edicion, versionId: version, motor: "GOYA_2027_V2_3", revision: "ensayo-P8",
        autoridad: "COC simulada", fechaRatificacion: "2027-01-01", referenciaActa: "Prueba P8",
        escenarioC1: { seleccionNominado: "MEJOR_POR_NOCHE", acumulacionIndividuales: "PROMEDIO_NOCHES" },
      };
      reglas.push({ ...fixture, edicionId: randomUUID() }, { ...fixture, versionId: randomUUID() });
      const bloqueo = await calcular();
      assert.equal(bloqueo.status, 409);
      const mensaje = "C1: falta ratificar la selección del nominado y la acumulación de individuales.";
      assert.deepEqual(await bloqueo.json(), { error: "motor_no_habilitado", mensaje });
      assert.equal((await calcular({ ...fixture, divisorNochesSuspendidasC3: "NOCHES_VALIDAS" })).status, 409);
      const previo = await consultar();
      assert.deepEqual(previo.impedimentosCalculo, [mensaje]);
      assert.deepEqual(previo.snapshots, []);
      reglas.push(fixture);
      assert.deepEqual((await consultar()).impedimentosCalculo, []);
      const rCalc = await calcular();
      assert.equal(rCalc.status, 201);
      const calc = await rCalc.json();
      assert.equal(calc.parametros.revisionReglas, fixture.revision);
      assert.deepEqual(calc.parametros.escenarioC1, fixture.escenarioC1);
      const alternativo = await calcular({
        escenarioC1: { seleccionNominado: "MEJOR_PROMEDIO_FINAL", acumulacionIndividuales: "SUMA_NOCHES" },
        categoriasGenerales: ["AGRUPACION"], criterioDesempateGenerales: "BRUTO",
      });
      assert.equal(alternativo.status, 201);
      assert.equal((await alternativo.json()).hashEntradas, calc.hashEntradas);

      // === CONTRASTE ARITMÉTICO 100% INDEPENDIENTE DEL MOTOR ===
      // mejor_grupo (ALEATORIO) también aporta su promedio nocturno como individual separado del aporte de Coreografía (§V.1.4 vs §V.3.13).
      const esperado = {
        arami: { genBruto: 45 + 72 + 57 + 45, descRubros: 0, descGen: 0, ind: truncar2(55, 6), total: truncar2(219 * 6 + 55, 6) },
        aymara: { genBruto: 43 + 75 + 57 + 45, descRubros: 1, descGen: 0, ind: truncar2(55, 6), total: truncar2(219 * 6 + 55, 6) },
        poramba: { genBruto: 45 + 75 + 60 + 45, descRubros: 0, descGen: 20, ind: 8, total: 213 },
      };
      const porId = Object.fromEntries(calc.comparsas.map((c) => [c.comparsa.id, c]));
      for (const [id, esp] of [[compArami, esperado.arami], [compAymara, esperado.aymara], [compPoramba, esperado.poramba]]) {
        assert.equal(porId[id].detalle.generalesBruto, esp.genBruto);
        assert.equal(porId[id].descuentoRubros, esp.descRubros);
        assert.equal(porId[id].descuentoGeneral, esp.descGen);
        assert.equal(porId[id].puntajeNominativos, esp.ind);
        assert.equal(porId[id].puntajeTotal, esp.total);
      }

      // Empate exacto 223.66 vs 223.66 (generales netos 219 vs 219): publicación bloqueada hasta resolución COC
      assert.equal((await post(`/api/escribano/ediciones/${edicion}/resultados/${calc.id}/publicar`, { confirmar: true })).status, 409);
      const empateComp = calc.empates.find((e) => e.ambito === "COMPARSA");
      assert.ok(empateComp);
      assert.equal((await post(`/api/escribano/ediciones/${edicion}/resoluciones-coc`, {
        confirmar: true,
        operationId: randomUUID(),
        tipo: "EMPATE",
        alcance: "1° puesto Aramí vs Aymará",
        decision: "Gana Aramí por decisión unánime de la COC",
        referenciaActa: "Acta COC Empate 1/2027",
      })).status, 201);
      assert.equal((await post(`/api/escribano/ediciones/${edicion}/resultados/${calc.id}/empates/${empateComp.id}/resolver`, {
        confirmar: true,
        ganadorId: compArami,
        motivoResolucion: "Resolución unánime de la COC",
        referenciaActa: "Acta COC Empate 1/2027",
      })).status, 200);
      for (const otroEmpate of calc.empates.filter((e) => e.id !== empateComp.id)) {
        assert.equal((await post(`/api/escribano/ediciones/${edicion}/resultados/${calc.id}/empates/${otroEmpate.id}/resolver`, {
          confirmar: true,
          ganadorId: otroEmpate.candidatos[0].id,
          motivoResolucion: "Resolución de empate en rubro",
          referenciaActa: "Acta COC Empate Rubro 1/2027",
        })).status, 200);
      }
      assert.equal((await post(`/api/escribano/ediciones/${edicion}/resultados/${calc.id}/publicar`, { confirmar: true })).status, 200);

      // Premiación en orden inverso: Lucía A1 excluida, Princesas derivadas, Infantil separada, Aramí última
      const prem = await (await api(`/api/resultados/ediciones/${edicion}/premiacion`)).json();
      assert.ok(!prem.premios.some((p) => p.ganador === "Lucía A1"));
      const reina = prem.premios.find((p) => p.nombre === "Reina del Carnaval");
      const p1 = prem.premios.find((p) => p.nombre === "Primera Princesa");
      const p2 = prem.premios.find((p) => p.nombre === "Segunda Princesa");
      assert.equal(reina.ganador, "Sofía B1");
      assert.equal(p1.ganador, "Ana A2");
      assert.equal(p2.ganador, "Elena C1");
      assert.equal(prem.premiosInfantiles[0].ganador, "Nina Infantil");
      assert.equal(prem.ordenPremiacionInverso.at(-1).ganador, "Aramí");
      assert.equal(prem.ordenPremiacionInverso.at(-1).posicion, 1);

      // Expediente v1 (8 representaciones) + verificación SHA-256 + RBAC + reemisión v2
      const acta1 = await (await post(`/api/escribano/ediciones/${edicion}/resultados/${calc.id}/actas`, {
        confirmar: true,
        operationId: randomUUID(),
      })).json();
      assert.equal(acta1.representaciones.length, 8);
      for (const rep of acta1.representaciones) {
        const slug = rep.formato.toLowerCase();
        const desc = await api(`/api/resultados/ediciones/${edicion}/actas/${acta1.id}/${slug}/descargar`);
        assert.equal(desc.status, 200);
        const bytes = Buffer.from(await desc.arrayBuffer());
        assert.equal(sha256(bytes), rep.sha256);
        assert.equal(desc.headers.get("x-acta-sha256"), rep.sha256);
        const ver = await (await api(`/api/resultados/ediciones/${edicion}/actas/${acta1.id}/${slug}/verificar`)).json();
        assert.equal(ver.coincide, true);
        if (rep.formato === "PDF") {
          const txt = await textoPdf(bytes);
          assert.ok(!txt.includes("Jurado Baile P8"));
          assert.ok(!txt.includes("puntajeArtistico"));
        }
      }
      sesion("admin");
      assert.equal((await api(`/api/resultados/ediciones/${edicion}/actas/${acta1.id}/pdf/descargar`)).status, 200);
      assert.equal((await api(`/api/resultados/ediciones/${edicion}/actas/${acta1.id}/planillas_custodia_pdf/descargar`)).status, 403);

      sesion("esc");
      const acta2 = await (await post(`/api/escribano/ediciones/${edicion}/resultados/${calc.id}/actas`, {
        confirmar: true,
        operationId: randomUUID(),
      })).json();
      assert.equal(acta2.numero, 2);
      const exp1 = acta1.representaciones.find((r) => r.formato === "EXPEDIENTE_PDF");
      assert.equal(
        (await (await api(`/api/resultados/ediciones/${edicion}/actas/${acta1.id}/expediente_pdf/verificar`)).json()).hashAlmacenado,
        exp1.sha256,
      );

      // Integridad final: los votos recibidos nunca se alteraron ni duplicaron
      const { rows: [votosDespues] } = await pool.query(
        "SELECT count(*)::int AS cnt, sum(valor)::int AS suma FROM puntaje_recibido",
      );
      assert.deepEqual(votosDespues, votosAntes);
    } finally {
      server.close();
    }
  });
});

test("P8-40: ediciones históricas GOYA_2027_V1 (tope 15 pts) y GOYA_2026_V1 (sin apertura) se reproducen intactas", { skip: !url }, async () => {
  for (const cfg of [
    { versionMotor: "GOYA_2027_V1", versionPlantilla: "GOYA_PROYECTO_2027_V1", anio: 2027, topeEsperado: 15, requiereApertura: true },
    { versionMotor: "GOYA_2026_V1", versionPlantilla: "GOYA_BASE_V1", anio: 2026, topeEsperado: 15, requiereApertura: false },
  ]) {
    await withIsolatedSchema(url, async (pool) => {
      await sembrarActores(pool);
      const edicion = randomUUID();
      const version = randomUUID();
      const esp = randomUUID();
      const comp = randomUUID();
      const suj = randomUUID();
      const rubro = randomUUID();
      const fila = randomUUID();
      const noche = randomUUID();
      const asig = randomUUID();
      const inst = randomUUID();
      const planilla = randomUUID();

      await pool.query(
        `INSERT INTO edicion (id, nombre, anio, estado, creada_por, version_motor, version_plantilla)
         VALUES ($1, $2, $3, 'CONFIGURING', 'admin', $4, $5)`,
        [edicion, `Histórica ${cfg.versionMotor}`, cfg.anio, cfg.versionMotor, cfg.versionPlantilla],
      );
      await pool.query("INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por) VALUES ($1, $2, 1, 'BORRADOR', 'Histórica', 'admin')", [version, edicion]);
      await pool.query("INSERT INTO especialidad (id, edicion_id, codigo, nombre, orden) VALUES ($1, $2, 'E1', 'General', 1)", [esp, edicion]);
      await pool.query("INSERT INTO comparsa (id, edicion_id, categoria, nombre) VALUES ($1, $2, 'PRIMERA', 'Aramí')", [comp, edicion]);
      await pool.query("INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, nombre) VALUES ($1, $2, $3, 'COMPARSA', 'Aramí')", [suj, edicion, comp]);
      await pool.query(
        `INSERT INTO rubro_version (id, edicion_id, version_id, codigo, nombre, tipo_sujeto, tipo_rubro, orden, evaluable, suma_a_comparsa, modalidad_calculo)
         VALUES ($1, $2, $3, 'R1', 'Rubro 1', 'COMPARSA', 'NOMINATIVO', 1, true, true, 'FIJO_GENERAL')`,
        [rubro, edicion, version],
      );
      await pool.query("INSERT INTO rubro_especialidad (edicion_id, rubro_version_id, especialidad_id) VALUES ($1, $2, $3)", [edicion, rubro, esp]);
      await pool.query("INSERT INTO fila_planilla (id, edicion_id, especialidad_id, rubro_version_id, sujeto_id, orden, origen) VALUES ($1, $2, $3, $4, $5, 1, 'GENERADA')", [fila, edicion, esp, rubro, suj]);
      await pool.query("INSERT INTO noche (id, edicion_id, orden, nombre, tipo, estado, cuenta_para_puntaje) VALUES ($1, $2, 1, 'Única', 'COMPETENCIA', 'DRAFT', true)", [noche, edicion]);
      await pool.query("INSERT INTO orden_presentacion (edicion_id, noche_id, comparsa_id, orden_presentacion) VALUES ($1, $2, $3, 1)", [edicion, noche, comp]);
      await pool.query("INSERT INTO configuracion_planilla_noche (edicion_id, version_id, noche_id, especialidad_id) VALUES ($1, $2, $3, $4)", [edicion, version, noche, esp]);
      await pool.query("INSERT INTO configuracion_planilla_noche_fila (edicion_id, version_id, noche_id, especialidad_id, fila_id, rubro_id, orden) VALUES ($1, $2, $3, $4, $5, $6, 1)", [edicion, version, noche, esp, fila, rubro]);
      await pool.query("UPDATE version_reglamento SET estado = 'PUBLICADA', publicada_por = 'admin', publicada_en = now() WHERE id = $1", [version]);
      await pool.query("UPDATE edicion SET estado = 'OPEN', abierta_en = now(), abierta_por = 'admin' WHERE id = $1", [edicion]);
      await pool.query("UPDATE version_reglamento SET estado = 'CONGELADA', congelada_en = now() WHERE id = $1", [version]);
      await pool.query("UPDATE noche SET estado = 'OPEN', abierta_en = now() WHERE id = $1", [noche]);
      await pool.query("INSERT INTO asignacion_jurado (id, edicion_id, jurado_id, noche_id, especialidad_id, creada_por) VALUES ($1, $2, 'jur1', $3, $4, 'admin')", [asig, edicion, noche, esp]);
      await pool.query("INSERT INTO instantanea_planillas_esperadas (id, edicion_id, noche_id, version_id, congelada_en, filas_configuradas) VALUES ($1, $2, $3, $4, now(), true)", [inst, edicion, noche, version]);
      await pool.query("INSERT INTO instantanea_planilla_esperada_detalle (instantanea_id, edicion_id, noche_id, asignacion_id) VALUES ($1, $2, $3, $4)", [inst, edicion, noche, asig]);
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("INSERT INTO puntaje_recibido (planilla_id, fila_id, valor, no_presentado, autor_id) VALUES ($1, $2, 5, false, 'jur1')", [planilla, fila]);
        await client.query("INSERT INTO planilla_recibida (id, operation_id, asignacion_id, version_id, hash_contenido) VALUES ($1, $2, $3, $4, $5)", [planilla, randomUUID(), asig, version, sha256("hist")]);
        await client.query("COMMIT");
      } finally {
        client.release();
      }
      await pool.query("UPDATE noche SET estado = 'CLOSED', cerrada_por = 'esc' WHERE id = $1", [noche]);

      const { app, sesion } = crearServidor(pool);
      const server = app.listen(0, "127.0.0.1");
      await once(server, "listening");
      const base = `http://127.0.0.1:${server.address().port}`;
      const post = (ruta, body) => fetch(`${base}${ruta}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      try {
        sesion("esc");
        const rPen = await post(`/api/escribano/ediciones/${edicion}/penalizaciones`, {
          confirmar: true,
          operationId: randomUUID(),
          nocheId: noche,
          comparsaId: comp,
          tipo: "RETRASO_INGRESO",
          minutos: 40,
          motivo: "Retraso histórico",
          referenciaActa: "Acta Histórica",
        });
        assert.equal(rPen.status, 201);
        assert.equal((await rPen.json()).puntosDescuento, cfg.topeEsperado);
        assert.equal((await post(`/api/escribano/ediciones/${edicion}/cierre`, { confirmar: true })).status, 200);
        if (cfg.requiereApertura) {
          assert.equal((await post(`/api/escribano/ediciones/${edicion}/escrutinio`, { confirmar: true })).status, 200);
        }
        const rCalc = await post(`/api/escribano/ediciones/${edicion}/resultados/calcular`, { confirmar: true });
        assert.equal(rCalc.status, 201);
        const calc = await rCalc.json();
        assert.equal(calc.algoritmo, cfg.versionMotor);
        assert.equal(calc.comparsas[0].descuentoGeneral, cfg.topeEsperado);
        assert.equal(calc.comparsas[0].puntajeTotal, 0); // max(0, 5 - 15) = 0
        assert.equal((await post(`/api/escribano/ediciones/${edicion}/resultados/${calc.id}/publicar`, { confirmar: true })).status, 200);
        const acta = await (await post(`/api/escribano/ediciones/${edicion}/resultados/${calc.id}/actas`, {
          confirmar: true,
          operationId: randomUUID(),
        })).json();
        assert.deepEqual(acta.representaciones.map((r) => r.formato).sort(), ["CSV", "PDF"]);
      } finally {
        server.close();
      }
    });
  }
});
