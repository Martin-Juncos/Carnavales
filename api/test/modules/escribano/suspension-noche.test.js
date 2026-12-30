import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { crearRutasAdminEdiciones } from "../../../src/modules/ediciones/admin-ediciones.routes.js";
import { crearRutasEscribano } from "../../../src/modules/escribano/escribano.routes.js";
import { manejarErrores } from "../../../src/http/manejo-errores.js";
import { abrirEscrutinio, calcularResultadosEdicion } from "../../../src/modules/resultados/resultados.js";
import { recibirPlanilla } from "../../../src/modules/votacion/recepcion-planillas.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";

const admin = "u-admin";
const escribano = "u-escribano";
const jurado = "u-jurado";

async function prepararActores(pool) {
  await pool.query(
    `INSERT INTO usuario (id, nombre, correo, correo_verificado) VALUES
       ($1, 'Admin', 'admin@example.test', true),
       ($2, 'Escribano', 'escribano@example.test', true),
       ($3, 'Jurado', 'jurado@example.test', true)`,
    [admin, escribano, jurado],
  );
  await pool.query(
    `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
     SELECT $1, id, NULL, true FROM rol WHERE codigo = 'ADMINISTRADOR'`,
    [admin],
  );
  for (const [usuario, rol] of [[escribano, "ESCRIBANO"], [jurado, "JURADO"]]) {
    await pool.query(
      `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
       SELECT $1, id, $3, false FROM rol WHERE codigo = $2`,
      [usuario, rol, admin],
    );
  }
}

