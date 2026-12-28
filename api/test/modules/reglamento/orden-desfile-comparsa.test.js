import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { crearRutasAdminPlanilla } from "../../../src/modules/reglamento/admin-planilla.routes.js";
import { abrirEdicion } from "../../../src/modules/ediciones/apertura-edicion.js";
import { abrirNoche } from "../../../src/modules/ediciones/apertura-noche.js";
import { eliminarEdicion, retirarEdicion } from "../../../src/modules/ediciones/ediciones.js";
import { guardarOrdenPresentacion } from "../../../src/modules/padron/padron-evento.js";
import { consultarPlanillaNoche, guardarPlanillaNoche, listarCandidatasPlanillaNoche } from "../../../src/modules/reglamento/planillas-noche.js";
import { obtenerVistaPrevia } from "../../../src/modules/reglamento/publicacion-reglamento.js";
import { crearVersionDesde } from "../../../src/modules/reglamento/versiones-edicion.js";
import { obtenerPlanillaJurado } from "../../../src/modules/votacion/planillas-jurado.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";
import { confirmarDesfile } from "../../helpers/confirmar-desfile.js";

const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";

const admin = "u-admin";
const jurado = "u-jurado";
const comisario = "u-comisario";
const escribano = "u-escribano";

const edicion = "10000000-0000-4000-8000-000000000027";
const version = "30000000-0000-4000-8000-000000000001";
const noche1 = "20000000-0000-4000-8000-000000000001";
const noche2 = "20000000-0000-4000-8000-000000000002";
const esp1 = "40000000-0000-4000-8000-000000000001";
const alfa = "50000000-0000-4000-8000-000000000001";
const beta = "50000000-0000-4000-8000-000000000002";
const asignacion1 = "80000000-0000-4000-8000-000000000001";
const asignacion2 = "80000000-0000-4000-8000-000000000002";

const rubroTraje1 = "70000000-0000-4000-8000-000000000001";
const rubroBateria = "70000000-0000-4000-8000-000000000002";
const rubroTraje2 = "70000000-0000-4000-8000-000000000003";

const partReinaAlfa = "61000000-0000-4000-8000-000000000001";
const partReinaBeta = "61000000-0000-4000-8000-000000000002";
const sujReinaAlfa = "60000000-0000-4000-8000-000000000001";
const sujBatAlfa = "60000000-0000-4000-8000-000000000002";
const sujReinaBeta = "60000000-0000-4000-8000-000000000003";
const sujBatBeta = "60000000-0000-4000-8000-000000000004";

const filaAlfaT1 = "90000000-0000-4000-8000-000000000001";
const filaAlfaBat = "90000000-0000-4000-8000-000000000002";
const filaAlfaT2 = "90000000-0000-4000-8000-000000000003";
const filaBetaT1 = "90000000-0000-4000-8000-000000000004";
const filaBetaBat = "90000000-0000-4000-8000-000000000005";
const filaBetaT2 = "90000000-0000-4000-8000-000000000006";

