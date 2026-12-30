// Pruebas de aceptación · Etapa P6 (tareas 28–31):
// 28. Sustituir el tope de 0027 para GOYA_2027_V2_3 preservando registros previos (V1/2026).
// 29. Separar tiempo real de cesión de turno (>30 min) de minutos completos descontados (C4 provisional).
// 30. Exceso del show de batería únicamente sobre Batería (10 min = 1 pt una sola vez) y alerta <5 min sin sanción.
// 31. Referencia obligatoria al acta, sin adjuntos ni sanciones económicas, idempotencia y auditoría de alta/anulación.

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { manejarErrores } from "../../../src/http/manejo-errores.js";
import { crearRutasEscribano } from "../../../src/modules/escribano/escribano.routes.js";
import { evaluarDuracionShowBateria } from "../../../src/modules/escribano/penalizaciones.js";
import { calcularResultados2027V23 } from "../../../src/modules/resultados/resultados.engine.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

const url = process.env.TEST_DATABASE_URL?.trim();

async function conEdicion(run, { versionMotor = "GOYA_2027_V2_3", anio = 2027, versionPlantilla } = {}) {
  return withIsolatedSchema(url, async (pool) => {
    const plantilla = versionPlantilla ?? (
      versionMotor === "GOYA_2027_V2_3"
        ? "GOYA_2027_V2_3"
        : versionMotor === "GOYA_2027_V1"
          ? "GOYA_PROYECTO_2027_V1"
          : "GOYA_BASE_V1"
    );
    const edicion = randomUUID();
    const version = randomUUID();
    const esp1 = randomUUID();
    const comp = randomUUID();
    const sujComp = randomUUID();
    const sujBat = randomUUID();
    const rubroDiseno = randomUUID();
    const rubroBateria = randomUUID();
    const rubroBateriaHijo = randomUUID();
    const noches = [randomUUID(), randomUUID(), randomUUID()];
    const pasada1 = randomUUID();
    const filaDiseno = randomUUID();
    const filaBateria = randomUUID();

    await pool.query(`
      INSERT INTO usuario (id, nombre, correo, correo_verificado) VALUES
        ('admin', 'Admin', 'admin@p6.test', true),
        ('esc', 'Escribano', 'esc@p6.test', true),
        ('com', 'Comisario', 'com@p6.test', true);
      INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por)
      SELECT u.id, r.id, 'admin'
        FROM usuario u
        JOIN rol r ON r.codigo = CASE u.id
          WHEN 'admin' THEN 'ADMINISTRADOR'
          WHEN 'esc' THEN 'ESCRIBANO'
          ELSE 'COMISARIO'
        END;
    `);
    await pool.query(
      `INSERT INTO edicion (id, nombre, anio, estado, creada_por, version_motor, version_plantilla)
       VALUES ($1, $2, $3, 'CONFIGURING', 'admin', $4, $5)`,
      [edicion, `Edición ${versionMotor}`, anio, versionMotor, plantilla],
    );
    await pool.query(
      `INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por)
       VALUES ($1, $2, 1, 'BORRADOR', 'Base P6', 'admin')`,
      [version, edicion],
    );
    await pool.query(
      `INSERT INTO especialidad (id, edicion_id, codigo, nombre, orden)
       VALUES ($1, $2, 'E1', 'Batería y Diseño', 1)`,
      [esp1, edicion],
    );
    await pool.query(
      `INSERT INTO comparsa (id, edicion_id, categoria, nombre)
       VALUES ($1, $2, 'PRIMERA', 'Aramí')`,
      [comp, edicion],
    );
    await pool.query(
      `INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, nombre) VALUES
         ($1, $3, $4, 'COMPARSA', 'Aramí'),
         ($2, $3, $4, 'BATERIA', 'Batería Aramí')`,
      [sujComp, sujBat, edicion, comp],
    );
    await pool.query(
      `INSERT INTO rubro_version (id, edicion_id, version_id, codigo, nombre, tipo_sujeto, tipo_rubro, orden, evaluable, suma_a_comparsa, modalidad_calculo) VALUES
         ($1, $3, $4, 'diseno_e_interpretacion', 'Diseño e Interpretación', 'COMPARSA', 'NOMINATIVO', 1, true, true, 'FIJO_GENERAL'),
         ($2, $3, $4, 'bateria', 'Batería', 'BATERIA', 'NOMINATIVO', 2, true, true, 'FIJO_GENERAL')`,
      [rubroDiseno, rubroBateria, edicion, version],
    );
    await pool.query(
      `INSERT INTO rubro_version (id, edicion_id, version_id, codigo, nombre, tipo_sujeto, tipo_rubro, orden, evaluable, padre_id)
       VALUES ($1, $2, $3, 'armonia', 'Armonía', 'BATERIA', 'NOMINATIVO', 3, true, $4)`,
      [rubroBateriaHijo, edicion, version, rubroBateria],
    );
    await pool.query(
      `INSERT INTO rubro_especialidad (edicion_id, rubro_version_id, especialidad_id) VALUES
         ($1, $2, $4),
         ($1, $3, $4)`,
      [edicion, rubroDiseno, rubroBateriaHijo, esp1],
    );
    await pool.query(
      `INSERT INTO fila_planilla (id, edicion_id, especialidad_id, rubro_version_id, sujeto_id, orden, origen) VALUES
         ($1, $3, $4, $5, $7, 1, 'GENERADA'),
         ($2, $3, $4, $6, $8, 2, 'GENERADA')`,
      [filaDiseno, filaBateria, edicion, esp1, rubroDiseno, rubroBateriaHijo, sujComp, sujBat],
    );
    await pool.query(
      `INSERT INTO noche (id, edicion_id, orden, nombre, tipo, estado, cuenta_para_puntaje) VALUES
         ($1, $4, 1, 'Primera', 'COMPETENCIA', 'DRAFT', true),
         ($2, $4, 2, 'Segunda', 'COMPETENCIA', 'DRAFT', true),
         ($3, $4, 3, 'Tercera', 'COMPETENCIA', 'DRAFT', true)`,
      [noches[0], noches[1], noches[2], edicion],
    );
    await pool.query(
      `INSERT INTO orden_presentacion (id, edicion_id, noche_id, comparsa_id, orden_presentacion, programado_en)
       VALUES ($1, $2, $3, $4, 1, '2027-01-31T02:30:00.000Z')`,
      [pasada1, edicion, noches[0], comp],
    );
    await pool.query(
      `UPDATE version_reglamento SET estado = 'PUBLICADA', publicada_por = 'admin', publicada_en = now() WHERE id = $1`,
      [version],
    );
    await pool.query(
      `UPDATE edicion SET estado = 'OPEN', abierta_en = now(), abierta_por = 'admin' WHERE id = $1`,
      [edicion],
    );
    await pool.query(
      `UPDATE version_reglamento SET estado = 'CONGELADA', congelada_en = now() WHERE id = $1`,
      [version],
    );
    await pool.query(
      `UPDATE noche SET estado = 'OPEN', abierta_en = now() WHERE id = $1`,
      [noches[0]],
    );
    await pool.query(
      `INSERT INTO designacion_comisario (edicion_id, noche_id, usuario_id, ayudantes)
       VALUES ($1, $2, 'com', ARRAY['Eva','Luz','Leo'])`,
      [edicion, noches[0]],
    );

    const app = express();
    app.use("/api/escribano", crearRutasEscribano({
      pool,
      obtenerSesion: () => ({ user: { id: "esc" } }),
    }));
    app.use(manejarErrores);
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}/api/escribano/ediciones/${edicion}`;
    const get = (ruta) => fetch(`${base}${ruta}`);
    const post = (ruta, cuerpo) => fetch(`${base}${ruta}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
    });

    try {
      await run({
        pool,
        get,
        post,
        edicion,
        noche1: noches[0],
        noches,
        comp,
        sujComp,
        sujBat,
        rubroDiseno,
        rubroBateria,
        rubroBateriaHijo,
        esp1,
        pasada1,
        filaDiseno,
        filaBateria,
      });
    } finally {
      server.close();
    }
  });
}