async function conApp(pool, run) {
  const app = express();
  const obtenerSesion = async (request) => {
    const id = request.headers["x-usuario-prueba"];
    return id ? { user: { id } } : null;
  };
  app.use("/api/admin/ediciones", crearRutasAdminEdiciones({ pool, obtenerSesion }));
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

async function prepararEscenarioSuspension(pool, { conSegundaNocheCerrada = false } = {}) {
  await prepararActores(pool);
  const edicionId = randomUUID();
  const versionId = randomUUID();
  const especialidadId = randomUUID();
  const espPendienteId = randomUUID();
  const c1Id = randomUUID();
  const c2Id = randomUUID();
  const s1Id = randomUUID();
  const s2Id = randomUUID();
  const rubroId = randomUUID();
  const fila1Id = randomUUID();
  const fila2Id = randomUUID();
  const filaPendienteId = randomUUID();
  const nocheUno = randomUUID();
  const nocheDos = randomUUID();
  const nocheDraft = randomUUID();
  const asigUno = randomUUID();
  const asigPendiente = randomUUID();
  const asigDos = randomUUID();
  const opUno = randomUUID();

  await pool.query(
    "INSERT INTO edicion (id, nombre, anio, estado, creada_por) VALUES ($1, 'Carnaval 2027', 2027, 'CONFIGURING', $2)",
    [edicionId, admin],
  );
  await pool.query(
    "INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por) VALUES ($1, $2, 1, 'BORRADOR', 'Base', $3)",
    [versionId, edicionId, admin],
  );
  await pool.query(
    "INSERT INTO escala_puntaje_version (edicion_id, version_id, minimo, maximo) VALUES ($1, $2, 1, 5)",
    [edicionId, versionId],
  );
  await pool.query(
    "INSERT INTO especialidad (id, edicion_id, codigo, nombre, orden) VALUES ($1, $3, 'VEST', 'Vestuario', 1), ($2, $3, 'ESP2', 'Coreografía', 2)",
    [especialidadId, espPendienteId, edicionId],
  );
  await pool.query(
    "INSERT INTO comparsa (id, edicion_id, categoria, nombre) VALUES ($1, $3, 'PRIMERA', 'Aymara'), ($2, $3, 'PRIMERA', 'Ita Vera')",
    [c1Id, c2Id, edicionId],
  );
  await pool.query(
    `INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, nombre) VALUES
       ($1, $3, $4, 'COMPARSA', 'Aymara'),
       ($2, $3, $5, 'COMPARSA', 'Ita Vera')`,
    [s1Id, s2Id, edicionId, c1Id, c2Id],
  );
  await pool.query(
    `INSERT INTO rubro_version (id, edicion_id, version_id, codigo, nombre, tipo_sujeto, tipo_rubro, orden, evaluable, suma_a_comparsa, modalidad_calculo)
     VALUES ($1, $2, $3, 'EST', 'Estandarte', 'COMPARSA', NULL, 1, true, true, 'FIJO_GENERAL')`,
    [rubroId, edicionId, versionId],
  );
  await pool.query(
    "INSERT INTO rubro_especialidad (edicion_id, rubro_version_id, especialidad_id) VALUES ($1, $2, $3), ($1, $2, $4)",
    [edicionId, rubroId, especialidadId, espPendienteId],
  );
  await pool.query(
    `INSERT INTO fila_planilla (id, edicion_id, especialidad_id, rubro_version_id, sujeto_id, orden, origen) VALUES
       ($1, $4, $5, $7, $8, 1, 'GENERADA'),
       ($2, $4, $5, $7, $9, 2, 'GENERADA'),
       ($3, $4, $6, $7, $8, 3, 'GENERADA')`,
    [fila1Id, fila2Id, filaPendienteId, edicionId, especialidadId, espPendienteId, rubroId, s1Id, s2Id],
  );
  await pool.query(
    `INSERT INTO noche (id, edicion_id, orden, nombre, tipo, cuenta_para_puntaje) VALUES
       ($1, $3, 1, 'Noche 1', 'COMPETENCIA', true),
       ($2, $3, 3, 'Noche 3', 'COMPETENCIA', true)`,
    [nocheUno, nocheDraft, edicionId],
  );
  for (const nocheId of [nocheUno, nocheDraft]) {
    await pool.query(
      `INSERT INTO orden_presentacion (edicion_id, noche_id, comparsa_id, orden_presentacion) VALUES
         ($1, $2, $3, 1), ($1, $2, $4, 2)`,
      [edicionId, nocheId, c1Id, c2Id],
    );
  }
  await pool.query(
    `INSERT INTO configuracion_planilla_noche (edicion_id, version_id, noche_id, especialidad_id) VALUES
       ($1, $2, $3, $4), ($1, $2, $3, $5)`,
    [edicionId, versionId, nocheUno, especialidadId, espPendienteId],
  );
  await pool.query(
    `INSERT INTO configuracion_planilla_noche_fila (edicion_id, version_id, noche_id, especialidad_id, fila_id, rubro_id, orden) VALUES
       ($1, $2, $3, $4, $6, $9, 1),
       ($1, $2, $3, $4, $7, $9, 2),
       ($1, $2, $3, $5, $8, $9, 1)`,
    [edicionId, versionId, nocheUno, especialidadId, espPendienteId, fila1Id, fila2Id, filaPendienteId, rubroId],
  );
  await pool.query(
    `INSERT INTO asignacion_jurado (id, edicion_id, jurado_id, noche_id, especialidad_id, creada_por) VALUES
       ($1, $3, $5, $4, $6, $8),
       ($2, $3, $5, $4, $7, $8)`,
    [asigUno, asigPendiente, edicionId, nocheUno, jurado, especialidadId, espPendienteId, admin],
  );

  await pool.query("UPDATE version_reglamento SET estado = 'PUBLICADA', publicada_por = $2, publicada_en = now() WHERE id = $1", [versionId, admin]);
  await pool.query("UPDATE edicion SET estado = 'OPEN', abierta_por = $2, abierta_en = now() WHERE id = $1", [edicionId, admin]);
  await pool.query("UPDATE version_reglamento SET estado = 'CONGELADA', congelada_en = now() WHERE id = $1", [versionId]);
  await pool.query("UPDATE noche SET estado = 'OPEN', abierta_en = now() WHERE id = $1", [nocheUno]);

  const inst1 = randomUUID();
  await pool.query(
    "INSERT INTO instantanea_planillas_esperadas (id, edicion_id, noche_id, version_id, congelada_en, filas_configuradas) VALUES ($1, $2, $3, $4, now(), true)",
    [inst1, edicionId, nocheUno, versionId],
  );
  await pool.query(
    `INSERT INTO instantanea_planilla_esperada_detalle (instantanea_id, edicion_id, noche_id, asignacion_id) VALUES
       ($1, $2, $3, $4), ($1, $2, $3, $5)`,
    [inst1, edicionId, nocheUno, asigUno, asigPendiente],
  );

  // Noche 1 recibe una planilla parcial con valores distintos (Aymara=5, Ita Vera=1) antes de suspenderse.
  await recibirPlanilla(pool, jurado, {
    operationId: opUno,
    asignacionId: asigUno,
    versionId,
    puntajes: [
      { filaId: fila1Id, valor: 5, noPresentado: false },
      { filaId: fila2Id, valor: 1, noPresentado: false },
    ],
  });
  const { rows: [{ id: planillaUnoRecibida }] } = await pool.query(
    "SELECT id FROM planilla_recibida WHERE asignacion_id = $1",
    [asigUno],
  );

  if (conSegundaNocheCerrada) {
    await pool.query(
      `INSERT INTO noche (id, edicion_id, orden, nombre, tipo, cuenta_para_puntaje)
       VALUES ($1, $2, 2, 'Noche 2', 'COMPETENCIA', true)`,
      [nocheDos, edicionId],
    );
    await pool.query(
      `INSERT INTO orden_presentacion (edicion_id, noche_id, comparsa_id, orden_presentacion) VALUES
         ($1, $2, $3, 1), ($1, $2, $4, 2)`,
      [edicionId, nocheDos, c1Id, c2Id],
    );
    await pool.query(
      "INSERT INTO configuracion_planilla_noche (edicion_id, version_id, noche_id, especialidad_id) VALUES ($1, $2, $3, $4)",
      [edicionId, versionId, nocheDos, especialidadId],
    );
    await pool.query(
      `INSERT INTO configuracion_planilla_noche_fila (edicion_id, version_id, noche_id, especialidad_id, fila_id, rubro_id, orden) VALUES
         ($1, $2, $3, $4, $5, $7, 1),
         ($1, $2, $3, $4, $6, $7, 2)`,
      [edicionId, versionId, nocheDos, especialidadId, fila1Id, fila2Id, rubroId],
    );
    await pool.query(
      `INSERT INTO asignacion_jurado (id, edicion_id, jurado_id, noche_id, especialidad_id, creada_por)
       VALUES ($1, $2, $4, $3, $5, $6)`,
      [asigDos, edicionId, nocheDos, jurado, especialidadId, admin],
    );
    await pool.query("UPDATE noche SET estado = 'OPEN', abierta_en = now() WHERE id = $1", [nocheDos]);
    const inst2 = randomUUID();
    await pool.query(
      "INSERT INTO instantanea_planillas_esperadas (id, edicion_id, noche_id, version_id, congelada_en, filas_configuradas) VALUES ($1, $2, $3, $4, now(), true)",
      [inst2, edicionId, nocheDos, versionId],
    );
    await pool.query(
      "INSERT INTO instantanea_planilla_esperada_detalle (instantanea_id, edicion_id, noche_id, asignacion_id) VALUES ($1, $2, $3, $4)",
      [inst2, edicionId, nocheDos, asigDos],
    );
    const planillaDos = randomUUID();
    const hashDos = createHash("sha256")
      .update(JSON.stringify([
        asigDos,
        versionId,
        [
          { filaId: fila1Id, valor: 2, noPresentado: false },
          { filaId: fila2Id, valor: 4, noPresentado: false },
        ],
      ]))
      .digest("hex");
    const cDos = await pool.connect();
    try {
      await cDos.query("BEGIN");
      await cDos.query(
        `INSERT INTO puntaje_recibido (planilla_id, fila_id, valor, no_presentado, autor_id) VALUES
           ($1, $2, 2, false, $4),
           ($1, $3, 4, false, $4)`,
        [planillaDos, fila1Id, fila2Id, jurado],
      );
      await cDos.query(
        `INSERT INTO planilla_recibida (id, operation_id, asignacion_id, version_id, hash_contenido)
         VALUES ($1, $2, $3, $4, $5)`,
        [planillaDos, randomUUID(), asigDos, versionId, hashDos],
      );
      await cDos.query("COMMIT");
    } finally {
      cDos.release();
    }
    await pool.query("UPDATE noche SET estado = 'CLOSED', cerrada_por = $2 WHERE id = $1", [nocheDos, escribano]);
  }

  return {
    edicionId, versionId, especialidadId, c1Id, c2Id, s1Id, s2Id, rubroId,
    fila1Id, fila2Id, filaPendienteId, nocheUno, nocheDos, nocheDraft, asigUno, asigPendiente, planillaUno: planillaUnoRecibida, opUno,
  };
}

test("suspensión de noche valida RBAC, campos, estados, idempotencia y auditoría", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    const ctx = await prepararEscenarioSuspension(pool, { conSegundaNocheCerrada: true });
    await conApp(pool, async (base) => {
      const suspender = (nocheId, { actor, body } = {}) => fetch(
        `${base}/api/escribano/ediciones/${ctx.edicionId}/noches/${nocheId}/suspender`,
        {
          method: "POST",
          headers: {
            ...(actor ? { "x-usuario-prueba": actor } : {}),
            "content-type": "application/json",
          },
          body: JSON.stringify(body ?? {}),
        },
      );

      // 401 sin sesión
      assert.equal((await suspender(ctx.nocheUno, { body: { confirmar: true, motivo: "Lluvia", referenciaActa: "Acta 1" } })).status, 401);

      // 403 si no es ESCRIBANO (admin / jurado)
      for (const actor of [admin, jurado]) {
        const res = await suspender(ctx.nocheUno, {
          actor,
          body: { confirmar: true, motivo: "Lluvia", referenciaActa: "Acta 1" },
        });
        assert.equal(res.status, 403);
      }

      // 400 sin confirmar o sin motivo/referenciaActa
      const sinConfirmar = await suspender(ctx.nocheUno, {
        actor: escribano,
        body: { confirmar: false, motivo: "Lluvia", referenciaActa: "Acta 1" },
      });
      assert.equal(sinConfirmar.status, 400);
      assert.equal((await sinConfirmar.json()).error, "confirmacion_requerida");

      const sinMotivo = await suspender(ctx.nocheUno, {
        actor: escribano,
        body: { confirmar: true, motivo: "   ", referenciaActa: "Acta 1" },
      });
      assert.equal(sinMotivo.status, 400);
      assert.equal((await sinMotivo.json()).error, "campos_invalidos");

      // 404 noche inexistente
      const inexistente = await suspender(randomUUID(), {
        actor: escribano,
        body: { confirmar: true, motivo: "Lluvia", referenciaActa: "Acta 1" },
      });
      assert.equal(inexistente.status, 404);
      assert.equal((await inexistente.json()).error, "noche_inexistente");

      // 409 en DRAFT y en CLOSED
      const enDraft = await suspender(ctx.nocheDraft, {
        actor: escribano,
        body: { confirmar: true, motivo: "Lluvia", referenciaActa: "Acta 1" },
      });
      assert.equal(enDraft.status, 409);
      assert.equal((await enDraft.json()).error, "noche_no_abierta");

      const enCerrada = await suspender(ctx.nocheDos, {
        actor: escribano,
        body: { confirmar: true, motivo: "Lluvia", referenciaActa: "Acta 1" },
      });
      assert.equal(enCerrada.status, 409);
      assert.equal((await enCerrada.json()).error, "noche_cerrada");

      // 200 suspensión válida por ESCRIBANO
      const ok = await suspender(ctx.nocheUno, {
        actor: escribano,
        body: { confirmar: true, motivo: "Tormenta eléctrica", referenciaActa: "Acta-Susp-01" },
      });
      assert.equal(ok.status, 200);
      const cuerpo = await ok.json();
      assert.equal(cuerpo.estado, "SUSPENDED");
      assert.equal(cuerpo.motivoSuspension, "Tormenta eléctrica");
      assert.equal(cuerpo.referenciaActaSuspension, "Acta-Susp-01");
      assert.ok(cuerpo.suspendidaEn);

      // Reintento idempotente (200) y conflicto (409)
      const replay = await suspender(ctx.nocheUno, {
        actor: escribano,
        body: { confirmar: true, motivo: "Tormenta eléctrica", referenciaActa: "Acta-Susp-01" },
      });
      assert.equal(replay.status, 200);
      assert.deepEqual(await replay.json(), cuerpo);

      const conflicto = await suspender(ctx.nocheUno, {
        actor: escribano,
        body: { confirmar: true, motivo: "Otro motivo", referenciaActa: "Acta-Susp-01" },
      });
      assert.equal(conflicto.status, 409);
      assert.equal((await conflicto.json()).error, "noche_ya_suspendida");
    });

    const { rows: audit } = await pool.query(
      "SELECT operacion, actor_id FROM auditoria WHERE operacion = 'noche_suspendida'",
    );
    assert.equal(audit.length, 1);
    assert.equal(audit[0].actor_id, escribano);
  });
});