async function prepararBase(pool, { publicar = true } = {}) {
  await pool.query(
    `INSERT INTO usuario (id, nombre, correo, correo_verificado)
     VALUES ($1, 'Admin', 'admin@example.test', true),
            ($2, 'Jurado', 'jurado@example.test', true),
            ($3, 'Comisario', 'comisario@example.test', true),
            ($4, 'Escribano', 'escribano@example.test', true)`,
    [admin, jurado, comisario, escribano],
  );
  await pool.query(
    `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
     SELECT u.id, r.id, $1, false
       FROM (VALUES
         ($1::text, 'ADMINISTRADOR'),
         ($2::text, 'JURADO'),
         ($3::text, 'COMISARIO'),
         ($4::text, 'ESCRIBANO')
       ) AS u(id, codigo)
       JOIN rol r ON r.codigo = u.codigo`,
    [admin, jurado, comisario, escribano],
  );
  await pool.query(
    `INSERT INTO edicion (id, nombre, anio, estado, creada_por)
     VALUES ($1, 'Carnaval 2027', 2027, 'CONFIGURING', $2)`,
    [edicion, admin],
  );
  await abrirEdicion(pool, {
    edicionId: edicion,
    claveOperacion: "aaaaaaaa-0000-4000-8000-000000000001",
    actorId: admin,
  });
  await pool.query(
    `INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por)
     VALUES ($1, $2, 1, 'BORRADOR', 'Reglamento', $3)`,
    [version, edicion, admin],
  );
  await pool.query(
    `INSERT INTO escala_puntaje_version (version_id, edicion_id, minimo, maximo)
     VALUES ($1, $2, 1, 5)`,
    [version, edicion],
  );
  await pool.query(
    `INSERT INTO especialidad (id, edicion_id, nombre, codigo, orden)
     VALUES ($1, $2, 'Coreografía', 'J1', 1)`,
    [esp1, edicion],
  );
  await pool.query(
    `INSERT INTO rubro_version (id, version_id, edicion_id, codigo, nombre, tipo_sujeto,
                                tipo_rubro, orden, modalidad_calculo, suma_a_comparsa)
     VALUES ($1, $4, $5, 'T1', 'Reina 1er Traje', 'PERSONA', 'NOMINATIVO', 1, 'FIJO_INDIVIDUAL', false),
            ($2, $4, $5, 'BAT', 'Batería', 'BATERIA', 'NOMINATIVO', 2, 'FIJO_GENERAL', true),
            ($3, $4, $5, 'T2', 'Reina 2do Traje', 'PERSONA', 'NOMINATIVO', 3, 'FIJO_INDIVIDUAL', false)`,
    [rubroTraje1, rubroBateria, rubroTraje2, version, edicion],
  );
  await pool.query(
    `INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id)
     VALUES ($1, $4, $5), ($2, $4, $5), ($3, $4, $5)`,
    [rubroTraje1, rubroBateria, rubroTraje2, esp1, edicion],
  );
  await pool.query(
    `INSERT INTO comparsa (id, edicion_id, nombre, categoria)
     VALUES ($1, $3, 'Alfa', 'PRIMERA'), ($2, $3, 'Beta', 'PRIMERA')`,
    [alfa, beta, edicion],
  );
  await pool.query(
    `INSERT INTO participante (id, edicion_id, nombre_completo)
     VALUES ($1, $3, 'Aldana Alfa'), ($2, $3, 'Lucía Beta')`,
    [partReinaAlfa, partReinaBeta, edicion],
  );
  await pool.query(
    `INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, participante_id, nombre)
     VALUES ($1, $5, $6, 'PERSONA', $8, NULL),
            ($2, $5, $6, 'BATERIA', NULL, 'Alfa'),
            ($3, $5, $7, 'PERSONA', $9, NULL),
            ($4, $5, $7, 'BATERIA', NULL, 'Beta')`,
    [sujReinaAlfa, sujBatAlfa, sujReinaBeta, sujBatBeta, edicion, alfa, beta, partReinaAlfa, partReinaBeta],
  );
  await pool.query(
    `INSERT INTO fila_planilla (id, edicion_id, rubro_version_id, sujeto_id, especialidad_id, origen, orden)
     VALUES ($1, $7, $8,  $11, $15, 'MANUAL', 1),
            ($2, $7, $9,  $12, $15, 'GENERADA', 1),
            ($3, $7, $10, $11, $15, 'MANUAL', 1),
            ($4, $7, $8,  $13, $15, 'MANUAL', 2),
            ($5, $7, $9,  $14, $15, 'GENERADA', 2),
            ($6, $7, $10, $13, $15, 'MANUAL', 2)`,
    [
      filaAlfaT1, filaAlfaBat, filaAlfaT2, filaBetaT1, filaBetaBat, filaBetaT2,
      edicion, rubroTraje1, rubroBateria, rubroTraje2,
      sujReinaAlfa, sujBatAlfa, sujReinaBeta, sujBatBeta, esp1,
    ],
  );
  if (publicar) {
    await pool.query(
      `UPDATE version_reglamento
          SET estado = 'PUBLICADA', publicada_por = $2, publicada_en = CURRENT_TIMESTAMP
        WHERE id = $1`,
      [version, admin],
    );
  }
  await pool.query(
    `INSERT INTO noche (id, edicion_id, orden, nombre, tipo)
     VALUES ($1, $3, 1, 'Noche 1', 'COMPETENCIA'),
            ($2, $3, 2, 'Noche 2', 'COMPETENCIA')`,
    [noche1, noche2, edicion],
  );
  for (const [idAsig, idNoche] of [[asignacion1, noche1], [asignacion2, noche2]]) {
    await pool.query(
      `INSERT INTO asignacion_jurado (id, edicion_id, noche_id, especialidad_id, jurado_id, creada_por)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [idAsig, edicion, idNoche, esp1, jurado, admin],
    );
    await pool.query(
      `INSERT INTO designacion_comisario (edicion_id, noche_id, usuario_id, ayudantes)
       VALUES ($1, $2, $3, ARRAY['Ayudante Uno', 'Ayudante Dos', 'Ayudante Tres'])`,
      [edicion, idNoche, comisario],
    );
    await guardarOrdenPresentacion(pool, {
      edicionId: edicion,
      nocheId: idNoche,
      actorId: admin,
      datos: { items: [{ comparsaId: alfa, orden: 1 }, { comparsaId: beta, orden: 2 }] },
    });
  }
}

async function conServidor(pool, run) {
  const app = express();
  let usuario = admin;
  app.use(crearRutasAdminPlanilla({
    pool,
    obtenerSesion: async () => (usuario ? { user: { id: usuario } } : null),
  }));
  const servidor = app.listen(0, "127.0.0.1");
  await once(servidor, "listening");
  const base = `http://127.0.0.1:${servidor.address().port}`;
  try {
    await run(base, (quien) => { usuario = quien; });
  } finally {
    await new Promise((resolve, reject) => servidor.close((error) => (error ? reject(error) : resolve())));
  }
}

test("permite definir orden de desfile distinto por comparsa, agrupa rubros de la misma PERSONA y proyecta a candidatas, vista previa y jurado", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararBase(pool);
    await conServidor(pool, async (base, usar) => {
      const urlAlfa = `${base}/${edicion}/versiones/${version}/comparsas/${alfa}/orden-desfile`;
      const urlBeta = `${base}/${edicion}/versiones/${version}/comparsas/${beta}/orden-desfile`;

      usar(jurado);
      assert.equal((await fetch(urlAlfa)).status, 403);

      usar(admin);
      const getAlfa = await fetch(urlAlfa);
      assert.equal(getAlfa.status, 200);
      const cuerpoAlfa = await getAlfa.json();
      assert.equal(cuerpoAlfa.personalizado, false);
      assert.equal(cuerpoAlfa.editable, true);
      assert.equal(cuerpoAlfa.items.length, 3);
      // En el orden por defecto, los rubros de la misma PERSONA (T1 y T2) quedan juntos.
      assert.deepEqual(cuerpoAlfa.items.map((i) => i.rubroCodigo), ["T1", "T2", "BAT"]);

      // Validaciones de payload
      const invalido = await fetch(urlAlfa, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items: [{ sujetoId: "no-uuid", rubroId: rubroTraje1 }] }),
      });
      assert.equal(invalido.status, 400);
      assert.equal((await invalido.json()).error, "orden_desfile_invalido");

      const incompleto = await fetch(urlAlfa, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items: [{ sujetoId: sujReinaAlfa, rubroId: rubroTraje1 }] }),
      });
      assert.equal(incompleto.status, 409);
      assert.equal((await incompleto.json()).error, "orden_desfile_incompleto");

      // Alfa: si se envían separados los rubros de la misma PERSONA (T1 -> Bat -> T2),
      // el backend los normaliza contiguamente en la primera aparición de la persona (T1 -> T2 -> Bat).
      const putAlfa = await fetch(urlAlfa, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          items: [
            { sujetoId: sujReinaAlfa, rubroId: rubroTraje1 },
            { sujetoId: sujBatAlfa, rubroId: rubroBateria },
            { sujetoId: sujReinaAlfa, rubroId: rubroTraje2 },
          ],
        }),
      });
      assert.equal(putAlfa.status, 200);
      const putAlfaJson = await putAlfa.json();
      assert.equal(putAlfaJson.personalizado, true);
      assert.deepEqual(putAlfaJson.items.map((i) => i.rubroCodigo), ["T1", "T2", "BAT"]);

      // Beta: orden distinto respecto a Alfa (Batería -> Reina T2 -> Reina T1)
      const putBeta = await fetch(urlBeta, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          items: [
            { sujetoId: sujBatBeta, rubroId: rubroBateria },
            { sujetoId: sujReinaBeta, rubroId: rubroTraje2 },
            { sujetoId: sujReinaBeta, rubroId: rubroTraje1 },
          ],
        }),
      });
      assert.equal(putBeta.status, 200);
      assert.deepEqual((await putBeta.json()).items.map((i) => i.rubroCodigo), ["BAT", "T2", "T1"]);

      const candidatas = await listarCandidatasPlanillaNoche(pool, {
        edicionId: edicion, versionId: version, nocheId: noche1, especialidadId: esp1,
      });
      assert.deepEqual(
        candidatas.items.map((i) => i.id),
        [filaAlfaT1, filaAlfaT2, filaAlfaBat, filaBetaBat, filaBetaT2, filaBetaT1],
      );

      const previa = await obtenerVistaPrevia(pool, { edicionId: edicion, versionId: version });
      assert.deepEqual(
        previa.grupos.find((g) => g.comparsa.id === alfa).filas.map((f) => f.id),
        [filaAlfaT1, filaAlfaT2, filaAlfaBat],
      );
      assert.deepEqual(
        previa.grupos.find((g) => g.comparsa.id === beta).filas.map((f) => f.id),
        [filaBetaBat, filaBetaT2, filaBetaT1],
      );

      // Guardar planilla en noche 1, abrir noche 1 y verificar orden en jurado
      await guardarPlanillaNoche(pool, {
        edicionId: edicion, versionId: version, nocheId: noche1, especialidadId: esp1,
        actorId: admin, filaIds: candidatas.items.map((i) => i.id),
      });
      await abrirNoche(pool, {
        edicionId: edicion, nocheId: noche1,
        claveOperacion: "bbbbbbbb-0000-4000-8000-000000000001", actorId: admin,
      });

      const planillaJurado = await obtenerPlanillaJurado(pool, {
        asignacionId: asignacion1, juradoId: jurado,
      });
      assert.deepEqual(
        planillaJurado.comparsas.map((c) => ({ id: c.id, ordenDesfilePersonalizado: c.ordenDesfilePersonalizado })),
        [
          { id: alfa, ordenDesfilePersonalizado: true },
          { id: beta, ordenDesfilePersonalizado: true },
        ],
      );
      assert.deepEqual(
        planillaJurado.filas.map((f) => f.id),
        [filaAlfaT1, filaAlfaT2, filaAlfaBat, filaBetaBat, filaBetaT2, filaBetaT1],
      );
    });
  });
});

