import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { crearRutasAdminPadron } from "../../../src/modules/padron/admin-padron.routes.js";
import { crearRutasAdminEdiciones } from "../../../src/modules/ediciones/admin-ediciones.routes.js";
import { crearRutasEscribano } from "../../../src/modules/escribano/escribano.routes.js";
import { recibirPlanilla } from "../../../src/modules/votacion/recepcion-planillas.js";
import { cerrarEdicion, suspenderNoche } from "../../../src/modules/escribano/cierres.js";
import {
  abrirEscrutinio,
  calcularResultadosEdicion,
} from "../../../src/modules/resultados/resultados.js";
import { calcularResultados2027V23 } from "../../../src/modules/resultados/resultados.engine.js";
import { manejarErrores } from "../../../src/http/manejo-errores.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

// Pruebas de aceptación P4 (tareas 20–23):
// 20. Ausencia explícita (0), celda incompleta y atributo presentado.
// 21. Sustitución justificada por jornada y rubro con auditoría y supervisión del Escribano (respeta C2 y C5).
// 22. Separación entre elegibilidad personal y aporte válido a la comparsa (respeta C2).
// 23. Exclusión de jornada suspendida para todas las comparsas sin promover otra (respeta C3).

const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";

const admin = "u-admin-p4";
const escribano = "u-escribano-p4";
const j1 = "u-j1-p4";

const ESCENARIO_A = {
  seleccionNominado: "MEJOR_POR_NOCHE",
  acumulacionIndividuales: "PROMEDIO_NOCHES",
};

async function prepararActores(pool) {
  await pool.query(
    `INSERT INTO usuario (id, nombre, correo, correo_verificado) VALUES
       ($1, 'Admin P4', 'admin-p4@example.test', true),
       ($2, 'Escribano P4', 'escribano-p4@example.test', true),
       ($3, 'Jurado 1 P4', 'j1-p4@example.test', true)`,
    [admin, escribano, j1],
  );
  await pool.query(
    `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
     SELECT $1, id, NULL, true FROM rol WHERE codigo = 'ADMINISTRADOR'`,
    [admin],
  );
  for (const [u, r] of [[escribano, "ESCRIBANO"], [j1, "JURADO"]]) {
    await pool.query(
      `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
       SELECT $1, id, $3, false FROM rol WHERE codigo = $2`,
      [u, r, admin],
    );
  }
}

function crearAppP4(pool) {
  const obtenerSesion = async (request) => {
    const id = request.headers["x-usuario-prueba"];
    return id ? { user: { id } } : null;
  };
  const app = express();
  app.use("/api/admin/ediciones", crearRutasAdminEdiciones({ pool, obtenerSesion }));
  app.use("/api/admin/ediciones", crearRutasAdminPadron({ pool, obtenerSesion }));
  app.use("/api/escribano", crearRutasEscribano({ pool, obtenerSesion }));
  app.use(manejarErrores);
  return app;
}

