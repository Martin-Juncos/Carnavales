import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { crearRutasAdminPadron } from "../../../src/modules/padron/admin-padron.routes.js";
import { crearRutasAdminReglamento } from "../../../src/modules/reglamento/admin-reglamento.routes.js";
import { crearRutasAdminPlanilla } from "../../../src/modules/reglamento/admin-planilla.routes.js";
import { manejarErrores } from "../../../src/http/manejo-errores.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

// Pruebas de aceptación P2 (tareas 09–13):
// - Reutilización de personas evaluadas sin DNI ni fecha de nacimiento.
// - Cuatro candidaturas de traje con PERSONA en GOYA_2027_V2_3; lectura/edición TRAJE histórica.
// - Parejas (2) y grupos (mínimo 5 en pasistas/comisión) por nombre y cantidad sin nómina ficticia.
// - Límites de nominaciones V2.3: 4 personales por rubro/comparsa y 3 rubros distintos por persona,
//   atómicos y respetando C2 (colectivos no limitados por el tope personal).
// - Sin filas de Princesas en GOYA_2027_V2_3 (puestos derivados de Reina del Carnaval).

const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";

const admin = "u-admin-p2";

async function prepararAdmin(pool) {
  await pool.query(
    `INSERT INTO usuario (id, nombre, correo, correo_verificado)
     VALUES ($1, 'Admin P2', 'admin-p2@example.test', true)`,
    [admin],
  );
  await pool.query(
    `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
     SELECT $1, id, NULL, true FROM rol WHERE codigo = 'ADMINISTRADOR'`,
    [admin],
  );
}

async function crearEdicion(pool, { nombre, versionMotor, versionPlantilla, anio = 2027 }) {
  const edicionId = randomUUID();
  const versionId = randomUUID();
  await pool.query(
    `INSERT INTO edicion (id, nombre, anio, version_motor, version_plantilla, estado, creada_por)
     VALUES ($1, $2, $3, $4, $5, 'CONFIGURING', $6)`,
    [edicionId, nombre, anio, versionMotor, versionPlantilla, admin],
  );
  await pool.query(
    `INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por)
     VALUES ($1, $2, 1, 'BORRADOR', 'Borrador inicial', $3)`,
    [versionId, edicionId, admin],
  );
  return { edicionId, versionId };
}

function crearAppP2(pool) {
  const obtenerSesion = async (request) => {
    const id = request.headers["x-usuario-prueba"];
    return id ? { user: { id } } : null;
  };
  const app = express();
  app.use("/api/admin/ediciones", crearRutasAdminPadron({ pool, obtenerSesion }));
  app.use("/api/admin/ediciones", crearRutasAdminReglamento({ pool, obtenerSesion }));
  app.use("/api/admin/ediciones", crearRutasAdminPlanilla({ pool, obtenerSesion }));
  app.use(manejarErrores);
  return app;
}