test("la apertura detecta un rubro general sin sujeto aunque las otras filas tengan orden", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async pool => {
    await prepararBase(pool, { publicar: false });
    await pool.query("DELETE FROM fila_planilla WHERE id=$1", [filaBetaBat]);
    await pool.query("DELETE FROM sujeto_evaluable WHERE id=$1", [sujBatBeta]);
    await confirmarDesfile(pool, edicion, version, admin);
    const contexto = { edicionId: edicion, versionId: version, nocheId: noche1, especialidadId: esp1, actorId: admin };
    await guardarPlanillaNoche(pool, { ...contexto, filaIds: [filaAlfaT1, filaBetaT1] });
    await assert.rejects(abrirNoche(pool, { ...contexto, claveOperacion: "dddddddd-0000-4000-8000-000000000004" }),
      e => e.codigo === "apertura_con_bloqueantes" && e.detalles.bloqueantes.some(
        b => b.codigo === "generales_sin_preparar" && b.comparsas[0].id === beta));
  });
});

test("abrir exige el desfile completo y respeta una selección parcial en el orden confirmado", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async pool => {
    await prepararBase(pool);
    const contexto = { edicionId: edicion, versionId: version, nocheId: noche1, especialidadId: esp1, actorId: admin };
    const abrir = () => abrirNoche(pool, { ...contexto, claveOperacion: "dddddddd-0000-4000-8000-000000000003" });
    const falla = codigo => assert.rejects(abrir, e => e.codigo === "apertura_con_bloqueantes"
      && e.detalles.bloqueantes.some(b => b.codigo === codigo));
    const filaIds = [filaAlfaT1, filaAlfaBat, filaBetaT2];
    await guardarPlanillaNoche(pool, { ...contexto, filaIds });
    await falla("orden_desfile_incompleto");
    await confirmarDesfile(pool, edicion, version, admin);
    await pool.query("DELETE FROM orden_desfile_comparsa WHERE sujeto_id=$1 AND rubro_version_id=$2", [sujReinaBeta, rubroTraje1]);
    await falla("orden_desfile_incompleto");
    await conServidor(pool, async base => {
      const res = await fetch(`${base}/${edicion}/versiones/${version}/comparsas/${beta}/orden-desfile`);
      const { items } = await res.json();
      assert.deepEqual(items.filter(i => i.pendiente).map(i => i.rubroId), [rubroTraje1]);
    });
    await confirmarDesfile(pool, edicion, version, admin);
    await guardarPlanillaNoche(pool, { ...contexto, filaIds: [...filaIds].reverse() });
    await falla("orden_planilla_desactualizado");
    assert.equal((await pool.query("SELECT estado FROM noche WHERE id=$1", [noche1])).rows[0].estado, "DRAFT");
    await guardarPlanillaNoche(pool, { ...contexto, filaIds });
    await abrir();
    await abrir();
    const planilla = await obtenerPlanillaJurado(pool, { asignacionId: asignacion1, juradoId: jurado });
    assert.deepEqual(planilla.filas.map(f => f.id), filaIds);
  });
});