async function comprobarResolucion({ pool, post }, datos, puntos, cedioTurno, excluye = false) {
  assert.equal((await post("/penalizaciones", { ...datos, referenciaActa: "" })).status, 400);
  const alta = await post("/penalizaciones", datos);
  assert.equal(alta.status, 201);
  const item = await alta.json();
  assert.equal(item.referenciaActa, datos.referenciaActa);
  assert.equal(item.puntosDescuento, puntos);
  assert.equal(item.cedioTurno, cedioTurno);
  assert.equal(item.impidePremiosComparsa, excluye);
  assert.equal(item.duracionRealSegundos, datos.duracionRealSegundos);
  assert.equal((await post("/penalizaciones", datos)).status, 200);
  const ruta = `/penalizaciones/${item.id}/anular`;
  const anulacion = { confirmar: true, motivoAnulacion: "Rectificación" };
  assert.equal((await post(ruta, anulacion)).status, 400);
  const respuesta = await post(ruta, { ...anulacion, referenciaActaAnulacion: "Acta 2" });
  assert.equal(respuesta.status, 200);
  const anulada = await respuesta.json();
  assert.equal(anulada.estado, "ANULADA");
  assert.equal(anulada.anulacion.referenciaActa, "Acta 2");
  const { rows } = await pool.query(
    "SELECT operacion FROM auditoria WHERE operacion LIKE 'penalizacion_%' ORDER BY operacion");
  assert.deepEqual(rows.map(r => r.operacion), ["penalizacion_anulada", "penalizacion_registrada"]);
}