async function conServidor(pool, run) {
  const server = crearAppP4(pool).listen(0, "127.0.0.1");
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

async function prepararEdicionV23Base(pool, { abrirNoche1 = false, cerrarNoche1 = false } = {}) {
  const edicionId = randomUUID();
  const versionId = randomUUID();
  const espId = randomUUID();
  const compA = randomUUID();
  const compB = randomUUID();
  const pA = randomUUID();
  const pB = randomUUID();
  const sujA = randomUUID();
  const sujB = randomUUID();
  const sujGrupoA = randomUUID();
  const rubroIndId = randomUUID();
  const rubroGrupoId = randomUUID();
  const filaA = randomUUID();
  const filaB = randomUUID();
  const filaGrupoA = randomUUID();

  await pool.query(
    `INSERT INTO edicion (id, nombre, anio, version_motor, version_plantilla, estado, creada_por)
     VALUES ($1, 'Goya 2027 P4', 2027, 'GOYA_2027_V2_3', 'GOYA_2027_V2_3', 'CONFIGURING', $2)`,
    [edicionId, admin],
  );
  await pool.query(
    `INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por)
     VALUES ($1, $2, 1, 'BORRADOR', 'GOYA_2027_V2_3', $3)`,
    [versionId, edicionId, admin],
  );
  await pool.query("INSERT INTO escala_puntaje_version (version_id, edicion_id, minimo, maximo) VALUES ($1, $2, 1, 5)", [versionId, edicionId]);
  await pool.query("INSERT INTO especialidad (id, edicion_id, codigo, nombre, orden) VALUES ($1, $2, 'J1', 'Baile', 1)", [espId, edicionId]);
  await pool.query(
    "INSERT INTO comparsa (id, edicion_id, categoria, nombre) VALUES ($1, $3, 'PRIMERA', 'Aramí'), ($2, $3, 'PRIMERA', 'Aymará')",
    [compA, compB, edicionId],
  );
  await pool.query(
    "INSERT INTO participante (id, edicion_id, nombre_completo) VALUES ($1, $3, 'Sofía Titular'), ($2, $3, 'Laura Rival')",
    [pA, pB, edicionId],
  );
  await pool.query(
    `INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, participante_id, nombre, cantidad_integrantes) VALUES
       ($1, $4, $5, 'PERSONA', $7, NULL, NULL),
       ($2, $4, $6, 'PERSONA', $8, NULL, NULL),
       ($3, $4, $5, 'GRUPO', NULL, 'Grupo Estelar', 5)`,
    [sujA, sujB, sujGrupoA, edicionId, compA, compB, pA, pB],
  );
  await pool.query(
    `INSERT INTO rubro_version (id, edicion_id, version_id, codigo, nombre, tipo_sujeto, tipo_rubro, nominados_maximos_por_comparsa, orden, evaluable, modalidad_calculo, suma_a_comparsa, permite_no_presentado) VALUES
       ($1, $3, $4, 'reina_de_comparsa', 'Reina de comparsa', 'PERSONA', 'NOMINATIVO', NULL, 1, true, 'FIJO_INDIVIDUAL', true, true),
       ($2, $3, $4, 'mejor_grupo', 'Mejor Grupo', 'GRUPO', 'ALEATORIO', 4, 2, true, 'ALEATORIO', false, true)`,
    [rubroIndId, rubroGrupoId, edicionId, versionId],
  );
  await pool.query(
    "INSERT INTO rubro_especialidad (edicion_id, rubro_version_id, especialidad_id) VALUES ($1, $2, $4), ($1, $3, $4)",
    [edicionId, rubroIndId, rubroGrupoId, espId],
  );
  await pool.query(
    `INSERT INTO fila_planilla (id, edicion_id, especialidad_id, rubro_version_id, sujeto_id, orden, origen) VALUES
       ($1, $4, $5, $6, $8, 1, 'GENERADA'),
       ($2, $4, $5, $6, $9, 2, 'GENERADA'),
       ($3, $4, $5, $7, $10, 3, 'GENERADA')`,
    [filaA, filaB, filaGrupoA, edicionId, espId, rubroIndId, rubroGrupoId, sujA, sujB, sujGrupoA],
  );

  const noches = [];
  for (const orden of [1, 2, 3]) {
    const nId = randomUUID();
    const aId = randomUUID();
    noches.push({ orden, nId, aId });
    await pool.query(
      "INSERT INTO noche (id, edicion_id, orden, nombre, tipo, cuenta_para_puntaje) VALUES ($1, $2, $3, $4, 'COMPETENCIA', true)",
      [nId, edicionId, orden, `Noche ${orden}`],
    );
    await pool.query(
      "INSERT INTO orden_presentacion (edicion_id, noche_id, comparsa_id, orden_presentacion) VALUES ($1, $2, $3, 1), ($1, $2, $4, 2)",
      [edicionId, nId, compA, compB],
    );
    await pool.query(
      "INSERT INTO configuracion_planilla_noche (edicion_id, version_id, noche_id, especialidad_id) VALUES ($1, $2, $3, $4)",
      [edicionId, versionId, nId, espId],
    );
    await pool.query(
      `INSERT INTO configuracion_planilla_noche_fila (edicion_id, version_id, noche_id, especialidad_id, fila_id, rubro_id, orden) VALUES
         ($1, $2, $3, $4, $5, $8, 1),
         ($1, $2, $3, $4, $6, $8, 2),
         ($1, $2, $3, $4, $7, $9, 3)`,
      [edicionId, versionId, nId, espId, filaA, filaB, filaGrupoA, rubroIndId, rubroGrupoId],
    );
    await pool.query(
      "INSERT INTO asignacion_jurado (id, edicion_id, jurado_id, noche_id, especialidad_id, creada_por) VALUES ($1, $2, $3, $4, $5, $6)",
      [aId, edicionId, j1, nId, espId, admin],
    );
  }

  if (abrirNoche1) {
    await pool.query("UPDATE edicion SET estado = 'OPEN', abierta_por = $2, abierta_en = now() WHERE id = $1", [edicionId, admin]);
    await pool.query("UPDATE version_reglamento SET estado = 'PUBLICADA', publicada_por = $2, publicada_en = now() WHERE id = $1", [versionId, admin]);
    await pool.query("UPDATE version_reglamento SET estado = 'CONGELADA', congelada_en = now() WHERE id = $1", [versionId]);
    const n1 = noches[0];
    await pool.query("UPDATE noche SET estado = 'OPEN', abierta_en = now() WHERE id = $1", [n1.nId]);
    const { rows: [inst] } = await pool.query(
      "INSERT INTO instantanea_planillas_esperadas (edicion_id, noche_id, version_id, congelada_en, filas_configuradas) VALUES ($1, $2, $3, now(), true) RETURNING id",
      [edicionId, n1.nId, versionId],
    );
    await pool.query(
      "INSERT INTO instantanea_planilla_esperada_detalle (instantanea_id, edicion_id, noche_id, asignacion_id) VALUES ($1, $2, $3, $4)",
      [inst.id, edicionId, n1.nId, n1.aId],
    );
    if (cerrarNoche1) {
      await recibirPlanilla(pool, j1, {
        operationId: randomUUID(),
        asignacionId: n1.aId,
        versionId,
        puntajes: [
          { filaId: filaA, valor: 5, noPresentado: false },
          { filaId: filaB, valor: 4, noPresentado: false },
          { filaId: filaGrupoA, valor: 5, noPresentado: false },
        ],
      });
      await pool.query("UPDATE noche SET estado = 'CLOSED', cerrada_por = $2 WHERE id = $1", [n1.nId, escribano]);
    }
  }

  return {
    edicionId, versionId, espId, compA, compB, pA, pB, sujA, sujB, sujGrupoA,
    rubroIndId, rubroGrupoId, filaA, filaB, filaGrupoA, noches,
  };
}

test("P4-20: distingue ausencia explícita (0), celda incompleta y atributo presentado", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararActores(pool);
    const fx = await prepararEdicionV23Base(pool, { abrirNoche1: true });
    const n1 = fx.noches[0];

    // Celda vacía (null), omitida, (0, false) o (3, true) se rechazan como puntajes_invalidos
    for (const puntajesInvalidos of [
      [
        { filaId: fx.filaA, valor: null, noPresentado: false },
        { filaId: fx.filaB, valor: 4, noPresentado: false },
        { filaId: fx.filaGrupoA, valor: 5, noPresentado: false },
      ],
      [
        { filaId: fx.filaB, valor: 4, noPresentado: false },
        { filaId: fx.filaGrupoA, valor: 5, noPresentado: false },
      ],
      [
        { filaId: fx.filaA, valor: 0, noPresentado: false },
        { filaId: fx.filaB, valor: 4, noPresentado: false },
        { filaId: fx.filaGrupoA, valor: 5, noPresentado: false },
      ],
      [
        { filaId: fx.filaA, valor: 3, noPresentado: true },
        { filaId: fx.filaB, valor: 4, noPresentado: false },
        { filaId: fx.filaGrupoA, valor: 5, noPresentado: false },
      ],
    ]) {
      await assert.rejects(
        () => recibirPlanilla(pool, j1, {
          operationId: randomUUID(),
          asignacionId: n1.aId,
          versionId: fx.versionId,
          puntajes: puntajesInvalidos,
        }),
        (err) => err.codigo === "puntajes_invalidos",
      );
    }

    // Ausencia explícita (0, true) solo en filaA conserva filaB (4) y filaGrupoA (5)
    const recibida = await recibirPlanilla(pool, j1, {
      operationId: randomUUID(),
      asignacionId: n1.aId,
      versionId: fx.versionId,
      puntajes: [
        { filaId: fx.filaA, valor: 0, noPresentado: true },
        { filaId: fx.filaB, valor: 4, noPresentado: false },
        { filaId: fx.filaGrupoA, valor: 5, noPresentado: false },
      ],
    });
    assert.equal(recibida.acuse.estado, "RECIBIDA");
  });
});