test("noche suspendida bloquea nuevas planillas y penalizaciones, conserva custodia y se excluye del cálculo y cierre total", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    const ctx = await prepararEscenarioSuspension(pool, { conSegundaNocheCerrada: true });

    // Penalización previa en noche 1 antes de suspender: al suspender la noche, debe quedar fuera del cómputo.
    await pool.query(
      `INSERT INTO penalizacion
         (edicion_id, noche_id, comparsa_id, tipo, minutos, puntos_descuento, motivo, referencia_acta, operation_id, registrada_por)
       VALUES ($1, $2, $3, 'RETRASO_INGRESO', 10, 5.00, 'Previa', 'Acta-P1', $4, $5)`,
      [ctx.edicionId, ctx.nocheUno, ctx.c2Id, randomUUID(), escribano],
    );

    await conApp(pool, async (base) => {
      const suspender = await fetch(
        `${base}/api/escribano/ediciones/${ctx.edicionId}/noches/${ctx.nocheUno}/suspender`,
        {
          method: "POST",
          headers: { "x-usuario-prueba": escribano, "content-type": "application/json" },
          body: JSON.stringify({ confirmar: true, motivo: "Lluvia intensa", referenciaActa: "Acta-Susp-02" }),
        },
      );
      assert.equal(suspender.status, 200);

      // Bloquea nueva recepción de planilla pendiente en la noche suspendida.
      await assert.rejects(
        recibirPlanilla(pool, jurado, {
          operationId: randomUUID(),
          asignacionId: ctx.asigPendiente,
          versionId: ctx.versionId,
          puntajes: [
            { filaId: ctx.filaPendienteId, valor: 3, noPresentado: false },
          ],
        }),
        { codigo: "planilla_no_receptiva" },
      );

      // Bloquea nuevas penalizaciones en la noche suspendida.
      const pen = await fetch(`${base}/api/escribano/ediciones/${ctx.edicionId}/penalizaciones`, {
        method: "POST",
        headers: { "x-usuario-prueba": escribano, "content-type": "application/json" },
        body: JSON.stringify({
          operationId: randomUUID(),
          nocheId: ctx.nocheUno,
          comparsaId: ctx.c1Id,
          tipo: "RETRASO_INGRESO",
          minutos: 2,
          motivo: "Tarde",
          referenciaActa: "Acta-P2",
          confirmar: true,
        }),
      });
      assert.equal(pen.status, 409);

      // Mantiene lectura de supervisión y verificación SHA-256 de la planilla recibida en custodia.
      const sup = await fetch(
        `${base}/api/escribano/ediciones/${ctx.edicionId}/noches/${ctx.nocheUno}/supervision`,
        { headers: { "x-usuario-prueba": escribano } },
      );
      assert.equal(sup.status, 200);
      const supJson = await sup.json();
      assert.equal(supJson.noche.estado, "SUSPENDED");
      assert.equal(supJson.noche.puedeSuspender, false);

      const ver = await fetch(
        `${base}/api/escribano/ediciones/${ctx.edicionId}/noches/${ctx.nocheUno}/planillas/${ctx.planillaUno}/verificar`,
        { headers: { "x-usuario-prueba": escribano } },
      );
      assert.equal(ver.status, 200);
      assert.equal((await ver.json()).coincide, true);

      // Eliminamos la noche 3 (DRAFT) para que solo queden Noche 1 SUSPENDED y Noche 2 CLOSED -> cierre total permitido.
      await pool.query("DELETE FROM orden_presentacion WHERE noche_id = $1", [ctx.nocheDraft]);
      await pool.query("DELETE FROM noche WHERE id = $1", [ctx.nocheDraft]);

      const cierre = await fetch(`${base}/api/escribano/ediciones/${ctx.edicionId}/cierre`, {
        method: "POST",
        headers: { "x-usuario-prueba": escribano, "content-type": "application/json" },
        body: JSON.stringify({ confirmar: true }),
      });
      assert.equal(cierre.status, 200);
    });

    // El cálculo de resultados ignora los puntajes y penalizaciones de la noche suspendida:
    // en Noche 1 Aymara tuvo 5 y Ita Vera 1 (más -5 pen), pero en Noche 2 CLOSED Aymara tuvo 2 e Ita Vera 4.
    await abrirEscrutinio(pool, { edicionId: ctx.edicionId, actorId: escribano });
    const calculo = await calcularResultadosEdicion(pool, {
      edicionId: ctx.edicionId,
      actorId: escribano,
      datos: { confirmar: true },
    });
    const resAymara = calculo.comparsas.find((c) => c.comparsa.id === ctx.c1Id);
    const resIta = calculo.comparsas.find((c) => c.comparsa.id === ctx.c2Id);
    assert.equal(resIta.puntajeTotal, 4);
    assert.equal(resIta.descuentoGeneral, 0);
    assert.equal(resAymara.puntajeTotal, 2);
    assert.equal(resIta.posicion, 1);
    assert.equal(resAymara.posicion, 2);

    // Compatible con eliminación completa de la edición (después de abrir o con noches suspendidas/cerradas).
    await conApp(pool, async (base) => {
      const borrar = await fetch(`${base}/api/admin/ediciones/${ctx.edicionId}`, {
        method: "DELETE",
        headers: { "x-usuario-prueba": admin, "content-type": "application/json" },
        body: JSON.stringify({ confirmar: true }),
      });
      assert.equal(borrar.status, 204);
    });
  });
});