async function conServidor(pool, run) {
  const server = crearAppP2(pool).listen(0, "127.0.0.1");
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
  const respuesta = await fetch(`${base}/api/admin/ediciones${ruta}`, {
    method: metodo,
    headers: cabeceras,
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const texto = await respuesta.text();
  return { status: respuesta.status, cuerpo: texto === "" ? null : JSON.parse(texto) };
}

async function prepararV23ConComparsa(base, pool, nombreEdicion = "Goya 2027 V2.3") {
  const { edicionId, versionId } = await crearEdicion(pool, {
    nombre: nombreEdicion,
    versionMotor: "GOYA_2027_V2_3",
    versionPlantilla: "GOYA_2027_V2_3",
  });
  const resPlantilla = await pedir(base, `/${edicionId}/versiones/${versionId}/plantilla-goya`, {
    metodo: "POST",
  });
  assert.equal(resPlantilla.status, 200);

  const resComparsa = await pedir(base, `/${edicionId}/comparsas`, {
    metodo: "POST",
    cuerpo: { nombre: "Aramí", categoria: "PRIMERA" },
  });
  assert.equal(resComparsa.status, 201);

  const resRubros = await pedir(base, `/${edicionId}/versiones/${versionId}/rubros`);
  assert.equal(resRubros.status, 200);
  const rubrosPorCodigo = new Map(resRubros.cuerpo.items.map((r) => [r.codigo, r]));

  const resEsp = await pool.query(
    "SELECT id, nombre, codigo FROM especialidad WHERE edicion_id = $1 ORDER BY orden",
    [edicionId],
  );
  return {
    edicionId,
    versionId,
    comparsaId: resComparsa.cuerpo.id,
    rubrosPorCodigo,
    especialidades: resEsp.rows,
  };
}

test("P2-09: reutiliza personas evaluadas y rechaza DNI o fecha de nacimiento", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararAdmin(pool);
    await conServidor(pool, async (base) => {
      const { edicionId, versionId, comparsaId, rubrosPorCodigo } = await prepararV23ConComparsa(base, pool);

      // Rechaza DNI y fecha de nacimiento en /participantes
      for (const extra of [
        { dni: "35123456" },
        { documento: "35123456" },
        { fechaNacimiento: "2001-04-10" },
        { fecha_nacimiento: "2001-04-10" },
      ]) {
        const res = await pedir(base, `/${edicionId}/participantes`, {
          metodo: "POST",
          cuerpo: { nombreCompleto: "Laura Gómez", ...extra },
        });
        assert.equal(res.status, 400);
        assert.equal(res.cuerpo.error, "datos_personales_no_permitidos");
      }

      // Rechaza también en /candidaturas
      const resCandDni = await pedir(base, `/${edicionId}/versiones/${versionId}/comparsas/${comparsaId}/candidaturas`, {
        metodo: "POST",
        cuerpo: {
          sujeto: { tipoSujeto: "PERSONA", nombreCompleto: "Laura Gómez", dni: "35123456" },
          rubroIds: [rubrosPorCodigo.get("reina_del_carnaval").id],
        },
      });
      assert.equal(resCandDni.status, 400);
      assert.equal(resCandDni.cuerpo.error, "datos_personales_no_permitidos");

      // Alta válida sin DNI ni nacimiento y reutilización en PATCH y segunda candidatura
      const resPart = await pedir(base, `/${edicionId}/participantes`, {
        metodo: "POST",
        cuerpo: { nombreCompleto: "Laura Gómez", esMenor: false },
      });
      assert.equal(resPart.status, 201);
      assert.equal("dni" in resPart.cuerpo, false);
      assert.equal("fechaNacimiento" in resPart.cuerpo, false);

      const resPatchDni = await pedir(base, `/${edicionId}/participantes/${resPart.cuerpo.id}`, {
        metodo: "PATCH",
        cuerpo: { dni: "35123456" },
      });
      assert.equal(resPatchDni.status, 400);
      assert.equal(resPatchDni.cuerpo.error, "datos_personales_no_permitidos");

      const resCand = await pedir(base, `/${edicionId}/versiones/${versionId}/comparsas/${comparsaId}/candidaturas`, {
        metodo: "POST",
        cuerpo: {
          sujeto: { tipoSujeto: "PERSONA", participanteId: resPart.cuerpo.id },
          rubroIds: [rubrosPorCodigo.get("reina_del_carnaval").id],
        },
      });
      assert.equal(resCand.status, 201);

      const resAdd = await pedir(base, `/${edicionId}/versiones/${versionId}/comparsas/${comparsaId}/candidaturas`, {
        metodo: "POST",
        cuerpo: {
          sujeto: { sujetoId: resCand.cuerpo.sujeto.id },
          rubroIds: [rubrosPorCodigo.get("mejor_bailarina").id],
        },
      });
      assert.equal(resAdd.status, 201);
      assert.equal((await pool.query("SELECT count(*)::int AS total FROM participante WHERE edicion_id = $1", [edicionId])).rows[0].total, 1);
    });
  });
});