test("P11: solo tres jornadas distintas de la comparsa permiten resolver la exclusión", { skip: !url }, async () => {
  await conEdicion(async ctx => {
    const { pool, post, get, edicion, noches, comp, pasada1 } = ctx;
    const datos = { confirmar: true, operationId: randomUUID(), nocheId: noches[0], comparsaId: comp,
      tipo: "MINIMO_INTEGRANTES", motivo: "Resolución COC", referenciaActa: "Acta 1" };
    const declarado = { total: 120, bailarines: 90, menores: 30, ritmistas: 30, mayores11: 25 };
    const observado = { ...declarado, total: 119, bailarines: 89 };
    async function conteo(i, version, valores = observado) {
      await pool.query(
        `INSERT INTO control_desfile (operacion_id,edicion_id,noche_id,pasada_id,actor_id,version,tipo,observada_en,datos)
         VALUES ($1,$2,$3,$4,'com',$5,'CONTEO',now(),$6)`,
        [randomUUID(), edicion, noches[i], pasadas[i], version,
          { declarado, observado: valores, listaConsultada: true, observaciones: "Conteo" }]);
    }
    const pasadas = [pasada1, randomUUID(), randomUUID()];
    for (const i of [1, 2]) {
      await pool.query(`INSERT INTO orden_presentacion (id,edicion_id,noche_id,comparsa_id,orden_presentacion,programado_en)
        VALUES ($1,$2,$3,$4,1,now())`, [pasadas[i], edicion, noches[i], comp]);
      await pool.query("UPDATE noche SET estado = 'OPEN', abierta_en = now() WHERE id = $1", [noches[i]]);
      await pool.query(`INSERT INTO designacion_comisario (edicion_id,noche_id,usuario_id,ayudantes)
        VALUES ($1,$2,'com',ARRAY['Eva','Luz','Leo'])`, [edicion, noches[i]]);
    }
    await conteo(0, 1);
    await conteo(0, 2);
    for (const i of [1, 2]) {
      const rechazo = await post("/penalizaciones", datos);
      assert.equal(rechazo.status, 409);
      assert.equal((await rechazo.json()).error, "incumplimiento_integrantes_insuficiente");
      assert.deepEqual((await (await get("/penalizaciones")).json()).items, []);
      await conteo(i, 1);
    }
    await conteo(2, 2, declarado);
    assert.equal((await post("/penalizaciones", datos)).status, 409);
    await conteo(2, 3, { ...declarado, menores: 31 });
    const pendiente = await post("/penalizaciones", datos);
    assert.equal(pendiente.status, 409);
    assert.equal((await pendiente.json()).error, "regla_pendiente_c3");
    await conteo(2, 4);
    await comprobarResolucion(ctx, datos, 0, false, true);
  });
});

