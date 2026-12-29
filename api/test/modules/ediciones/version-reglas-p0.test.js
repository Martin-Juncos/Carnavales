import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { crearRutasAdminEdiciones } from "../../../src/modules/ediciones/admin-ediciones.routes.js";
import { crearRutasAdminApertura } from "../../../src/modules/ediciones/admin-apertura.routes.js";
import { crearRutasAdminReglamento } from "../../../src/modules/reglamento/admin-reglamento.routes.js";
import { crearRutasEscribano } from "../../../src/modules/escribano/escribano.routes.js";
import { crearRutasResultados } from "../../../src/modules/resultados/resultados.routes.js";
import { manejarErrores } from "../../../src/http/manejo-errores.js";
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

function crearApp(pool) {
  const obtenerSesion = async (request) => {
    const id = request.headers["x-usuario-prueba"];
    return id ? { user: { id } } : null;
  };
  const app = express();
  app.use("/api/admin/ediciones", crearRutasAdminEdiciones({ pool, obtenerSesion }));
  app.use("/api/admin/ediciones", crearRutasAdminApertura({ pool, obtenerSesion }));
  app.use("/api/admin/ediciones", crearRutasAdminReglamento({ pool, obtenerSesion }));
  app.use("/api/escribano", crearRutasEscribano({ pool, obtenerSesion }));
  app.use("/api/resultados", crearRutasResultados({ pool, obtenerSesion }));
  app.use(manejarErrores);
  return app;
}

