// Pruebas de aceptación · Etapa P5 (tareas 24–27):
// 24. Marcas, orden, concentración, duración, reenvío idempotente y RBAC.
// 25. Control de dimensiones y referencia al acta inicial (planilla e informe).
// 26. Contraste de los cinco umbrales de integrantes de PRIMERA por jornada.
// 27. Consolidado multinoche de incidencias sin sanciones automáticas.

import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { PDFDocument, decodePDFRawStream } from "pdf-lib";
import { manejarErrores } from "../../../src/http/manejo-errores.js";
import { crearRutasComisario } from "../../../src/modules/comisario/comisario.routes.js";
import { crearRutasEscribano } from "../../../src/modules/escribano/escribano.routes.js";
import { crearRutasResultados } from "../../../src/modules/resultados/resultados.routes.js";
import { crearRutasJurado } from "../../../src/modules/votacion/jurado.routes.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

const url = process.env.TEST_DATABASE_URL?.trim();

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

function clavesProhibidas(valor, ruta = "") {
  if (Array.isArray(valor)) return valor.flatMap((item, i) => clavesProhibidas(item, `${ruta}[${i}]`));
  if (!valor || typeof valor !== "object") return [];
  return Object.entries(valor).flatMap(([clave, hijo]) => [
    ...(/(nota|puntaje|valoracion)/i.test(clave) ? [`${ruta}.${clave}`] : []),
    ...clavesProhibidas(hijo, `${ruta}.${clave}`),
  ]);
}