test("congela noches ya abiertas al actualizar orden de desfile y propaga solo a noches competitivas en DRAFT", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararBase(pool);
    await conServidor(pool, async (base) => {
      const urlAlfa = `${base}/${edicion}/versiones/${version}/comparsas/${alfa}/orden-desfile`;

      // Orden inicial de Alfa: T1 -> Bat -> T2
      const put1 = await fetch(urlAlfa, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          items: [
            { sujetoId: sujReinaAlfa, rubroId: rubroTraje1 },
            { sujetoId: sujBatAlfa, rubroId: rubroBateria },
            { sujetoId: sujReinaAlfa, rubroId: rubroTraje2 },
          ],
        }),
      });
      assert.equal(put1.status, 200);

      await confirmarDesfile(pool, edicion, version, admin);
      // Guardamos selección en ambas noches DRAFT
      const cand1 = await listarCandidatasPlanillaNoche(pool, {
        edicionId: edicion, versionId: version, nocheId: noche1, especialidadId: esp1,
      });
      const idsIniciales = cand1.items.map((i) => i.id);
      await guardarPlanillaNoche(pool, {
        edicionId: edicion, versionId: version, nocheId: noche1, especialidadId: esp1,
        actorId: admin, filaIds: idsIniciales,
      });
      await guardarPlanillaNoche(pool, {
        edicionId: edicion, versionId: version, nocheId: noche2, especialidadId: esp1,
        actorId: admin, filaIds: idsIniciales,
      });

      // Abrimos Noche 1; Noche 2 queda en DRAFT
      await abrirNoche(pool, {
        edicionId: edicion, nocheId: noche1,
        claveOperacion: "cccccccc-0000-4000-8000-000000000001", actorId: admin,
      });

      // Reordenamos Alfa ahora que Noche 1 está OPEN y Noche 2 está DRAFT
      const put2 = await fetch(urlAlfa, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          items: [
            { sujetoId: sujBatAlfa, rubroId: rubroBateria },
            { sujetoId: sujReinaAlfa, rubroId: rubroTraje2 },
            { sujetoId: sujReinaAlfa, rubroId: rubroTraje1 },
          ],
        }),
      });
      assert.equal(put2.status, 200);
      const res2 = await put2.json();
      assert.equal(res2.nochesActualizadas, 1);

      // Noche 1 conserva su instantánea intacta
      const selN1 = await consultarPlanillaNoche(pool, {
        edicionId: edicion, versionId: version, nocheId: noche1, especialidadId: esp1,
      });
      assert.deepEqual(selN1.filaIds, idsIniciales);

      // Noche 2 recibió el nuevo orden de Alfa. Beta conserva el orden confirmado.
      const selN2 = await consultarPlanillaNoche(pool, {
        edicionId: edicion, versionId: version, nocheId: noche2, especialidadId: esp1,
      });
      assert.deepEqual(selN2.filaIds, [
        filaAlfaBat, filaAlfaT2, filaAlfaT1,
        filaBetaT1, filaBetaT2, filaBetaBat,
      ]);

      // Abrimos Noche 2: ya no quedan noches competitivas en DRAFT -> queda congelado
      await abrirNoche(pool, {
        edicionId: edicion, nocheId: noche2,
        claveOperacion: "cccccccc-0000-4000-8000-000000000002", actorId: admin,
      });

      const getCongelado = await fetch(urlAlfa);
      assert.equal((await getCongelado.json()).editable, false);

      const putCongelado = await fetch(urlAlfa, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          items: [
            { sujetoId: sujReinaAlfa, rubroId: rubroTraje1 },
            { sujetoId: sujBatAlfa, rubroId: rubroBateria },
            { sujetoId: sujReinaAlfa, rubroId: rubroTraje2 },
          ],
        }),
      });
      assert.equal(putCongelado.status, 409);
      assert.equal((await putCongelado.json()).error, "orden_desfile_congelado");

      // Trigger de BD también protege contra borrado directo
      await assert.rejects(
        pool.query("DELETE FROM orden_desfile_comparsa WHERE comparsa_id = $1", [alfa]),
        /ORDEN_DESFILE_NO_EDITABLE/,
      );
    });
  });
});

test("crearVersionDesde copia orden_desfile_comparsa y eliminar_edicion_completa limpia la tabla", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararBase(pool);
    await conServidor(pool, async (base) => {
      const urlAlfa = `${base}/${edicion}/versiones/${version}/comparsas/${alfa}/orden-desfile`;
      const put = await fetch(urlAlfa, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          items: [
            { sujetoId: sujReinaAlfa, rubroId: rubroTraje2 },
            { sujetoId: sujBatAlfa, rubroId: rubroBateria },
            { sujetoId: sujReinaAlfa, rubroId: rubroTraje1 },
          ],
        }),
      });
      assert.equal(put.status, 200);

      // Copiar versión antes de abrir ninguna noche
      const nueva = await crearVersionDesde(pool, {
        edicionId: edicion, fuenteVersionId: version, actorId: admin,
      });
      const getCopia = await fetch(`${base}/${edicion}/versiones/${nueva.id}/comparsas/${alfa}/orden-desfile`);
      assert.equal(getCopia.status, 200);
      const cuerpoCopia = await getCopia.json();
      assert.equal(cuerpoCopia.personalizado, true);
      assert.deepEqual(
        cuerpoCopia.items.map((i) => i.rubroCodigo),
        ["T2", "T1", "BAT"],
      );

      // Retirar la edición (bloquea edición ordinaria de orden_desfile_comparsa) y verificar que
      // eliminar_edicion_completa limpia orden_desfile_comparsa sin disparar ORDEN_DESFILE_NO_EDITABLE.
      await retirarEdicion(pool, { edicionId: edicion, actorId: admin });
      await eliminarEdicion(pool, { edicionId: edicion, actorId: admin });
      const { rowCount } = await pool.query("SELECT 1 FROM orden_desfile_comparsa WHERE edicion_id = $1", [edicion]);
      assert.equal(rowCount, 0);
    });
  });
});

