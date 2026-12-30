import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { PDFDocument, decodePDFRawStream } from "pdf-lib";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { crearRutasComisario } from "../../../src/modules/comisario/comisario.routes.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

const url = process.env.TEST_DATABASE_URL?.trim();

async function textoPdf(bytes) {
  const pdf = await PDFDocument.load(bytes);
  return pdf.getPages().map(page => {
    const streams = page.node.Contents().asArray();
    return streams.flatMap(ref => {
      const stream = decodePDFRawStream(pdf.context.lookup(ref)).decode();
      return [...Buffer.from(stream).toString("ascii").matchAll(/<([\da-f]+)> Tj/gi)]
        .map(([, hex]) => Buffer.from(hex, "hex").toString("latin1"));
    }).join(" ");
  }).join("\n");
}

function clavesProhibidas(valor, ruta = "") {
  if (Array.isArray(valor)) return valor.flatMap((item, indice) => clavesProhibidas(item, `${ruta}[${indice}]`));
  if (!valor || typeof valor !== "object") return [];
  return Object.entries(valor).flatMap(([clave, hijo]) => [
    ...(/(nota|puntaje|valoracion)/i.test(clave) ? [`${ruta}.${clave}`] : []),
    ...clavesProhibidas(hijo, `${ruta}.${clave}`),
  ]);
}