test("si todas las noches puntuables quedan suspendidas, el cierre total bloquea con sin_noches_puntuables", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    const ctx = await prepararEscenarioSuspension(pool, { conSegundaNocheCerrada: false });
    await pool.query("DELETE FROM orden_presentacion WHERE noche_id = $1", [ctx.nocheDraft]);
    await pool.query("DELETE FROM noche WHERE id = $1", [ctx.nocheDraft]);

    await conApp(pool, async (base) => {
      const susp = await fetch(
        `${base}/api/escribano/ediciones/${ctx.edicionId}/noches/${ctx.nocheUno}/suspender`,
        {
          method: "POST",
          headers: { "x-usuario-prueba": escribano, "content-type": "application/json" },
          body: JSON.stringify({ confirmar: true, motivo: "Lluvia total", referenciaActa: "Acta-Susp-03" }),
        },
      );
      assert.equal(susp.status, 200);

      const cierre = await fetch(`${base}/api/escribano/ediciones/${ctx.edicionId}/cierre`, {
        method: "POST",
        headers: { "x-usuario-prueba": escribano, "content-type": "application/json" },
        body: JSON.stringify({ confirmar: true }),
      });
      assert.equal(cierre.status, 409);
      assert.equal((await cierre.json()).error, "sin_noches_puntuables");
    });
  });
});