test("comparsa con padrón no se desactiva y crearVersionDesde preserva orden de comparsas activas", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararBase(pool);
    await conServidor(pool, async (base) => {
      const urlAlfa = `${base}/${edicion}/versiones/${version}/comparsas/${alfa}/orden-desfile`;
      const put = await fetch(urlAlfa, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          items: [
            { sujetoId: sujReinaAlfa, rubroId: rubroTraje2 },
            { sujetoId: sujBatAlfa, rubroId: rubroBateria },
            { sujetoId: sujReinaAlfa, rubroId: rubroTraje1 },
          ],
        }),
      });
      assert.equal(put.status, 200);

      // El trigger de BD impide desactivar una comparsa con padrón.
      await assert.rejects(
        pool.query("UPDATE comparsa SET activa = false WHERE id = $1", [alfa]),
        { code: "23514", message: "COMPARSA_CON_PADRON" },
      );

      // Una comparsa activa con orden se copia intacta en la nueva versión.
      const nueva = await crearVersionDesde(pool, {
        edicionId: edicion, fuenteVersionId: version, actorId: admin,
      });
      assert.ok(nueva.id);
      const { rowCount } = await pool.query(
        "SELECT 1 FROM orden_desfile_comparsa WHERE version_id = $1 AND comparsa_id = $2",
        [nueva.id, alfa],
      );
      assert.equal(rowCount, 3);
    });
  });
});

test("guardarOrdenDesfileComparsa y abrirNoche concurrentes no generan deadlock 40P01", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararBase(pool);
    await confirmarDesfile(pool, edicion, version, admin);
    const cand1 = await listarCandidatasPlanillaNoche(pool, {
      edicionId: edicion, versionId: version, nocheId: noche1, especialidadId: esp1,
    });
    await guardarPlanillaNoche(pool, {
      edicionId: edicion, versionId: version, nocheId: noche1, especialidadId: esp1,
      actorId: admin, filaIds: cand1.items.map((i) => i.id),
    });
    await conServidor(pool, async (base) => {
      const urlAlfa = `${base}/${edicion}/versiones/${version}/comparsas/${alfa}/orden-desfile`;
      const [putRes, abrirRes] = await Promise.allSettled([
        fetch(urlAlfa, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            items: [
              { sujetoId: sujReinaAlfa, rubroId: rubroTraje2 },
              { sujetoId: sujBatAlfa, rubroId: rubroBateria },
              { sujetoId: sujReinaAlfa, rubroId: rubroTraje1 },
            ],
          }),
        }),
        abrirNoche(pool, {
          edicionId: edicion,
          nocheId: noche1,
          claveOperacion: "dddddddd-0000-4000-8000-000000000001",
          actorId: admin,
        }),
      ]);
      assert.equal(putRes.status, "fulfilled");
      assert.notEqual(putRes.value.status, 500);
      assert.equal(abrirRes.status, "fulfilled");
    });
  });
});