for (const [tipo, segundos, minutos, puntos, cesion] of [
  ["RETRASO_INGRESO", 1800, 30, 15, false],
  ["RETRASO_INGRESO", 1801, 30, 15, true],
  ["RETRASO_INGRESO", 2700, 45, 22.5, true],
  ["RETRASO_SALIDA", 1801, 30, 15, false],
  ["EXCESO_SHOW_BATERIA", 540, 1, 0.5, false],
]) {
  test(`P11: ${tipo} ${segundos} s, resolución y auditoría`, { skip: !url }, async () => {
    await conEdicion(async ctx => {
      const datos = { confirmar: true, operationId: randomUUID(), nocheId: ctx.noche1, comparsaId: ctx.comp,
        tipo, minutos, duracionRealSegundos: segundos, motivo: "Cronometraje", referenciaActa: "Acta 1" };
      if (tipo === "EXCESO_SHOW_BATERIA") {
        datos.rubroVersionId = ctx.rubroBateria;
        for (const duracionRealSegundos of [299, 480]) {
          assert.equal((await ctx.post("/penalizaciones", { ...datos, duracionRealSegundos })).status, 422);
        }
      }
      await comprobarResolucion(ctx, datos, puntos, cesion);
    });
  });
}

test("P6-28: V2.3 descuenta sin tope de 15 pts (40 min = 20 pts) mientras V1 conserva el tope histórico", { skip: !url }, async () => {
  await conEdicion(async ({ pool, post, edicion, noche1, comp }) => {
    const rIng = await post("/penalizaciones", {
      confirmar: true,
      operationId: randomUUID(),
      nocheId: noche1,
      comparsaId: comp,
      tipo: "RETRASO_INGRESO",
      minutos: 40,
      motivo: "Retraso grave de ingreso",
      referenciaActa: "Acta COC 10/2027",
    });
    assert.equal(rIng.status, 201);
    const pen = await rIng.json();
    assert.equal(pen.minutos, 40);
    assert.equal(pen.puntosDescuento, 20);
    assert.equal(pen.cedioTurno, true);

    const rSal = await post("/penalizaciones", {
      confirmar: true,
      operationId: randomUUID(),
      nocheId: noche1,
      comparsaId: comp,
      tipo: "RETRASO_SALIDA",
      minutos: 40,
      motivo: "Exceso de salida",
      referenciaActa: "Acta COC 11/2027",
    });
    assert.equal(rSal.status, 201);
    const sal = await rSal.json();
    assert.equal(sal.puntosDescuento, 20);
    assert.equal(sal.cedioTurno, false);

    // En BD V2.3 no acepta aplicar el tope viejo (15.00) a 40 minutos.
    await assert.rejects(
      pool.query(
        `INSERT INTO penalizacion
           (operation_id, edicion_id, noche_id, comparsa_id, tipo, minutos, puntos_descuento, cedio_turno, impide_premios_comparsa, motivo, referencia_acta, registrada_por)
         VALUES ($1,$2,$3,$4,'RETRASO_INGRESO',40,15.00,true,false,'Tope viejo','Acta X','esc')`,
        [randomUUID(), edicion, noche1, comp],
      ),
      { code: "23514" },
    );
  }, { versionMotor: "GOYA_2027_V2_3" });

  await conEdicion(async ({ pool, post, edicion, noche1, comp }) => {
    const r = await post("/penalizaciones", {
      confirmar: true,
      operationId: randomUUID(),
      nocheId: noche1,
      comparsaId: comp,
      tipo: "RETRASO_INGRESO",
      minutos: 40,
      motivo: "Retraso V1",
      referenciaActa: "Acta V1 10/2027",
    });
    assert.equal(r.status, 201);
    const pen = await r.json();
    assert.equal(pen.puntosDescuento, 15);
    assert.equal(pen.cedioTurno, true);

    // En BD V1 rechaza 20.00 para 40 min.
    await assert.rejects(
      pool.query(
        `INSERT INTO penalizacion
           (operation_id, edicion_id, noche_id, comparsa_id, tipo, minutos, puntos_descuento, cedio_turno, impide_premios_comparsa, motivo, referencia_acta, registrada_por)
         VALUES ($1,$2,$3,$4,'RETRASO_INGRESO',40,20.00,true,false,'Sin tope en V1','Acta X','esc')`,
        [randomUUID(), edicion, noche1, comp],
      ),
      { code: "23514" },
    );
  }, { versionMotor: "GOYA_2027_V1" });
});