test("P4-21: sustitución justificada por jornada y rubro con auditoría, RBAC, C2, C5 y supervisión del Escribano", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararActores(pool);
    const fx = await prepararEdicionV23Base(pool, { abrirNoche1: true, cerrarNoche1: true });
    const [n1, n2] = fx.noches;

    await conServidor(pool, async (base) => {
      const cuerpo = {
        nocheId: n2.nId,
        comparsaId: fx.compA,
        rubroVersionId: fx.rubroIndId,
        titularSujetoId: fx.sujA,
        sustitutoNombre: "Valentina Reemplazo",
        motivo: "Lesión certificada por fuerza mayor",
        respaldo: "CERT-MED-2027-014",
      };

      // RBAC: jurado y escribano no pueden registrar
      assert.equal((await pedir(base, `/api/admin/ediciones/${fx.edicionId}/sustituciones`, { metodo: "POST", usuario: j1, cuerpo })).status, 403);
      assert.equal((await pedir(base, `/api/admin/ediciones/${fx.edicionId}/sustituciones`, { metodo: "POST", usuario: escribano, cuerpo })).status, 403);

      // C5: rechaza en noche ya cerrada (n1)
      const enCerrada = await pedir(base, `/api/admin/ediciones/${fx.edicionId}/sustituciones`, {
        metodo: "POST",
        usuario: admin,
        cuerpo: { ...cuerpo, nocheId: n1.nId },
      });
      assert.equal(enCerrada.status, 409);
      assert.equal(enCerrada.cuerpo.error, "sustitucion_noche_no_draft");

      // C2: rechaza sustitución de GRUPO
      const enGrupo = await pedir(base, `/api/admin/ediciones/${fx.edicionId}/sustituciones`, {
        metodo: "POST",
        usuario: admin,
        cuerpo: { ...cuerpo, rubroVersionId: fx.rubroGrupoId, titularSujetoId: fx.sujGrupoA },
      });
      assert.equal(enGrupo.status, 409);
      assert.equal(enGrupo.cuerpo.error, "sustitucion_solo_persona");

      // Alta válida en Noche 2 (DRAFT)
      const alta = await pedir(base, `/api/admin/ediciones/${fx.edicionId}/sustituciones`, {
        metodo: "POST",
        usuario: admin,
        cuerpo,
      });
      assert.equal(alta.status, 201);
      assert.equal(alta.cuerpo.titularSujetoId, fx.sujA);
      assert.equal(alta.cuerpo.sustitutoNombre, "Valentina Reemplazo");
      assert.equal(alta.cuerpo.supervisadoPor, null);

      // Noche 1 conserva intactos sus puntajes recibidos
      const notasN1 = await pool.query(
        `SELECT pr.fila_id, pr.valor FROM puntaje_recibido pr
           JOIN planilla_recibida p ON p.id = pr.planilla_id
          WHERE p.asignacion_id = $1 ORDER BY pr.fila_id`,
        [n1.aId],
      );
      assert.equal(notasN1.rowCount, 3);
      assert.equal(notasN1.rows.find((r) => r.fila_id === fx.filaA).valor, 5);

      // Auditoría de registro
      const auditReg = await pool.query(
        "SELECT actor_id, operacion FROM auditoria WHERE edicion_id = $1 AND operacion = 'sustitucion_participante_registrada'",
        [fx.edicionId],
      );
      assert.equal(auditReg.rowCount, 1);
      assert.equal(auditReg.rows[0].actor_id, admin);

      // Admin no puede supervisar; Escribano sí consulta y supervisa
      const rutaSup = `/api/escribano/ediciones/${fx.edicionId}/sustituciones/${alta.cuerpo.id}/supervisar`;
      assert.equal((await pedir(base, rutaSup, { metodo: "POST", usuario: admin, cuerpo: { confirmar: true } })).status, 403);

      const listaEsc = await pedir(base, `/api/escribano/ediciones/${fx.edicionId}/sustituciones`, { usuario: escribano });
      assert.equal(listaEsc.status, 200);
      assert.equal(listaEsc.cuerpo.items.length, 1);

      const sinConf = await pedir(base, rutaSup, { metodo: "POST", usuario: escribano, cuerpo: { observacionEscribano: "OK" } });
      assert.equal(sinConf.status, 400);

      const sup = await pedir(base, rutaSup, {
        metodo: "POST",
        usuario: escribano,
        cuerpo: { confirmar: true, observacionEscribano: "Verificado en acta N° 12" },
      });
      assert.equal(sup.status, 200);
      assert.equal(sup.cuerpo.supervisadoPor, escribano);
      assert.equal(sup.cuerpo.observacionEscribano, "Verificado en acta N° 12");

      // Idempotencia y conflicto al cambiar observación
      const supRep = await pedir(base, rutaSup, {
        metodo: "POST",
        usuario: escribano,
        cuerpo: { confirmar: true, observacionEscribano: "Verificado en acta N° 12" },
      });
      assert.equal(supRep.status, 200);

      const supDiff = await pedir(base, rutaSup, {
        metodo: "POST",
        usuario: escribano,
        cuerpo: { confirmar: true, observacionEscribano: "Otra observación" },
      });
      assert.equal(supDiff.status, 409);
      assert.equal(supDiff.cuerpo.error, "sustitucion_ya_supervisada");

      // Inmutabilidad append-only en BD
      await assert.rejects(
        () => pool.query("UPDATE sustitucion_participante SET motivo = 'Alterado' WHERE id = $1", [alta.cuerpo.id]),
        (err) => err.code === "23514",
      );
      await assert.rejects(
        () => pool.query("DELETE FROM sustitucion_participante WHERE id = $1", [alta.cuerpo.id]),
        (err) => err.code === "23514",
      );

      // Compatible con eliminación completa de la edición
      const del = await pedir(base, `/api/admin/ediciones/${fx.edicionId}`, {
        metodo: "DELETE",
        usuario: admin,
        cuerpo: { confirmar: true },
      });
      assert.equal(del.status, 204);
    });
  });
});

