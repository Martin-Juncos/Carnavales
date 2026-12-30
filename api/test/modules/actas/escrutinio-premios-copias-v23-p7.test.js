// Pruebas de aceptación · Etapa P7 (tareas 32–36):
// 32. Cierres, secreto antes de apertura explícita del escrutinio y permisos por rol.
// 33. Registro de decisiones de la COC sin editar planillas originales (append-only).
// 34. Premios elegibles, Princesas derivadas y orden inverso de premiación.
// 35. Expediente completo PDF y documentos independientes de la misma versión.
// 36. Integridad SHA-256, historial inmutable y auditoría de entregas.

import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { PDFDocument, decodePDFRawStream } from "pdf-lib";
import { manejarErrores } from "../../../src/http/manejo-errores.js";
import { crearRutasConsultaActas } from "../../../src/modules/actas/actas-resultados.routes.js";
import {
  construirOrdenPremiacionInverso,
  derivarPremiosDeSnapshot,
} from "../../../src/modules/actas/acta-contenido.js";
import { crearRutasEscribano } from "../../../src/modules/escribano/escribano.routes.js";
import { crearRutasResultados } from "../../../src/modules/resultados/resultados.routes.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

const url = process.env.TEST_DATABASE_URL?.trim();

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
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

async function conEdicionCerrada(run) {
  return withIsolatedSchema(url, async (pool) => {
    const edicion = randomUUID();
    const version = randomUUID();
    const esp1 = randomUUID();
    const catInf = randomUUID();
    const compA = randomUUID();
    const compB = randomUUID();
    const sujCompA = randomUUID();
    const sujCompB = randomUUID();
    const sujReinaA1 = randomUUID();
    const sujReinaA2 = randomUUID();
    const sujReinaB1 = randomUUID();
    const sujReinaB2 = randomUUID();
    const sujInfA = randomUUID();
    const rGen = randomUUID();
    const rReina = randomUUID();
    const rInf = randomUUID();
    const noches = [randomUUID(), randomUUID(), randomUUID()];
    const asigs = [randomUUID(), randomUUID(), randomUUID()];
    const insts = [randomUUID(), randomUUID(), randomUUID()];
    const planillas = [randomUUID(), randomUUID(), randomUUID()];

    await pool.query(`
      INSERT INTO usuario (id, nombre, correo, correo_verificado) VALUES
        ('admin', 'Admin P7', 'admin@p7.test', true),
        ('esc', 'Escribano P7', 'esc@p7.test', true),
        ('jur', 'Jurado Secreto P7', 'jur@p7.test', true),
        ('com', 'Comisario P7', 'com@p7.test', true);
      INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por)
      SELECT u.id, r.id, 'admin'
        FROM usuario u
        JOIN rol r ON r.codigo = CASE u.id
          WHEN 'admin' THEN 'ADMINISTRADOR'
          WHEN 'esc' THEN 'ESCRIBANO'
          WHEN 'jur' THEN 'JURADO'
          ELSE 'COMISARIO'
        END;
    `);
    await pool.query(
      `INSERT INTO edicion (id, nombre, anio, estado, creada_por, version_motor, version_plantilla)
       VALUES ($1, 'Goya 2027 P7', 2027, 'CONFIGURING', 'admin', 'GOYA_2027_V2_3', 'GOYA_2027_V2_3')`,
      [edicion],
    );
    await pool.query(
      `INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por)
       VALUES ($1, $2, 1, 'BORRADOR', 'V2.3', 'admin')`,
      [version, edicion],
    );
    await pool.query(
      `INSERT INTO categoria_rubro (id, version_id, edicion_id, nombre, orden, es_infantil)
       VALUES ($1, $2, $3, 'Infantil', 1, true)`,
      [catInf, version, edicion],
    );
    await pool.query(
      `INSERT INTO especialidad (id, edicion_id, codigo, nombre, orden)
       VALUES ($1, $2, 'J1', 'Baile', 1)`,
      [esp1, edicion],
    );
    await pool.query(
      `INSERT INTO comparsa (id, edicion_id, categoria, nombre) VALUES
         ($1, $3, 'PRIMERA', 'Aramí'),
         ($2, $3, 'PRIMERA', 'Aymará')`,
      [compA, compB, edicion],
    );
    const partIds = Array.from({ length: 5 }, () => randomUUID());
    await pool.query(
      `INSERT INTO participante (id, edicion_id, nombre_completo) VALUES
         ($1, $6, 'Lucía A1'),
         ($2, $6, 'Ana A2'),
         ($3, $6, 'Sofía B1'),
         ($4, $6, 'Elena B2'),
         ($5, $6, 'Nina Infantil A')`,
      [...partIds, edicion],
    );
    await pool.query(
      `INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, participante_id, nombre) VALUES
         ($1, $8, $9, 'COMPARSA', NULL, 'Aramí'),
         ($2, $8, $10, 'COMPARSA', NULL, 'Aymará'),
         ($3, $8, $9, 'PERSONA', $11, NULL),
         ($4, $8, $9, 'PERSONA', $12, NULL),
         ($5, $8, $10, 'PERSONA', $13, NULL),
         ($6, $8, $10, 'PERSONA', $14, NULL),
         ($7, $8, $9, 'PERSONA', $15, NULL)`,
      [sujCompA, sujCompB, sujReinaA1, sujReinaA2, sujReinaB1, sujReinaB2, sujInfA, edicion, compA, compB, ...partIds],
    );
    await pool.query(
      `INSERT INTO rubro_version
         (id, edicion_id, version_id, codigo, nombre, tipo_sujeto, tipo_rubro, orden, evaluable, suma_a_comparsa, modalidad_calculo, puestos_premiados, nominados_maximos_por_comparsa, categoria_id)
       VALUES
         ($1, $4, $5, 'diseno_e_interpretacion', 'Diseño e Interpretación', 'COMPARSA', 'NOMINATIVO', 1, true, true, 'FIJO_GENERAL', 1, NULL, NULL),
         ($2, $4, $5, 'reina_del_carnaval', 'Reina del Carnaval', 'PERSONA', 'ALEATORIO', 2, true, false, 'ALEATORIO', 3, 4, NULL),
         ($3, $4, $5, 'reina_infantil', 'Reina Infantil', 'PERSONA', 'NOMINATIVO', 3, true, false, 'FIJO_INDIVIDUAL', 1, NULL, $6)`,
      [rGen, rReina, rInf, edicion, version, catInf],
    );
    await pool.query(
      `INSERT INTO rubro_especialidad (edicion_id, rubro_version_id, especialidad_id) VALUES
         ($1, $2, $5), ($1, $3, $5), ($1, $4, $5)`,
      [edicion, rGen, rReina, rInf, esp1],
    );
    const filas = [
      { id: randomUUID(), rubro: rGen, sujeto: sujCompA, notas: [5, 5, 5] },
      { id: randomUUID(), rubro: rGen, sujeto: sujCompB, notas: [4, 4, 4] },
      { id: randomUUID(), rubro: rReina, sujeto: sujReinaA1, notas: [5, 5, 5] }, // inelegible por sustitución
      { id: randomUUID(), rubro: rReina, sujeto: sujReinaA2, notas: [4, 4, 4] },
      { id: randomUUID(), rubro: rReina, sujeto: sujReinaB1, notas: [3, 3, 3] },
      { id: randomUUID(), rubro: rReina, sujeto: sujReinaB2, notas: [2, 2, 2] },
      { id: randomUUID(), rubro: rInf, sujeto: sujInfA, notas: [5, 5, 5] },
    ];
    for (const [idx, fila] of filas.entries()) {
      await pool.query(
        `INSERT INTO fila_planilla (id, edicion_id, especialidad_id, rubro_version_id, sujeto_id, orden, origen)
         VALUES ($1, $2, $3, $4, $5, $6, 'GENERADA')`,
        [fila.id, edicion, esp1, fila.rubro, fila.sujeto, idx + 1],
      );
    }
    await pool.query(
      `INSERT INTO noche (id, edicion_id, orden, nombre, tipo, estado, cuenta_para_puntaje) VALUES
         ($1, $4, 1, 'Primera', 'COMPETENCIA', 'DRAFT', true),
         ($2, $4, 2, 'Segunda', 'COMPETENCIA', 'DRAFT', true),
         ($3, $4, 3, 'Tercera', 'COMPETENCIA', 'DRAFT', true)`,
      [noches[0], noches[1], noches[2], edicion],
    );
    for (const nocheId of noches) {
      await pool.query(
        `INSERT INTO orden_presentacion (edicion_id, noche_id, comparsa_id, orden_presentacion) VALUES
           ($1, $2, $3, 1), ($1, $2, $4, 2)`,
        [edicion, nocheId, compA, compB],
      );
      await pool.query(
        "INSERT INTO configuracion_planilla_noche (edicion_id, version_id, noche_id, especialidad_id) VALUES ($1, $2, $3, $4)",
        [edicion, version, nocheId, esp1],
      );
      for (const [idx, fila] of filas.entries()) {
        await pool.query(
          `INSERT INTO configuracion_planilla_noche_fila (edicion_id, version_id, noche_id, especialidad_id, fila_id, rubro_id, orden)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [edicion, version, nocheId, esp1, fila.id, fila.rubro, idx + 1],
        );
      }
    }
    // Sustitución en noche 1 (DRAFT) sobre sujReinaA1 -> queda inelegible para premio personal.
    await pool.query(
      `INSERT INTO sustitucion_participante
         (edicion_id, noche_id, comparsa_id, rubro_version_id, titular_sujeto_id, sustituto_nombre, motivo, respaldo, registrado_por)
       VALUES ($1, $2, $3, $4, $5, 'Reemplazo A1', 'Fuerza mayor', 'Certificado 1', 'admin')`,
      [edicion, noches[0], compA, rReina, sujReinaA1],
    );
    await pool.query("UPDATE version_reglamento SET estado = 'PUBLICADA', publicada_por = 'admin', publicada_en = now() WHERE id = $1", [version]);
    await pool.query("UPDATE edicion SET estado = 'OPEN', abierta_en = now(), abierta_por = 'admin' WHERE id = $1", [edicion]);
    await pool.query("UPDATE version_reglamento SET estado = 'CONGELADA', congelada_en = now() WHERE id = $1", [version]);

    for (let i = 0; i < 3; i += 1) {
      await pool.query("UPDATE noche SET estado = 'OPEN', abierta_en = now() WHERE id = $1", [noches[i]]);
      await pool.query(
        "INSERT INTO asignacion_jurado (id, edicion_id, jurado_id, noche_id, especialidad_id, creada_por) VALUES ($1, $2, 'jur', $3, $4, 'admin')",
        [asigs[i], edicion, noches[i], esp1],
      );
      await pool.query(
        "INSERT INTO instantanea_planillas_esperadas (id, edicion_id, noche_id, version_id, congelada_en, filas_configuradas) VALUES ($1, $2, $3, $4, now(), true)",
        [insts[i], edicion, noches[i], version],
      );
      await pool.query(
        "INSERT INTO instantanea_planilla_esperada_detalle (instantanea_id, edicion_id, noche_id, asignacion_id) VALUES ($1, $2, $3, $4)",
        [insts[i], edicion, noches[i], asigs[i]],
      );
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        for (const fila of filas) {
          await client.query(
            "INSERT INTO puntaje_recibido (planilla_id, fila_id, valor, no_presentado, autor_id) VALUES ($1, $2, $3, false, 'jur')",
            [planillas[i], fila.id, fila.notas[i]],
          );
        }
        await client.query(
          "INSERT INTO planilla_recibida (id, operation_id, asignacion_id, version_id, hash_contenido) VALUES ($1, $2, $3, $4, $5)",
          [planillas[i], randomUUID(), asigs[i], version, sha256(`planilla-${i}`)],
        );
        await client.query("COMMIT");
      } finally {
        client.release();
      }
      await pool.query("UPDATE noche SET estado = 'CLOSED', cerrada_por = 'esc' WHERE id = $1", [noches[i]]);
    }

    // Registrar una penalización activa en noche 1 antes del cierre total.
    await pool.query(
      `INSERT INTO penalizacion
         (operation_id, edicion_id, noche_id, comparsa_id, tipo, minutos, puntos_descuento, cedio_turno, impide_premios_comparsa, motivo, referencia_acta, registrada_por)
       VALUES ($1, $2, $3, $4, 'RETRASO_SALIDA', 2, 1.00, false, false, 'Salida tardía', 'Acta Penal 1', 'esc')`,
      [randomUUID(), edicion, noches[0], compB],
    );
    await pool.query("UPDATE edicion SET estado = 'CLOSED', cerrada_por = 'esc' WHERE id = $1", [edicion]);

    let actor = null;
    const obtenerSesion = () => (actor ? { user: { id: actor } } : null);
    const app = express();
    const reglasOficiales = [{
      edicionId: edicion, versionId: version, motor: "GOYA_2027_V2_3", revision: "ensayo-P7",
      autoridad: "COC simulada", fechaRatificacion: "2027-01-01", referenciaActa: "Prueba P7",
      escenarioC1: { seleccionNominado: "MEJOR_POR_NOCHE", acumulacionIndividuales: "PROMEDIO_NOCHES" },
    }];
    app.use("/api/escribano", crearRutasEscribano({ pool, obtenerSesion, reglasOficiales }));
    app.use("/api/resultados", crearRutasResultados({ pool, obtenerSesion }));
    app.use("/api/resultados", crearRutasConsultaActas({ pool, obtenerSesion }));
    app.use(manejarErrores);
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}`;
    const api = (ruta, opciones) => fetch(`${base}${ruta}`, opciones);
    const post = (ruta, cuerpo) => api(ruta, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
    });

    try {
      await run({
        pool,
        api,
        post,
        edicion,
        noches,
        compA,
        compB,
        sujReinaA1,
        sujReinaA2,
        sujReinaB1,
        sujReinaB2,
        sujInfA,
        rReina,
        rInf,
        sesion: (id) => { actor = id; },
      });
    } finally {
      server.close();
    }
  });
}

test("P7-34 (unitario): premios elegibles, Princesas derivadas y orden inverso de premiación", () => {
  const snapshot = {
    comparsas: [
      { comparsa: { id: "c1", nombre: "Aramí", categoria: "PRIMERA" }, posicion: 1, descalificadaComparsa: false },
      { comparsa: { id: "c2", nombre: "Aymará", categoria: "PRIMERA" }, posicion: 2, descalificadaComparsa: false },
      { comparsa: { id: "c3", nombre: "Oh Bahía", categoria: "PRIMERA" }, posicion: null, descalificadaComparsa: true },
    ],
    rubros: [
      {
        rubro: { id: "r-reina", codigo: "reina_del_carnaval", nombre: "Reina del Carnaval", tipoSujeto: "PERSONA", puestosPremiados: 3, categoriaEsInfantil: false },
        resultados: [
          { sujeto: { id: "s0", nombre: "Ausente Top" }, comparsa: { id: "c1", nombre: "Aramí" }, posicion: 1, puntajeNeto: 5, empatado: false, detalle: { elegiblePremio: false } },
          { sujeto: { id: "s1", nombre: "Ana" }, comparsa: { id: "c1", nombre: "Aramí" }, posicion: 1, puntajeNeto: 4, empatado: false, detalle: { elegiblePremio: true } },
          { sujeto: { id: "s2", nombre: "Sofía" }, comparsa: { id: "c2", nombre: "Aymará" }, posicion: 2, puntajeNeto: 3, empatado: false, detalle: { elegiblePremio: true } },
          { sujeto: { id: "s3", nombre: "Elena" }, comparsa: { id: "c2", nombre: "Aymará" }, posicion: 3, puntajeNeto: 2, empatado: false, detalle: { elegiblePremio: true } },
        ],
      },
      {
        rubro: { id: "r-inf", codigo: "reina_infantil", nombre: "Reina Infantil", tipoSujeto: "PERSONA", puestosPremiados: 1, categoriaEsInfantil: true },
        resultados: [
          { sujeto: { id: "si1", nombre: "Nina" }, comparsa: { id: "c1", nombre: "Aramí" }, posicion: 1, puntajeNeto: 5, empatado: false, detalle: { elegiblePremio: true } },
        ],
      },
    ],
    empates: [],
  };
  const premios = derivarPremiosDeSnapshot(snapshot);
  assert.ok(!premios.some((p) => p.ganador === "Ausente Top"));
  const orden = construirOrdenPremiacionInverso(snapshot, premios);
  assert.equal(orden.premiosInfantiles.length, 1);
  assert.equal(orden.princesas.length, 2);
  const secuencia = orden.ordenPremiacionInverso;
  const idxInf = secuencia.findIndex((x) => x.nombre === "Reina Infantil");
  const idxP2 = secuencia.findIndex((x) => x.nombre === "Segunda Princesa");
  const idxP1 = secuencia.findIndex((x) => x.nombre === "Primera Princesa");
  const idxReina = secuencia.findIndex((x) => x.nombre === "Reina del Carnaval");
  const idxC2 = secuencia.findIndex((x) => x.ambito === "COMPARSA" && x.ganador === "Aymará");
  const idxC1 = secuencia.findIndex((x) => x.ambito === "COMPARSA" && x.ganador === "Aramí");
  assert.ok(idxInf < idxP2 && idxP2 < idxP1 && idxP1 < idxReina && idxReina < idxC2 && idxC2 < idxC1);
  assert.equal(idxC1, secuencia.length - 1);
  assert.ok(!secuencia.some((x) => x.ambito === "COMPARSA" && x.ganador === "Oh Bahía"));
});

test("P7-32/33/35/36: secreto pre-apertura, resoluciones COC, expediente completo SHA-256, historial y purga", { skip: !url }, async () => {
  await conEdicionCerrada(async ({ pool, api, post, edicion, noches, sesion }) => {
    const { rows: [antesPuntajes] } = await pool.query("SELECT count(*)::int AS n FROM puntaje_recibido");

    // P7-32: Antes de abrir escrutinio, nadie (tampoco Admin) accede a notas/resultados/premiación.
    sesion("admin");
    assert.equal((await api(`/api/resultados/ediciones/${edicion}`)).status, 409);
    assert.equal((await api(`/api/resultados/ediciones/${edicion}/puntajes`)).status, 409);
    assert.equal((await api(`/api/resultados/ediciones/${edicion}/actas`)).status, 409);
    assert.equal((await api(`/api/resultados/ediciones/${edicion}/premiacion`)).status, 409);
    assert.equal((await post(`/api/escribano/ediciones/${edicion}/escrutinio`, { confirmar: true })).status, 403);
    assert.equal((await api(`/api/escribano/ediciones/${edicion}/noches/${noches[0]}/actas`)).status, 403);
    for (const rol of ["com", "jur"]) {
      sesion(rol);
      assert.equal((await api(`/api/resultados/ediciones/${edicion}`)).status, 403);
      assert.equal((await api(`/api/escribano/ediciones/${edicion}/resoluciones-coc`)).status, 403);
    }

    // P7-33: Resoluciones COC exclusivas de ESCRIBANO, append-only y sin adjuntos.
    sesion("admin");
    assert.equal((await api(`/api/escribano/ediciones/${edicion}/resoluciones-coc`)).status, 403);
    sesion("esc");
    const opCoc = randomUUID();
    const resCocBase = {
      confirmar: true,
      operationId: opCoc,
      tipo: "ACLARACION_REGLAMENTO",
      alcance: "Edición Goya 2027 V2.3",
      decision: "Ratifica orden inverso de premiación",
      referenciaActa: "Acta COC 30/2027",
    };
    assert.equal((await post(`/api/escribano/ediciones/${edicion}/resoluciones-coc`, { ...resCocBase, operationId: randomUUID(), adjunto: "res.pdf" })).status, 400);
    const rCoc1 = await post(`/api/escribano/ediciones/${edicion}/resoluciones-coc`, resCocBase);
    assert.equal(rCoc1.status, 201);
    assert.equal((await post(`/api/escribano/ediciones/${edicion}/resoluciones-coc`, resCocBase)).status, 200);
    assert.equal((await post(`/api/escribano/ediciones/${edicion}/resoluciones-coc`, { ...resCocBase, decision: "Otra" })).status, 409);
    await assert.rejects(pool.query("UPDATE resolucion_coc SET decision = 'Mutada'"), { code: "23514" });
    await assert.rejects(pool.query("DELETE FROM resolucion_coc"), { code: "23514" });
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM auditoria WHERE operacion = 'resolucion_coc_registrada'")).rows[0].n, 1);

    // Apertura explícita, cálculo y publicación.
    assert.equal((await post(`/api/escribano/ediciones/${edicion}/escrutinio`, { confirmar: true })).status, 200);
    const rCalc = await post(`/api/escribano/ediciones/${edicion}/resultados/calcular`, {
      confirmar: true,
    });
    assert.equal(rCalc.status, 201);
    const calculo = await rCalc.json();
    assert.equal((await post(`/api/escribano/ediciones/${edicion}/resultados/${calculo.id}/publicar`, { confirmar: true })).status, 200);

    // Premiación derivada en orden inverso.
    const rPrem = await api(`/api/resultados/ediciones/${edicion}/premiacion`);
    assert.equal(rPrem.status, 200);
    const prem = await rPrem.json();
    assert.equal(prem.premiosInfantiles.length, 1);
    assert.equal(prem.ordenPremiacionInverso.at(-1).ambito, "COMPARSA");
    assert.equal(prem.ordenPremiacionInverso.at(-1).posicion, 1);
    assert.ok(!prem.premios.some((p) => p.ganador === "Lucía A1"));

    // P7-35/36: Emisión de expediente completo + documentos independientes de la misma versión.
    const rActa1 = await post(`/api/escribano/ediciones/${edicion}/resultados/${calculo.id}/actas`, {
      confirmar: true,
      operationId: randomUUID(),
    });
    assert.equal(rActa1.status, 201);
    const acta1 = await rActa1.json();
    const formatosEsperados = [
      "CLASIFICACION_PDF",
      "CSV",
      "DESGLOSE_COMPARSA_PDF",
      "EXPEDIENTE_PDF",
      "PDF",
      "PENALIZACIONES_PDF",
      "PLANILLAS_CUSTODIA_PDF",
      "PREMIOS_PDF",
    ];
    assert.deepEqual(acta1.representaciones.map((r) => r.formato).sort(), formatosEsperados);

    // Verificar SHA-256 de cada representación descargada.
    for (const rep of acta1.representaciones) {
      const slug = rep.formato.toLowerCase();
      const desc = await api(`/api/resultados/ediciones/${edicion}/actas/${acta1.id}/${slug}/descargar`);
      assert.equal(desc.status, 200);
      assert.equal(desc.headers.get("x-acta-sha256"), rep.sha256);
      const bytes = Buffer.from(await desc.arrayBuffer());
      assert.equal(sha256(bytes), rep.sha256);
      const verif = await (await api(`/api/resultados/ediciones/${edicion}/actas/${acta1.id}/${slug}/verificar`)).json();
      assert.equal(verif.coincide, true);
      if (rep.formato === "PDF") {
        const txt = await textoPdf(bytes);
        assert.ok(!txt.includes("Jurado Secreto P7"));
        assert.ok(!txt.includes("puntajeArtistico"));
      }
      if (rep.formato === "EXPEDIENTE_PDF") {
        const txt = await textoPdf(bytes);
        assert.match(txt, /Acta COC 30\/2027/);
        assert.match(txt, /Acta Penal 1/);
        assert.ok(!txt.includes("Jurado Secreto P7"));
        assert.ok(!txt.includes("puntajeArtistico"));
      }
      if (rep.formato === "PENALIZACIONES_PDF") {
        const txt = await textoPdf(bytes);
        assert.match(txt, /Acta Penal 1/);
        assert.match(txt, /Acta COC 30\/2027/);
      }
    }

    // ADMIN no puede descargar ni verificar PLANILLAS_CUSTODIA_PDF y no lo ve en el listado; sí PDF público.
    sesion("admin");
    const actasAdmin = await (await api(`/api/resultados/ediciones/${edicion}/actas`)).json();
    const actaAdmin = actasAdmin.items.find((a) => a.id === acta1.id);
    assert.ok(!actaAdmin.representaciones.some((r) => r.formato === "PLANILLAS_CUSTODIA_PDF"));
    assert.equal((await api(`/api/resultados/ediciones/${edicion}/actas/${acta1.id}/pdf/descargar`)).status, 200);
    assert.equal((await api(`/api/resultados/ediciones/${edicion}/actas/${acta1.id}/planillas_custodia_pdf/descargar`)).status, 403);
    assert.equal((await api(`/api/resultados/ediciones/${edicion}/actas/${acta1.id}/planillas_custodia_pdf/verificar`)).status, 403);

    // Reemisión v2 conserva intacta la versión 1.
    sesion("esc");
    const rActa2 = await post(`/api/escribano/ediciones/${edicion}/resultados/${calculo.id}/actas`, {
      confirmar: true,
      operationId: randomUUID(),
    });
    assert.equal(rActa2.status, 201);
    const acta2 = await rActa2.json();
    assert.equal(acta2.numero, 2);
    const exp1Rep = acta1.representaciones.find((r) => r.formato === "EXPEDIENTE_PDF");
    const v1Check = await (await api(`/api/resultados/ediciones/${edicion}/actas/${acta1.id}/expediente_pdf/verificar`)).json();
    assert.equal(v1Check.coincide, true);
    assert.equal(v1Check.hashAlmacenado, exp1Rep.sha256);

    // Los votos originales siguen intactos.
    const { rows: [despuesPuntajes] } = await pool.query("SELECT count(*)::int AS n FROM puntaje_recibido");
    assert.equal(despuesPuntajes.n, antesPuntajes.n);

    // Eliminación completa limpia todo sin residuos.
    await pool.query("SELECT eliminar_edicion_completa($1, 'admin')", [edicion]);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM resolucion_coc")).rows[0].n, 0);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM acta_resultado")).rows[0].n, 0);
  });
});