test("P6-29: separa tiempo real de cesión de turno (>30 min) de minutos completos descontados (C4 provisional)", { skip: !url }, async () => {
  await conEdicion(async ({ post, noche1, comp }) => {
    const r3000 = await post("/penalizaciones", {
      confirmar: true,
      operationId: randomUUID(),
      nocheId: noche1,
      comparsaId: comp,
      tipo: "RETRASO_INGRESO",
      minutos: 30,
      duracionRealSegundos: 1800,
      motivo: "Exacto 30:00",
      referenciaActa: "Acta C4-1",
    });
    assert.equal(r3000.status, 201);
    const p3000 = await r3000.json();
    assert.equal(p3000.minutos, 30);
    assert.equal(p3000.puntosDescuento, 15);
    assert.equal(p3000.cedioTurno, false);
    assert.equal(p3000.duracionRealSegundos, 1800);
    assert.equal(p3000.criterioFraccionMinuto, "PROVISIONAL_C4_MINUTOS_COMPLETOS");

    const r3059 = await post("/penalizaciones", {
      confirmar: true,
      operationId: randomUUID(),
      nocheId: noche1,
      comparsaId: comp,
      tipo: "RETRASO_INGRESO",
      minutos: 30,
      duracionRealSegundos: 1859,
      motivo: "Exacto 30:59",
      referenciaActa: "Acta C4-2",
    });
    assert.equal(r3059.status, 201);
    const p3059 = await r3059.json();
    assert.equal(p3059.minutos, 30);
    assert.equal(p3059.puntosDescuento, 15);
    assert.equal(p3059.cedioTurno, true);
    assert.equal(p3059.duracionRealSegundos, 1859);

    const rIncoherente = await post("/penalizaciones", {
      confirmar: true,
      operationId: randomUUID(),
      nocheId: noche1,
      comparsaId: comp,
      tipo: "RETRASO_INGRESO",
      minutos: 31,
      duracionRealSegundos: 1859,
      motivo: "No coincide con minutos completos",
      referenciaActa: "Acta C4-3",
    });
    assert.equal(rIncoherente.status, 422);
  }, { versionMotor: "GOYA_2027_V2_3" });

  await conEdicion(async ({ post, noche1, comp }) => {
    const r = await post("/penalizaciones", {
      confirmar: true,
      operationId: randomUUID(),
      nocheId: noche1,
      comparsaId: comp,
      tipo: "RETRASO_INGRESO",
      minutos: 30,
      duracionRealSegundos: 1859,
      motivo: "No admitido en V1",
      referenciaActa: "Acta V1-C4",
    });
    assert.equal(r.status, 422);
  }, { versionMotor: "GOYA_2027_V1" });
});