test("P4-22: separa elegibilidad personal (ausencia/sustitución) de aportes válidos a la comparsa y respeta C2", () => {
  const noches = ["n1", "n2", "n3"];
  const comparsas = [
    { id: "A", categoria: "PRIMERA" },
    { id: "B", categoria: "PRIMERA" },
    { id: "C", categoria: "PRIMERA" },
  ];
  const sujetos = [
    { id: "pA", comparsaId: "A", tipoSujeto: "PERSONA" },
    { id: "pB", comparsaId: "B", tipoSujeto: "PERSONA" },
    { id: "pC", comparsaId: "C", tipoSujeto: "PERSONA" },
    { id: "gA", comparsaId: "A", tipoSujeto: "GRUPO" },
  ];
  const rubros = [
    { id: "reina", codigo: "reina_de_comparsa", tipoSujeto: "PERSONA", tipoRubro: "NOMINATIVO", modalidadCalculo: "FIJO_INDIVIDUAL", sumaAComparsa: true, evaluable: true },
    { id: "grupo", codigo: "mejor_grupo", tipoSujeto: "GRUPO", tipoRubro: "ALEATORIO", modalidadCalculo: "ALEATORIO", sumaAComparsa: false, evaluable: true },
  ];
  const puntajes = [];
  const add = (r, s, c, n, v, e = "J1") => puntajes.push({ filaId: `${r}:${s}:${e}`, rubroVersionId: r, sujetoId: s, comparsaId: c, nocheId: n, especialidadId: e, valor: v, noPresentado: v === 0 });
  // pA (sustituida en n2): [5, 4, 5] => avg 4.66; comparsa A conserva 4.66 + grupo 5
  [5, 4, 5].forEach((v, i) => add("reina", "pA", "A", noches[i], v));
  // pB (presente 3 noches): [4, 4, 4] => avg 4.00; elegible => gana posicion 1
  [4, 4, 4].forEach((v, i) => add("reina", "pB", "B", noches[i], v));
  // pC (ausente en n2): [5, 0, 5] => avg 3.33; inelegible por ausencia
  [5, 0, 5].forEach((v, i) => add("reina", "pC", "C", noches[i], v));
  // gA (colectivo, C2): no se infiere asistencia personal
  [5, 5, 5].forEach((v, i) => add("grupo", "gA", "A", noches[i], v));

  const res = calcularResultados2027V23({
    comparsas,
    sujetos,
    rubros,
    noches,
    puntajes,
    sustituciones: [{ nocheId: "n2", rubroVersionId: "reina", titularSujetoId: "pA" }],
    penalizaciones: [],
    parametros: { categoriasGenerales: ["PRIMERA"], maxCarrosComparsa: 1, escenarioC1: ESCENARIO_A },
  });

  // Comparsa A conserva aporte de las 3 noches (14/3 + 5 = 9.66)
  assert.equal(res.resultadosComparsa.find((c) => c.comparsaId === "A").puntajeTotal, 9.66);

  // Ranking personal de reina: pB es 1 (única elegible), pA y pC quedan detrás como inelegibles
  const rReina = res.resultadosRubroSujeto.filter((r) => r.rubroVersionId === "reina");
  const itemA = rReina.find((r) => r.sujetoId === "pA");
  const itemB = rReina.find((r) => r.sujetoId === "pB");
  const itemC = rReina.find((r) => r.sujetoId === "pC");
  assert.equal(itemB.posicion, 1);
  assert.equal(itemB.detalle.elegiblePremio, true);
  assert.equal(itemA.posicion, 2);
  assert.equal(itemA.detalle.elegiblePremio, false);
  assert.equal(itemA.detalle.motivoInelegibilidad, "SUSTITUCION_EN_JORNADA");
  assert.equal(itemC.detalle.elegiblePremio, false);
  assert.equal(itemC.detalle.motivoInelegibilidad, "AUSENCIA_EN_JORNADA");

  // Colectivo (C2): elegiblePremio = true
  const itemG = res.resultadosRubroSujeto.find((r) => r.rubroVersionId === "grupo");
  assert.equal(itemG.detalle.elegiblePremio, true);
});