test("P2-10: trajes con PERSONA en V2.3 y compatibilidad completa de lectura/edición para TRAJE histórico", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararAdmin(pool);
    await conServidor(pool, async (base) => {
      // V2.3: una misma PERSONA compite en reina_del_carnaval y mejor_traje_femenino con representación opcional
      const v23 = await prepararV23ConComparsa(base, pool);
      const resV23 = await pedir(base, `/${v23.edicionId}/versiones/${v23.versionId}/comparsas/${v23.comparsaId}/candidaturas`, {
        metodo: "POST",
        cuerpo: {
          sujeto: {
            tipoSujeto: "PERSONA",
            nombreCompleto: "Camila Duarte",
            representacion: "Diosa del Paraná",
          },
          rubroIds: [
            v23.rubrosPorCodigo.get("reina_del_carnaval").id,
            v23.rubrosPorCodigo.get("mejor_traje_femenino").id,
          ],
        },
      });
      assert.equal(resV23.status, 201);
      assert.equal(resV23.cuerpo.sujeto.tipoSujeto, "PERSONA");
      assert.equal(resV23.cuerpo.sujeto.representacion, "Diosa del Paraná");

      // Trajes infantiles también aceptan PERSONA en V2.3
      const resInf = await pedir(base, `/${v23.edicionId}/versiones/${v23.versionId}/comparsas/${v23.comparsaId}/candidaturas`, {
        metodo: "POST",
        cuerpo: {
          sujeto: { tipoSujeto: "PERSONA", nombreCompleto: "Mateo Ruiz", esMenor: true },
          rubroIds: [v23.rubrosPorCodigo.get("traje_masculino_infantil").id],
        },
      });
      assert.equal(resInf.status, 201);
      assert.equal(resInf.cuerpo.sujeto.tipoSujeto, "PERSONA");

      // Histórico V1: sujeto TRAJE sigue leyéndose, editándose y nominándose sin reconversión
      const v1 = await crearEdicion(pool, {
        nombre: "Histórico V1",
        versionMotor: "GOYA_2027_V1",
        versionPlantilla: "GOYA_PROYECTO_2027_V1",
      });
      const resPlantV1 = await pedir(base, `/${v1.edicionId}/versiones/${v1.versionId}/plantilla-goya`, {
        metodo: "POST",
      });
      assert.equal(resPlantV1.status, 200);
      const resCompV1 = await pedir(base, `/${v1.edicionId}/comparsas`, {
        metodo: "POST",
        cuerpo: { nombre: "Porambá", categoria: "PRIMERA" },
      });
      const resRubrosV1 = await pedir(base, `/${v1.edicionId}/versiones/${v1.versionId}/rubros`);
      const rubroTrajeV1 = resRubrosV1.cuerpo.items.find((r) => r.tipoSujeto === "TRAJE");
      assert.ok(rubroTrajeV1, "La plantilla histórica V1 conserva rubros TRAJE");

      const resTrajeHist = await pedir(base, `/${v1.edicionId}/versiones/${v1.versionId}/comparsas/${resCompV1.cuerpo.id}/candidaturas`, {
        metodo: "POST",
        cuerpo: {
          sujeto: { tipoSujeto: "TRAJE", nombre: "Traje Histórico", representacion: "Fantasía Dorada" },
          rubroIds: [rubroTrajeV1.id],
        },
      });
      assert.equal(resTrajeHist.status, 201);
      assert.equal(resTrajeHist.cuerpo.sujeto.tipoSujeto, "TRAJE");

      const resPatch = await pedir(base, `/${v1.edicionId}/sujetos/${resTrajeHist.cuerpo.sujeto.id}`, {
        metodo: "PATCH",
        cuerpo: { nombre: "Traje Histórico Editado" },
      });
      assert.equal(resPatch.status, 200);
      assert.equal(resPatch.cuerpo.nombre, "Traje Histórico Editado");

      const resLista = await pedir(base, `/${v1.edicionId}/comparsas/${resCompV1.cuerpo.id}/sujetos`);
      assert.equal(resLista.status, 200);
      assert.equal(resLista.cuerpo.items[0].tipoSujeto, "TRAJE");
    });
  });
});