test("GET /cierre en noche SUSPENDED de edición retirada responde 200 sin cerradaEn (no 500)", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    const ctx = await prepararEscenarioSuspension(pool, { conSegundaNocheCerrada: true });
    await conApp(pool, async (base) => {
      const susp = await fetch(
        `${base}/api/escribano/ediciones/${ctx.edicionId}/noches/${ctx.nocheUno}/suspender`,
        {
          method: "POST",
          headers: { "x-usuario-prueba": escribano, "content-type": "application/json" },
          body: JSON.stringify({ confirmar: true, motivo: "Lluvia", referenciaActa: "Acta-Susp-Ret" }),
        },
      );
      assert.equal(susp.status, 200);

      await pool.query("UPDATE edicion SET retirada_en = now(), retirada_por = $2 WHERE id = $1", [ctx.edicionId, admin]);

      const res = await fetch(
        `${base}/api/escribano/ediciones/${ctx.edicionId}/noches/${ctx.nocheUno}/cierre`,
        { headers: { "x-usuario-prueba": escribano } },
      );
      assert.equal(res.status, 200);
      const cuerpo = await res.json();
      assert.equal(cuerpo.nocheId, ctx.nocheUno);
      assert.equal("cerradaEn" in cuerpo, false);
    });
  });
});