test("P6-30: exceso de show se aplica solo a Batería una sola vez (10 min = 1 pt) y 4 min alerta sin sanción", { skip: !url }, async () => {
  const show4 = evaluarDuracionShowBateria(240);
  assert.equal(show4.sancionable, false);
  assert.equal(show4.alerta, "SHOW_BATERIA_INFERIOR_5_MIN");
  assert.equal(show4.puntosDescuento, 0);

  const show10 = evaluarDuracionShowBateria(600);
  assert.equal(show10.sancionable, true);
  assert.equal(show10.minutosExceso, 2);
  assert.equal(show10.puntosDescuento, 1);

  await conEdicion(async ({ pool, get, post, edicion, noche1, comp, sujComp, sujBat, rubroDiseno, rubroBateria, rubroBateriaHijo, esp1, pasada1, filaDiseno, filaBateria }) => {
    // Marcas de show de batería de 4:00 (240 s) generan alerta informativa en contexto.
    await pool.query(
      `INSERT INTO marca_desfile (operacion_id, edicion_id, pasada_id, comparsa_id, actor_id, version, tipo, observada_en) VALUES
         ($1, $4, $5, $6, 'com', 1, 'INGRESO', '2027-01-31T02:30:00.000Z'),
         ($2, $4, $5, $6, 'com', 2, 'INICIO_BATERIA', '2027-01-31T02:35:00.000Z'),
         ($3, $4, $5, $6, 'com', 3, 'FIN_BATERIA', '2027-01-31T02:39:00.000Z')`,
      [randomUUID(), randomUUID(), randomUUID(), edicion, pasada1, comp],
    );
    const ctx = await (await get("/penalizaciones/contexto")).json();
    assert.equal(ctx.alertasShowBateria.length, 1);
    assert.equal(ctx.alertasShowBateria[0].duracionSegundos, 240);
    assert.equal(ctx.alertasShowBateria[0].alerta, "SHOW_BATERIA_INFERIOR_5_MIN");
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM penalizacion")).rows[0].n, 0);

    // No permite sancionar 4:00.
    assert.equal((await post("/penalizaciones", {
      confirmar: true,
      operationId: randomUUID(),
      nocheId: noche1,
      comparsaId: comp,
      tipo: "EXCESO_SHOW_BATERIA",
      minutos: 1,
      duracionRealSegundos: 240,
      rubroVersionId: rubroBateria,
      motivo: "Show corto",
      referenciaActa: "Acta Corto",
    })).status, 422);

    // No permite aplicar exceso de show sobre un rubro que no es Batería.
    const rOtroRubro = await post("/penalizaciones", {
      confirmar: true,
      operationId: randomUUID(),
      nocheId: noche1,
      comparsaId: comp,
      tipo: "EXCESO_SHOW_BATERIA",
      minutos: 2,
      rubroVersionId: rubroDiseno,
      motivo: "Rubro equivocado",
      referenciaActa: "Acta Bat-Err",
    });
    assert.equal(rOtroRubro.status, 409);
    assert.equal((await rOtroRubro.json()).error, "rubro_penalizacion_invalido");

    // 10:00 en Batería descuenta 1.00 pt una sola vez.
    const rBat = await post("/penalizaciones", {
      confirmar: true,
      operationId: randomUUID(),
      nocheId: noche1,
      comparsaId: comp,
      tipo: "EXCESO_SHOW_BATERIA",
      minutos: 2,
      duracionRealSegundos: 600,
      rubroVersionId: rubroBateria,
      motivo: "Show de 10 minutos",
      referenciaActa: "Acta Bat-10",
    });
    assert.equal(rBat.status, 201);
    const pBat = await rBat.json();
    assert.equal(pBat.puntosDescuento, 1);

    const calc = calcularResultados2027V23({
      comparsas: [{ id: comp, nombre: "Aramí", categoria: "PRIMERA" }],
      sujetos: [
        { id: sujComp, comparsaId: comp, tipoSujeto: "COMPARSA", nombre: "Aramí" },
        { id: sujBat, comparsaId: comp, tipoSujeto: "BATERIA", nombre: "Batería Aramí" },
      ],
      rubros: [
        { id: rubroDiseno, codigo: "diseno_e_interpretacion", nombre: "Diseño e Interpretación", tipoSujeto: "COMPARSA", evaluable: true, sumaAComparsa: true, modalidadCalculo: "FIJO_GENERAL", padreId: null },
        { id: rubroBateria, codigo: "bateria", nombre: "Batería", tipoSujeto: "BATERIA", evaluable: true, sumaAComparsa: true, modalidadCalculo: "FIJO_GENERAL", padreId: null },
        { id: rubroBateriaHijo, codigo: "armonia", nombre: "Armonía", tipoSujeto: "BATERIA", evaluable: true, sumaAComparsa: true, modalidadCalculo: null, padreId: rubroBateria },
      ],
      noches: [noche1],
      puntajes: [
        { nocheId: noche1, especialidadId: esp1, filaId: filaDiseno, rubroVersionId: rubroDiseno, sujetoId: sujComp, comparsaId: comp, valor: 5, noPresentado: false },
        { nocheId: noche1, especialidadId: esp1, filaId: filaBateria, rubroVersionId: rubroBateriaHijo, sujetoId: sujBat, comparsaId: comp, valor: 5, noPresentado: false },
      ],
      penalizaciones: [
        { tipo: "EXCESO_SHOW_BATERIA", comparsaId: comp, rubroVersionId: rubroBateria, puntosDescuento: 1, impidePremiosComparsa: false },
      ],
      parametros: {
        categoriasGenerales: ["PRIMERA"],
        escenarioC1: { seleccionNominado: "MEJOR_POR_NOCHE", acumulacionIndividuales: "PROMEDIO_NOCHES" },
        divisorNochesSuspendidasC3: "NOCHES_VALIDAS",
      },
    });
    assert.equal(calc.resultadosComparsa[0].descuentoRubros, 1);
    assert.equal(calc.resultadosComparsa[0].descuentoGeneral, 0);
    assert.equal(calc.resultadosComparsa[0].puntajeTotal, 9);
    assert.equal(calc.resultadosComparsa[0].detalle.generalesBruto, 10);
  }, { versionMotor: "GOYA_2027_V2_3" });
});