test("P2-11: parejas (2) y grupos (mín. 5) se registran por nombre y cantidad sin nómina ficticia", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararAdmin(pool);
    await conServidor(pool, async (base) => {
      const { edicionId, versionId, comparsaId, rubrosPorCodigo } = await prepararV23ConComparsa(base, pool);
      const rutaCand = `/${edicionId}/versiones/${versionId}/comparsas/${comparsaId}/candidaturas`;

      // Pareja con cantidad !== 2 es rechazada
      const resParejaMal = await pedir(base, rutaCand, {
        metodo: "POST",
        cuerpo: {
          sujeto: { tipoSujeto: "PAREJA", nombre: "Pareja Estelar", cantidadIntegrantes: 3 },
          rubroIds: [rubrosPorCodigo.get("pareja_de_baile").id],
        },
      });
      assert.equal(resParejaMal.status, 400);
      assert.equal(resParejaMal.cuerpo.error, "cantidad_integrantes_invalida");

      // Pareja válida con nombre colectivo y cantidad 2, sin nómina individual
      const resParejaOk = await pedir(base, rutaCand, {
        metodo: "POST",
        cuerpo: {
          sujeto: { tipoSujeto: "PAREJA", nombre: "Pareja Estelar", cantidadIntegrantes: 2 },
          rubroIds: [rubrosPorCodigo.get("pareja_de_baile").id],
        },
      });
      assert.equal(resParejaOk.status, 201);
      assert.equal(resParejaOk.cuerpo.sujeto.cantidadIntegrantes, 2);

      // Grupo con < 5 integrantes rechazado en comisión de frente / mejor grupo
      for (const codigoGrupo of ["comision_de_frente", "mejor_grupo"]) {
        const resGrupoMal = await pedir(base, rutaCand, {
          metodo: "POST",
          cuerpo: {
            sujeto: { tipoSujeto: "GRUPO", nombre: `Grupo ${codigoGrupo}`, cantidadIntegrantes: 4 },
            rubroIds: [rubrosPorCodigo.get(codigoGrupo).id],
          },
        });
        assert.equal(resGrupoMal.status, 400);
        assert.equal(resGrupoMal.cuerpo.error, "cantidad_integrantes_invalida");
      }

      // Grupo válido de 5 sin integrantes individuales
      const resGrupoOk = await pedir(base, rutaCand, {
        metodo: "POST",
        cuerpo: {
          sujeto: { tipoSujeto: "GRUPO", nombre: "Comisión del Sur", cantidadIntegrantes: 5 },
          rubroIds: [
            rubrosPorCodigo.get("comision_de_frente").id,
            rubrosPorCodigo.get("mejor_grupo").id,
          ],
        },
      });
      assert.equal(resGrupoOk.status, 201);
      assert.equal(resGrupoOk.cuerpo.sujeto.cantidadIntegrantes, 5);

      // P10: al generar dos veces, J1 y J2 evalúan únicamente la candidatura.
      await pool.query(
        `INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, nombre)
         SELECT $1, $2, $3, 'COMPARSA', 'Aramí'
         WHERE NOT EXISTS (SELECT 1 FROM sujeto_evaluable WHERE comparsa_id=$3 AND tipo_sujeto='COMPARSA')`,
        [randomUUID(), edicionId, comparsaId],
      );
      for (let intento = 0; intento < 2; intento++) {
        const generada = await pedir(base, `/${edicionId}/versiones/${versionId}/planilla/generar`, { metodo: "POST" });
        assert.equal(generada.status, 200);
      }
      const comision = await pool.query(
        `SELECT r.codigo, e.nombre FROM fila_planilla f
           JOIN rubro_version r ON r.id=f.rubro_version_id
           JOIN especialidad e ON e.id=f.especialidad_id
          WHERE r.version_id=$1 AND NOT f.excluida
            AND r.codigo IN ('coreografia_comision_de_frente','comision_de_frente')
          ORDER BY e.nombre`, [versionId],
      );
      assert.deepEqual(comision.rows, ["Baile", "Vestuario"].map(nombre => ({
        codigo: "comision_de_frente", nombre,
      })));
      const checklist = await pedir(base, `/${edicionId}/versiones/${versionId}/checklist-publicacion`);
      assert.equal(checklist.status, 200);
      assert.deepEqual(checklist.cuerpo.bloqueantes.filter(b =>
        b.elementoId === rubrosPorCodigo.get("coreografia_comision_de_frente").id
      ), []);

      // Cero participantes e integrantes ficticios creados
      assert.equal((await pool.query("SELECT count(*)::int AS total FROM participante WHERE edicion_id = $1", [edicionId])).rows[0].total, 0);
      assert.equal((await pool.query("SELECT count(*)::int AS total FROM integrante_grupo WHERE edicion_id = $1", [edicionId])).rows[0].total, 0);

      // Lectura y actualización de cantidadIntegrantes en /sujetos
      const resPatchGrupo = await pedir(base, `/${edicionId}/sujetos/${resGrupoOk.cuerpo.sujeto.id}`, {
        metodo: "PATCH",
        cuerpo: { cantidadIntegrantes: 8 },
      });
      assert.equal(resPatchGrupo.status, 200);
      assert.equal(resPatchGrupo.cuerpo.cantidadIntegrantes, 8);

      const resSujetos = await pedir(base, `/${edicionId}/comparsas/${comparsaId}/sujetos`);
      const parejaEnLista = resSujetos.cuerpo.items.find((s) => s.id === resParejaOk.cuerpo.sujeto.id);
      const grupoEnLista = resSujetos.cuerpo.items.find((s) => s.id === resGrupoOk.cuerpo.sujeto.id);
      assert.equal(parejaEnLista.cantidadIntegrantes, 2);
      assert.equal(grupoEnLista.cantidadIntegrantes, 8);
    });
  });
});