test("P4-23: excluye jornada suspendida para todas las comparsas sin promover otra y respeta C3", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararActores(pool);
    const fx = await prepararEdicionV23Base(pool, { abrirNoche1: true, cerrarNoche1: true });
    const [, n2, n3] = fx.noches;

    // Abrir Noche 2, recibir planilla y suspenderla por fuerza mayor
    await pool.query("UPDATE noche SET estado = 'OPEN', abierta_en = now() WHERE id = $1", [n2.nId]);
    const { rows: [inst2] } = await pool.query(
      "INSERT INTO instantanea_planillas_esperadas (edicion_id, noche_id, version_id, congelada_en, filas_configuradas) VALUES ($1, $2, $3, now(), true) RETURNING id",
      [fx.edicionId, n2.nId, fx.versionId],
    );
    await pool.query(
      "INSERT INTO instantanea_planilla_esperada_detalle (instantanea_id, edicion_id, noche_id, asignacion_id) VALUES ($1, $2, $3, $4)",
      [inst2.id, fx.edicionId, n2.nId, n2.aId],
    );
    await recibirPlanilla(pool, j1, {
      operationId: randomUUID(),
      asignacionId: n2.aId,
      versionId: fx.versionId,
      puntajes: [
        { filaId: fx.filaA, valor: 1, noPresentado: false },
        { filaId: fx.filaB, valor: 1, noPresentado: false },
        { filaId: fx.filaGrupoA, valor: 1, noPresentado: false },
      ],
    });
    const susp = await suspenderNoche(pool, {
      edicionId: fx.edicionId,
      nocheId: n2.nId,
      actorId: escribano,
      motivo: "Tormenta eléctrica",
      referenciaActa: "ACTA-SUSP-2027-02",
    });
    assert.equal(susp.estado, "suspendida");

    // La planilla parcial de Noche 2 se conserva en solo lectura
    assert.equal((await pool.query("SELECT 1 FROM planilla_recibida WHERE asignacion_id = $1", [n2.aId])).rowCount, 1);

    // No se puede crear 4ª noche ni premiación para reemplazarla
    await assert.rejects(
      () => pool.query("INSERT INTO noche (edicion_id, orden, nombre, tipo) VALUES ($1, 4, 'Extra', 'COMPETENCIA')", [fx.edicionId]),
      (err) => err.message === "LIMITE_NOCHES_COMPETITIVAS",
    );
    await assert.rejects(
      () => pool.query("INSERT INTO noche (edicion_id, orden, nombre, tipo) VALUES ($1, 4, 'Premiación', 'PREMIACION')", [fx.edicionId]),
      (err) => err.message === "PREMIACION_NO_ADMITIDA",
    );

    // Cerrar Noche 3 (con notas distintas a Noche 2: A=3, B=5, Grupo=3)
    await pool.query("UPDATE noche SET estado = 'OPEN', abierta_en = now() WHERE id = $1", [n3.nId]);
    const { rows: [inst3] } = await pool.query(
      "INSERT INTO instantanea_planillas_esperadas (edicion_id, noche_id, version_id, congelada_en, filas_configuradas) VALUES ($1, $2, $3, now(), true) RETURNING id",
      [fx.edicionId, n3.nId, fx.versionId],
    );
    await pool.query(
      "INSERT INTO instantanea_planilla_esperada_detalle (instantanea_id, edicion_id, noche_id, asignacion_id) VALUES ($1, $2, $3, $4)",
      [inst3.id, fx.edicionId, n3.nId, n3.aId],
    );
    await recibirPlanilla(pool, j1, {
      operationId: randomUUID(),
      asignacionId: n3.aId,
      versionId: fx.versionId,
      puntajes: [
        { filaId: fx.filaA, valor: 3, noPresentado: false },
        { filaId: fx.filaB, valor: 5, noPresentado: false },
        { filaId: fx.filaGrupoA, valor: 3, noPresentado: false },
      ],
    });
    await pool.query("UPDATE noche SET estado = 'CLOSED', cerrada_por = $2 WHERE id = $1", [n3.nId, escribano]);

    // Cierre total y apertura de escrutinio funcionan sin Noche 2
    const cierre = await cerrarEdicion(pool, { edicionId: fx.edicionId, actorId: escribano });
    assert.equal(cierre.estado, "cerrada");
    await abrirEscrutinio(pool, { edicionId: fx.edicionId, actorId: escribano });

    const fixture = {
      edicionId: fx.edicionId, versionId: fx.versionId, motor: "GOYA_2027_V2_3",
      revision: "ensayo-P4", escenarioC1: ESCENARIO_A,
      autoridad: "COC simulada", fechaRatificacion: "2027-01-01", referenciaActa: "Prueba P4",
    };
    // El divisor enviado por el cliente no resuelve C3.
    await assert.rejects(
      () => calcularResultadosEdicion(pool, {
        edicionId: fx.edicionId,
        actorId: escribano,
        datos: { escenarioC1: ESCENARIO_A, divisorNochesSuspendidasC3: "NOCHES_VALIDAS" },
      }, [fixture]),
      (err) => err.codigo === "regla_pendiente_c3",
    );

    // Con divisorNochesSuspendidasC3: "NOCHES_VALIDAS" -> excluye Noche 2 para TODAS las comparsas
    const snap = await calcularResultadosEdicion(pool, {
      edicionId: fx.edicionId,
      actorId: escribano,
    }, [{ ...fixture, divisorNochesSuspendidasC3: "NOCHES_VALIDAS" }]);
    // Noche 1: A=5, B=4, Grupo=5. Noche 3: A=3, B=5, Grupo=3. (Noche 2 = 1 excluida)
    // A: reina avg(5,3)=4 + grupo avg(5,3)=4 => 8
    // B: reina avg(4,5)=4.5 => 4.5
    assert.equal(snap.comparsas.find((c) => c.comparsa.id === fx.compA).puntajeTotal, 8);
    assert.equal(snap.comparsas.find((c) => c.comparsa.id === fx.compB).puntajeTotal, 4.5);
  });
});