test("concurrencia: cerrarNoche y suspenderNoche sobre la misma noche nunca producen deadlock y dejan un único ganador", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    const { cerrarNoche, suspenderNoche } = await import("../../../src/modules/escribano/cierres.js");
    const ctx = await prepararEscenarioSuspension(pool, { conSegundaNocheCerrada: false });

    // Completar la única planilla faltante para que la noche sea simultáneamente cerrable y suspendible.
    await recibirPlanilla(pool, jurado, {
      operationId: randomUUID(),
      asignacionId: ctx.asigPendiente,
      versionId: ctx.versionId,
      puntajes: [{ filaId: ctx.filaPendienteId, valor: 4, noPresentado: false }],
    });

    const [cierre, suspension] = await Promise.all([
      cerrarNoche(pool, { edicionId: ctx.edicionId, nocheId: ctx.nocheUno, actorId: escribano }),
      suspenderNoche(pool, {
        edicionId: ctx.edicionId,
        nocheId: ctx.nocheUno,
        actorId: escribano,
        motivo: "Lluvia simultánea al cierre",
        referenciaActa: "Acta-Carrera-01",
      }),
    ]);

    const ganadores = [cierre.estado === "cerrada" ? "cerrada" : null, suspension.estado === "suspendida" ? "suspendida" : null]
      .filter(Boolean);
    assert.equal(ganadores.length, 1);

    const { rows: [nocheFinal] } = await pool.query("SELECT estado FROM noche WHERE id = $1", [ctx.nocheUno]);
    const { rows: eventos } = await pool.query(
      `SELECT operacion FROM auditoria
        WHERE entidad_tipo = 'noche' AND entidad_id = $1 AND operacion IN ('noche_cerrada', 'noche_suspendida')`,
      [ctx.nocheUno],
    );

    if (ganadores[0] === "cerrada") {
      assert.equal(suspension.estado, "bloqueada");
      assert.equal(suspension.motivo, "noche_cerrada");
      assert.equal(nocheFinal.estado, "CLOSED");
      assert.deepEqual(eventos.map((e) => e.operacion), ["noche_cerrada"]);
    } else {
      assert.equal(cierre.estado, "bloqueada");
      assert.equal(nocheFinal.estado, "SUSPENDED");
      assert.deepEqual(eventos.map((e) => e.operacion), ["noche_suspendida"]);
    }
  });
});