test("P2-12: límites V2.3 (4 por rubro/comparsa y 3 rubros distintos por persona), rollback atómico y respeto a C2", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararAdmin(pool);
    await conServidor(pool, async (base) => {
      const { edicionId, versionId, comparsaId, rubrosPorCodigo } = await prepararV23ConComparsa(base, pool);
      const rutaCand = `/${edicionId}/versiones/${versionId}/comparsas/${comparsaId}/candidaturas`;

      const reinaCarnaval = rubrosPorCodigo.get("reina_del_carnaval");
      const bailarina = rubrosPorCodigo.get("mejor_bailarina");
      const trajeFem = rubrosPorCodigo.get("mejor_traje_femenino");
      const espiritu = rubrosPorCodigo.get("espiritu_del_carnaval");
      const mejorGrupo = rubrosPorCodigo.get("mejor_grupo");

      // 4 personas distintas en reina_del_carnaval -> OK
      const sujetos = [];
      for (let i = 1; i <= 4; i += 1) {
        const res = await pedir(base, rutaCand, {
          metodo: "POST",
          cuerpo: {
            sujeto: { tipoSujeto: "PERSONA", nombreCompleto: `Candidata ${i}` },
            rubroIds: [reinaCarnaval.id],
          },
        });
        assert.equal(res.status, 201);
        sujetos.push(res.cuerpo.sujeto);
      }

      // 5ª persona en el mismo rubro/comparsa -> 409 sin altas parciales
      const participantesAntes = (await pool.query("SELECT count(*)::int AS total FROM participante WHERE edicion_id = $1", [edicionId])).rows[0].total;
      const sujetosAntes = (await pool.query("SELECT count(*)::int AS total FROM sujeto_evaluable WHERE edicion_id = $1", [edicionId])).rows[0].total;
      const filasAntes = (await pool.query("SELECT count(*)::int AS total FROM fila_planilla WHERE edicion_id = $1", [edicionId])).rows[0].total;
      const auditAntes = (await pool.query(
        "SELECT count(*)::int AS total FROM auditoria WHERE edicion_id = $1 AND entidad_tipo IN ('participante','sujeto_evaluable','fila_planilla')",
        [edicionId],
      )).rows[0].total;

      const resQuinta = await pedir(base, rutaCand, {
        metodo: "POST",
        cuerpo: {
          sujeto: { tipoSujeto: "PERSONA", nombreCompleto: "Candidata Quinta" },
          rubroIds: [reinaCarnaval.id],
        },
      });
      assert.equal(resQuinta.status, 409);
      assert.equal(resQuinta.cuerpo.error, "nominados_comparsa_excedidos");

      assert.equal((await pool.query("SELECT count(*)::int AS total FROM participante WHERE edicion_id = $1", [edicionId])).rows[0].total, participantesAntes);
      assert.equal((await pool.query("SELECT count(*)::int AS total FROM sujeto_evaluable WHERE edicion_id = $1", [edicionId])).rows[0].total, sujetosAntes);
      assert.equal((await pool.query("SELECT count(*)::int AS total FROM fila_planilla WHERE edicion_id = $1", [edicionId])).rows[0].total, filasAntes);
      assert.equal((await pool.query(
        "SELECT count(*)::int AS total FROM auditoria WHERE edicion_id = $1 AND entidad_tipo IN ('participante','sujeto_evaluable','fila_planilla')",
        [edicionId],
      )).rows[0].total, auditAntes);

      // Candidata 1 suma 2 rubros más (total 3 rubros distintos, 7 filas por J1/J2/J3 + J1/J2 + J1/J2) -> OK
      const resTres = await pedir(base, rutaCand, {
        metodo: "POST",
        cuerpo: {
          sujeto: { sujetoId: sujetos[0].id },
          rubroIds: [bailarina.id, trajeFem.id],
        },
      });
      assert.equal(resTres.status, 201);
      assert.equal(resTres.cuerpo.filasCreadas, 4); // bailarina (2) + trajeFem (2); reina ya tenía 3 = 7 filas

      // 4ª nominación distinta de la misma persona vía /candidaturas -> 409 atómico
      const resCuartaCand = await pedir(base, rutaCand, {
        metodo: "POST",
        cuerpo: {
          sujeto: { sujetoId: sujetos[0].id },
          rubroIds: [espiritu.id],
        },
      });
      assert.equal(resCuartaCand.status, 409);
      assert.equal(resCuartaCand.cuerpo.error, "nominaciones_persona_excedidas");

      // 4ª nominación vía /rubros/:rubroId/nominaciones -> 409
      const espId = espiritu.especialidadIds[0];
      const resCuartaNom = await pedir(base, `/${edicionId}/versiones/${versionId}/rubros/${espiritu.id}/nominaciones`, {
        metodo: "POST",
        cuerpo: { sujetoId: sujetos[0].id, especialidadId: espId },
      });
      assert.equal(resCuartaNom.status, 409);
      assert.equal(resCuartaNom.cuerpo.error, "nominaciones_persona_excedidas");

      // Una persona nueva con 4 rubros en una sola llamada -> 409 y 0 altas parciales
      const resNuevaCuatro = await pedir(base, rutaCand, {
        metodo: "POST",
        cuerpo: {
          sujeto: { tipoSujeto: "PERSONA", nombreCompleto: "Sobrenominada" },
          rubroIds: [bailarina.id, trajeFem.id, espiritu.id, rubrosPorCodigo.get("simpatia").id],
        },
      });
      assert.equal(resNuevaCuatro.status, 409);
      assert.equal(resNuevaCuatro.cuerpo.error, "nominaciones_persona_excedidas");
      assert.equal((await pool.query("SELECT 1 FROM participante WHERE edicion_id = $1 AND nombre_completo = 'Sobrenominada'", [edicionId])).rowCount, 0);

      // C2: un grupo de 8 integrantes cuenta como 1 nominado, no como 8
      const resGrupo8 = await pedir(base, rutaCand, {
        metodo: "POST",
        cuerpo: {
          sujeto: { tipoSujeto: "GRUPO", nombre: "Grupo Ocho", cantidadIntegrantes: 8 },
          rubroIds: [mejorGrupo.id],
        },
      });
      assert.equal(resGrupo8.status, 201);

      // Histórico V1 NO aplica el tope de 3 nominaciones por persona
      const v1 = await crearEdicion(pool, {
        nombre: "V1 Sin Tope Persona",
        versionMotor: "GOYA_2027_V1",
        versionPlantilla: "GOYA_PROYECTO_2027_V1",
      });
      await pedir(base, `/${v1.edicionId}/versiones/${v1.versionId}/plantilla-goya`, { metodo: "POST" });
      const resCompV1 = await pedir(base, `/${v1.edicionId}/comparsas`, {
        metodo: "POST",
        cuerpo: { nombre: "Tropical", categoria: "PRIMERA" },
      });
      const resRubrosV1 = await pedir(base, `/${v1.edicionId}/versiones/${v1.versionId}/rubros`);
      const cuatroRubrosPersonaV1 = resRubrosV1.cuerpo.items
        .filter((r) => r.tipoSujeto === "PERSONA" && r.tipoRubro === "ALEATORIO" && r.especialidadIds.length > 0)
        .slice(0, 4);
      assert.equal(cuatroRubrosPersonaV1.length, 4);
      const resV1Cuatro = await pedir(base, `/${v1.edicionId}/versiones/${v1.versionId}/comparsas/${resCompV1.cuerpo.id}/candidaturas`, {
        metodo: "POST",
        cuerpo: {
          sujeto: { tipoSujeto: "PERSONA", nombreCompleto: "Persona Histórica" },
          rubroIds: cuatroRubrosPersonaV1.map((r) => r.id),
        },
      });
      assert.equal(resV1Cuatro.status, 201);
    });
  });
});