async function conNoche(run) {
  return withIsolatedSchema(url, async (pool) => {
    const [edicion, noche, otraNoche, comparsa, pasada] = Array.from({ length: 5 }, () => randomUUID());
    await pool.query(`INSERT INTO usuario (id,nombre,correo,correo_verificado) VALUES
      ('admin','Admin','admin@example.test',true), ('c','Ana','ana@example.test',true),
      ('otro','Otro','otro@example.test',true);
      INSERT INTO usuario_rol (usuario_id,rol_id,asignado_por)
      SELECT u.id,r.id,'admin' FROM usuario u JOIN rol r
      ON r.codigo = CASE WHEN u.id='admin' THEN 'ADMINISTRADOR' ELSE 'COMISARIO' END`);
    await pool.query("INSERT INTO edicion (id,nombre,anio,estado,creada_por) VALUES ($1,'Goya',2027,'CONFIGURING','admin')", [edicion]);
    await pool.query(`INSERT INTO noche (id,edicion_id,orden,nombre,tipo) VALUES
      ($1,$4,1,'Primera','COMPETENCIA'),($2,$4,2,'Segunda','COMPETENCIA'),($3,$4,3,'Tercera','COMPETENCIA')`,
    [noche, otraNoche, randomUUID(), edicion]);
    await pool.query("INSERT INTO comparsa (id,edicion_id,nombre,categoria) VALUES ($1,$2,'Aramí','PRIMERA')", [comparsa, edicion]);
    await pool.query(`INSERT INTO orden_presentacion (id,edicion_id,noche_id,comparsa_id,orden_presentacion,programado_en)
      VALUES ($1,$2,$3,$4,1,'2027-01-31T02:30:00Z')`, [pasada, edicion, noche, comparsa]);
    await pool.query(`INSERT INTO designacion_comisario (edicion_id,noche_id,usuario_id,ayudantes)
      VALUES ($1,$2,'c',ARRAY['Eva','Luz','Leo'])`, [edicion, noche]);
    const marcas = [
      ["PRESENCIA", "2027-01-31T02:40:00.000Z"],
      ["INGRESO", "2027-01-31T02:45:00.000Z"],
      ["INICIO_BATERIA", "2027-01-31T02:50:00.000Z"],
      ["INTERRUPCION", "2027-01-31T02:55:00.000Z"],
      ["REANUDACION", "2027-01-31T02:57:00.000Z"],
      ["FIN_BATERIA", "2027-01-31T03:00:00.000Z"],
    ];
    for (const [indice, [tipo, observadaEn]] of marcas.entries()) {
      await pool.query(
        `INSERT INTO marca_desfile
           (operacion_id, edicion_id, pasada_id, comparsa_id, actor_id, version, tipo, observada_en, programado_en)
         VALUES ($1,$2,$3,$4,'c',$5,$6,$7,$8)`,
        [randomUUID(), edicion, pasada, comparsa, indice + 1, tipo, observadaEn, "2027-01-31T02:30:00.000Z"],
      );
    }
    const compuesto = (total, bailarines, menores, ritmistas, mayores11) =>
      ({ total, bailarines, menores, ritmistas, mayores11 });
    await pool.query(
      `INSERT INTO control_desfile (operacion_id,edicion_id,noche_id,pasada_id,actor_id,version,tipo,observada_en,datos)
       VALUES ($1,$2,$3,$4,'c',1,'CONTEO','2027-01-31T03:05:00.000Z',$5)`,
      [randomUUID(), edicion, noche, pasada, JSON.stringify({
        declarado: compuesto(130, 95, 20, 35, 30),
        observado: compuesto(119, 89, 31, 30, 24),
        listaConsultada: true,
        observaciones: "Faltó una fila",
      })],
    );
    await pool.query(
      `INSERT INTO control_desfile (operacion_id,edicion_id,noche_id,pasada_id,actor_id,version,tipo,observada_en,datos)
       VALUES ($1,$2,$3,$4,'c',2,'INCIDENTE','2027-01-31T03:00:00.000Z',$5)`,
      [randomUUID(), edicion, noche, pasada, JSON.stringify({
        descripcion: "Corte de sonido", evidencia: "video-12", descargo: "Falla del servicio",
      })],
    );
    await pool.query(
      `INSERT INTO control_desfile (operacion_id,edicion_id,noche_id,pasada_id,actor_id,version,tipo,observada_en,datos)
       VALUES ($1,$2,$3,NULL,'c',1,'INCIDENTE','2027-01-31T03:20:00.000Z',$4)`,
      [randomUUID(), edicion, noche, JSON.stringify({ descripcion: "Demora general" })],
    );

    let actor;
    const app = express();
    app.use(crearRutasComisario({ pool, obtenerSesion: () => actor && { user: { id: actor } } }));
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}`;
    const pedir = (ruta = "", opciones) => fetch(`${base}/noches${ruta}`, opciones);
    const json = (ruta, cuerpo) => pedir(ruta, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo),
    });
    try {
      await run({ pool, pedir, json, edicion, noche, otraNoche, comparsa, pasada, sesion: id => { actor = id; } });
    } finally {
      server.close();
    }
  });
}

test("Planilla: emisión, hash, descarga, reconstrucción y rectificación versionada", { skip: !url }, async () => {
  await conNoche(async ({ pool, pedir, json, noche, pasada, sesion }) => {
    sesion("otro");
    assert.equal((await pedir(`/${noche}/pasadas/${pasada}/documentos`)).status, 404);
    sesion("admin");
    assert.equal((await pedir(`/${noche}/pasadas/${pasada}/documentos`)).status, 403);

    sesion("c");
    const consulta = await pedir(`/${noche}/pasadas/${pasada}/documentos`);
    assert.equal(consulta.status, 200);
    const contexto = await consulta.json();
    assert.equal(contexto.muestra, true);
    assert.deepEqual(contexto.items, []);
    assert.ok(contexto.pendientes.some((p) => p.includes("salida")));
    assert.ok(contexto.pendientes.some((p) => p.includes("resolución de la COC")));

    const operationId = randomUUID();
    assert.equal((await json(`/${noche}/pasadas/${pasada}/documentos`, { operationId, confirmar: false })).status, 400);
    const alta = await json(`/${noche}/pasadas/${pasada}/documentos`, { operationId, confirmar: true });
    assert.equal(alta.status, 201);
    const planilla = await alta.json();
    assert.equal(planilla.tipo, "PLANILLA_PASADA");
    assert.equal(planilla.version, 1);
    assert.equal(planilla.muestra, true);
    assert.match(planilla.sha256, /^[0-9a-f]{64}$/);
    assert.match(planilla.hashContenido, /^[0-9a-f]{64}$/);
    assert.equal(planilla.firmasPendientes.length, 2);
    assert.equal(planilla.contenido.pasada.comparsa, "Aramí");
    assert.equal(planilla.contenido.desarrollo.ingreso, "2027-01-31T02:45:00.000Z");
    assert.equal(planilla.contenido.desarrollo.salida, null);
    assert.equal(planilla.contenido.conteos[0].observado.total, 119);
    assert.deepEqual(planilla.contenido.conteos[0].diferencias, {
      total: -11, bailarines: -6, menores: 11, ritmistas: -5, mayores11: -6,
    });
    assert.deepEqual(planilla.contenido.incidentes[0].campos, {
      evidencia: "video-12", descargo: "Falla del servicio",
    });
    assert.deepEqual(clavesProhibidas(planilla.contenido), []);

    const repetida = await json(`/${noche}/pasadas/${pasada}/documentos`, { operationId, confirmar: true });
    assert.equal(repetida.status, 200);
    assert.equal((await repetida.json()).id, planilla.id);
    assert.equal((await json(`/${noche}/pasadas/${pasada}/documentos`,
      { operationId, confirmar: true, motivoRectificacion: "Otro motivo" })).status, 409);

    const descarga = await pedir(`/${noche}/documentos/${planilla.id}/descargar`);
    assert.equal(descarga.status, 200);
    assert.equal(descarga.headers.get("content-type"), "application/pdf");
    assert.equal(descarga.headers.get("x-documento-sha256"), planilla.sha256);
    assert.equal(descarga.headers.get("x-documento-muestra"), "true");
    const pdf = Buffer.from(await descarga.arrayBuffer());
    assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
    assert.equal(createHash("sha256").update(pdf).digest("hex"), planilla.sha256);
    const texto = await textoPdf(pdf);
    assert.match(texto, /MUESTRA PARA VALIDACIÓN/);
    assert.match(texto, /Corte de sonido/);
    assert.doesNotMatch(texto, /\b(notas?|puntajes?|jurados?|votos?)\b/i);
    assert.equal(planilla.contenido.pasada.programadoEn, "2027-01-31T02:30:00.000Z");

    const verificacion = await pedir(`/${noche}/documentos/${planilla.id}/verificar`);
    assert.equal(verificacion.status, 200);
    const verificado = await verificacion.json();
    assert.equal(verificado.coincide, true);
    assert.equal(verificado.hashAlmacenado, planilla.sha256);
    assert.equal(verificado.hashRecalculado, planilla.sha256);

    const detalle = await (await pedir(`/${noche}/documentos/${planilla.id}`)).json();
    assert.equal(detalle.contenido.pasada.id, pasada);
    assert.equal(detalle.contenido.desarrollo.bateriaSegundos, 600);

    assert.equal((await json(`/${noche}/pasadas/${pasada}/documentos`,
      { operationId: randomUUID(), confirmar: true })).status, 400);
    const ampliacion = await json(`/${noche}/pasadas/${pasada}/controles`, {
      operationId: randomUUID(), version: 2, observadaEn: "2027-01-31T03:15:00.000Z",
      tipo: "AMPLIACION", datos: { incidenteId: planilla.contenido.incidentes[0].operacionId.toUpperCase(),
        descargo: "Segundo descargo", resolucion: "Justificado" },
    });
    assert.equal(ampliacion.status, 201);
    const rectificada = await json(`/${noche}/pasadas/${pasada}/documentos`, {
      operationId: randomUUID(), confirmar: true, reemplazaId: planilla.id, motivoRectificacion: "Se agregó una ampliación",
    });
    assert.equal(rectificada.status, 201);
    const version2 = await rectificada.json();
    assert.equal(version2.version, 2);
    assert.equal(version2.reemplazaId, planilla.id);
    assert.equal(version2.motivoRectificacion, "Se agregó una ampliación");
    assert.equal(version2.contenido.incidentes[0].campos.descargo, "Falla del servicio");
    assert.equal(version2.contenido.incidentes[0].ampliaciones[0].campos.descargo, "Segundo descargo");
    assert.ok(!version2.contenido.pendientes.some(p => p.includes("resolución")));
    assert.equal(version2.contenido.rectificacion.reemplaza.version, 1);
    assert.equal((await json(`/${noche}/pasadas/${pasada}/documentos`, {
      operationId: randomUUID(), confirmar: true, reemplazaId: planilla.id, motivoRectificacion: "Versión desactualizada",
    })).status, 409);

    const primera = await pedir(`/${noche}/documentos/${planilla.id}/verificar`);
    assert.equal(primera.status, 200);
    assert.deepEqual(Buffer.from(await (await pedir(`/${noche}/documentos/${planilla.id}/descargar`)).arrayBuffer()), pdf);
    const listado = await (await pedir(`/${noche}/pasadas/${pasada}/documentos`)).json();
    assert.deepEqual(listado.items.map((d) => d.version), [2, 1]);

    const auditoria = await pool.query(`SELECT operacion FROM auditoria
      WHERE entidad_tipo='documento_comisario' ORDER BY operacion`);
    assert.deepEqual(auditoria.rows.map((fila) => fila.operacion),
      ["documento_comisario_descargado", "documento_comisario_descargado", "documento_comisario_emitido", "documento_comisario_emitido"]);

    await assert.rejects(pool.query("UPDATE documento_comisario SET version=version WHERE id=$1", [planilla.id]),
      /INMODIFICABLE/);
    await assert.rejects(pool.query("DELETE FROM documento_comisario WHERE id=$1", [planilla.id]),
      /INMODIFICABLE/);
  });
});

test("Informe nocturno: historial independiente, generales y firmas pendientes", { skip: !url }, async () => {
  await conNoche(async ({ pedir, json, noche, pasada, sesion }) => {
    sesion("c");
    const ruta = `/${noche}/pasadas/${pasada}/documentos`;
    const datos = { operationId: randomUUID(), confirmar: true };
    const respuestas = await Promise.all([json(ruta, datos), json(ruta, datos)]);
    assert.deepEqual(respuestas.map(r => r.status).sort(), [200, 201]);
    const consulta = await (await pedir(`/${noche}/documentos`)).json();
    assert.equal(consulta.items.length, 0);
    assert.ok(consulta.pendientes.some((p) => p.includes("Aramí")));
    assert.ok(consulta.pendientes.some((p) => p.includes("Incidente general")));

    const alta = await json(`/${noche}/documentos`, { operationId: randomUUID(), confirmar: true });
    assert.equal(alta.status, 201);
    const informe = await alta.json();
    assert.equal(informe.tipo, "INFORME_NOCHE");
    assert.equal(informe.contenido.totales.pasadas, 1);
    assert.equal(informe.contenido.totales.conConteo, 1);
    assert.equal(informe.contenido.totales.incidentes, 2);
    assert.equal(informe.contenido.incidentesGenerales[0].descripcion, "Demora general");
    assert.equal(informe.contenido.pasadas[0].conteos[0].observado.total, 119);
    const pdf = await pedir(`/${noche}/documentos/${informe.id}/descargar`);
    const texto = await textoPdf(await pdf.arrayBuffer());
    assert.match(texto, /video-12/);
    assert.match(texto, /Faltó una fila/);
    assert.doesNotMatch(texto, /\b(notas?|puntajes?|jurados?|votos?)\b/i);

    const firmaOperacion = randomUUID();
    const firma = await json(`/${noche}/documentos/${informe.id}/firmas`, {
      operationId: firmaOperacion, firmante: "COMISARIO", referencia: "Ejemplar 1 folio 3", confirmar: true,
    });
    assert.equal(firma.status, 201);
    const registrada = await firma.json();
    assert.equal(registrada.firmante, "COMISARIO");
    assert.equal(registrada.referencia, "Ejemplar 1 folio 3");

    const repetida = await json(`/${noche}/documentos/${informe.id}/firmas`, {
      operationId: firmaOperacion, firmante: "COMISARIO",
      referencia: "Ejemplar 1 folio 3", confirmar: true,
    });
    assert.equal(repetida.status, 200);

    assert.equal((await json(`/${noche}/documentos/${informe.id}/firmas`, {
      operationId: randomUUID(), firmante: "COMISARIO", referencia: "Otro ejemplar", confirmar: true,
    })).status, 409);
    assert.equal((await json(`/${noche}/documentos/${informe.id}/firmas`, {
      operationId: randomUUID(), firmante: "REPRESENTANTE_LEGAL", referencia: "Ejemplar legal", confirmar: true,
    })).status, 201);

    const detalle = await (await pedir(`/${noche}/documentos/${informe.id}`)).json();
    assert.deepEqual(detalle.firmasPendientes, []);
    assert.deepEqual(detalle.firmas.map((f) => f.firmante).sort(), ["COMISARIO", "REPRESENTANTE_LEGAL"]);
  });
});

test("Informe sin novedades: una jornada sin incidentes admite emisión", { skip: !url }, async () => {
  await conNoche(async ({ pool, json, edicion, otraNoche, sesion }) => {
    const ruta = `/${otraNoche}/documentos`;
    const datos = { operationId: randomUUID(), confirmar: true };
    assert.equal((await json(ruta, datos)).status, 401);
    sesion("c");
    assert.equal((await json(ruta, datos)).status, 404);
    await pool.query(`INSERT INTO designacion_comisario (edicion_id,noche_id,usuario_id,ayudantes)
      VALUES ($1,$2,'c',ARRAY['Eva','Luz','Leo'])`, [edicion, otraNoche]);
    const res = await json(ruta, datos);
    assert.equal(res.status, 201);
    assert.equal((await res.json()).contenido.totales.incidentes, 0);
  });
});

test("0058 bloquea emisión y firma de documentos del Comisario en edición CLOSED o RETIRADA", { skip: !url }, async () => {
  await conNoche(async ({ pool, json, edicion, otraNoche, sesion }) => {
    sesion("c");
    await pool.query(`INSERT INTO designacion_comisario (edicion_id,noche_id,usuario_id,ayudantes)
      VALUES ($1,$2,'c',ARRAY['Eva','Luz','Leo'])`, [edicion, otraNoche]);
    const opInicial = randomUUID();
    const emitido = await json(`/${otraNoche}/documentos`, { operationId: opInicial, confirmar: true });
    assert.equal(emitido.status, 201);
    const doc = await emitido.json();

    // Preparar cierre total válido de la edición: una noche CLOSED con planilla recibida y las otras dos SUSPENDED.
    await pool.query(
      `INSERT INTO usuario (id, nombre, correo, correo_verificado) VALUES
         ('e', 'Escribano', 'e@example.test', true),
         ('j', 'Jurado', 'j@example.test', true);
       INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por)
       SELECT u.id, r.id, 'admin' FROM usuario u JOIN rol r
         ON r.codigo = CASE WHEN u.id = 'e' THEN 'ESCRIBANO' ELSE 'JURADO' END`,
    );
    const [versionId, espId, rubroId, sujId, filaId, asigId, instId, planillaId] = Array.from({ length: 8 }, () => randomUUID());
    const { rows: comparsas } = await pool.query("SELECT id FROM comparsa WHERE edicion_id = $1 LIMIT 1", [edicion]);
    const compId = comparsas[0].id;
    await pool.query("INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por) VALUES ($1, $2, 1, 'BORRADOR', 'Base', 'admin')", [versionId, edicion]);
    await pool.query("INSERT INTO especialidad (id, edicion_id, codigo, nombre, orden) VALUES ($1, $2, 'E1', 'Vestuario', 1)", [espId, edicion]);
    await pool.query("INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, nombre) VALUES ($1, $2, $3, 'COMPARSA', 'Aramí')", [sujId, edicion, compId]);
    await pool.query("INSERT INTO rubro_version (id, edicion_id, version_id, codigo, nombre, tipo_sujeto, tipo_rubro, orden, evaluable, modalidad_calculo) VALUES ($1, $2, $3, 'R1', 'Desfile', 'COMPARSA', 'NOMINATIVO', 1, true, 'FIJO_GENERAL')", [rubroId, edicion, versionId]);
    await pool.query("INSERT INTO rubro_especialidad (edicion_id, rubro_version_id, especialidad_id) VALUES ($1, $2, $3)", [edicion, rubroId, espId]);
    await pool.query("INSERT INTO fila_planilla (id, edicion_id, especialidad_id, rubro_version_id, sujeto_id, orden, origen) VALUES ($1, $2, $3, $4, $5, 1, 'GENERADA')", [filaId, edicion, espId, rubroId, sujId]);
    await pool.query("INSERT INTO orden_presentacion (edicion_id, noche_id, comparsa_id, orden_presentacion) VALUES ($1, $2, $3, 1)", [edicion, otraNoche, compId]);
    await pool.query("INSERT INTO configuracion_planilla_noche (edicion_id, version_id, noche_id, especialidad_id) VALUES ($1, $2, $3, $4)", [edicion, versionId, otraNoche, espId]);
    await pool.query("INSERT INTO configuracion_planilla_noche_fila (edicion_id, version_id, noche_id, especialidad_id, fila_id, rubro_id, orden) VALUES ($1, $2, $3, $4, $5, $6, 1)", [edicion, versionId, otraNoche, espId, filaId, rubroId]);
    await pool.query("INSERT INTO asignacion_jurado (id, edicion_id, jurado_id, noche_id, especialidad_id, creada_por) VALUES ($1, $2, 'j', $3, $4, 'admin')", [asigId, edicion, otraNoche, espId]);
    await pool.query("UPDATE version_reglamento SET estado = 'PUBLICADA', publicada_por = 'admin', publicada_en = now() WHERE id = $1", [versionId]);
    await pool.query("UPDATE edicion SET estado = 'OPEN', abierta_por = 'admin', abierta_en = now() WHERE id = $1", [edicion]);
    await pool.query("UPDATE version_reglamento SET estado = 'CONGELADA', congelada_en = now() WHERE id = $1", [versionId]);
    await pool.query("UPDATE noche SET estado = 'OPEN', abierta_en = now() WHERE edicion_id = $1 AND tipo = 'COMPETENCIA'", [edicion]);
    await pool.query("UPDATE noche SET estado = 'SUSPENDED', suspendida_por = 'e', motivo_suspension = 'Lluvia', referencia_acta_suspension = 'ACT-S' WHERE edicion_id = $1 AND id <> $2", [edicion, otraNoche]);
    await pool.query("INSERT INTO instantanea_planillas_esperadas (id, edicion_id, noche_id, version_id, congelada_en, filas_configuradas) VALUES ($1, $2, $3, $4, now(), true)", [instId, edicion, otraNoche, versionId]);
    await pool.query("INSERT INTO instantanea_planilla_esperada_detalle (instantanea_id, edicion_id, noche_id, asignacion_id) VALUES ($1, $2, $3, $4)", [instId, edicion, otraNoche, asigId]);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("INSERT INTO puntaje_recibido (planilla_id, fila_id, valor, no_presentado, autor_id) VALUES ($1, $2, 5, false, 'j')", [planillaId, filaId]);
      await client.query("INSERT INTO planilla_recibida (id, operation_id, asignacion_id, version_id, hash_contenido) VALUES ($1, $2, $3, $4, $5)", [planillaId, randomUUID(), asigId, versionId, "d".repeat(64)]);
      await client.query("COMMIT");
    } finally {
      client.release();
    }
    await pool.query("UPDATE noche SET estado = 'CLOSED', cerrada_por = 'e' WHERE id = $1", [otraNoche]);
    await pool.query("UPDATE edicion SET estado = 'CLOSED', cerrada_por = 'e' WHERE id = $1", [edicion]);

    const replay = await json(`/${otraNoche}/documentos`, { operationId: opInicial, confirmar: true });
    assert.equal(replay.status, 200);

    const nuevaEmision = await json(`/${otraNoche}/documentos`, {
      operationId: randomUUID(),
      confirmar: true,
      reemplazaId: doc.id,
      motivoRectificacion: "Rectificación tardía",
    });
    assert.equal(nuevaEmision.status, 409);
    assert.equal((await nuevaEmision.json()).error, "edicion_cerrada");

    const nuevaFirma = await json(`/${otraNoche}/documentos/${doc.id}/firmas`, {
      operationId: randomUUID(),
      firmante: "COMISARIO",
      referencia: "Ejemplar tardío",
      confirmar: true,
    });
    assert.equal(nuevaFirma.status, 409);
    assert.equal((await nuevaFirma.json()).error, "edicion_cerrada");

    // Trigger de BD también bloquea inserción directa en firma_documento_comisario cuando está CLOSED.
    await assert.rejects(
      pool.query(
        `INSERT INTO firma_documento_comisario (documento_id, edicion_id, firmante, referencia, operacion_id, registrada_por)
         VALUES ($1, $2, 'COMISARIO', 'Directa', $3, 'c')`,
        [doc.id, edicion, randomUUID()],
      ),
      { code: "23514", message: "FIRMA_EDICION_NO_OPERATIVA" },
    );
  });

  // Trigger de BD también bloquea firma en edición RETIRADA (cuando no está cerrada).
  await conNoche(async ({ pool, json, edicion, otraNoche, sesion }) => {
    sesion("c");
    await pool.query(`INSERT INTO designacion_comisario (edicion_id,noche_id,usuario_id,ayudantes)
      VALUES ($1,$2,'c',ARRAY['Eva','Luz','Leo'])`, [edicion, otraNoche]);
    const emitido = await json(`/${otraNoche}/documentos`, { operationId: randomUUID(), confirmar: true });
    assert.equal(emitido.status, 201);
    const doc = await emitido.json();

    await pool.query("UPDATE edicion SET retirada_en = now(), retirada_por = 'admin' WHERE id = $1", [edicion]);
    await assert.rejects(
      pool.query(
        `INSERT INTO firma_documento_comisario (documento_id, edicion_id, firmante, referencia, operacion_id, registrada_por)
         VALUES ($1, $2, 'COMISARIO', 'Retirada', $3, 'c')`,
        [doc.id, edicion, randomUUID()],
      ),
      { code: "23514", message: "FIRMA_EDICION_NO_OPERATIVA" },
    );
  });
});