async function conServidor(pool, run) {
  const server = crearApp(pool).listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await run(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function pedir(base, ruta, { metodo = "GET", usuario, cuerpo } = {}) {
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

async function prepararEdicionConPlanillas(pool, {
  edicionId,
  versionId,
  nochesOrdenes = [1, 2, 3],
  cerrarNoches = [],
  nota = 4,
  conModalidad = true,
  abrir = true,
}) {
  const especialidadId = randomUUID();
  const comparsaId = randomUUID();
  const sujetoId = randomUUID();
  const rubroId = randomUUID();
  const filaId = randomUUID();
  const noches = [];

  await pool.query(
    "INSERT INTO escala_puntaje_version (version_id, edicion_id, minimo, maximo) VALUES ($1, $2, 1, 5)",
    [versionId, edicionId],
  );
  await pool.query(
    "INSERT INTO especialidad (id, edicion_id, codigo, nombre, orden) VALUES ($1, $2, 'J1', 'Baile', 1)",
    [especialidadId, edicionId],
  );
  await pool.query(
    "INSERT INTO comparsa (id, edicion_id, categoria, nombre) VALUES ($1, $2, 'PRIMERA', 'Aymara')",
    [comparsaId, edicionId],
  );
  await pool.query(
    "INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, nombre) VALUES ($1, $2, $3, 'COMPARSA', 'Aymara')",
    [sujetoId, edicionId, comparsaId],
  );
  await pool.query(
    `INSERT INTO rubro_version (id, edicion_id, version_id, codigo, nombre, tipo_sujeto, tipo_rubro, orden, evaluable, modalidad_calculo, suma_a_comparsa)
     VALUES ($1, $2, $3, 'R1', 'General', 'COMPARSA', 'NOMINATIVO', 1, true, $4, true)`,
    [rubroId, edicionId, versionId, conModalidad ? "FIJO_GENERAL" : null],
  );
  await pool.query(
    "INSERT INTO rubro_especialidad (edicion_id, rubro_version_id, especialidad_id) VALUES ($1, $2, $3)",
    [edicionId, rubroId, especialidadId],
  );
  await pool.query(
    `INSERT INTO fila_planilla (id, edicion_id, especialidad_id, rubro_version_id, sujeto_id, orden, origen)
     VALUES ($1, $2, $3, $4, $5, 1, 'GENERADA')`,
    [filaId, edicionId, especialidadId, rubroId, sujetoId],
  );

  for (const orden of nochesOrdenes) {
    const nocheId = randomUUID();
    const asignacionId = randomUUID();
    noches.push({ orden, nocheId, asignacionId });
    await pool.query(
      "INSERT INTO noche (id, edicion_id, orden, nombre, tipo, cuenta_para_puntaje) VALUES ($1, $2, $3, $4, 'COMPETENCIA', true)",
      [nocheId, edicionId, orden, `Noche ${orden}`],
    );
    await pool.query(
      "INSERT INTO orden_presentacion (edicion_id, noche_id, comparsa_id, orden_presentacion) VALUES ($1, $2, $3, 1)",
      [edicionId, nocheId, comparsaId],
    );
    await pool.query(
      "INSERT INTO configuracion_planilla_noche (edicion_id, version_id, noche_id, especialidad_id) VALUES ($1, $2, $3, $4)",
      [edicionId, versionId, nocheId, especialidadId],
    );
    await pool.query(
      `INSERT INTO configuracion_planilla_noche_fila (edicion_id, version_id, noche_id, especialidad_id, fila_id, rubro_id, orden)
       VALUES ($1, $2, $3, $4, $5, $6, 1)`,
      [edicionId, versionId, nocheId, especialidadId, filaId, rubroId],
    );
    await pool.query(
      `INSERT INTO asignacion_jurado (id, edicion_id, jurado_id, noche_id, especialidad_id, creada_por)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [asignacionId, edicionId, jurado, nocheId, especialidadId, admin],
    );
    await pool.query(
      `INSERT INTO designacion_comisario (edicion_id, noche_id, usuario_id, ayudantes)
       VALUES ($1, $2, $3, ARRAY['Uno', 'Dos', 'Tres'])`,
      [edicionId, nocheId, admin],
    );
  }

  if (abrir) {
    await pool.query(
      "UPDATE edicion SET estado = 'OPEN', abierta_por = $2, abierta_en = now() WHERE id = $1",
      [edicionId, admin],
    );
    await pool.query(
      "UPDATE version_reglamento SET estado = 'PUBLICADA', publicada_por = $2, publicada_en = now() WHERE id = $1",
      [versionId, admin],
    );
    await pool.query(
      "UPDATE version_reglamento SET estado = 'CONGELADA', congelada_en = now() WHERE id = $1",
      [versionId],
    );
    for (const n of noches) {
      if (!cerrarNoches.includes(n.orden)) continue;
      await pool.query("UPDATE noche SET estado = 'OPEN', abierta_en = now() WHERE id = $1", [n.nocheId]);
      const { rows: [inst] } = await pool.query(
        `INSERT INTO instantanea_planillas_esperadas (edicion_id, noche_id, version_id, congelada_en, filas_configuradas)
         VALUES ($1, $2, $3, now(), true) RETURNING id`,
        [edicionId, n.nocheId, versionId],
      );
      await pool.query(
        `INSERT INTO instantanea_planilla_esperada_detalle (instantanea_id, edicion_id, noche_id, asignacion_id)
         VALUES ($1, $2, $3, $4)`,
        [inst.id, edicionId, n.nocheId, n.asignacionId],
      );
      await recibirPlanilla(pool, jurado, {
        operationId: randomUUID(),
        asignacionId: n.asignacionId,
        versionId,
        puntajes: [{ filaId, valor: nota, noPresentado: false }],
      });
      await pool.query("UPDATE noche SET estado = 'CLOSED', cerrada_por = $2 WHERE id = $1", [n.nocheId, escribano]);
    }
  }

  return { especialidadId, comparsaId, sujetoId, rubroId, filaId, noches };
}

test("P0-01: dos ediciones del mismo año mantienen reglas diferentes y se rechazan versiones inválidas", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararActores(pool);
    await conServidor(pool, async (base) => {
      const invalidaMotor = await pedir(base, "/api/admin/ediciones", {
        metodo: "POST",
        usuario: admin,
        cuerpo: { nombre: "Inválida", anio: 2027, versionMotor: "MOTOR_FALSO" },
      });
      assert.equal(invalidaMotor.status, 400);
      assert.equal(invalidaMotor.cuerpo.error, "version_motor_invalida");

      const invalidaPlantilla = await pedir(base, "/api/admin/ediciones", {
        metodo: "POST",
        usuario: admin,
        cuerpo: { nombre: "Inválida 2", anio: 2027, versionPlantilla: "PLANTILLA_FALSA" },
      });
      assert.equal(invalidaPlantilla.status, 400);
      assert.equal(invalidaPlantilla.cuerpo.error, "version_plantilla_invalida");

      assert.equal((await pool.query("SELECT 1 FROM edicion")).rowCount, 0);

      // Mismo año 2027: una con GOYA_2026_V1, otra con GOYA_2027_V2_3 y una por defecto (GOYA_2027_V1).
      const r2026 = await pedir(base, "/api/admin/ediciones", {
        metodo: "POST",
        usuario: admin,
        cuerpo: {
          nombre: "Legado 2027",
          anio: 2027,
          versionMotor: "GOYA_2026_V1",
          versionPlantilla: "GOYA_BASE_V1",
        },
      });
      assert.equal(r2026.status, 201);
      assert.equal(r2026.cuerpo.versionMotor, "GOYA_2026_V1");
      assert.equal(r2026.cuerpo.versionPlantilla, "GOYA_BASE_V1");
      assert.equal(r2026.cuerpo.nochesPuntuables, undefined);

      const rDefault = await pedir(base, "/api/admin/ediciones", {
        metodo: "POST",
        usuario: admin,
        cuerpo: { nombre: "Proyecto 2027", anio: 2027 },
      });
      assert.equal(rDefault.status, 201);
      assert.equal(rDefault.cuerpo.versionMotor, "GOYA_2027_V1");
      assert.equal(rDefault.cuerpo.versionPlantilla, "GOYA_PROYECTO_2027_V1");
      assert.equal(rDefault.cuerpo.nochesPuntuables, null);

      const rV23 = await pedir(base, "/api/admin/ediciones", {
        metodo: "POST",
        usuario: admin,
        cuerpo: {
          nombre: "Goya V2.3",
          anio: 2027,
          versionMotor: "GOYA_2027_V2_3",
          versionPlantilla: "GOYA_2027_V2_3",
        },
      });
      assert.equal(rV23.status, 201);
      assert.equal(rV23.cuerpo.versionMotor, "GOYA_2027_V2_3");
      assert.equal(rV23.cuerpo.versionPlantilla, "GOYA_2027_V2_3");
      assert.equal(rV23.cuerpo.nochesPuntuables, null);

      const listado = await pedir(base, "/api/admin/ediciones", { usuario: admin });
      assert.equal(listado.status, 200);
      const porId = new Map(listado.cuerpo.items.map((item) => [item.id, item]));
      assert.equal(porId.get(r2026.cuerpo.id).versionMotor, "GOYA_2026_V1");
      assert.equal(porId.get(rDefault.cuerpo.id).versionMotor, "GOYA_2027_V1");
      assert.equal(porId.get(rV23.cuerpo.id).versionMotor, "GOYA_2027_V2_3");

      // GOYA_2026_V1 en año 2027 NO exige modalidad al publicar, NO exige apertura de escrutinio y calcula con GOYA_2026_V1.
      const v2026 = porId.get(r2026.cuerpo.id).version.id;
      await prepararEdicionConPlanillas(pool, {
        edicionId: r2026.cuerpo.id,
        versionId: v2026,
        nochesOrdenes: [1],
        cerrarNoches: [1],
        conModalidad: false,
        abrir: false,
      });
      const checklist2026 = await pedir(base, `/api/admin/ediciones/${r2026.cuerpo.id}/versiones/${v2026}/checklist-publicacion`, {
        usuario: admin,
      });
      assert.equal(checklist2026.status, 200);
      assert.equal(checklist2026.cuerpo.publicable, true);
      const pub2026 = await pedir(base, `/api/admin/ediciones/${r2026.cuerpo.id}/versiones/${v2026}/publicar`, {
        metodo: "POST",
        usuario: admin,
        cuerpo: {},
      });
      assert.equal(pub2026.status, 200);
      await pool.query("UPDATE edicion SET estado = 'OPEN', abierta_por = $2, abierta_en = now() WHERE id = $1", [r2026.cuerpo.id, admin]);
      await pool.query("UPDATE version_reglamento SET estado = 'CONGELADA', congelada_en = now() WHERE id = $1", [v2026]);
      const { rows: [n26] } = await pool.query("SELECT id FROM noche WHERE edicion_id = $1", [r2026.cuerpo.id]);
      const { rows: [a26] } = await pool.query("SELECT id FROM asignacion_jurado WHERE noche_id = $1", [n26.id]);
      const { rows: [f26] } = await pool.query("SELECT id FROM fila_planilla WHERE edicion_id = $1", [r2026.cuerpo.id]);
      await pool.query("UPDATE noche SET estado = 'OPEN', abierta_en = now() WHERE id = $1", [n26.id]);
      const { rows: [i26] } = await pool.query(
        "INSERT INTO instantanea_planillas_esperadas (edicion_id, noche_id, version_id, congelada_en, filas_configuradas) VALUES ($1, $2, $3, now(), true) RETURNING id",
        [r2026.cuerpo.id, n26.id, v2026],
      );
      await pool.query(
        "INSERT INTO instantanea_planilla_esperada_detalle (instantanea_id, edicion_id, noche_id, asignacion_id) VALUES ($1, $2, $3, $4)",
        [i26.id, r2026.cuerpo.id, n26.id, a26.id],
      );
      await recibirPlanilla(pool, jurado, {
        operationId: randomUUID(),
        asignacionId: a26.id,
        versionId: v2026,
        puntajes: [{ filaId: f26.id, valor: 5, noPresentado: false }],
      });
      await pool.query("UPDATE noche SET estado = 'CLOSED', cerrada_por = $2 WHERE id = $1", [n26.id, escribano]);
      await pool.query("UPDATE edicion SET estado = 'CLOSED', cerrada_por = $2 WHERE id = $1", [r2026.cuerpo.id, escribano]);

      const calc2026 = await pedir(base, `/api/escribano/ediciones/${r2026.cuerpo.id}/resultados/calcular`, {
        metodo: "POST",
        usuario: escribano,
        cuerpo: { confirmar: true },
      });
      assert.equal(calc2026.status, 201);
      assert.equal(calc2026.cuerpo.algoritmo, "GOYA_2026_V1");

      // GOYA_2027_V1 en año 2027 SÍ exige modalidad al publicar y apertura de escrutinio tras cerrar.
      const vDefault = porId.get(rDefault.cuerpo.id).version.id;
      await prepararEdicionConPlanillas(pool, {
        edicionId: rDefault.cuerpo.id,
        versionId: vDefault,
        nochesOrdenes: [1],
        cerrarNoches: [1],
        conModalidad: false,
        abrir: false,
      });
      const checklistV1 = await pedir(base, `/api/admin/ediciones/${rDefault.cuerpo.id}/versiones/${vDefault}/checklist-publicacion`, {
        usuario: admin,
      });
      assert.equal(checklistV1.status, 200);
      assert.equal(checklistV1.cuerpo.publicable, false);
      assert.ok(checklistV1.cuerpo.bloqueantes.some((b) => b.codigo === "rubro_sin_modalidad_calculo"));

      // GOYA_2027_V2_3 rechaza calcular prematuramente en P0 con 409 motor_no_habilitado.
      const vV23 = porId.get(rV23.cuerpo.id).version.id;
      await prepararEdicionConPlanillas(pool, {
        edicionId: rV23.cuerpo.id,
        versionId: vV23,
        nochesOrdenes: [1, 2, 3],
        cerrarNoches: [1, 2, 3],
        conModalidad: true,
        abrir: true,
      });
      await pool.query("UPDATE edicion SET estado = 'CLOSED', cerrada_por = $2 WHERE id = $1", [rV23.cuerpo.id, escribano]);
      const abrirEscrutV23 = await pedir(base, `/api/escribano/ediciones/${rV23.cuerpo.id}/escrutinio`, {
        metodo: "POST",
        usuario: escribano,
        cuerpo: { confirmar: true },
      });
      assert.equal(abrirEscrutV23.status, 200);
      const calcV23 = await pedir(base, `/api/escribano/ediciones/${rV23.cuerpo.id}/resultados/calcular`, {
        metodo: "POST",
        usuario: escribano,
        cuerpo: { confirmar: true },
      });
      assert.equal(calcV23.status, 409);
      assert.equal(calcV23.cuerpo.error, "motor_no_habilitado");
    });
  });
});

test("P0-02: la versión de reglas se edita en CONFIGURING y se congela al abrir sin afectar otra edición", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararActores(pool);
    await conServidor(pool, async (base) => {
      const edA = (await pedir(base, "/api/admin/ediciones", {
        metodo: "POST",
        usuario: admin,
        cuerpo: { nombre: "Edición A 2027", anio: 2027 },
      })).cuerpo;
      const edB = (await pedir(base, "/api/admin/ediciones", {
        metodo: "POST",
        usuario: admin,
        cuerpo: { nombre: "Edición B 2027", anio: 2027 },
      })).cuerpo;

      assert.equal((await pedir(base, `/api/admin/ediciones/${edA.id}`, {
        metodo: "PATCH",
        cuerpo: { versionMotor: "GOYA_2027_V2_3" },
      })).status, 401);
      assert.equal((await pedir(base, `/api/admin/ediciones/${edA.id}`, {
        metodo: "PATCH",
        usuario: jurado,
        cuerpo: { versionMotor: "GOYA_2027_V2_3" },
      })).status, 403);
      assert.equal((await pedir(base, `/api/admin/ediciones/${edA.id}`, {
        metodo: "PATCH",
        usuario: admin,
        cuerpo: { versionMotor: "DESCONOCIDA" },
      })).status, 400);

      const actualizado = await pedir(base, `/api/admin/ediciones/${edA.id}`, {
        metodo: "PATCH",
        usuario: admin,
        cuerpo: { versionMotor: "GOYA_2027_V2_3" },
      });
      assert.equal(actualizado.status, 200);
      assert.equal(actualizado.cuerpo.versionMotor, "GOYA_2027_V2_3");
      assert.equal(actualizado.cuerpo.versionPlantilla, "GOYA_2027_V2_3");
      assert.equal(
        (await pool.query("SELECT 1 FROM auditoria WHERE edicion_id = $1 AND operacion = 'edicion_version_reglas_actualizada'", [edA.id])).rowCount,
        1,
      );

      for (const orden of [1, 2, 3]) {
        const res = await pedir(base, `/api/admin/ediciones/${edA.id}/noches`, {
          metodo: "POST",
          usuario: admin,
          cuerpo: { orden, nombre: `Noche ${orden}`, tipo: "COMPETENCIA" },
        });
        assert.equal(res.status, 201);
      }

      const aperturaA = await pedir(base, `/api/admin/ediciones/${edA.id}/apertura`, {
        metodo: "POST",
        usuario: admin,
        cuerpo: { claveOperacion: randomUUID() },
      });
      assert.equal(aperturaA.status, 200);

      // Tras abrir A, su versión queda congelada en API y BD; B permanece intacta.
      const patchCongelado = await pedir(base, `/api/admin/ediciones/${edA.id}`, {
        metodo: "PATCH",
        usuario: admin,
        cuerpo: { versionMotor: "GOYA_2026_V1" },
      });
      assert.equal(patchCongelado.status, 409);
      assert.equal(patchCongelado.cuerpo.error, "version_reglas_congelada");

      await assert.rejects(
        pool.query("UPDATE edicion SET version_motor = 'GOYA_2026_V1' WHERE id = $1", [edA.id]),
        { code: "23514", message: "VERSION_REGLAS_CONGELADA" },
      );

      const { rows: [filaB] } = await pool.query(
        "SELECT version_motor, version_plantilla, estado FROM edicion WHERE id = $1",
        [edB.id],
      );
      assert.deepEqual(filaB, {
        version_motor: "GOYA_2027_V1",
        version_plantilla: "GOYA_PROYECTO_2027_V1",
        estado: "CONFIGURING",
      });
    });
  });
});

test("P0-03: GOYA_2027_V2_3 exige exactamente 3 jornadas competitivas y rechaza premiación", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararActores(pool);
    await conServidor(pool, async (base) => {
      const ed = (await pedir(base, "/api/admin/ediciones", {
        metodo: "POST",
        usuario: admin,
        cuerpo: {
          nombre: "Goya V2.3 Calendario",
          anio: 2027,
          versionMotor: "GOYA_2027_V2_3",
          versionPlantilla: "GOYA_2027_V2_3",
        },
      })).cuerpo;
      const versionId = (await pool.query("SELECT id FROM version_reglamento WHERE edicion_id = $1", [ed.id])).rows[0].id;
      await pool.query("INSERT INTO escala_puntaje_version (version_id, edicion_id, minimo, maximo) VALUES ($1, $2, 1, 5)", [versionId, ed.id]);

      // Rechaza crear PREMIACION en API y en BD.
      const premApi = await pedir(base, `/api/admin/ediciones/${ed.id}/noches`, {
        metodo: "POST",
        usuario: admin,
        cuerpo: { orden: 1, nombre: "Premiación", tipo: "PREMIACION" },
      });
      assert.equal(premApi.status, 409);
      assert.equal(premApi.cuerpo.error, "premiacion_no_admitida");

      await assert.rejects(
        pool.query("INSERT INTO noche (edicion_id, orden, nombre, tipo) VALUES ($1, 1, 'Prem', 'PREMIACION')", [ed.id]),
        { code: "23514", message: "PREMIACION_NO_ADMITIDA" },
      );

      // Crea 2 jornadas competitivas: checklist, publicación y apertura bloquean.
      const n1 = (await pedir(base, `/api/admin/ediciones/${ed.id}/noches`, {
        metodo: "POST",
        usuario: admin,
        cuerpo: { orden: 1, nombre: "Noche 1", tipo: "COMPETENCIA" },
      })).cuerpo;
      await pedir(base, `/api/admin/ediciones/${ed.id}/noches`, {
        metodo: "POST",
        usuario: admin,
        cuerpo: { orden: 2, nombre: "Noche 2", tipo: "COMPETENCIA" },
      });

      const checklist2 = await pedir(base, `/api/admin/ediciones/${ed.id}/versiones/${versionId}/checklist-publicacion`, {
        usuario: admin,
      });
      assert.equal(checklist2.status, 200);
      assert.equal(checklist2.cuerpo.publicable, false);
      assert.ok(checklist2.cuerpo.bloqueantes.some((b) => b.codigo === "calendario_incompleto_2027"));

      const pub2 = await pedir(base, `/api/admin/ediciones/${ed.id}/versiones/${versionId}/publicar`, {
        metodo: "POST",
        usuario: admin,
        cuerpo: {},
      });
      assert.equal(pub2.status, 409);
      assert.equal(pub2.cuerpo.error, "publicacion_con_bloqueantes");

      const apertura2 = await pedir(base, `/api/admin/ediciones/${ed.id}/apertura`, {
        metodo: "POST",
        usuario: admin,
        cuerpo: { claveOperacion: randomUUID() },
      });
      assert.equal(apertura2.status, 409);
      assert.equal(apertura2.cuerpo.error, "calendario_incompleto_2027");

      // Cambiar noche existente a PREMIACION también se rechaza.
      const patchPrem = await pedir(base, `/api/admin/ediciones/${ed.id}/noches/${n1.id}`, {
        metodo: "PATCH",
        usuario: admin,
        cuerpo: { tipo: "PREMIACION" },
      });
      assert.equal(patchPrem.status, 409);
      assert.equal(patchPrem.cuerpo.error, "premiacion_no_admitida");

      // Tercera jornada: ahora sí abre; cuarta jornada se rechaza.
      await pedir(base, `/api/admin/ediciones/${ed.id}/noches`, {
        metodo: "POST",
        usuario: admin,
        cuerpo: { orden: 3, nombre: "Noche 3", tipo: "COMPETENCIA" },
      });
      const cuartaApi = await pedir(base, `/api/admin/ediciones/${ed.id}/noches`, {
        metodo: "POST",
        usuario: admin,
        cuerpo: { orden: 4, nombre: "Noche 4", tipo: "COMPETENCIA" },
      });
      assert.equal(cuartaApi.status, 409);
      assert.equal(cuartaApi.cuerpo.error, "limite_noches_competitivas");
      await assert.rejects(
        pool.query("INSERT INTO noche (edicion_id, orden, nombre, tipo) VALUES ($1, 4, 'Extra', 'COMPETENCIA')", [ed.id]),
        { code: "23514", message: "LIMITE_NOCHES_COMPETITIVAS" },
      );

      const apertura3 = await pedir(base, `/api/admin/ediciones/${ed.id}/apertura`, {
        metodo: "POST",
        usuario: admin,
        cuerpo: { claveOperacion: randomUUID() },
      });
      assert.equal(apertura3.status, 200);
      assert.equal(apertura3.cuerpo.estado, "OPEN");

      // En edición abierta, no se puede borrar una de las 3 jornadas.
      const borrado = await pedir(base, `/api/admin/ediciones/${ed.id}/noches/${n1.id}`, {
        metodo: "DELETE",
        usuario: admin,
      });
      assert.equal(borrado.status, 409);
      assert.equal(borrado.cuerpo.error, "calendario_incompleto_2027");

      // Cambiar edición en CONFIGURING con premiación o 4 competitivas a V2.3 se rechaza.
      const edConPrem = (await pedir(base, "/api/admin/ediciones", {
        metodo: "POST",
        usuario: admin,
        cuerpo: { nombre: "Con premiación", anio: 2027 },
      })).cuerpo;
      await pedir(base, `/api/admin/ediciones/${edConPrem.id}/noches`, {
        metodo: "POST",
        usuario: admin,
        cuerpo: { orden: 1, nombre: "Premiación", tipo: "PREMIACION" },
      });
      const cambioPrem = await pedir(base, `/api/admin/ediciones/${edConPrem.id}`, {
        metodo: "PATCH",
        usuario: admin,
        cuerpo: { versionMotor: "GOYA_2027_V2_3" },
      });
      assert.equal(cambioPrem.status, 409);
      assert.equal(cambioPrem.cuerpo.error, "premiacion_no_admitida");

      const edConCuatro = (await pedir(base, "/api/admin/ediciones", {
        metodo: "POST",
        usuario: admin,
        cuerpo: { nombre: "Con cuatro", anio: 2027 },
      })).cuerpo;
      for (const orden of [1, 2, 3, 4]) {
        await pedir(base, `/api/admin/ediciones/${edConCuatro.id}/noches`, {
          metodo: "POST",
          usuario: admin,
          cuerpo: { orden, nombre: `Noche ${orden}`, tipo: "COMPETENCIA" },
        });
      }
      const cambioCuatro = await pedir(base, `/api/admin/ediciones/${edConCuatro.id}`, {
        metodo: "PATCH",
        usuario: admin,
        cuerpo: { versionMotor: "GOYA_2027_V2_3" },
      });
      assert.equal(cambioCuatro.status, 409);
      assert.equal(cambioCuatro.cuerpo.error, "limite_noches_competitivas");
    });
  });
});

test("P0-04: coexisten ediciones previas a 0062, posteriores a 0062 y GOYA_2027_V2_3", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararActores(pool);
    await conServidor(pool, async (base) => {
      // Edición A: estilo pre-0062 (noches_puntuables = 2, 3 noches, 2 cerradas y la 3ª en DRAFT).
      const edA = (await pedir(base, "/api/admin/ediciones", {
        metodo: "POST",
        usuario: admin,
        cuerpo: { nombre: "Pre 0062", anio: 2027, versionMotor: "GOYA_2027_V1" },
      })).cuerpo;
      await pool.query("UPDATE edicion SET noches_puntuables = 2 WHERE id = $1", [edA.id]);
      const vA = (await pool.query("SELECT id FROM version_reglamento WHERE edicion_id = $1", [edA.id])).rows[0].id;
      await prepararEdicionConPlanillas(pool, {
        edicionId: edA.id,
        versionId: vA,
        nochesOrdenes: [1, 2, 3],
        cerrarNoches: [1, 2],
        nota: 4,
      });

      // Edición B: estilo post-0062 (noches_puntuables = NULL, 3 noches, 2 cerradas y la 3ª en DRAFT).
      const edB = (await pedir(base, "/api/admin/ediciones", {
        metodo: "POST",
        usuario: admin,
        cuerpo: { nombre: "Post 0062", anio: 2027, versionMotor: "GOYA_2027_V1" },
      })).cuerpo;
      const vB = (await pool.query("SELECT id FROM version_reglamento WHERE edicion_id = $1", [edB.id])).rows[0].id;
      const datosB = await prepararEdicionConPlanillas(pool, {
        edicionId: edB.id,
        versionId: vB,
        nochesOrdenes: [1, 2, 3],
        cerrarNoches: [1, 2],
        nota: 5,
      });

      // A puede cerrar votación total y calcula sobre 2 noches.
      const cierreA = await pedir(base, `/api/escribano/ediciones/${edA.id}/cierre`, {
        metodo: "POST",
        usuario: escribano,
        cuerpo: { confirmar: true },
      });
      assert.equal(cierreA.status, 200);
      await pedir(base, `/api/escribano/ediciones/${edA.id}/escrutinio`, {
        metodo: "POST",
        usuario: escribano,
        cuerpo: { confirmar: true },
      });
      const calcA = await pedir(base, `/api/escribano/ediciones/${edA.id}/resultados/calcular`, {
        metodo: "POST",
        usuario: escribano,
        cuerpo: { confirmar: true },
      });
      assert.equal(calcA.status, 201);
      assert.equal(calcA.cuerpo.algoritmo, "GOYA_2027_V1");
      assert.equal(calcA.cuerpo.comparsas[0].puntajeTotal, 8);

      // B bloquea cierre total porque la 3ª noche sigue en DRAFT.
      const cierreB1 = await pedir(base, `/api/escribano/ediciones/${edB.id}/cierre`, {
        metodo: "POST",
        usuario: escribano,
        cuerpo: { confirmar: true },
      });
      assert.equal(cierreB1.status, 409);
      assert.equal(cierreB1.cuerpo.error, "noches_puntuables_pendientes");

      // Al cerrar la 3ª noche de B, B cierra y calcula sobre 3 noches.
      const n3B = datosB.noches.find((n) => n.orden === 3);
      await pool.query("UPDATE noche SET estado = 'OPEN', abierta_en = now() WHERE id = $1", [n3B.nocheId]);
      const { rows: [instB3] } = await pool.query(
        "INSERT INTO instantanea_planillas_esperadas (edicion_id, noche_id, version_id, congelada_en, filas_configuradas) VALUES ($1, $2, $3, now(), true) RETURNING id",
        [edB.id, n3B.nocheId, vB],
      );
      await pool.query(
        "INSERT INTO instantanea_planilla_esperada_detalle (instantanea_id, edicion_id, noche_id, asignacion_id) VALUES ($1, $2, $3, $4)",
        [instB3.id, edB.id, n3B.nocheId, n3B.asignacionId],
      );
      await recibirPlanilla(pool, jurado, {
        operationId: randomUUID(),
        asignacionId: n3B.asignacionId,
        versionId: vB,
        puntajes: [{ filaId: datosB.filaId, valor: 5, noPresentado: false }],
      });
      await pool.query("UPDATE noche SET estado = 'CLOSED', cerrada_por = $2 WHERE id = $1", [n3B.nocheId, escribano]);
      const cierreB2 = await pedir(base, `/api/escribano/ediciones/${edB.id}/cierre`, {
        metodo: "POST",
        usuario: escribano,
        cuerpo: { confirmar: true },
      });
      assert.equal(cierreB2.status, 200);
      await pedir(base, `/api/escribano/ediciones/${edB.id}/escrutinio`, {
        metodo: "POST",
        usuario: escribano,
        cuerpo: { confirmar: true },
      });
      const calcB = await pedir(base, `/api/escribano/ediciones/${edB.id}/resultados/calcular`, {
        metodo: "POST",
        usuario: escribano,
        cuerpo: { confirmar: true },
      });
      assert.equal(calcB.status, 201);
      assert.equal(calcB.cuerpo.algoritmo, "GOYA_2027_V1");
      assert.equal(calcB.cuerpo.comparsas[0].puntajeTotal, 15);

      // Edición C: GOYA_2027_V2_3 con 3 noches competitivas y 0 premiación.
      const edC = (await pedir(base, "/api/admin/ediciones", {
        metodo: "POST",
        usuario: admin,
        cuerpo: {
          nombre: "V2.3 Coexistencia",
          anio: 2027,
          versionMotor: "GOYA_2027_V2_3",
          versionPlantilla: "GOYA_2027_V2_3",
        },
      })).cuerpo;
      const vC = (await pool.query("SELECT id FROM version_reglamento WHERE edicion_id = $1", [edC.id])).rows[0].id;
      await prepararEdicionConPlanillas(pool, {
        edicionId: edC.id,
        versionId: vC,
        nochesOrdenes: [1, 2, 3],
        cerrarNoches: [1, 2, 3],
        nota: 3,
        abrir: true,
      });
      const cierreC = await pedir(base, `/api/escribano/ediciones/${edC.id}/cierre`, {
        metodo: "POST",
        usuario: escribano,
        cuerpo: { confirmar: true },
      });
      assert.equal(cierreC.status, 200);

      // Los snapshots de A y B siguen idénticos.
      const resA = await pedir(base, `/api/resultados/ediciones/${edA.id}`, { usuario: escribano });
      const resB = await pedir(base, `/api/resultados/ediciones/${edB.id}`, { usuario: escribano });
      assert.equal(resA.cuerpo.activo.hashEntradas, calcA.cuerpo.hashEntradas);
      assert.equal(resB.cuerpo.activo.hashEntradas, calcB.cuerpo.hashEntradas);
      assert.equal(resA.cuerpo.edicion.versionMotor, "GOYA_2027_V1");
      assert.equal(resB.cuerpo.edicion.versionMotor, "GOYA_2027_V1");
    });
  });
});