test("P2-13: bloquea crear rubros de Princesas en V2.3 y los permite en V1 histórica", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararAdmin(pool);
    await conServidor(pool, async (base) => {
      const v23 = await crearEdicion(pool, {
        nombre: "V2.3 Sin Princesas",
        versionMotor: "GOYA_2027_V2_3",
        versionPlantilla: "GOYA_2027_V2_3",
      });
      const resPrinc1 = await pedir(base, `/${v23.edicionId}/versiones/${v23.versionId}/rubros`, {
        metodo: "POST",
        cuerpo: {
          codigo: "primera_princesa",
          nombre: "Primera Princesa",
          tipoSujeto: "PERSONA",
          tipoRubro: "NOMINATIVO",
          modalidadCalculo: "FIJO_INDIVIDUAL",
          sumaAComparsa: false,
          orden: 99,
        },
      });
      assert.equal(resPrinc1.status, 409);
      assert.equal(resPrinc1.cuerpo.error, "rubro_premio_derivado");

      const resPrinc2 = await pedir(base, `/${v23.edicionId}/versiones/${v23.versionId}/rubros`, {
        metodo: "POST",
        cuerpo: {
          codigo: "puesto_derivado_custom",
          nombre: "Segunda Princesa del Carnaval",
          tipoSujeto: "PERSONA",
          tipoRubro: "NOMINATIVO",
          modalidadCalculo: "FIJO_INDIVIDUAL",
          sumaAComparsa: false,
          orden: 100,
        },
      });
      assert.equal(resPrinc2.status, 409);
      assert.equal(resPrinc2.cuerpo.error, "rubro_premio_derivado");

      // En V1 histórica sigue permitido
      const v1 = await crearEdicion(pool, {
        nombre: "V1 Con Princesa",
        versionMotor: "GOYA_2027_V1",
        versionPlantilla: "GOYA_PROYECTO_2027_V1",
      });
      const resV1 = await pedir(base, `/${v1.edicionId}/versiones/${v1.versionId}/rubros`, {
        metodo: "POST",
        cuerpo: {
          codigo: "primera_princesa",
          nombre: "Primera Princesa",
          tipoSujeto: "PERSONA",
          tipoRubro: "NOMINATIVO",
          modalidadCalculo: "FIJO_INDIVIDUAL",
          sumaAComparsa: false,
          orden: 99,
        },
      });
      assert.equal(resV1.status, 201);
    });
  });
});
