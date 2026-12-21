import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { copyFile, mkdtemp, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { migrate } from "../../../src/cli/migrate.js";
import test from "node:test";
import express from "express";
import { PDFDocument } from "pdf-lib";
import {
  construirContenidoActaJornada,
  ensamblarLotePdf,
  generarPdfActaJornada,
  paraPdf,
} from "../../../src/modules/actas/acta-jornada-contenido.js";
import { cargarItemsPlanilla } from "../../../src/modules/actas/actas-jornada.js";
import { crearRutasEscribano } from "../../../src/modules/escribano/escribano.routes.js";
import { manejarErrores } from "../../../src/http/manejo-errores.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";

const admin = "u-admin-actas-jornada";
const escribano = "u-escribano-actas-jornada";
const escribano2 = "u-escribano2-actas-jornada";
const jurado1 = "u-jurado1-actas-jornada";
const jurado2 = "u-jurado2-actas-jornada";
const suplente1 = "u-suplente1-actas-jornada";

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

// ---------------------------------------------------------------------------
// Pruebas unitarias puras (sin base de datos)
// ---------------------------------------------------------------------------

test("generarPdfActaJornada genera PDF válido con 1-5, No se presentó (0), vacío, relevo y lote", async () => {
  const contenido = construirContenidoActaJornada({
    numero: 1,
    edicion: { id: randomUUID(), nombre: "Carnaval de Goya", anio: 2027 },
    noche: { id: randomUUID(), orden: 1, nombre: "Noche 1 (uno)", fecha: "2027-01-09" },
    especialidad: { id: randomUUID(), codigo: "COR", nombre: "Coreografía" },
    escribano: { id: escribano, nombre: "John Doe" },
    jurado: { id: jurado1, nombre: "Clark Kent" },
    planilla: {
      id: randomUUID(),
      operationId: randomUUID(),
      hashContenido: "a".repeat(64),
      recibidaEn: "2027-01-09T23:45:00.000Z",
    },
    items: [
      { rubro: "Comparsa", itemEvaluado: "Desfile inicial", comparsa: "Aymara", participanteGrupo: "Escuadra Norte", valor: 5, noPresentado: false },
      { rubro: "Comparsa", itemEvaluado: "Batería", comparsa: "Poramba", participanteGrupo: "Batería Sur", valor: 0, noPresentado: true },
    ],
  });

  assert.equal(contenido.numeroFormateado, "0001");
  assert.equal(contenido.noche.fechaTexto, "09/01/2027");
  assert.equal(contenido.planilla.codigoVerificacion, "AAAA-AAAA-AAAA");
  assert.equal(contenido.items[0].puntajeTexto, "5");
  assert.equal(contenido.items[1].puntajeTexto, "No se presentó (0)");

  assert.equal(paraPdf("A — B – C"), "A - B - C");
  const contenidoConGuiones = construirContenidoActaJornada({
    numero: 9,
    edicion: { id: randomUUID(), nombre: "Carnaval", anio: 2027 },
    noche: { id: randomUUID(), orden: 1, nombre: "Noche 1", fecha: "2027-01-09" },
    especialidad: { id: randomUUID(), codigo: "COR", nombre: "Coreografía" },
    escribano: { id: escribano, nombre: "John Doe" },
    jurado: { id: jurado1, nombre: "Clark Kent" },
    planilla: { id: randomUUID(), operationId: "", hashContenido: "", recibidaEn: "2027-01-09T23:00:00.000Z" },
    items: [{ rubro: "", itemEvaluado: "", comparsa: "", participanteGrupo: "", valor: null, noPresentado: false }],
  });
  assert.equal(contenidoConGuiones.items[0].participanteGrupo, "-");
  assert.equal(contenidoConGuiones.items[0].puntajeTexto, "-");
  assert.equal(paraPdf(contenidoConGuiones.items[0].participanteGrupo).includes("?"), false);

  const pdf1 = await generarPdfActaJornada(contenido);
  assert.equal(pdf1.subarray(0, 5).toString("utf8"), "%PDF-");
  const doc1 = await PDFDocument.load(pdf1);
  assert.equal(doc1.getPageCount(), 1);

  const contenidoVacio = construirContenidoActaJornada({
    numero: 2,
    edicion: { id: randomUUID(), nombre: "Carnaval de Goya", anio: 2027 },
    noche: { id: randomUUID(), orden: 1, nombre: "Noche 1", fecha: null },
    especialidad: { id: randomUUID(), codigo: "INF", nombre: "Informativa" },
    escribano: { id: escribano, nombre: "John Doe" },
    jurado: { id: jurado2, nombre: "Diana Prince" },
    planilla: {
      id: randomUUID(),
      operationId: randomUUID(),
      hashContenido: "b".repeat(64),
      recibidaEn: "2027-01-10T01:10:00.000Z",
    },
    items: [],
  });
  const pdfVacio = await generarPdfActaJornada(contenidoVacio);
  const docVacio = await PDFDocument.load(pdfVacio);
  assert.equal(docVacio.getPageCount(), 1);

  const contenidoRelevo = construirContenidoActaJornada({
    numero: 3,
    edicion: { id: randomUUID(), nombre: "Carnaval de Goya", anio: 2027 },
    noche: { id: randomUUID(), orden: 1, nombre: "Noche 1", fecha: "2027-01-09" },
    especialidad: { id: randomUUID(), codigo: "COR", nombre: "Coreografía" },
    escribano: { id: escribano, nombre: "John Doe" },
    jurado: { id: suplente1, nombre: "Suplente Uno" },
    relevo: true,
    juradosIntervinientes: [
      { id: jurado1, nombre: "Titular Uno", rol: "TITULAR" },
      { id: suplente1, nombre: "Suplente Uno", rol: "SUPLENTE" },
    ],
    planilla: {
      id: randomUUID(),
      operationId: randomUUID(),
      hashContenido: "c".repeat(64),
      recibidaEn: "2027-01-10T02:00:00.000Z",
    },
    items: [
      { rubro: "Rubro 1", itemEvaluado: "Item A", comparsa: "Aymara", participanteGrupo: "Aymara", valor: 4, noPresentado: false, autorNombre: "Titular Uno" },
      { rubro: "Rubro 2", itemEvaluado: "Item B", comparsa: "Poramba", participanteGrupo: "Poramba", valor: 3, noPresentado: false, autorNombre: "Suplente Uno" },
    ],
  });
  assert.equal(contenidoRelevo.mostrarAutorPorFila, true);
  const pdfRelevo = await generarPdfActaJornada(contenidoRelevo);
  const docRelevo = await PDFDocument.load(pdfRelevo);
  assert.equal(docRelevo.getPageCount(), 1);

  const lote = await ensamblarLotePdf([pdf1, pdfVacio, pdfRelevo]);
  const docLote = await PDFDocument.load(lote);
  assert.equal(docLote.getPageCount(), 3);
});

// ---------------------------------------------------------------------------
// Pruebas de integración PostgreSQL + API Express
// ---------------------------------------------------------------------------

async function prepararActores(pool) {
  await pool.query(
    `INSERT INTO usuario (id, nombre, correo, correo_verificado) VALUES
       ($1, 'Admin Jornada', 'admin-aj@example.test', true),
       ($2, 'Escribano Uno', 'escribano-aj@example.test', true),
       ($3, 'Escribano Dos', 'escribano2-aj@example.test', true),
       ($4, 'Jurado Titular', 'jurado1-aj@example.test', true),
       ($5, 'Jurado Dos', 'jurado2-aj@example.test', true),
       ($6, 'Jurado Suplente', 'suplente1-aj@example.test', true)`,
    [admin, escribano, escribano2, jurado1, jurado2, suplente1],
  );
  await pool.query(
    `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
     SELECT $1, id, NULL, true FROM rol WHERE codigo = 'ADMINISTRADOR'`,
    [admin],
  );
  for (const [usuario, rol] of [
    [escribano, "ESCRIBANO"],
    [escribano2, "ESCRIBANO"],
    [jurado1, "JURADO"],
    [jurado2, "JURADO"],
    [suplente1, "JURADO"],
  ]) {
    await pool.query(
      `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
       SELECT $1, id, $3, false FROM rol WHERE codigo = $2`,
      [usuario, rol, admin],
    );
  }
}

async function prepararEscenario(pool, { anio = 2027, conPlanillas = true, nocheEstado = "OPEN" } = {}) {
  const edicionId = randomUUID();
  const versionId = randomUUID();
  const esp1 = randomUUID();
  const esp2 = randomUUID();
  const comparsaId = randomUUID();
  const sujetoId = randomUUID();
  const categoriaId = randomUUID();
  const rubro1 = randomUUID();
  const rubro2 = randomUUID();
  const fila1 = randomUUID();
  const fila2 = randomUUID();
  const nocheId = randomUUID();
  const nochePremiacionId = randomUUID();
  const nocheDraftId = randomUUID();
  const asig1 = randomUUID();
  const asig2 = randomUUID();
  const instantaneaId = randomUUID();
  const planilla1 = randomUUID();
  const planilla2 = randomUUID();

  await pool.query(
    "INSERT INTO edicion (id, nombre, anio, estado, creada_por) VALUES ($1, 'Carnaval Goyano', $2, 'CONFIGURING', $3)",
    [edicionId, anio, admin],
  );
  await pool.query(
    `INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por)
     VALUES ($1, $2, 1, 'BORRADOR', 'Base', $3)`,
    [versionId, edicionId, admin],
  );
  await pool.query(
    `INSERT INTO especialidad (id, edicion_id, codigo, nombre, orden)
     VALUES ($1, $3, 'J1', 'Coreografía', 1), ($2, $3, 'J2', 'Vestuario', 2)`,
    [esp1, esp2, edicionId],
  );
  await pool.query(
    "INSERT INTO comparsa (id, edicion_id, categoria, nombre) VALUES ($1, $2, 'PRIMERA', 'Aymara')",
    [comparsaId, edicionId],
  );
  await pool.query(
    `INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, nombre)
     VALUES ($1, $2, $3, 'COMPARSA', 'Aymara')`,
    [sujetoId, edicionId, comparsaId],
  );
  await pool.query(
    `INSERT INTO categoria_rubro (id, version_id, edicion_id, nombre, orden)
     VALUES ($1, $2, $3, 'Desfile General', 1)`,
    [categoriaId, versionId, edicionId],
  );
  await pool.query(
    `INSERT INTO rubro_version
       (id, edicion_id, version_id, codigo, nombre, tipo_sujeto, tipo_rubro, orden, evaluable, categoria_id, modalidad_calculo)
     VALUES
       ($1, $3, $4, 'R1', 'Despliegue Coreográfico', 'COMPARSA', 'NOMINATIVO', 1, true, $5, 'FIJO_GENERAL'),
       ($2, $3, $4, 'R2', 'Diseño de Traje', 'COMPARSA', 'NOMINATIVO', 2, true, $5, 'FIJO_GENERAL')`,
    [rubro1, rubro2, edicionId, versionId, categoriaId],
  );
  await pool.query(
    `INSERT INTO rubro_especialidad (edicion_id, rubro_version_id, especialidad_id)
     VALUES ($1, $2, $4), ($1, $3, $5)`,
    [edicionId, rubro1, rubro2, esp1, esp2],
  );
  await pool.query(
    `INSERT INTO fila_planilla (id, edicion_id, especialidad_id, rubro_version_id, sujeto_id, orden, origen)
     VALUES ($1, $3, $4, $6, $7, 1, 'GENERADA'), ($2, $3, $5, $8, $7, 1, 'GENERADA')`,
    [fila1, fila2, edicionId, esp1, esp2, rubro1, sujetoId, rubro2],
  );
  await pool.query(
    `UPDATE version_reglamento
        SET estado = 'PUBLICADA', publicada_por = $2, publicada_en = now()
      WHERE id = $1`,
    [versionId, admin],
  );
  await pool.query("UPDATE version_reglamento SET estado = 'CONGELADA', congelada_en = now() WHERE id = $1", [versionId]);
  await pool.query(
    "UPDATE edicion SET estado = 'OPEN', abierta_por = $2, abierta_en = now() WHERE id = $1",
    [edicionId, admin],
  );

  await pool.query(
    `INSERT INTO noche (id, edicion_id, orden, nombre, fecha, tipo, cuenta_para_puntaje)
     VALUES
       ($1, $4, 1, 'Noche 1', '2027-01-09', 'COMPETENCIA', true),
       ($2, $4, 2, 'Noche 2', '2027-01-16', 'COMPETENCIA', true),
       ($3, $4, 3, 'Premiación', '2027-01-23', 'PREMIACION', false)`,
    [nocheId, nocheDraftId, nochePremiacionId, edicionId],
  );

  await pool.query(
    "INSERT INTO orden_presentacion (edicion_id, noche_id, comparsa_id, orden_presentacion) VALUES ($1, $2, $3, 1)",
    [edicionId, nocheId, comparsaId],
  );
  await pool.query(
    `INSERT INTO configuracion_planilla_noche (edicion_id, version_id, noche_id, especialidad_id)
     VALUES ($1, $2, $3, $4), ($1, $2, $3, $5)`,
    [edicionId, versionId, nocheId, esp1, esp2],
  );
  await pool.query(
    `INSERT INTO configuracion_planilla_noche_fila
       (edicion_id, version_id, noche_id, especialidad_id, fila_id, rubro_id, orden)
     VALUES ($1, $2, $3, $4, $6, $8, 1), ($1, $2, $3, $5, $7, $9, 1)`,
    [edicionId, versionId, nocheId, esp1, esp2, fila1, fila2, rubro1, rubro2],
  );
  await pool.query(
    `INSERT INTO asignacion_jurado (id, edicion_id, jurado_id, noche_id, especialidad_id, creada_por)
     VALUES ($1, $3, $4, $5, $6, $8), ($2, $3, $7, $5, $9, $8)`,
    [asig1, asig2, edicionId, jurado1, nocheId, esp1, jurado2, admin, esp2],
  );
  await pool.query("UPDATE noche SET estado = 'OPEN', abierta_en = now() WHERE id = $1", [nocheId]);
  await pool.query(
    `INSERT INTO instantanea_planillas_esperadas
       (id, edicion_id, noche_id, version_id, congelada_en, filas_configuradas)
     VALUES ($1, $2, $3, $4, now(), true)`,
    [instantaneaId, edicionId, nocheId, versionId],
  );
  await pool.query(
    `INSERT INTO instantanea_planilla_esperada_detalle (instantanea_id, edicion_id, noche_id, asignacion_id)
     VALUES ($1, $2, $3, $4), ($1, $2, $3, $5)`,
    [instantaneaId, edicionId, nocheId, asig1, asig2],
  );

  if (conPlanillas) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "INSERT INTO puntaje_recibido (planilla_id, fila_id, valor, no_presentado, autor_id) VALUES ($1, $2, 5, false, $3)",
        [planilla1, fila1, jurado1],
      );
      await client.query(
        `INSERT INTO planilla_recibida (id, operation_id, asignacion_id, version_id, hash_contenido)
         VALUES ($1, $2, $3, $4, $5)`,
        [planilla1, randomUUID(), asig1, versionId, "a".repeat(64)],
      );
      await client.query(
        "INSERT INTO puntaje_recibido (planilla_id, fila_id, valor, no_presentado, autor_id) VALUES ($1, $2, 0, true, $3)",
        [planilla2, fila2, jurado2],
      );
      await client.query(
        `INSERT INTO planilla_recibida (id, operation_id, asignacion_id, version_id, hash_contenido)
         VALUES ($1, $2, $3, $4, $5)`,
        [planilla2, randomUUID(), asig2, versionId, "b".repeat(64)],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  if (nocheEstado === "CLOSED") {
    await pool.query("UPDATE noche SET estado = 'CLOSED', cerrada_por = $2 WHERE id = $1", [nocheId, escribano]);
  }

  return {
    edicionId,
    versionId,
    nocheId,
    nocheDraftId,
    nochePremiacionId,
    planilla1,
    planilla2,
    asig1,
    asig2,
    fila1,
    fila2,
  };
}

async function conServidor(pool, run) {
  const app = express();
  const obtenerSesion = async (request) => {
    const id = request.get("x-usuario-prueba");
    return id ? { user: { id } } : null;
  };
  app.use("/api/escribano", crearRutasEscribano({ pool, obtenerSesion }));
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

function pedir(base, ruta, { actor, method = "GET", body } = {}) {
  return fetch(new URL(ruta, base), {
    method,
    headers: {
      ...(actor && { "x-usuario-prueba": actor }),
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

test("0039: triggers de inmutabilidad, rol ESCRIBANO, hash origen, auditoría y purga completa", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararActores(pool);
    const ctx = await prepararEscenario(pool);
    const pdfFalso = Buffer.from("%PDF-1.4\nprueba");
    const hashPdf = sha256(pdfFalso);

    // Un ADMINISTRADOR no puede insertar acta de jornada en BD.
    await assert.rejects(
      pool.query(
        `INSERT INTO acta_planilla_jornada
           (edicion_id, noche_id, planilla_id, numero, generada_por, operation_id,
            hash_planilla_origen, contenido, hash_sha256, tamanio_bytes, content_type)
         VALUES ($1, $2, $3, 1, $4, $5, $6, $7, $8, $9, 'application/pdf')`,
        [ctx.edicionId, ctx.nocheId, ctx.planilla1, admin, randomUUID(), "a".repeat(64), pdfFalso, hashPdf, pdfFalso.length],
      ),
      { code: "23514", message: "ACTA_JORNADA_REQUIERE_ESCRIBANO" },
    );

    // hash_planilla_origen debe coincidir con planilla_recibida.hash_contenido.
    await assert.rejects(
      pool.query(
        `INSERT INTO acta_planilla_jornada
           (edicion_id, noche_id, planilla_id, numero, generada_por, operation_id,
            hash_planilla_origen, contenido, hash_sha256, tamanio_bytes, content_type)
         VALUES ($1, $2, $3, 1, $4, $5, $6, $7, $8, $9, 'application/pdf')`,
        [ctx.edicionId, ctx.nocheId, ctx.planilla1, escribano, randomUUID(), "f".repeat(64), pdfFalso, hashPdf, pdfFalso.length],
      ),
      { code: "23514", message: "ACTA_JORNADA_HASH_ORIGEN_INVALIDO" },
    );

    // Noche DRAFT rechazada en trigger.
    await assert.rejects(
      pool.query(
        `INSERT INTO acta_planilla_jornada
           (edicion_id, noche_id, planilla_id, numero, generada_por, operation_id,
            hash_planilla_origen, contenido, hash_sha256, tamanio_bytes, content_type)
         VALUES ($1, $2, $3, 1, $4, $5, $6, $7, $8, $9, 'application/pdf')`,
        [ctx.edicionId, ctx.nocheDraftId, ctx.planilla1, escribano, randomUUID(), "a".repeat(64), pdfFalso, hashPdf, pdfFalso.length],
      ),
      { code: "23514", message: "ACTA_JORNADA_NOCHE_INVALIDA" },
    );

    await assert.rejects(pool.query(
      `INSERT INTO acta_planilla_jornada
        (edicion_id, noche_id, planilla_id, numero, generada_por, operation_id,
         hash_planilla_origen, contenido, hash_sha256, tamanio_bytes, content_type)
       VALUES ($1,$2,$3,1,$4,$5,$6,$7,$8,$9,'application/pdf')`,
      [ctx.edicionId, ctx.nocheId, ctx.planilla1, escribano, randomUUID(), "a".repeat(64), pdfFalso, hashPdf, pdfFalso.length],
    ), { code: "23514", message: "ACTA_JORNADA_NOCHE_INVALIDA" });
    await pool.query("UPDATE noche SET estado = 'CLOSED', cerrada_por = $2 WHERE id = $1", [ctx.nocheId, escribano]);
    // Inserción válida por ESCRIBANO y auditoría automática.
    const { rows: [acta] } = await pool.query(
      `INSERT INTO acta_planilla_jornada
         (edicion_id, noche_id, planilla_id, numero, generada_por, operation_id,
          hash_planilla_origen, contenido, hash_sha256, tamanio_bytes, content_type)
       VALUES ($1, $2, $3, 1, $4, $5, $6, $7, $8, $9, 'application/pdf')
       RETURNING id`,
      [ctx.edicionId, ctx.nocheId, ctx.planilla1, escribano, randomUUID(), "a".repeat(64), pdfFalso, hashPdf, pdfFalso.length],
    );

    const { rows: [aud] } = await pool.query(
      "SELECT 1 FROM auditoria WHERE operacion = 'acta_planilla_jornada_generada' AND entidad_id = $1 AND edicion_id = $2",
      [acta.id, ctx.edicionId],
    );
    assert.ok(aud);

    // Inmutabilidad: UPDATE, DELETE, TRUNCATE bloqueados.
    await assert.rejects(
      pool.query("UPDATE acta_planilla_jornada SET numero = 99 WHERE id = $1", [acta.id]),
      { code: "23514", message: "ACTA_JORNADA_INMODIFICABLE" },
    );
    await assert.rejects(
      pool.query("DELETE FROM acta_planilla_jornada WHERE id = $1", [acta.id]),
      { code: "23514", message: "ACTA_JORNADA_INMODIFICABLE" },
    );
    await assert.rejects(
      pool.query("TRUNCATE acta_planilla_jornada"),
      { code: "23514", message: "ACTA_JORNADA_INMODIFICABLE" },
    );

    // Registrar una auditoría heredada de categoria_rubro con edicion_id = NULL para verificar purga completa.
    const { rows: [categoria] } = await pool.query(
      "SELECT id FROM categoria_rubro WHERE edicion_id = $1 LIMIT 1",
      [ctx.edicionId],
    );
    await pool.query(
      `INSERT INTO auditoria (actor_id, operacion, entidad_tipo, entidad_id, edicion_id)
       VALUES ($1, 'categoria_rubro_creada', 'categoria_rubro', $2, NULL)`,
      [admin, categoria.id],
    );

    // Las funciones de purga no deben quedar ejecutables por PUBLIC.
    const { rows: [privs] } = await pool.query(
      `SELECT
         has_function_privilege('public', format('%I.auditoria_atribuible_a_edicion(uuid, text, text)', current_schema()), 'EXECUTE') AS attr_public,
         has_function_privilege('public', format('%I.eliminar_edicion_completa(uuid, text)', current_schema()), 'EXECUTE') AS elim_public`,
    );
    assert.equal(privs.attr_public, false);
    assert.equal(privs.elim_public, false);

    // Purgar edición completa.
    await pool.query("SELECT eliminar_edicion_completa($1::uuid, $2::text)", [ctx.edicionId, admin]);

    assert.equal((await pool.query("SELECT 1 FROM acta_planilla_jornada WHERE edicion_id = $1", [ctx.edicionId])).rowCount, 0);
    assert.equal((await pool.query("SELECT 1 FROM edicion WHERE id = $1", [ctx.edicionId])).rowCount, 0);
    assert.equal((await pool.query("SELECT 1 FROM auditoria WHERE edicion_id = $1 OR entidad_id = $2", [ctx.edicionId, categoria.id])).rowCount, 0);
  });
});

test("0047 protege una URL y operationId previos hasta el cierre sin alterar el PDF", { skip }, async (t) => {
  const directorio = fileURLToPath(new URL("../../../migrations/", import.meta.url));
  const anterior = await mkdtemp(join(tmpdir(), "carnavales-custodia-"));
  t.after(() => rm(anterior, { recursive: true, force: true }));
  for (const nombre of await readdir(directorio)) {
    if (/^\d{4}-.+\.sql$/.test(nombre) && nombre < "0047-") {
      await copyFile(join(directorio, nombre), join(anterior, nombre));
    }
  }
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararActores(pool);
    const ctx = await prepararEscenario(pool);
    const operationId = randomUUID();
    const pdf = Buffer.from("%PDF-1.4\nanterior");
    const { rows: [acta] } = await pool.query(
      `INSERT INTO acta_planilla_jornada
        (edicion_id, noche_id, planilla_id, numero, generada_por, operation_id,
         hash_planilla_origen, contenido, hash_sha256, tamanio_bytes, content_type)
       VALUES ($1,$2,$3,1,$4,$5,$6,$7,$8,$9,'application/pdf') RETURNING id`,
      [ctx.edicionId, ctx.nocheId, ctx.planilla1, escribano, operationId, "a".repeat(64), pdf, sha256(pdf), pdf.length],
    );
    await migrate(pool);
    await conServidor(pool, async (base) => {
      const raiz = `/api/escribano/ediciones/${ctx.edicionId}/noches/${ctx.nocheId}`;
      const url = `${raiz}/actas/${acta.id}/descargar`;
      for (const ruta of [url, `${raiz}/actas/${acta.id}/verificar`, `${raiz}/actas`]) {
        const r = await pedir(base, ruta, { actor: escribano });
        assert.equal(r.status, 409);
        assert.equal((await r.json()).error, "noche_no_habilitada");
      }
      const reintentar = () => pedir(base, `${raiz}/planillas/${ctx.planilla1}/actas`, {
        actor: escribano, method: "POST", body: { confirmar: true, operationId },
      });
      assert.equal((await reintentar()).status, 409);
      await pool.query("UPDATE noche SET estado = 'CLOSED', cerrada_por = $2 WHERE id = $1", [ctx.nocheId, escribano]);
      for (const actor of [admin, jurado1]) assert.equal((await pedir(base, url, { actor })).status, 403);
      assert.equal((await reintentar()).status, 200);
      const descarga = await pedir(base, url, { actor: escribano });
      assert.equal(descarga.headers.get("cache-control"), "no-store");
      assert.deepEqual(Buffer.from(await descarga.arrayBuffer()), pdf);
      assert.equal((await pool.query("SELECT 1 FROM auditoria WHERE operacion='acta_jornada_descargada'")).rowCount, 1);
    });
  }, { migrationsDirectory: anterior });
});

test("API de actas por jornada: RBAC, emisión idempotente, conflicto 409, descarga, verificación y lote", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararActores(pool);
    const ctx = await prepararEscenario(pool, { anio: 2027, conPlanillas: true, nocheEstado: "OPEN" });

    await conServidor(pool, async (base) => {
      const rutaEmitir1 = `/api/escribano/ediciones/${ctx.edicionId}/noches/${ctx.nocheId}/planillas/${ctx.planilla1}/actas`;
      const rutaListar = `/api/escribano/ediciones/${ctx.edicionId}/noches/${ctx.nocheId}/actas`;
      const rutaLote = `/api/escribano/ediciones/${ctx.edicionId}/noches/${ctx.nocheId}/actas/lote`;
      const op1 = randomUUID();

      // RBAC: 401 sin sesión, 403 JURADO y ADMINISTRADOR.
      assert.equal((await pedir(base, rutaListar)).status, 401);
      assert.equal((await pedir(base, rutaListar, { actor: jurado1 })).status, 403);
      assert.equal((await pedir(base, rutaListar, { actor: admin })).status, 403);
      assert.equal(
        (await pedir(base, rutaEmitir1, { actor: admin, method: "POST", body: { operationId: op1, confirmar: true } })).status,
        403,
      );

      // Validaciones 400 / 404.
      assert.equal(
        (await pedir(base, rutaEmitir1, { actor: escribano, method: "POST", body: { operationId: op1 } })).status,
        400,
      );
      assert.equal(
        (await pedir(base, rutaEmitir1, { actor: escribano, method: "POST", body: { operationId: "no-uuid", confirmar: true } })).status,
        400,
      );
      assert.equal(
        (await pedir(base, `/api/escribano/ediciones/${ctx.edicionId}/noches/${ctx.nocheId}/planillas/invalido/actas`, {
          actor: escribano, method: "POST", body: { operationId: op1, confirmar: true },
        })).status,
        404,
      );

      for (const ruta of [rutaEmitir1, rutaLote]) {
        const antes = await pedir(base, ruta, { actor: escribano, method: "POST", body: { confirmar: true, operationId: op1 } });
        assert.equal(antes.status, 409);
        assert.equal((await antes.json()).error, "noche_no_habilitada");
      }
      assert.equal((await pool.query("SELECT 1 FROM acta_planilla_jornada")).rowCount, 0);
      await pool.query("UPDATE noche SET estado = 'CLOSED', cerrada_por = $2 WHERE id = $1", [ctx.nocheId, escribano]);
      // Desde el cierre de la jornada se habilita la excepción de custodia.
      const res1 = await pedir(base, rutaEmitir1, {
        actor: escribano,
        method: "POST",
        body: { operationId: op1, confirmar: true },
      });
      assert.equal(res1.status, 201);
      const acta1 = await res1.json();
      assert.equal(acta1.numero, 1);
      assert.equal(acta1.planillaId, ctx.planilla1);
      assert.equal(acta1.hashPlanillaOrigen, "a".repeat(64));
      assert.equal(acta1.contentType, "application/pdf");
      assert.ok(/^[0-9a-f]{64}$/.test(acta1.sha256));
      assert.equal("contenido" in acta1, false);
      assert.equal("items" in acta1, false);

      // Reenvío idempotente -> 200, mismo id y sin duplicar auditoría.
      const resRep = await pedir(base, rutaEmitir1, {
        actor: escribano,
        method: "POST",
        body: { operationId: op1, confirmar: true },
      });
      assert.equal(resRep.status, 200);
      const acta1Rep = await resRep.json();
      assert.equal(acta1Rep.id, acta1.id);
      assert.equal(acta1Rep.numero, 1);

      const { rows: [{ count: totalAud }] } = await pool.query(
        "SELECT count(*)::int FROM auditoria WHERE operacion = 'acta_planilla_jornada_generada' AND entidad_id = $1",
        [acta1.id],
      );
      assert.equal(totalAud, 1);

      // Mismo operationId usado por otro ESCRIBANO o sobre otra planilla -> 409 sin filtrar datos.
      const resConflictoActor = await pedir(base, rutaEmitir1, {
        actor: escribano2,
        method: "POST",
        body: { operationId: op1, confirmar: true },
      });
      assert.equal(resConflictoActor.status, 409);
      const bodyConflicto = await resConflictoActor.json();
      assert.equal(bodyConflicto.error, "operacion_conflictiva");
      assert.equal("id" in bodyConflicto, false);
      assert.equal("sha256" in bodyConflicto, false);

      const resConflictoPlanilla = await pedir(
        base,
        `/api/escribano/ediciones/${ctx.edicionId}/noches/${ctx.nocheId}/planillas/${ctx.planilla2}/actas`,
        { actor: escribano, method: "POST", body: { operationId: op1, confirmar: true } },
      );
      assert.equal(resConflictoPlanilla.status, 409);

      // Descarga y verificación SHA-256.
      const resDescarga = await pedir(
        base,
        `/api/escribano/ediciones/${ctx.edicionId}/noches/${ctx.nocheId}/actas/${acta1.id}/descargar`,
        { actor: escribano },
      );
      assert.equal(resDescarga.status, 200);
      assert.equal(resDescarga.headers.get("content-type"), "application/pdf");
      assert.equal(resDescarga.headers.get("x-acta-sha256"), acta1.sha256);
      assert.match(resDescarga.headers.get("content-disposition") ?? "", /acta-jornada-0001\.pdf/);
      const bytesDescargados = Buffer.from(await resDescarga.arrayBuffer());
      assert.equal(sha256(bytesDescargados), acta1.sha256);

      const resVerif = await pedir(
        base,
        `/api/escribano/ediciones/${ctx.edicionId}/noches/${ctx.nocheId}/actas/${acta1.id}/verificar`,
        { actor: escribano },
      );
      assert.equal(resVerif.status, 200);
      assert.deepEqual(await resVerif.json(), {
        coincide: true,
        hashAlmacenado: acta1.sha256,
        hashRecalculado: acta1.sha256,
      });

      const otra = await pedir(base, `${rutaListar}/${acta1.id}/descargar`, { actor: escribano });
      assert.equal(otra.status, 200);
      assert.equal((await pool.query("SELECT 1 FROM auditoria WHERE operacion='acta_jornada_descargada' AND actor_id=$1 AND entidad_id=$2", [escribano, acta1.id])).rowCount, 2);

      const resLote = await pedir(base, rutaLote, {
        actor: escribano,
        method: "POST",
        body: { confirmar: true },
      });
      assert.equal(resLote.status, 200);
      assert.equal(resLote.headers.get("content-type"), "application/pdf");
      assert.equal(resLote.headers.get("x-actas-cantidad"), "2");
      assert.equal(resLote.headers.get("x-actas-numeros"), "1,2");
      const bytesLote = Buffer.from(await resLote.arrayBuffer());
      const docLote = await PDFDocument.load(bytesLote);
      assert.equal(docLote.getPageCount(), 2);
      assert.equal((await pool.query("SELECT DISTINCT entidad_id FROM auditoria WHERE operacion='acta_jornada_descargada_lote' AND actor_id=$1", [escribano])).rowCount, 2);

      // Listado final debe mostrar ambas actas ordenadas por numero DESC.
      const resLista = await pedir(base, rutaListar, { actor: escribano });
      assert.equal(resLista.status, 200);
      const lista = await resLista.json();
      assert.equal(lista.items.length, 2);
      assert.deepEqual(lista.items.map((x) => x.numero), [2, 1]);

      // Corrupción simulada en el schema aislado: verificar responde coincide: false con la misma forma.
      await pool.query("ALTER TABLE acta_planilla_jornada DISABLE TRIGGER acta_planilla_jornada_validar_cambio_trg");
      const alterado = Buffer.from("%PDF-1.4\ncorrupto");
      await pool.query(
        "UPDATE acta_planilla_jornada SET contenido = $2, tamanio_bytes = $3 WHERE id = $1",
        [acta1.id, alterado, alterado.length],
      );
      await pool.query("ALTER TABLE acta_planilla_jornada ENABLE TRIGGER acta_planilla_jornada_validar_cambio_trg");

      const resCorrupta = await pedir(
        base,
        `/api/escribano/ediciones/${ctx.edicionId}/noches/${ctx.nocheId}/actas/${acta1.id}/verificar`,
        { actor: escribano },
      );
      assert.equal(resCorrupta.status, 200);
      assert.deepEqual(await resCorrupta.json(), {
        coincide: false,
        hashAlmacenado: acta1.sha256,
        hashRecalculado: sha256(alterado),
      });

      // Edición retirada: bloquea emisión (409 edicion_retirada), pero permite descargar/verificar noche CLOSED.
      await pool.query(
        "UPDATE edicion SET retirada_en = now(), retirada_por = $2 WHERE id = $1",
        [ctx.edicionId, admin],
      );
      const resEmitirRetirada = await pedir(base, rutaEmitir1, {
        actor: escribano,
        method: "POST",
        body: { operationId: randomUUID(), confirmar: true },
      });
      assert.equal(resEmitirRetirada.status, 409);
      assert.equal((await resEmitirRetirada.json()).error, "edicion_retirada");

      const resVerifRetirada = await pedir(
        base,
        `/api/escribano/ediciones/${ctx.edicionId}/noches/${ctx.nocheId}/actas/${acta1.id}/verificar`,
        { actor: escribano },
      );
      assert.equal(resVerifRetirada.status, 200);
    });
  });
});