test("regresión API: Reina ya ordenada con 4 filas generales faltantes conserva Reina primera tras preparar y confirmar", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararBase(pool, { publicar: false });
    const esp2 = "40000000-0000-4000-8000-000000000002";
    const rubroPuesta = "70000000-0000-4000-8000-000000000011";
    const rubroAnim = "70000000-0000-4000-8000-000000000012";
    const rubroLetra = "70000000-0000-4000-8000-000000000013";
    const rubroVestBat = "70000000-0000-4000-8000-000000000014";
    const sujCompAlfa = "60000000-0000-4000-8000-000000000011";
    const sujTemaAlfa = "60000000-0000-4000-8000-000000000012";
    const sujCompBeta = "60000000-0000-4000-8000-000000000013";
    const sujTemaBeta = "60000000-0000-4000-8000-000000000014";

    await pool.query(
      `INSERT INTO especialidad (id, edicion_id, nombre, codigo, orden)
       VALUES ($1, $2, 'Música y Vestuario', 'J2', 2)`,
      [esp2, edicion],
    );
    await pool.query(
      `INSERT INTO asignacion_jurado (id, edicion_id, noche_id, especialidad_id, jurado_id, creada_por)
       VALUES ('80000000-0000-4000-8000-000000000012', $1, $2, $3, $4, $5)`,
      [edicion, noche1, esp2, jurado, admin],
    );
    await pool.query(
      `INSERT INTO rubro_version (id, version_id, edicion_id, codigo, nombre, tipo_sujeto,
                                  tipo_rubro, orden, modalidad_calculo, suma_a_comparsa)
       VALUES ($1, $5, $6, 'PUE', 'Puesta en escena', 'COMPARSA', 'NOMINATIVO', 4, 'FIJO_GENERAL', true),
              ($2, $5, $6, 'ANI', 'Animación', 'COMPARSA', 'NOMINATIVO', 5, 'FIJO_GENERAL', true),
              ($3, $5, $6, 'LET', 'Letra', 'TEMA_INEDITO', 'NOMINATIVO', 6, 'FIJO_GENERAL', true),
              ($4, $5, $6, 'VBAT', 'Vestuario de Batería', 'BATERIA', 'NOMINATIVO', 7, 'FIJO_GENERAL', true)`,
      [rubroPuesta, rubroAnim, rubroLetra, rubroVestBat, version, edicion],
    );
    await pool.query(
      `INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id)
       VALUES ($1, $5, $7), ($2, $5, $7), ($3, $5, $7), ($4, $5, $7),
              ($1, $6, $7), ($4, $6, $7)`,
      [rubroPuesta, rubroAnim, rubroLetra, rubroVestBat, esp1, esp2, edicion],
    );

    // Orden inicial de Alfa y Beta antes de crear sujetos/filas generales
    await confirmarDesfile(pool, edicion, version, admin);

    // 1. La apertura bloquea por generales_sin_preparar
    await assert.rejects(
      abrirNoche(pool, {
        edicionId: edicion, versionId: version, nocheId: noche1,
        claveOperacion: "eeeeeeee-0000-4000-8000-000000000001", actorId: admin,
      }),
      (e) => e.codigo === "apertura_con_bloqueantes"
        && e.detalles.bloqueantes.some((b) => b.codigo === "generales_sin_preparar"),
    );

    // 2. Preparar sujetos 1:1 y generar planilla
    await pool.query(
      `INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, nombre)
       VALUES ($1, $5, $6, 'COMPARSA', 'Alfa'),
              ($2, $5, $6, 'TEMA_INEDITO', 'Alfa'),
              ($3, $5, $7, 'COMPARSA', 'Beta'),
              ($4, $5, $7, 'TEMA_INEDITO', 'Beta')`,
      [sujCompAlfa, sujTemaAlfa, sujCompBeta, sujTemaBeta, edicion, alfa, beta],
    );

    await conServidor(pool, async (base) => {
      const urlGen = `${base}/${edicion}/versiones/${version}/planilla/generar`;
      const urlAlfa = `${base}/${edicion}/versiones/${version}/comparsas/${alfa}/orden-desfile`;

      const gen = await fetch(urlGen, { method: "POST", headers: { "content-type": "application/json" } });
      assert.equal(gen.status, 200);
      assert.ok((await gen.json()).insertadas > 0);

      // Reina sigue primera (pendiente: false) y las 4 generales aparecen al final (pendiente: true)
      const getAlfa = await (await fetch(urlAlfa)).json();
      assert.deepEqual(
        getAlfa.items.map((i) => ({ codigo: i.rubroCodigo, pendiente: i.pendiente })),
        [
          { codigo: "T1", pendiente: false },
          { codigo: "T2", pendiente: false },
          { codigo: "BAT", pendiente: false },
          { codigo: "PUE", pendiente: true },
          { codigo: "ANI", pendiente: true },
          { codigo: "LET", pendiente: true },
          { codigo: "VBAT", pendiente: true },
        ],
      );

      // 3. Sin confirmar el orden completo, abrirNoche bloquea con orden_desfile_incompleto
      await assert.rejects(
        abrirNoche(pool, {
          edicionId: edicion, versionId: version, nocheId: noche1,
          claveOperacion: "eeeeeeee-0000-4000-8000-000000000002", actorId: admin,
        }),
        (e) => e.codigo === "apertura_con_bloqueantes"
          && e.detalles.bloqueantes.some((b) => b.codigo === "orden_desfile_incompleto"),
      );

      // 4. Confirmar orden completo con Reina primero y las 4 generales intercaladas
      const ordenAlfa = [
        { sujetoId: sujReinaAlfa, rubroId: rubroTraje1 },
        { sujetoId: sujReinaAlfa, rubroId: rubroTraje2 },
        { sujetoId: sujCompAlfa, rubroId: rubroPuesta },
        { sujetoId: sujBatAlfa, rubroId: rubroBateria },
        { sujetoId: sujCompAlfa, rubroId: rubroAnim },
        { sujetoId: sujTemaAlfa, rubroId: rubroLetra },
        { sujetoId: sujBatAlfa, rubroId: rubroVestBat },
      ];
      const putAlfa = await fetch(urlAlfa, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items: ordenAlfa }),
      });
      assert.equal(putAlfa.status, 200);
      await confirmarDesfile(pool, edicion, version, admin);

      const cand1 = await listarCandidatasPlanillaNoche(pool, {
        edicionId: edicion, versionId: version, nocheId: noche1, especialidadId: esp1,
      });
      await guardarPlanillaNoche(pool, {
        edicionId: edicion, versionId: version, nocheId: noche1, especialidadId: esp1,
        actorId: admin, filaIds: cand1.items.map((i) => i.id),
      });
      const cand2 = await listarCandidatasPlanillaNoche(pool, {
        edicionId: edicion, versionId: version, nocheId: noche1, especialidadId: esp2,
      });
      await guardarPlanillaNoche(pool, {
        edicionId: edicion, versionId: version, nocheId: noche1, especialidadId: esp2,
        actorId: admin, filaIds: cand2.items.map((i) => i.id),
      });

      await abrirNoche(pool, {
        edicionId: edicion, versionId: version, nocheId: noche1,
        claveOperacion: "eeeeeeee-0000-4000-8000-000000000003", actorId: admin,
      });
      const planillaJurado = await obtenerPlanillaJurado(pool, {
        asignacionId: asignacion1, juradoId: jurado,
      });
      assert.deepEqual(
        planillaJurado.filas.map((f) => f.id),
        cand1.items.map((i) => i.id),
      );
      const filasAlfaJurado = planillaJurado.filas.filter((f) => f.sujeto.comparsa.id === alfa);
      assert.deepEqual(
        filasAlfaJurado.map((f) => f.rubro.codigo),
        ["T1", "T2", "PUE", "BAT", "ANI", "LET", "VBAT"],
      );
    });
  });
});