async function conEscenario(run, { categoria = "PRIMERA" } = {}) {
  return withIsolatedSchema(url, async (pool) => {
    const [edicion, noche1, noche2, noche3, compA, compB, compC] = Array.from(
      { length: 7 },
      () => randomUUID(),
    );
    const pasadasA = [randomUUID(), randomUUID(), randomUUID()];
    const pasadasB = [randomUUID(), randomUUID(), randomUUID()];
    const pasadasC = [randomUUID(), randomUUID(), randomUUID()];

    await pool.query(`
      INSERT INTO usuario (id, nombre, correo, correo_verificado) VALUES
        ('admin', 'Admin', 'admin@p5.test', true),
        ('esc', 'Escribano', 'esc@p5.test', true),
        ('com', 'Comisario', 'com@p5.test', true),
        ('jur', 'Jurado', 'jur@p5.test', true);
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
    await pool.query(
      `INSERT INTO edicion (id, nombre, anio, estado, creada_por, version_motor, version_plantilla)
       VALUES ($1, 'Goya 2027 P5', 2027, 'CONFIGURING', 'admin', 'GOYA_2027_V2_3', 'GOYA_2027_V2_3')`,
      [edicion],
    );
    await pool.query(
      `INSERT INTO noche (id, edicion_id, orden, nombre, tipo, estado) VALUES
         ($1, $4, 1, 'Primera', 'COMPETENCIA', 'DRAFT'),
         ($2, $4, 2, 'Segunda', 'COMPETENCIA', 'DRAFT'),
         ($3, $4, 3, 'Tercera', 'COMPETENCIA', 'DRAFT')`,
      [noche1, noche2, noche3, edicion],
    );
    await pool.query(
      `INSERT INTO comparsa (id, edicion_id, nombre, categoria) VALUES
         ($1, $4, 'Aramí', $5),
         ($2, $4, 'Aymará', $5),
         ($3, $4, 'Porambá', $5)`,
      [compA, compB, compC, edicion, categoria],
    );
    const prog1 = "2027-01-31T02:30:00.000Z";
    const prog2 = "2027-02-07T02:30:00.000Z";
    const prog3 = "2027-02-14T02:30:00.000Z";
    await pool.query(
      `INSERT INTO orden_presentacion (id, edicion_id, noche_id, comparsa_id, orden_presentacion, programado_en) VALUES
         ($1, $10, $11, $14, 1, $17),
         ($2, $10, $12, $14, 1, $18),
         ($3, $10, $13, $14, 1, $19),
         ($4, $10, $11, $15, 2, $17),
         ($5, $10, $12, $15, 2, $18),
         ($6, $10, $13, $15, 2, $19),
         ($7, $10, $11, $16, 3, $17),
         ($8, $10, $12, $16, 3, $18),
         ($9, $10, $13, $16, 3, $19)`,
      [
        pasadasA[0], pasadasA[1], pasadasA[2],
        pasadasB[0], pasadasB[1], pasadasB[2],
        pasadasC[0], pasadasC[1], pasadasC[2],
        edicion, noche1, noche2, noche3,
        compA, compB, compC,
        prog1, prog2, prog3,
      ],
    );
    await pool.query(
      `UPDATE edicion SET estado = 'OPEN', abierta_en = now(), abierta_por = 'admin' WHERE id = $1`,
      [edicion],
    );
    await pool.query(
      `UPDATE noche SET estado = 'OPEN', abierta_en = now() WHERE id = ANY($1::uuid[])`,
      [[noche1, noche2, noche3]],
    );
    await pool.query(
      `INSERT INTO designacion_comisario (edicion_id, noche_id, usuario_id, ayudantes) VALUES
         ($1, $2, 'com', ARRAY['Eva','Luz','Leo']),
         ($1, $3, 'com', ARRAY['Eva','Luz','Leo']),
         ($1, $4, 'com', ARRAY['Eva','Luz','Leo'])`,
      [edicion, noche1, noche2, noche3],
    );

    let actor = null;
    const obtenerSesion = () => (actor ? { user: { id: actor } } : null);
    const app = express();
    app.use("/api/comisario", crearRutasComisario({ pool, obtenerSesion }));
    app.use("/api/escribano", crearRutasEscribano({ pool, obtenerSesion }));
    app.use("/api/jurado", crearRutasJurado({ pool, obtenerSesion }));
    app.use("/api/resultados", crearRutasResultados({ pool, obtenerSesion }));
    app.use(manejoErrorTest);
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
        noches: { noche1, noche2, noche3 },
        comparsas: { compA, compB, compC },
        pasadas: { pasadasA, pasadasB, pasadasC },
        programados: { prog1, prog2, prog3 },
        sesion: (id) => { actor = id; },
      });
    } finally {
      server.close();
    }
  });
}

function manejoErrorTest(error, req, res, next) {
  return manejarErrores(error, req, res, next);
}

test("P5-24: marcas en límites exactos de concentración, ingreso, desfile y batería, reenvío idempotente y RBAC", { skip: !url }, async () => {
  await conEscenario(async ({ pool, api, post, edicion, noches, pasadas, programados, sesion }) => {
    const { noche1, noche2 } = noches;
    const prog = Date.parse(programados.prog1);
    const iso = (segDesdeProg) => new Date(prog + segDesdeProg * 1000).toISOString();

    // Comisario no puede acceder a rutas de Jurado, Resultados ni Escribano.
    sesion("com");
    assert.equal((await api("/api/jurado/contextos")).status, 403);
    assert.equal((await api(`/api/resultados/ediciones/${edicion}`)).status, 403);
    assert.equal((await api(`/api/resultados/ediciones/${edicion}/puntajes`)).status, 403);
    assert.equal((await api("/api/escribano/ediciones")).status, 403);

    // Pasada A1: límites exactos dentro de rango (15:00 antes, ingreso +30:00, batería 5:00, desfile 60:00).
    const rutaA1 = `/api/comisario/noches/${noche1}/pasadas/${pasadas.pasadasA[0]}/marcas`;
    const mPresencia = { operationId: randomUUID(), tipo: "PRESENCIA", observadaEn: iso(-900), version: 0 };
    assert.equal((await post(rutaA1, mPresencia)).status, 201);
    // Reenvío idempotente no duplica fila ni auditoría.
    assert.equal((await post(rutaA1, mPresencia)).status, 200);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM marca_desfile WHERE pasada_id = $1", [pasadas.pasadasA[0]])).rows[0].n, 1);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM auditoria WHERE operacion = 'marca_desfile_registrada'")).rows[0].n, 1);

    await post(rutaA1, { operationId: randomUUID(), tipo: "INGRESO", observadaEn: iso(1800), version: 1 });
    await post(rutaA1, { operationId: randomUUID(), tipo: "INICIO_BATERIA", observadaEn: iso(2100), version: 2 });
    await post(rutaA1, { operationId: randomUUID(), tipo: "FIN_BATERIA", observadaEn: iso(2400), version: 3 });
    const resA1 = await post(rutaA1, { operationId: randomUUID(), tipo: "SALIDA", observadaEn: iso(5400), version: 4 });
    assert.equal(resA1.status, 201);
    const detA1 = await resA1.json();
    assert.equal(detA1.resumenTiempos.concentracionAnticipacionSegundos, 900);
    assert.equal(detA1.resumenTiempos.retrasoIngresoSegundos, 1800);
    assert.equal(detA1.resumenTiempos.cedeTurno, false);
    assert.equal(detA1.resumenTiempos.bateriaSegundos, 300);
    assert.equal(detA1.resumenTiempos.desfileSegundos, 3600);
    assert.equal(detA1.resumenTiempos.sinSancionAutomatica, true);
    assert.deepEqual(detA1.resumenTiempos.alertas, ["RETRASO_INGRESO"]);

    // Pasada B1: valores inmediatos fuera de rango (14:59 antes, ingreso +30:01, batería 4:59, desfile 60:01).
    const rutaB1 = `/api/comisario/noches/${noche1}/pasadas/${pasadas.pasadasB[0]}/marcas`;
    await post(rutaB1, { operationId: randomUUID(), tipo: "PRESENCIA", observadaEn: iso(-899), version: 0 });
    await post(rutaB1, { operationId: randomUUID(), tipo: "INGRESO", observadaEn: iso(1801), version: 1 });
    await post(rutaB1, { operationId: randomUUID(), tipo: "INICIO_BATERIA", observadaEn: iso(2000), version: 2 });
    await post(rutaB1, { operationId: randomUUID(), tipo: "FIN_BATERIA", observadaEn: iso(2299), version: 3 });
    const resB1 = await post(rutaB1, { operationId: randomUUID(), tipo: "SALIDA", observadaEn: iso(5402), version: 4 });
    const detB1 = await resB1.json();
    assert.equal(detB1.resumenTiempos.cedeTurno, true);
    assert.equal(detB1.resumenTiempos.bateriaSegundos, 299);
    assert.equal(detB1.resumenTiempos.desfileSegundos, 3601);
    assert.deepEqual(
      detB1.resumenTiempos.alertas.sort(),
      [
        "BATERIA_INFERIOR_5_MIN",
        "CONCENTRACION_TARDIA",
        "DESFILE_SUPERA_60_MIN",
        "RETRASO_INGRESO",
        "RETRASO_INGRESO_SUPERA_30_MIN",
      ],
    );

    // Pasada C1: batería exacta 8:00 (480 s) sin alerta.
    const rutaC1 = `/api/comisario/noches/${noche1}/pasadas/${pasadas.pasadasC[0]}/marcas`;
    await post(rutaC1, { operationId: randomUUID(), tipo: "INGRESO", observadaEn: iso(0), version: 0 });
    await post(rutaC1, { operationId: randomUUID(), tipo: "INICIO_BATERIA", observadaEn: iso(100), version: 1 });
    const resC1 = await post(rutaC1, { operationId: randomUUID(), tipo: "FIN_BATERIA", observadaEn: iso(580), version: 2 });
    const detC1 = await resC1.json();
    assert.equal(detC1.resumenTiempos.bateriaSegundos, 480);
    assert.deepEqual(detC1.resumenTiempos.alertas, []);

    // Pasada A2: batería 8:01 (481 s) alerta BATERIA_SUPERA_8_MIN.
    const prog2 = Date.parse(programados.prog2);
    const iso2 = (s) => new Date(prog2 + s * 1000).toISOString();
    const rutaA2 = `/api/comisario/noches/${noche2}/pasadas/${pasadas.pasadasA[1]}/marcas`;
    await post(rutaA2, { operationId: randomUUID(), tipo: "INGRESO", observadaEn: iso2(0), version: 0 });
    await post(rutaA2, { operationId: randomUUID(), tipo: "INICIO_BATERIA", observadaEn: iso2(100), version: 1 });
    const resA2 = await post(rutaA2, { operationId: randomUUID(), tipo: "FIN_BATERIA", observadaEn: iso2(581), version: 2 });
    const detA2 = await resA2.json();
    assert.equal(detA2.resumenTiempos.bateriaSegundos, 481);
    assert.deepEqual(detA2.resumenTiempos.alertas, ["BATERIA_SUPERA_8_MIN"]);

    // Nunca genera sanciones automáticas.
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM penalizacion")).rows[0].n, 0);
  });
});

test("P5-25: control de dimensiones con referencia al acta inicial, idempotencia, inmutabilidad y documentos PDF", { skip: !url }, async () => {
  await conEscenario(async ({ pool, api, post, noches, pasadas, sesion }) => {
    sesion("com");
    const rutaGeneral = `/api/comisario/noches/${noches.noche1}/controles`;
    const ruta = `/api/comisario/noches/${noches.noche1}/pasadas/${pasadas.pasadasA[0]}/controles`;
    const baseDatos = {
      referenciaActaInicial: "Acta Inicial N° 12/2027",
      cronometrosSincronizados: true,
      estructuras: [
        { tipo: "CARRO", nombre: "Carro Sol", anchoM: 2, largoM: 3 },
        { tipo: "CARROZA_REINA", nombre: "Carroza Reina", anchoM: 2, largoM: 4 },
      ],
    };

    // Validaciones de entrada.
    assert.equal((await post(rutaGeneral, { operationId: randomUUID(), observadaEn: new Date().toISOString(), version: 0, tipo: "DIMENSIONES", datos: baseDatos })).status, 400);
    assert.equal((await post(ruta, { operationId: randomUUID(), observadaEn: new Date().toISOString(), version: 0, tipo: "DIMENSIONES", datos: { ...baseDatos, referenciaActaInicial: "   " } })).status, 400);
    assert.equal((await post(ruta, { operationId: randomUUID(), observadaEn: new Date().toISOString(), version: 0, tipo: "DIMENSIONES", datos: { ...baseDatos, estructuras: [] } })).status, 400);

    // Registro exacto en límite: sin alertas.
    const opOk = { operationId: randomUUID(), observadaEn: "2027-01-31T02:10:00.000Z", version: 0, tipo: "DIMENSIONES", datos: baseDatos };
    const rOk = await post(ruta, opOk);
    assert.equal(rOk.status, 201);
    const cOk = await rOk.json();
    assert.deepEqual(cOk.limitesDimensiones, { CARRO: { anchoM: 2, largoM: 3 }, CARROZA_REINA: { anchoM: 2, largoM: 4 } });
    assert.deepEqual(cOk.items[0].alertas, []);
    assert.equal(cOk.items[0].sinSancionAutomatica, true);

    // Idempotencia y conflicto.
    assert.equal((await post(ruta, opOk)).status, 200);
    assert.equal((await post(ruta, { ...opOk, datos: { ...baseDatos, cronometrosSincronizados: false } })).status, 409);

    // Valores inmediatos fuera de rango + cronómetros sin sincronizar.
    const opAlerta = {
      operationId: randomUUID(),
      observadaEn: "2027-01-31T02:15:00.000Z",
      version: 1,
      tipo: "DIMENSIONES",
      datos: {
        referenciaActaInicial: "Acta Inicial N° 12/2027",
        cronometrosSincronizados: false,
        estructuras: [
          { tipo: "CARRO", nombre: "Carro Chico Ancho", anchoM: 1.99, largoM: 3 },
          { tipo: "CARRO", nombre: "Carro Chico Largo", anchoM: 2, largoM: 2.99 },
          { tipo: "CARROZA_REINA", nombre: "Carroza Chica Ancho", anchoM: 1.99, largoM: 4 },
          { tipo: "CARROZA_REINA", nombre: "Carroza Chica Largo", anchoM: 2, largoM: 3.99 },
        ],
        observaciones: "Verificar ajuste antes de ingreso",
      },
    };
    const rAlerta = await post(ruta, opAlerta);
    assert.equal(rAlerta.status, 201);
    const itemAlerta = (await rAlerta.json()).items[1];
    assert.ok(itemAlerta.alertas.includes("cronometros_no_sincronizados"));
    assert.equal(itemAlerta.estructurasEvaluadas.filter((e) => e.alertas.length > 0).length, 4);

    // Inmutabilidad append-only.
    await assert.rejects(pool.query("UPDATE control_desfile SET datos = '{}'::jsonb"), { code: "23503" });
    await assert.rejects(pool.query("DELETE FROM control_desfile"), { code: "23503" });

    // Inclusión en planilla de pasada e informe nocturno con SHA-256 verificable y sin claves prohibidas.
    const rPlanilla = await post(`/api/comisario/noches/${noches.noche1}/pasadas/${pasadas.pasadasA[0]}/documentos`, {
      operationId: randomUUID(),
      confirmar: true,
    });
    assert.equal(rPlanilla.status, 201);
    const planilla = await rPlanilla.json();
    assert.equal(planilla.contenido.dimensiones.length, 2);
    assert.equal(planilla.contenido.dimensiones[0].referenciaActaInicial, "Acta Inicial N° 12/2027");
    assert.deepEqual(clavesProhibidas(planilla.contenido), []);

    const descargaPlanilla = await api(`/api/comisario/noches/${noches.noche1}/documentos/${planilla.id}/descargar`);
    assert.equal(descargaPlanilla.status, 200);
    const pdfPlanilla = Buffer.from(await descargaPlanilla.arrayBuffer());
    assert.equal(createHash("sha256").update(pdfPlanilla).digest("hex"), planilla.sha256);
    const textoPlanilla = await textoPdf(pdfPlanilla);
    assert.match(textoPlanilla, /Control de dimensiones/i);
    assert.match(textoPlanilla, /Acta Inicial/);
    assert.doesNotMatch(textoPlanilla, /\b(notas?|puntajes?|jurados?|votos?)\b/i);

    const rInforme = await post(`/api/comisario/noches/${noches.noche1}/documentos`, {
      operationId: randomUUID(),
      confirmar: true,
    });
    assert.equal(rInforme.status, 201);
    const informe = await rInforme.json();
    assert.equal(informe.contenido.pasadas[0].dimensiones.length, 2);
    assert.deepEqual(clavesProhibidas(informe.contenido), []);

    const descargaInforme = await api(`/api/comisario/noches/${noches.noche1}/documentos/${informe.id}/descargar`);
    const pdfInforme = Buffer.from(await descargaInforme.arrayBuffer());
    assert.equal(createHash("sha256").update(pdfInforme).digest("hex"), informe.sha256);
    assert.match(await textoPdf(pdfInforme), /Control de dimensiones/i);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM penalizacion")).rows[0].n, 0);
  });
});

test("P5-26: cinco umbrales de integrantes de PRIMERA en límite exacto y valor inmediato fuera de rango", { skip: !url }, async () => {
  await conEscenario(async ({ pool, post, noches, pasadas, sesion }) => {
    sesion("com");
    const ruta = `/api/comisario/noches/${noches.noche1}/pasadas/${pasadas.pasadasA[0]}/controles`;
    const base = { total: 120, bailarines: 90, menores: 30, ritmistas: 30, mayores11: 25 };

    const casos = [
      { observado: base, esperadas: [] },
      { observado: { total: 119, bailarines: 89, menores: 30, ritmistas: 30, mayores11: 25 }, esperadas: ["bailarines", "total"] },
      { observado: { total: 120, bailarines: 89, menores: 30, ritmistas: 31, mayores11: 25 }, esperadas: ["bailarines"] },
      { observado: { total: 121, bailarines: 90, menores: 31, ritmistas: 30, mayores11: 25 }, esperadas: ["menores"] },
      { observado: { total: 120, bailarines: 91, menores: 30, ritmistas: 29, mayores11: 25 }, esperadas: ["ritmistas"] },
      { observado: { total: 120, bailarines: 90, menores: 30, ritmistas: 30, mayores11: 24 }, esperadas: ["mayores11"] },
    ];

    for (const [version, caso] of casos.entries()) {
      const res = await post(ruta, {
        operationId: randomUUID(),
        observadaEn: new Date(Date.parse("2027-01-31T03:00:00.000Z") + version * 1000).toISOString(),
        version,
        tipo: "CONTEO",
        datos: { declarado: base, observado: caso.observado, listaConsultada: true },
      });
      assert.equal(res.status, 201);
      const body = await res.json();
      assert.deepEqual([...body.items[version].alertas].sort(), caso.esperadas);
    }

    assert.equal((await pool.query("SELECT count(*)::int AS n FROM penalizacion")).rows[0].n, 0);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM puntaje_recibido")).rows[0].n, 0);
  });
});

test("P5-27: consolidado multinoche de incidencias distingue 2 vs 3 noches sin sancionar ni excluir automáticamente", { skip: !url }, async () => {
  await conEscenario(async ({ pool, api, post, edicion, noches, comparsas, pasadas, sesion }) => {
    const rutaEsc = `/api/escribano/ediciones/${edicion}/incidencias-desfile`;
    // RBAC estricto: solo Escribano.
    assert.equal((await api(rutaEsc)).status, 401);
    for (const rol of ["com", "admin", "jur"]) {
      sesion(rol);
      assert.equal((await api(rutaEsc)).status, 403);
    }

    sesion("com");
    const ok = { total: 120, bailarines: 90, menores: 30, ritmistas: 30, mayores11: 25 };
    const fallaTotal = { total: 119, bailarines: 89, menores: 30, ritmistas: 30, mayores11: 25 };
    const fallaMenores = { total: 120, bailarines: 90, menores: 31, ritmistas: 30, mayores11: 25 };

    // Comparsa A: incumple en 2 noches válidas (noche1 y noche2); cumple en noche3.
    const conteo = (nocheId, pasadaId, observado, observadaEn, version = 0) => post(
      `/api/comisario/noches/${nocheId}/pasadas/${pasadaId}/controles`,
      { operationId: randomUUID(), observadaEn, version, tipo: "CONTEO", datos: { declarado: ok, observado, listaConsultada: true } },
    );
    assert.equal((await conteo(noches.noche1, pasadas.pasadasA[0], fallaTotal, "2027-01-31T03:00:00.000Z")).status, 201);
    assert.equal((await conteo(noches.noche2, pasadas.pasadasA[1], fallaTotal, "2027-02-07T03:00:00.000Z")).status, 201);
    assert.equal((await conteo(noches.noche3, pasadas.pasadasA[2], ok, "2027-02-14T03:00:00.000Z")).status, 201);

    // Comparsa B: incumple en las 3 noches válidas con umbrales distintos en la noche 3 (marca C3).
    assert.equal((await conteo(noches.noche1, pasadas.pasadasB[0], fallaTotal, "2027-01-31T03:05:00.000Z")).status, 201);
    assert.equal((await conteo(noches.noche2, pasadas.pasadasB[1], fallaTotal, "2027-02-07T03:05:00.000Z")).status, 201);
    assert.equal((await conteo(noches.noche3, pasadas.pasadasB[2], fallaMenores, "2027-02-14T03:05:00.000Z")).status, 201);

    // Comparsa C: cumple en las 3 noches.
    assert.equal((await conteo(noches.noche1, pasadas.pasadasC[0], ok, "2027-01-31T03:10:00.000Z")).status, 201);
    assert.equal((await conteo(noches.noche2, pasadas.pasadasC[1], ok, "2027-02-07T03:10:00.000Z")).status, 201);
    assert.equal((await conteo(noches.noche3, pasadas.pasadasC[2], ok, "2027-02-14T03:10:00.000Z")).status, 201);

    // Incidente general en noche 1 + control de dimensiones en A1.
    assert.equal((await post(`/api/comisario/noches/${noches.noche1}/controles`, {
      operationId: randomUUID(),
      observadaEn: "2027-01-31T03:20:00.000Z",
      version: 0,
      tipo: "INCIDENTE",
      datos: { descripcion: "Corte de energía momentáneo" },
    })).status, 201);
    assert.equal((await post(`/api/comisario/noches/${noches.noche1}/pasadas/${pasadas.pasadasA[0]}/controles`, {
      operationId: randomUUID(),
      observadaEn: "2027-01-31T02:10:00.000Z",
      version: 1,
      tipo: "DIMENSIONES",
      datos: {
        referenciaActaInicial: "Acta Inicial N° 12/2027",
        cronometrosSincronizados: true,
        estructuras: [{ tipo: "CARRO", nombre: "Carro 1", anchoM: 1.95, largoM: 3 }],
      },
    })).status, 201);

    sesion("esc");
    const res = await api(rutaEsc);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.sinSancionAutomatica, true);
    assert.equal(data.nochesValidas.length, 3);
    assert.equal(data.nochesOmitidas.length, 0);
    assert.equal(data.incidentesGenerales.length, 1);

    const porId = Object.fromEntries(data.comparsas.map((c) => [c.id, c]));
    assert.equal(porId[comparsas.compA].nochesConIncumplimientoIntegrantes, 2);
    assert.equal(porId[comparsas.compA].estadoIntegrantes, "ALERTA_NO_EXCLUYENTE");
    assert.equal(porId[comparsas.compA].requiereResolucionExclusion, false);
    assert.equal(porId[comparsas.compA].excluidaAutomaticamente, false);
    assert.equal(porId[comparsas.compA].elegibilidadIndividualAfectada, false);
    assert.equal(porId[comparsas.compA].noches[0].dimensionesAlertas.length, 1);

    assert.equal(porId[comparsas.compB].nochesConIncumplimientoIntegrantes, 3);
    assert.equal(porId[comparsas.compB].estadoIntegrantes, "REQUIERE_RESOLUCION_EXCLUSION");
    assert.equal(porId[comparsas.compB].requiereResolucionExclusion, true);
    assert.equal(porId[comparsas.compB].excluidaAutomaticamente, false);
    assert.equal(porId[comparsas.compB].elegibilidadIndividualAfectada, false);
    assert.equal(porId[comparsas.compB].incumplimientosDistintosEntreNoches, true);

    assert.equal(porId[comparsas.compC].nochesConIncumplimientoIntegrantes, 0);
    assert.equal(porId[comparsas.compC].estadoIntegrantes, "SIN_INCUMPLIMIENTOS");
    assert.equal(porId[comparsas.compC].requiereResolucionExclusion, false);

    // Edición con noche suspendida y premiación: ambas aparecen en nochesOmitidas y no cuentan como incumplimiento.
    const [edV1, nV1Ok, nV1Susp, nV1Prem] = Array.from({ length: 4 }, () => randomUUID());
    await pool.query(
      `INSERT INTO edicion (id, nombre, anio, estado, creada_por, version_motor, version_plantilla)
       VALUES ($1, 'Goya V1 Omission', 2027, 'CONFIGURING', 'admin', 'GOYA_2027_V1', 'GOYA_PROYECTO_2027_V1')`,
      [edV1],
    );
    await pool.query(
      `INSERT INTO noche (id, edicion_id, orden, nombre, tipo, estado, cuenta_para_puntaje) VALUES
         ($1, $4, 1, 'V1 N1', 'COMPETENCIA', 'DRAFT', true),
         ($2, $4, 2, 'V1 Susp', 'COMPETENCIA', 'DRAFT', true),
         ($3, $4, 3, 'V1 Prem', 'PREMIACION', 'DRAFT', false)`,
      [nV1Ok, nV1Susp, nV1Prem, edV1],
    );
    await pool.query(`UPDATE edicion SET estado = 'OPEN', abierta_en = now(), abierta_por = 'admin' WHERE id = $1`, [edV1]);
    await pool.query(`UPDATE noche SET estado = 'OPEN', abierta_en = now() WHERE id = ANY($1::uuid[])`, [[nV1Ok, nV1Susp]]);
    await pool.query(
      `UPDATE noche SET estado = 'SUSPENDED', suspendida_por = 'esc', suspendida_en = now(),
              motivo_suspension = 'Lluvia', referencia_acta_suspension = 'Acta 2/2027' WHERE id = $1`,
      [nV1Susp],
    );
    const resV1 = await api(`/api/escribano/ediciones/${edV1}/incidencias-desfile`);
    assert.equal(resV1.status, 200);
    const dataV1 = await resV1.json();
    assert.equal(dataV1.nochesValidas.length, 1);
    assert.deepEqual(dataV1.nochesOmitidas.map((n) => n.id).sort(), [nV1Prem, nV1Susp].sort());

    assert.equal((await pool.query("SELECT count(*)::int AS n FROM penalizacion")).rows[0].n, 0);
  });
});