test("relevo de suplente: emite acta válida con múltiples autores y firmas", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararActores(pool);
    const ctx = await prepararEscenario(pool, { anio: 2029, conPlanillas: false, nocheEstado: "OPEN" });

    // Agregamos una segunda fila en especialidad 1 y simulamos relevo jurado1 -> suplente1.
    const otraFila = randomUUID();
    const asigSuplente = randomUUID();
    const planillaRelevo = randomUUID();
    const { rows: [{ rubro_id: rubroId, sujeto_id: sujetoId }] } = await pool.query(
      "SELECT rubro_version_id AS rubro_id, sujeto_id FROM fila_planilla WHERE id = $1",
      [ctx.fila1],
    );
    const { rows: [{ especialidad_id: esp1 }] } = await pool.query(
      "SELECT especialidad_id FROM asignacion_jurado WHERE id = $1",
      [ctx.asig1],
    );
    const rubroExtra = randomUUID();
    await pool.query("ALTER TABLE rubro_version DISABLE TRIGGER ALL");
    await pool.query(
      `INSERT INTO rubro_version (id, edicion_id, version_id, codigo, nombre, tipo_sujeto, tipo_rubro, orden, evaluable)
       VALUES ($1, $2, $3, 'R3', 'Musicalidad', 'COMPARSA', 'NOMINATIVO', 3, true)`,
      [rubroExtra, ctx.edicionId, ctx.versionId],
    );
    await pool.query("ALTER TABLE rubro_version ENABLE TRIGGER ALL");
    await pool.query("ALTER TABLE rubro_especialidad DISABLE TRIGGER ALL");
    await pool.query(
      "INSERT INTO rubro_especialidad (edicion_id, rubro_version_id, especialidad_id) VALUES ($1, $2, $3)",
      [ctx.edicionId, rubroExtra, esp1],
    );
    await pool.query("ALTER TABLE rubro_especialidad ENABLE TRIGGER ALL");
    await pool.query("ALTER TABLE fila_planilla DISABLE TRIGGER ALL");
    await pool.query(
      `INSERT INTO fila_planilla (id, edicion_id, especialidad_id, rubro_version_id, sujeto_id, orden, origen)
       VALUES ($1, $2, $3, $4, $5, 2, 'GENERADA')`,
      [otraFila, ctx.edicionId, esp1, rubroExtra, sujetoId],
    );
    await pool.query("ALTER TABLE fila_planilla ENABLE TRIGGER ALL");
    await pool.query("ALTER TABLE configuracion_planilla_noche_fila DISABLE TRIGGER ALL");
    await pool.query(
      `INSERT INTO configuracion_planilla_noche_fila
         (edicion_id, version_id, noche_id, especialidad_id, fila_id, rubro_id, orden)
       VALUES ($1, $2, $3, $4, $5, $6, 2)`,
      [ctx.edicionId, ctx.versionId, ctx.nocheId, esp1, otraFila, rubroExtra],
    );
    await pool.query("ALTER TABLE configuracion_planilla_noche_fila ENABLE TRIGGER ALL");

    const { rows: [det] } = await pool.query(
      "SELECT id FROM instantanea_planilla_esperada_detalle WHERE asignacion_id = $1",
      [ctx.asig1],
    );
    await pool.query("ALTER TABLE suplentes_asignacion_jurado DISABLE TRIGGER ALL");
    await pool.query("ALTER TABLE asignacion_jurado DISABLE TRIGGER ALL");
    await pool.query("ALTER TABLE relevo_asignacion_jurado DISABLE TRIGGER ALL");
    await pool.query(
      "UPDATE asignacion_jurado SET estado = 'REVOCADA', revocada_en = now(), revocada_por = $2 WHERE id = $1",
      [ctx.asig1, admin],
    );
    await pool.query(
      `INSERT INTO asignacion_jurado (id, edicion_id, jurado_id, noche_id, especialidad_id, creada_por, estado)
       VALUES ($1, $2, $3, $4, $5, $6, 'ACTIVA')`,
      [asigSuplente, ctx.edicionId, suplente1, ctx.nocheId, esp1, admin],
    );
    await pool.query(
      "INSERT INTO relevo_asignacion_jurado (anterior_id, sucesora_id) VALUES ($1, $2)",
      [ctx.asig1, asigSuplente],
    );
    await pool.query(
      `INSERT INTO suplentes_asignacion_jurado
         (asignacion_id, primer_suplente_id, segundo_suplente_id, asignacion_activa_id, detalle_esperado_id)
       VALUES ($1, $2, $3, $4, $5)`,
      [ctx.asig1, suplente1, jurado2, asigSuplente, det.id],
    );
    await pool.query("ALTER TABLE borrador_traspaso_jurado DISABLE TRIGGER ALL");
    await pool.query(
      `INSERT INTO borrador_traspaso_jurado (asignacion_id, operation_id, confirmado_en, version_id, autor_id, puntajes)
       VALUES ($1, $2, now(), $3, $4, $5::jsonb)`,
      [ctx.asig1, randomUUID(), ctx.versionId, jurado1, JSON.stringify([{ filaId: ctx.fila1, valor: 5, noPresentado: false }])],
    );
    await pool.query("ALTER TABLE borrador_traspaso_jurado ENABLE TRIGGER ALL");
    await pool.query("ALTER TABLE relevo_asignacion_jurado ENABLE TRIGGER ALL");
    await pool.query("ALTER TABLE asignacion_jurado ENABLE TRIGGER ALL");
    await pool.query("ALTER TABLE suplentes_asignacion_jurado ENABLE TRIGGER ALL");

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO puntaje_recibido (planilla_id, fila_id, valor, no_presentado, autor_id)
         VALUES ($1, $2, 5, false, $4), ($1, $3, 4, false, $5)`,
        [planillaRelevo, ctx.fila1, otraFila, jurado1, suplente1],
      );
      await client.query(
        `INSERT INTO planilla_recibida (id, operation_id, asignacion_id, version_id, hash_contenido)
         VALUES ($1, $2, $3, $4, $5)`,
        [planillaRelevo, randomUUID(), asigSuplente, ctx.versionId, "c".repeat(64)],
      );
      await client.query(
        "INSERT INTO puntaje_recibido (planilla_id, fila_id, valor, no_presentado, autor_id) VALUES ($1, $2, 0, true, $3)",
        [ctx.planilla2, ctx.fila2, jurado2],
      );
      await client.query(
        `INSERT INTO planilla_recibida (id, operation_id, asignacion_id, version_id, hash_contenido)
         VALUES ($1, $2, $3, $4, $5)`,
        [ctx.planilla2, randomUUID(), ctx.asig2, ctx.versionId, "b".repeat(64)],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }

    await pool.query("UPDATE noche SET estado = 'CLOSED', cerrada_por = $2 WHERE id = $1", [ctx.nocheId, escribano]);

    await conServidor(pool, async (base) => {
      const res = await pedir(
        base,
        `/api/escribano/ediciones/${ctx.edicionId}/noches/${ctx.nocheId}/planillas/${planillaRelevo}/actas`,
        { actor: escribano, method: "POST", body: { operationId: randomUUID(), confirmar: true } },
      );
      assert.equal(res.status, 201);
      const acta = await res.json();
      assert.equal(acta.numero, 1);

      const descarga = await pedir(
        base,
        `/api/escribano/ediciones/${ctx.edicionId}/noches/${ctx.nocheId}/actas/${acta.id}/descargar`,
        { actor: escribano },
      );
      assert.equal(descarga.status, 200);
      const doc = await PDFDocument.load(Buffer.from(await descarga.arrayBuffer()));
      assert.equal(doc.getPageCount(), 1);
    });
  });
});

test("lote devuelve 409 sin_planillas_recibidas si la jornada no tiene planillas recibidas", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararActores(pool);
    const ctx = await prepararEscenario(pool, { anio: 2026, conPlanillas: false, nocheEstado: "OPEN" });

    await conServidor(pool, async (base) => {
      const res = await pedir(base, `/api/escribano/ediciones/${ctx.edicionId}/noches/${ctx.nocheId}/actas/lote`, {
        actor: escribano,
        method: "POST",
        body: { confirmar: true },
      });
      assert.equal(res.status, 409);
      const cuerpo = await res.json();
      assert.equal(cuerpo.error, "sin_planillas_recibidas");
    });
  });
});

test("cargarItemsPlanilla resuelve COMPARSA, PERSONA y GRUPO con integrantes correctamente", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararActores(pool);
    const ctx = await prepararEscenario(pool, { anio: 2030, conPlanillas: false, nocheEstado: "OPEN" });

    const { rows: [{ comparsa_id: comparsaId }] } = await pool.query(
      "SELECT id AS comparsa_id FROM comparsa WHERE edicion_id = $1 LIMIT 1",
      [ctx.edicionId],
    );
    const { rows: [{ especialidad_id: esp1 }] } = await pool.query(
      "SELECT especialidad_id FROM asignacion_jurado WHERE id = $1",
      [ctx.asig1],
    );

    const partAna = randomUUID();
    const partLuz = randomUUID();
    const partSol = randomUUID();
    const sujetoPersona = randomUUID();
    const sujetoGrupo = randomUUID();
    const rubroPersona = randomUUID();
    const rubroGrupo = randomUUID();
    const filaPersona = randomUUID();
    const filaGrupo = randomUUID();
    const planillaMixta = randomUUID();

    await pool.query("ALTER TABLE participante DISABLE TRIGGER ALL");
    await pool.query(
      `INSERT INTO participante (id, edicion_id, nombre_completo)
       VALUES ($1, $4, 'Ana Gómez'), ($2, $4, 'Luz Silva'), ($3, $4, 'Sol Pérez')`,
      [partAna, partLuz, partSol, ctx.edicionId],
    );
    await pool.query("ALTER TABLE participante ENABLE TRIGGER ALL");

    await pool.query("ALTER TABLE sujeto_evaluable DISABLE TRIGGER ALL");
    await pool.query(
      `INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, participante_id, nombre)
       VALUES ($1, $3, $4, 'PERSONA', $5, NULL), ($2, $3, $4, 'GRUPO', NULL, 'Escuadra Sur')`,
      [sujetoPersona, sujetoGrupo, ctx.edicionId, comparsaId, partAna],
    );
    await pool.query("ALTER TABLE sujeto_evaluable ENABLE TRIGGER ALL");

    await pool.query("ALTER TABLE integrante_grupo DISABLE TRIGGER ALL");
    await pool.query(
      `INSERT INTO integrante_grupo (edicion_id, sujeto_id, participante_id)
       VALUES ($1, $2, $3), ($1, $2, $4)`,
      [ctx.edicionId, sujetoGrupo, partSol, partLuz],
    );
    await pool.query("ALTER TABLE integrante_grupo ENABLE TRIGGER ALL");

    await pool.query("ALTER TABLE rubro_version DISABLE TRIGGER ALL");
    await pool.query(
      `INSERT INTO rubro_version (id, edicion_id, version_id, codigo, nombre, tipo_sujeto, tipo_rubro, orden, evaluable)
       VALUES
         ($1, $3, $4, 'RP', 'Mejor Reina', 'PERSONA', 'NOMINATIVO', 4, true),
         ($2, $3, $4, 'RG', 'Mejor Escuadra', 'GRUPO', 'NOMINATIVO', 5, true)`,
      [rubroPersona, rubroGrupo, ctx.edicionId, ctx.versionId],
    );
    await pool.query("ALTER TABLE rubro_version ENABLE TRIGGER ALL");

    await pool.query("ALTER TABLE rubro_especialidad DISABLE TRIGGER ALL");
    await pool.query(
      `INSERT INTO rubro_especialidad (edicion_id, rubro_version_id, especialidad_id)
       VALUES ($1, $2, $4), ($1, $3, $4)`,
      [ctx.edicionId, rubroPersona, rubroGrupo, esp1],
    );
    await pool.query("ALTER TABLE rubro_especialidad ENABLE TRIGGER ALL");

    await pool.query("ALTER TABLE fila_planilla DISABLE TRIGGER ALL");
    await pool.query(
      `INSERT INTO fila_planilla (id, edicion_id, especialidad_id, rubro_version_id, sujeto_id, orden, origen)
       VALUES ($1, $3, $4, $5, $7, 2, 'GENERADA'), ($2, $3, $4, $6, $8, 3, 'GENERADA')`,
      [filaPersona, filaGrupo, ctx.edicionId, esp1, rubroPersona, rubroGrupo, sujetoPersona, sujetoGrupo],
    );
    await pool.query("ALTER TABLE fila_planilla ENABLE TRIGGER ALL");

    await pool.query("ALTER TABLE configuracion_planilla_noche_fila DISABLE TRIGGER ALL");
    await pool.query(
      `INSERT INTO configuracion_planilla_noche_fila
         (edicion_id, version_id, noche_id, especialidad_id, fila_id, rubro_id, orden)
       VALUES ($1, $2, $3, $4, $5, $7, 2), ($1, $2, $3, $4, $6, $8, 3)`,
      [ctx.edicionId, ctx.versionId, ctx.nocheId, esp1, filaPersona, filaGrupo, rubroPersona, rubroGrupo],
    );
    await pool.query("ALTER TABLE configuracion_planilla_noche_fila ENABLE TRIGGER ALL");

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO puntaje_recibido (planilla_id, fila_id, valor, no_presentado, autor_id)
         VALUES ($1, $2, 5, false, $5), ($1, $3, 4, false, $5), ($1, $4, 3, false, $5)`,
        [planillaMixta, ctx.fila1, filaPersona, filaGrupo, jurado1],
      );
      await client.query(
        `INSERT INTO planilla_recibida (id, operation_id, asignacion_id, version_id, hash_contenido)
         VALUES ($1, $2, $3, $4, $5)`,
        [planillaMixta, randomUUID(), ctx.asig1, ctx.versionId, "d".repeat(64)],
      );
      await client.query("COMMIT");

      const items = await cargarItemsPlanilla(client, {
        edicionId: ctx.edicionId,
        nocheId: ctx.nocheId,
        planilla: {
          id: planillaMixta,
          version_id: ctx.versionId,
          especialidad_id: esp1,
          jurado_nombre: "Jurado Titular",
        },
      });

      assert.deepEqual(
        items.map((i) => ({ itemEvaluado: i.itemEvaluado, participanteGrupo: i.participanteGrupo })),
        [
          { itemEvaluado: "Despliegue Coreográfico", participanteGrupo: "Comparsa completa" },
          { itemEvaluado: "Mejor Reina", participanteGrupo: "Ana Gómez" },
          { itemEvaluado: "Mejor Escuadra", participanteGrupo: "Escuadra Sur (Luz Silva, Sol Pérez)" },
        ],
      );
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  });
});