test("P6-31: exige referencia al acta, rechaza adjuntos y sanciones económicas, es idempotente y audita anulación", { skip: !url }, async () => {
  await conEdicion(async ({ pool, post, noche1, comp }) => {
    const op = randomUUID();
    const base = {
      confirmar: true,
      operationId: op,
      nocheId: noche1,
      comparsaId: comp,
      tipo: "RETRASO_SALIDA",
      minutos: 4,
      motivo: "Demora de salida",
      referenciaActa: "Acta COC 20/2027",
    };

    assert.equal((await post("/penalizaciones", { ...base, referenciaActa: "   " })).status, 400);
    const rAdj = await post("/penalizaciones", { ...base, operationId: randomUUID(), adjunto: "acta.pdf" });
    assert.equal(rAdj.status, 400);
    assert.equal((await rAdj.json()).error, "adjuntos_no_permitidos");

    const rEco = await post("/penalizaciones", { ...base, operationId: randomUUID(), tipo: "MULTA", monto: 50000 });
    assert.equal(rEco.status, 400);
    assert.equal((await rEco.json()).error, "sancion_economica_no_permitida");

    const r1 = await post("/penalizaciones", base);
    assert.equal(r1.status, 201);
    const creada = await r1.json();

    // Idempotente: no duplica fila ni auditoría.
    const r2 = await post("/penalizaciones", base);
    assert.equal(r2.status, 200);
    assert.equal((await r2.json()).id, creada.id);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM penalizacion")).rows[0].n, 1);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM auditoria WHERE operacion = 'penalizacion_registrada'")).rows[0].n, 1);

    // Anulación auditada append-only.
    const rAnul = await post(`/penalizaciones/${creada.id}/anular`, {
      confirmar: true,
      motivoAnulacion: "Error de cronometraje ratificado",
      referenciaActaAnulacion: "Acta COC 21/2027",
    });
    assert.equal(rAnul.status, 200);
    const anulada = await rAnul.json();
    assert.equal(anulada.estado, "ANULADA");
    assert.equal(anulada.anulacion.referenciaActa, "Acta COC 21/2027");
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM auditoria WHERE operacion = 'penalizacion_anulada'")).rows[0].n, 1);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM puntaje_recibido")).rows[0].n, 0);
  }, { versionMotor: "GOYA_2027_V2_3" });
});