test("RBAC, auditoría, idempotencia, exclusiones y GET sin escrituras en orden-desfile y planilla/generar", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararBase(pool, { publicar: false });
    const rubroComp = "70000000-0000-4000-8000-000000000021";
    const sujCompAlfa = "60000000-0000-4000-8000-000000000021";
    await pool.query(
      `INSERT INTO rubro_version (id, version_id, edicion_id, codigo, nombre, tipo_sujeto,
                                  tipo_rubro, orden, modalidad_calculo, suma_a_comparsa)
       VALUES ($1, $2, $3, 'PUE', 'Puesta en escena', 'COMPARSA', 'NOMINATIVO', 4, 'FIJO_GENERAL', true)`,
      [rubroComp, version, edicion],
    );
    await pool.query(
      `INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id)
       VALUES ($1, $2, $3)`,
      [rubroComp, esp1, edicion],
    );
    await pool.query(
      `INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, nombre)
       VALUES ($1, $2, $3, 'COMPARSA', 'Alfa')`,
      [sujCompAlfa, edicion, alfa],
    );
    // Marcar fila de batería de Alfa como excluida para verificar que generarPlanilla la respeta.
    await pool.query("UPDATE fila_planilla SET excluida = true WHERE id = $1", [filaAlfaBat]);

    await conServidor(pool, async (base, usar) => {
      const urlGet = `${base}/${edicion}/versiones/${version}/comparsas/${alfa}/orden-desfile`;
      const urlGen = `${base}/${edicion}/versiones/${version}/planilla/generar`;
      const audAntes = (await pool.query("SELECT COUNT(*)::int AS n FROM auditoria WHERE edicion_id = $1", [edicion])).rows[0].n;
      const filasAntes = (await pool.query("SELECT COUNT(*)::int AS n FROM fila_planilla WHERE edicion_id = $1", [edicion])).rows[0].n;
      const sujAntes = (await pool.query("SELECT COUNT(*)::int AS n FROM sujeto_evaluable WHERE edicion_id = $1", [edicion])).rows[0].n;
      const ordenAntes = (await pool.query("SELECT COUNT(*)::int AS n FROM orden_desfile_comparsa WHERE edicion_id = $1", [edicion])).rows[0].n;

      // 401 sin sesión
      usar(null);
      assert.equal((await fetch(urlGet)).status, 401);
      assert.equal((await fetch(urlGet, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ items: [] }) })).status, 401);
      assert.equal((await fetch(urlGen, { method: "POST" })).status, 401);

      // 403 con JURADO y ESCRIBANO
      for (const rol of [jurado, escribano]) {
        usar(rol);
        assert.equal((await fetch(urlGet)).status, 403);
        assert.equal((await fetch(urlGet, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ items: [] }) })).status, 403);
        assert.equal((await fetch(urlGen, { method: "POST" })).status, 403);
      }

      // GET como ADMINISTRADOR nunca escribe
      usar(admin);
      const resGet = await fetch(urlGet);
      assert.equal(resGet.status, 200);
      assert.equal((await pool.query("SELECT COUNT(*)::int AS n FROM auditoria WHERE edicion_id = $1", [edicion])).rows[0].n, audAntes);
      assert.equal((await pool.query("SELECT COUNT(*)::int AS n FROM fila_planilla WHERE edicion_id = $1", [edicion])).rows[0].n, filasAntes);
      assert.equal((await pool.query("SELECT COUNT(*)::int AS n FROM sujeto_evaluable WHERE edicion_id = $1", [edicion])).rows[0].n, sujAntes);
      assert.equal((await pool.query("SELECT COUNT(*)::int AS n FROM orden_desfile_comparsa WHERE edicion_id = $1", [edicion])).rows[0].n, ordenAntes);

      // POST generar: crea 1 fila (Puesta en escena para Alfa), audita planilla_generada, respeta excluida y es idempotente
      const gen1 = await fetch(urlGen, { method: "POST" });
      assert.equal(gen1.status, 200);
      assert.equal((await gen1.json()).insertadas, 1);
      const gen2 = await fetch(urlGen, { method: "POST" });
      assert.equal(gen2.status, 200);
      assert.equal((await gen2.json()).insertadas, 0);
      const batRow = (await pool.query("SELECT excluida FROM fila_planilla WHERE id = $1", [filaAlfaBat])).rows[0];
      assert.equal(batRow.excluida, true);

      // PUT orden-desfile audita orden_desfile_comparsa_guardado
      const resPut = await fetch(urlGet, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          items: [
            { sujetoId: sujReinaAlfa, rubroId: rubroTraje1 },
            { sujetoId: sujReinaAlfa, rubroId: rubroTraje2 },
            { sujetoId: sujCompAlfa, rubroId: rubroComp },
          ],
        }),
      });
      assert.equal(resPut.status, 200);

      const ops = (await pool.query(
        "SELECT operacion FROM auditoria WHERE edicion_id = $1 ORDER BY id",
        [edicion],
      )).rows.map((r) => r.operacion);
      assert.ok(ops.includes("planilla_generada"));
      assert.ok(ops.includes("orden_desfile_comparsa_guardado"));
    });
  });
});