test("concurrencia: mismo operationId entre ediciones responde 409 y lotes concurrentes no duplican actas", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararActores(pool);
    const ctx1 = await prepararEscenario(pool, { anio: 2031, conPlanillas: true, nocheEstado: "CLOSED" });
    const ctx2 = await prepararEscenario(pool, { anio: 2032, conPlanillas: true, nocheEstado: "CLOSED" });

    await conServidor(pool, async (base) => {
      const opCompartido = randomUUID();
      const [resA, resB] = await Promise.all([
        pedir(base, `/api/escribano/ediciones/${ctx1.edicionId}/noches/${ctx1.nocheId}/planillas/${ctx1.planilla1}/actas`, {
          actor: escribano,
          method: "POST",
          body: { operationId: opCompartido, confirmar: true },
        }),
        pedir(base, `/api/escribano/ediciones/${ctx2.edicionId}/noches/${ctx2.nocheId}/planillas/${ctx2.planilla1}/actas`, {
          actor: escribano,
          method: "POST",
          body: { operationId: opCompartido, confirmar: true },
        }),
      ]);

      const estados = [resA.status, resB.status].sort((a, b) => a - b);
      assert.deepEqual(estados, [201, 409]);
      const fallo = resA.status === 409 ? resA : resB;
      assert.equal((await fallo.json()).error, "operacion_conflictiva");

      const rutaLote = `/api/escribano/ediciones/${ctx1.edicionId}/noches/${ctx1.nocheId}/actas/lote`;
      const [loteA, loteB] = await Promise.all([
        pedir(base, rutaLote, { actor: escribano, method: "POST", body: { confirmar: true } }),
        pedir(base, rutaLote, { actor: escribano, method: "POST", body: { confirmar: true } }),
      ]);
      assert.equal(loteA.status, 200);
      assert.equal(loteB.status, 200);
      assert.equal(loteA.headers.get("x-actas-cantidad"), "2");
      assert.equal(loteB.headers.get("x-actas-cantidad"), "2");

      const { rows: [{ total }] } = await pool.query(
        "SELECT count(*)::int AS total FROM acta_planilla_jornada WHERE edicion_id = $1 AND noche_id = $2",
        [ctx1.edicionId, ctx1.nocheId],
      );
      assert.equal(total, 2);
    });
  });
});