test("ensayo integral multi-especialidad: vista previa, selección guardada y planilla del jurado coinciden ID por ID", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararBase(pool, { publicar: false });
    const esp2 = "40000000-0000-4000-8000-000000000002";
    const asigEsp2 = "80000000-0000-4000-8000-000000000012";
    const rubroPuesta = "70000000-0000-4000-8000-000000000031";
    const rubroAnim = "70000000-0000-4000-8000-000000000032";
    const rubroLetra = "70000000-0000-4000-8000-000000000033";
    const rubroVestBat = "70000000-0000-4000-8000-000000000034";
    const sujCompAlfa = "60000000-0000-4000-8000-000000000031";
    const sujTemaAlfa = "60000000-0000-4000-8000-000000000032";
    const sujCompBeta = "60000000-0000-4000-8000-000000000033";
    const sujTemaBeta = "60000000-0000-4000-8000-000000000034";

    await pool.query(
      `INSERT INTO especialidad (id, edicion_id, nombre, codigo, orden)
       VALUES ($1, $2, 'Vestuario y Música', 'J2', 2)`,
      [esp2, edicion],
    );
    await pool.query(
      `INSERT INTO asignacion_jurado (id, edicion_id, noche_id, especialidad_id, jurado_id, creada_por)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [asigEsp2, edicion, noche1, esp2, jurado, admin],
    );
    await pool.query(
      `INSERT INTO rubro_version (id, version_id, edicion_id, codigo, nombre, tipo_sujeto,
                                  tipo_rubro, orden, modalidad_calculo, suma_a_comparsa)
       VALUES ($1, $5, $6, 'PUE', 'Puesta en escena', 'COMPARSA', 'NOMINATIVO', 4, 'FIJO_GENERAL', true),
              ($2, $5, $6, 'ANI', 'Animación', 'COMPARSA', 'NOMINATIVO', 5, 'FIJO_GENERAL', true),
              ($3, $5, $6, 'LET', 'Letra', 'TEMA_INEDITO', 'NOMINATIVO', 6, 'FIJO_GENERAL', true),
              ($4, $5, $6, 'VBAT', 'Vestuario de Batería', 'BATERIA', 'NOMINATIVO', 7, 'FIJO_GENERAL', true)`,
      [rubroPuesta, rubroAnim, rubroLetra, rubroVestBat, version, edicion],
    );
    await pool.query(
      `INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id)
       VALUES ($1, $5, $7), ($2, $5, $7), ($3, $5, $7), ($4, $5, $7),
              ($8, $6, $7), ($1, $6, $7), ($3, $6, $7), ($4, $6, $7)`,
      [rubroPuesta, rubroAnim, rubroLetra, rubroVestBat, esp1, esp2, edicion, rubroTraje1],
    );
    await pool.query(
      `INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, nombre)
       VALUES ($1, $5, $6, 'COMPARSA', 'Alfa'),
              ($2, $5, $6, 'TEMA_INEDITO', 'Alfa'),
              ($3, $5, $7, 'COMPARSA', 'Beta'),
              ($4, $5, $7, 'TEMA_INEDITO', 'Beta')`,
      [sujCompAlfa, sujTemaAlfa, sujCompBeta, sujTemaBeta, edicion, alfa, beta],
    );
    await pool.query(
      `INSERT INTO fila_planilla (id, edicion_id, rubro_version_id, sujeto_id, especialidad_id, origen, orden)
       VALUES ('90000000-0000-4000-8000-000000000091', $1, $2, $3, $4, 'MANUAL', 1),
              ('90000000-0000-4000-8000-000000000092', $1, $2, $5, $4, 'MANUAL', 2)`,
      [edicion, rubroTraje1, sujReinaAlfa, esp2, sujReinaBeta],
    );

    await conServidor(pool, async (base) => {
      assert.equal((await fetch(`${base}/${edicion}/versiones/${version}/planilla/generar`, { method: "POST" })).status, 200);
      const putAlfa = await fetch(`${base}/${edicion}/versiones/${version}/comparsas/${alfa}/orden-desfile`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          items: [
            { sujetoId: sujReinaAlfa, rubroId: rubroTraje1 },
            { sujetoId: sujReinaAlfa, rubroId: rubroTraje2 },
            { sujetoId: sujCompAlfa, rubroId: rubroPuesta },
            { sujetoId: sujTemaAlfa, rubroId: rubroLetra },
            { sujetoId: sujCompAlfa, rubroId: rubroAnim },
            { sujetoId: sujBatAlfa, rubroId: rubroBateria },
            { sujetoId: sujBatAlfa, rubroId: rubroVestBat },
          ],
        }),
      });
      assert.equal(putAlfa.status, 200);
      const putBeta = await fetch(`${base}/${edicion}/versiones/${version}/comparsas/${beta}/orden-desfile`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          items: [
            { sujetoId: sujReinaBeta, rubroId: rubroTraje2 },
            { sujetoId: sujReinaBeta, rubroId: rubroTraje1 },
            { sujetoId: sujBatBeta, rubroId: rubroVestBat },
            { sujetoId: sujCompBeta, rubroId: rubroAnim },
            { sujetoId: sujTemaBeta, rubroId: rubroLetra },
            { sujetoId: sujCompBeta, rubroId: rubroPuesta },
            { sujetoId: sujBatBeta, rubroId: rubroBateria },
          ],
        }),
      });
      assert.equal(putBeta.status, 200);

      for (const espId of [esp1, esp2]) {
        const cand = await listarCandidatasPlanillaNoche(pool, {
          edicionId: edicion, versionId: version, nocheId: noche1, especialidadId: espId,
        });
        await guardarPlanillaNoche(pool, {
          edicionId: edicion, versionId: version, nocheId: noche1, especialidadId: espId,
          actorId: admin, filaIds: cand.items.map((i) => i.id),
        });
      }

      await abrirNoche(pool, {
        edicionId: edicion, versionId: version, nocheId: noche1,
        claveOperacion: "ffffffff-0000-4000-8000-000000000001", actorId: admin,
      });

      for (const [espId, asigId] of [[esp1, asignacion1], [esp2, asigEsp2]]) {
        const cand = await listarCandidatasPlanillaNoche(pool, {
          edicionId: edicion, versionId: version, nocheId: noche1, especialidadId: espId,
        });
        const sel = await consultarPlanillaNoche(pool, {
          edicionId: edicion, versionId: version, nocheId: noche1, especialidadId: espId,
        });
        const pj = await obtenerPlanillaJurado(pool, { asignacionId: asigId, juradoId: jurado });
        assert.deepEqual(sel.filaIds, cand.items.map((i) => i.id));
        assert.deepEqual(pj.filas.map((f) => f.id), cand.items.map((i) => i.id));
        assert.ok(pj.comparsas.every((c) => c.ordenDesfilePersonalizado === true));
      }

      const pj1 = await obtenerPlanillaJurado(pool, { asignacionId: asignacion1, juradoId: jurado });
      assert.deepEqual(
        pj1.filas.filter((f) => f.sujeto.comparsa.id === alfa).map((f) => f.rubro.codigo),
        ["T1", "T2", "PUE", "LET", "ANI", "BAT", "VBAT"],
      );
      const pj2 = await obtenerPlanillaJurado(pool, { asignacionId: asigEsp2, juradoId: jurado });
      assert.deepEqual(
        pj2.filas.filter((f) => f.sujeto.comparsa.id === alfa).map((f) => f.rubro.codigo),
        ["T1", "PUE", "LET", "VBAT"],
      );
      assert.deepEqual(
        pj2.filas.filter((f) => f.sujeto.comparsa.id === beta).map((f) => f.rubro.codigo),
        ["T1", "VBAT", "LET", "PUE"],
      );
    });
  });
});
