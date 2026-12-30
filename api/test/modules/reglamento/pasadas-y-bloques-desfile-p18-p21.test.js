import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { crearRutasAdminPlanilla } from "../../../src/modules/reglamento/admin-planilla.routes.js";
import { abrirEdicion } from "../../../src/modules/ediciones/apertura-edicion.js";
import { abrirNoche } from "../../../src/modules/ediciones/apertura-noche.js";
import { eliminarEdicion } from "../../../src/modules/ediciones/ediciones.js";
import { guardarOrdenPresentacion } from "../../../src/modules/padron/padron-evento.js";
import {
  guardarOrdenDesfileComparsa,
  listarOrdenDesfileComparsa,
} from "../../../src/modules/reglamento/orden-desfile.js";
import {
  consultarPlanillaNoche,
  guardarPlanillaNoche,
  listarCandidatasPlanillaNoche,
} from "../../../src/modules/reglamento/planillas-noche.js";
import { obtenerVistaPrevia } from "../../../src/modules/reglamento/publicacion-reglamento.js";
import { crearVersionDesde } from "../../../src/modules/reglamento/versiones-edicion.js";
import { obtenerPlanillaJurado } from "../../../src/modules/votacion/planillas-jurado.js";
import { recibirPlanilla } from "../../../src/modules/votacion/recepcion-planillas.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";
import { confirmarDesfile } from "../../helpers/confirmar-desfile.js";

const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";

const admin = "u-admin";
const jurado = "u-jurado";
const comisario = "u-comisario";

const edicion = "11000000-0000-4000-8000-000000000027";
const edicionHist = "11000000-0000-4000-8000-000000000026";
const version = "31000000-0000-4000-8000-000000000001";
const versionHist = "31000000-0000-4000-8000-000000000002";
const noche1 = "21000000-0000-4000-8000-000000000001";
const noche2 = "21000000-0000-4000-8000-000000000002";
const noche3 = "21000000-0000-4000-8000-000000000004";
const nocheHist = "21000000-0000-4000-8000-000000000003";
const esp1 = "41000000-0000-4000-8000-000000000001";
const esp2 = "41000000-0000-4000-8000-000000000002";
const espHist = "41000000-0000-4000-8000-000000000003";
const compA = "51000000-0000-4000-8000-000000000001";
const compB = "51000000-0000-4000-8000-000000000002";
const compHist = "51000000-0000-4000-8000-000000000003";
const asig1 = "81000000-0000-4000-8000-000000000001";
const asig2 = "81000000-0000-4000-8000-000000000002";
const asigHist = "81000000-0000-4000-8000-000000000003";

// Rubros ficticios que reproducen Apertura → Bloque Infantil → Grupos → Música → Carroza/Reina 2da pasada → Generales
const rubroReinaComparsa = "71000000-0000-4000-8000-000000000001";
const rubroAnunciadora = "71000000-0000-4000-8000-000000000002";
const rubroReinaInfantil = "71000000-0000-4000-8000-000000000003";
const rubroGrupoAdulto = "71000000-0000-4000-8000-000000000004";
const rubroMusica = "71000000-0000-4000-8000-000000000005";
const rubroCarroza = "71000000-0000-4000-8000-000000000006";
const rubroBateria = "71000000-0000-4000-8000-000000000007";
const rubroHist = "71000000-0000-4000-8000-000000000008";

const partReinaA = "61100000-0000-4000-8000-000000000001";
const partAnunA = "61100000-0000-4000-8000-000000000002";
const partInfA = "61100000-0000-4000-8000-000000000003";
const sujReinaA = "62000000-0000-4000-8000-000000000001";
const sujAnunA = "62000000-0000-4000-8000-000000000002";
const sujInfA = "62000000-0000-4000-8000-000000000003";
const sujGrupoA = "62000000-0000-4000-8000-000000000004";
const sujMusicaA = "62000000-0000-4000-8000-000000000005";
const sujCarrozaA = "62000000-0000-4000-8000-000000000006";
const sujBatA = "62000000-0000-4000-8000-000000000007";
const sujBatB = "62000000-0000-4000-8000-000000000008";
const sujMusicaB = "62000000-0000-4000-8000-000000000009";
const sujBatHist = "62000000-0000-4000-8000-000000000010";

const fReinaAE1 = "91000000-0000-4000-8000-000000000001";
const fReinaAE2 = "91000000-0000-4000-8000-000000000002";
const fAnunAE1 = "91000000-0000-4000-8000-000000000003";
const fInfAE1 = "91000000-0000-4000-8000-000000000004";
const fGrupoAE1 = "91000000-0000-4000-8000-000000000005";
const fMusicaAE1 = "91000000-0000-4000-8000-000000000006";
const fCarrozaAE1 = "91000000-0000-4000-8000-000000000007";
const fBatAE1 = "91000000-0000-4000-8000-000000000008";
const fBatBE1 = "91000000-0000-4000-8000-000000000009";
const fMusicaBE1 = "91000000-0000-4000-8000-000000000010";
const fHist = "91000000-0000-4000-8000-000000000011";

async function prepararBase(pool) {
  await pool.query(
    `INSERT INTO usuario (id, nombre, correo, correo_verificado)
     VALUES ($1, 'Admin', 'admin-p18@example.test', true),
            ($2, 'Jurado', 'jurado-p18@example.test', true),
            ($3, 'Comisario', 'comisario-p18@example.test', true)`,
    [admin, jurado, comisario],
  );
  await pool.query(
    `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
     SELECT u.id, r.id, $1, false
       FROM (VALUES ($1::text, 'ADMINISTRADOR'), ($2::text, 'JURADO'), ($3::text, 'COMISARIO')) AS u(id, codigo)
       JOIN rol r ON r.codigo = u.codigo`,
    [admin, jurado, comisario],
  );
  await pool.query(
    `INSERT INTO edicion (id, nombre, anio, estado, creada_por, version_motor, version_plantilla)
     VALUES ($1, 'Edición Pasadas Ficticia', 2027, 'CONFIGURING', $2, 'GOYA_2027_V2_3', 'GOYA_2027_V2_3')`,
    [edicion, admin],
  );
  await pool.query(
    `INSERT INTO noche (id, edicion_id, orden, nombre, tipo)
     VALUES ($1, $4, 1, 'Noche 1', 'COMPETENCIA'),
            ($2, $4, 2, 'Noche 2', 'COMPETENCIA'),
            ($3, $4, 3, 'Noche 3', 'COMPETENCIA')`,
    [noche1, noche2, noche3, edicion],
  );
  await abrirEdicion(pool, {
    edicionId: edicion,
    claveOperacion: "bbbbbbbb-0000-4000-8000-000000000001",
    actorId: admin,
  });
  await pool.query(
    `INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por)
     VALUES ($1, $2, 1, 'BORRADOR', 'GOYA_2027_V2_3', $3)`,
    [version, edicion, admin],
  );
  await pool.query(
    `INSERT INTO escala_puntaje_version (version_id, edicion_id, minimo, maximo)
     VALUES ($1, $2, 1, 5)`,
    [version, edicion],
  );
  await pool.query(
    `INSERT INTO especialidad (id, edicion_id, nombre, codigo, orden)
     VALUES ($1, $3, 'Baile', 'GOYA_CORE', 1),
            ($2, $3, 'Vestuario', 'GOYA_VEST', 2)`,
    [esp1, esp2, edicion],
  );
  await pool.query(
    `INSERT INTO rubro_version (id, version_id, edicion_id, codigo, nombre, tipo_sujeto, tipo_rubro, orden, modalidad_calculo, suma_a_comparsa, nominados_maximos_por_comparsa)
     VALUES ($1, $8, $9, 'reina_de_comparsa', 'Reina de comparsa', 'PERSONA', 'NOMINATIVO', 1, 'FIJO_INDIVIDUAL', true, NULL),
            ($2, $8, $9, 'anunciadora', 'Anunciador/a', 'PERSONA', 'NOMINATIVO', 2, 'FIJO_INDIVIDUAL', true, NULL),
            ($3, $8, $9, 'reina_infantil', 'Reina Infantil', 'PERSONA', 'NOMINATIVO', 3, 'FIJO_INDIVIDUAL', false, NULL),
            ($4, $8, $9, 'mejor_grupo', 'Mejor Grupo de Pasistas', 'GRUPO', 'ALEATORIO', 4, 'ALEATORIO', false, 4),
            ($5, $8, $9, 'grupo_musical', 'Grupo Musical', 'BANDA_MUSICAL', 'NOMINATIVO', 5, 'FIJO_GENERAL', true, NULL),
            ($6, $8, $9, 'carroza_reina', 'Carroza de Reina', 'CARROZA_REINA', 'NOMINATIVO', 6, 'FIJO_GENERAL', true, NULL),
            ($7, $8, $9, 'bateria', 'Batería', 'BATERIA', 'NOMINATIVO', 7, 'FIJO_GENERAL', true, NULL)`,
    [rubroReinaComparsa, rubroAnunciadora, rubroReinaInfantil, rubroGrupoAdulto, rubroMusica, rubroCarroza, rubroBateria, version, edicion],
  );
  await pool.query(
    `INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id)
     VALUES ($1, $8, $10), ($1, $9, $10),
            ($2, $8, $10),
            ($3, $8, $10),
            ($4, $8, $10),
            ($5, $8, $10),
            ($6, $8, $10),
            ($7, $8, $10)`,
    [rubroReinaComparsa, rubroAnunciadora, rubroReinaInfantil, rubroGrupoAdulto, rubroMusica, rubroCarroza, rubroBateria, esp1, esp2, edicion],
  );
  await pool.query(
    `INSERT INTO comparsa (id, edicion_id, nombre, categoria)
     VALUES ($1, $3, 'Comparsa Ficticia Uno', 'PRIMERA'),
            ($2, $3, 'Comparsa Ficticia Dos', 'PRIMERA')`,
    [compA, compB, edicion],
  );
  await pool.query(
    `INSERT INTO participante (id, edicion_id, nombre_completo)
     VALUES ($1, $4, 'Reina Ficticia'),
            ($2, $4, 'Anunciadora Ficticia'),
            ($3, $4, 'Niña Ficticia')`,
    [partReinaA, partAnunA, partInfA, edicion],
  );
  await pool.query(
    `INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, participante_id, nombre, representacion, cantidad_integrantes)
     VALUES ($1, $10, $11, 'PERSONA', $13, NULL, 'Traje apertura inicial', NULL),
            ($2, $10, $11, 'PERSONA', $14, NULL, 'Apertura', NULL),
            ($3, $10, $11, 'PERSONA', $15, NULL, 'Infantil', NULL),
            ($4, $10, $11, 'GRUPO', NULL, 'Grupo Alfa Ficticio', NULL, 6),
            ($5, $10, $11, 'BANDA_MUSICAL', NULL, 'Banda Ficticia Uno', NULL, NULL),
            ($6, $10, $11, 'CARROZA_REINA', NULL, 'Carroza Ficticia Uno', NULL, NULL),
            ($7, $10, $11, 'BATERIA', NULL, 'Batería Ficticia Uno', NULL, NULL),
            ($8, $10, $12, 'BATERIA', NULL, 'Batería Ficticia Dos', NULL, NULL),
            ($9, $10, $12, 'BANDA_MUSICAL', NULL, 'Banda Ficticia Dos', NULL, NULL)`,
    [sujReinaA, sujAnunA, sujInfA, sujGrupoA, sujMusicaA, sujCarrozaA, sujBatA, sujBatB, sujMusicaB, edicion, compA, compB, partReinaA, partAnunA, partInfA],
  );
  await pool.query(
    `INSERT INTO fila_planilla (id, edicion_id, rubro_version_id, sujeto_id, especialidad_id, origen, orden)
     VALUES ($1,  $11, $12, $19, $26, 'MANUAL', 1),
            ($2,  $11, $12, $19, $27, 'MANUAL', 1),
            ($3,  $11, $13, $20, $26, 'MANUAL', 1),
            ($4,  $11, $14, $21, $26, 'MANUAL', 1),
            ($5,  $11, $15, $22, $26, 'MANUAL', 1),
            ($6,  $11, $16, $23, $26, 'GENERADA', 1),
            ($7,  $11, $17, $24, $26, 'GENERADA', 1),
            ($8,  $11, $18, $25, $26, 'GENERADA', 1),
            ($9,  $11, $18, $28, $26, 'GENERADA', 2),
            ($10, $11, $16, $29, $26, 'GENERADA', 2)`,
    [
      fReinaAE1, fReinaAE2, fAnunAE1, fInfAE1, fGrupoAE1, fMusicaAE1, fCarrozaAE1, fBatAE1, fBatBE1, fMusicaBE1,
      edicion,
      rubroReinaComparsa, rubroAnunciadora, rubroReinaInfantil, rubroGrupoAdulto, rubroMusica, rubroCarroza, rubroBateria,
      sujReinaA, sujAnunA, sujInfA, sujGrupoA, sujMusicaA, sujCarrozaA, sujBatA,
      esp1, esp2, sujBatB, sujMusicaB,
    ],
  );
  await pool.query(
    `UPDATE version_reglamento SET estado = 'PUBLICADA', publicada_por = $2, publicada_en = CURRENT_TIMESTAMP WHERE id = $1`,
    [version, admin],
  );
  for (const [idAsig, idNoche] of [[asig1, noche1], [asig2, noche2]]) {
    await pool.query(
      `INSERT INTO asignacion_jurado (id, edicion_id, noche_id, especialidad_id, jurado_id, creada_por)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [idAsig, edicion, idNoche, esp1, jurado, admin],
    );
    await pool.query(
      `INSERT INTO designacion_comisario (edicion_id, noche_id, usuario_id, ayudantes)
       VALUES ($1, $2, $3, ARRAY['A1', 'A2', 'A3'])`,
      [edicion, idNoche, comisario],
    );
    await guardarOrdenPresentacion(pool, {
      edicionId: edicion,
      nocheId: idNoche,
      actorId: admin,
      datos: { items: [{ comparsaId: compA, orden: 1 }, { comparsaId: compB, orden: 2 }] },
    });
  }
}

async function prepararEdicionHistorica(pool) {
  await pool.query(
    `INSERT INTO edicion (id, nombre, anio, estado, creada_por, version_motor, version_plantilla)
     VALUES ($1, 'Edición Histórica 2026', 2026, 'CONFIGURING', $2, 'GOYA_2026_V1', 'GOYA_BASE_V1')`,
    [edicionHist, admin],
  );
  await abrirEdicion(pool, {
    edicionId: edicionHist,
    claveOperacion: "bbbbbbbb-0000-4000-8000-000000000099",
    actorId: admin,
  });
  await pool.query(
    `INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por)
     VALUES ($1, $2, 1, 'BORRADOR', 'BASE_V1', $3)`,
    [versionHist, edicionHist, admin],
  );
  await pool.query(
    `INSERT INTO escala_puntaje_version (version_id, edicion_id, minimo, maximo) VALUES ($1, $2, 1, 5)`,
    [versionHist, edicionHist],
  );
  await pool.query(
    `INSERT INTO especialidad (id, edicion_id, nombre, codigo, orden) VALUES ($1, $2, 'General', 'GEN', 1)`,
    [espHist, edicionHist],
  );
  await pool.query(
    `INSERT INTO rubro_version (id, version_id, edicion_id, codigo, nombre, tipo_sujeto, tipo_rubro, orden, modalidad_calculo, suma_a_comparsa)
     VALUES ($1, $2, $3, 'bateria', 'Batería', 'BATERIA', 'NOMINATIVO', 1, 'FIJO_GENERAL', true)`,
    [rubroHist, versionHist, edicionHist],
  );
  await pool.query(
    `INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id) VALUES ($1, $2, $3)`,
    [rubroHist, espHist, edicionHist],
  );
  await pool.query(
    `INSERT INTO comparsa (id, edicion_id, nombre, categoria) VALUES ($1, $2, 'Comparsa Hist', 'PRIMERA')`,
    [compHist, edicionHist],
  );
  await pool.query(
    `INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, nombre) VALUES ($1, $2, $3, 'BATERIA', 'Bat Hist')`,
    [sujBatHist, edicionHist, compHist],
  );
  await pool.query(
    `INSERT INTO fila_planilla (id, edicion_id, rubro_version_id, sujeto_id, especialidad_id, origen, orden)
     VALUES ($1, $2, $3, $4, $5, 'GENERADA', 1)`,
    [fHist, edicionHist, rubroHist, sujBatHist, espHist],
  );
  await pool.query(
    `UPDATE version_reglamento SET estado = 'PUBLICADA', publicada_por = $2, publicada_en = CURRENT_TIMESTAMP WHERE id = $1`,
    [versionHist, admin],
  );
  await pool.query(
    `INSERT INTO noche (id, edicion_id, orden, nombre, tipo) VALUES ($1, $2, 1, 'Noche Hist', 'COMPETENCIA')`,
    [nocheHist, edicionHist],
  );
  await pool.query(
    `INSERT INTO asignacion_jurado (id, edicion_id, noche_id, especialidad_id, jurado_id, creada_por)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [asigHist, edicionHist, nocheHist, espHist, jurado, admin],
  );
  await pool.query(
    `INSERT INTO designacion_comisario (edicion_id, noche_id, usuario_id, ayudantes)
     VALUES ($1, $2, $3, ARRAY['A1', 'A2', 'A3'])`,
    [edicionHist, nocheHist, comisario],
  );
  await guardarOrdenPresentacion(pool, {
    edicionId: edicionHist,
    nocheId: nocheHist,
    actorId: admin,
    datos: { items: [{ comparsaId: compHist, orden: 1 }] },
  });
  await guardarPlanillaNoche(pool, {
    edicionId: edicionHist,
    versionId: versionHist,
    nocheId: nocheHist,
    especialidadId: espHist,
    actorId: admin,
    filaIds: [fHist],
  });
  await confirmarDesfile(pool, edicionHist, versionHist, admin);
  await abrirNoche(pool, {
    edicionId: edicionHist,
    nocheId: nocheHist,
    claveOperacion: "bbbbbbbb-0000-4000-8000-000000000088",
    actorId: admin,
  });
  await recibirPlanilla(pool, jurado, {
    operationId: "cccccccc-0000-4000-8000-000000000001",
    asignacionId: asigHist,
    versionId: versionHist,
    puntajes: [{ filaId: fHist, valor: 5, noPresentado: false }],
  });
}

test("P18/P21: Reina en dos pasadas (filas 4-5 y 147-149) con representación distinta y referencia informativa sin duplicar voto ni arrastrar rubros", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararBase(pool);

    const resultado = await guardarOrdenDesfileComparsa(pool, {
      edicionId: edicion,
      versionId: version,
      comparsaId: compA,
      actorId: admin,
      bloques: [
        { id: "b-inf-ini", titulo: "Inicio bloque infantil", descripcion: "Equivalente a A6", tipo: "INICIO_BLOQUE", posicionDesfile: 3 },
        { id: "b-inf-fin", titulo: "Fin bloque infantil", descripcion: "Equivalente a A56", tipo: "FIN_BLOQUE", posicionDesfile: 5 },
        { id: "b-mus", titulo: "Bloque musical", descripcion: "Evaluaciones musicales", tipo: "BLOQUE", posicionDesfile: 7 },
        { id: "b-gen", titulo: "Evaluaciones generales", descripcion: "Al cierre", tipo: "BLOQUE", posicionDesfile: 11 },
      ],
      pasadas: [
        {
          id: "p-reina-1",
          orden: 1,
          posicionDesfile: 1,
          sujetoId: sujReinaA,
          representacion: "Apertura - Reina en pasarela",
          criterios: [{ rubroId: rubroReinaComparsa, esObligacion: true }],
        },
        {
          id: "p-anun",
          orden: 2,
          posicionDesfile: 2,
          sujetoId: sujAnunA,
          representacion: "Apertura",
          criterios: [{ rubroId: rubroAnunciadora, esObligacion: true }],
        },
        {
          id: "p-inf",
          orden: 3,
          posicionDesfile: 4,
          sujetoId: sujInfA,
          bloqueId: "b-inf-ini",
          representacion: "Reina infantil",
          criterios: [{ rubroId: rubroReinaInfantil, esObligacion: true }],
        },
        {
          id: "p-grupo",
          orden: 4,
          posicionDesfile: 6,
          sujetoId: sujGrupoA,
          representacion: "Grupo adulto",
          criterios: [{ rubroId: rubroGrupoAdulto, esObligacion: true }],
        },
        {
          id: "p-musica",
          orden: 5,
          posicionDesfile: 8,
          sujetoId: sujMusicaA,
          bloqueId: "b-mus",
          criterios: [{ rubroId: rubroMusica, esObligacion: true }],
        },
        {
          id: "p-carroza",
          orden: 6,
          posicionDesfile: 9,
          sujetoId: sujCarrozaA,
          criterios: [{ rubroId: rubroCarroza, esObligacion: true }],
        },
        {
          id: "p-reina-2",
          orden: 7,
          posicionDesfile: 10,
          sujetoId: sujReinaA,
          representacion: "Carroza - Segunda pasada de Reina",
          esInformativa: true,
          criterios: [{ rubroId: rubroReinaComparsa, esObligacion: false }],
        },
        {
          id: "p-bateria",
          orden: 8,
          posicionDesfile: 12,
          sujetoId: sujBatA,
          bloqueId: "b-gen",
          criterios: [{ rubroId: rubroBateria, esObligacion: true }],
        },
      ],
    });

    assert.equal(resultado.usaPasadas, true);
    assert.equal(resultado.bloques.length, 4);
    assert.equal(resultado.pasadas.length, 8);
    assert.equal(resultado.pasadas[0].sujetoId, sujReinaA);
    assert.equal(resultado.pasadas[0].representacion, "Apertura - Reina en pasarela");
    assert.equal(resultado.pasadas[6].sujetoId, sujReinaA);
    assert.equal(resultado.pasadas[6].representacion, "Carroza - Segunda pasada de Reina");
    assert.equal(resultado.pasadas[6].esInformativa, true);
    assert.equal(resultado.pasadas[6].criterios[0].esObligacion, false);

    // No se duplicó el sujeto ni se crearon sujetos ficticios por los bloques.
    const { rows: [conteoSuj] } = await pool.query(
      "SELECT count(*)::int AS total FROM sujeto_evaluable WHERE comparsa_id = $1",
      [compA],
    );
    assert.equal(conteoSuj.total, 7);

    // Solo existe UNA obligación de voto para Reina de Comparsa en Baile (no se duplica por aparecer dos veces).
    const { rows: filasReina } = await pool.query(
      "SELECT id FROM fila_planilla WHERE sujeto_id = $1 AND rubro_version_id = $2 AND especialidad_id = $3",
      [sujReinaA, rubroReinaComparsa, esp1],
    );
    assert.equal(filasReina.length, 1);

    // Las candidatas de noche y vista previa respetan orden de pasada (Reina sigue 1ª, NO se reagrupa al final).
    const candidatas = await listarCandidatasPlanillaNoche(pool, {
      edicionId: edicion, versionId: version, nocheId: noche1, especialidadId: esp1,
    });
    const idsCompA = candidatas.items.filter((i) => i.comparsaNombre === "Comparsa Ficticia Uno").map((i) => i.id);
    assert.deepEqual(idsCompA, [fReinaAE1, fAnunAE1, fInfAE1, fGrupoAE1, fMusicaAE1, fCarrozaAE1, fBatAE1]);

    const vista = await obtenerVistaPrevia(pool, { edicionId: edicion, versionId: version });
    const grupoA = vista.grupos.find((g) => g.especialidad.id === esp1 && g.comparsa.id === compA);
    assert.deepEqual(grupoA.filas.map((f) => f.id), [fReinaAE1, fAnunAE1, fInfAE1, fGrupoAE1, fMusicaAE1, fCarrozaAE1, fBatAE1]);

    // La comparsa B puede tener un orden independiente (generales primero o distinto orden).
    const resB = await guardarOrdenDesfileComparsa(pool, {
      edicionId: edicion,
      versionId: version,
      comparsaId: compB,
      actorId: admin,
      bloques: [],
      pasadas: [
        { orden: 1, posicionDesfile: 1, sujetoId: sujBatB, criterios: [{ rubroId: rubroBateria, esObligacion: true }] },
        { orden: 2, posicionDesfile: 2, sujetoId: sujMusicaB, criterios: [{ rubroId: rubroMusica, esObligacion: true }] },
      ],
    });
    assert.equal(resB.pasadas[0].sujetoId, sujBatB);

    // Guardar, abrir y volver a leer mantiene los mismos identificadores y propagación solo a DRAFT.
    await pool.query(
      `INSERT INTO asignacion_jurado (id, edicion_id, noche_id, especialidad_id, jurado_id, creada_por)
       VALUES ('81000000-0000-4000-8000-000000000012', $1, $2, $3, $4, $5)`,
      [edicion, noche1, esp2, jurado, admin],
    );
    await guardarPlanillaNoche(pool, {
      edicionId: edicion, versionId: version, nocheId: noche1, especialidadId: esp1,
      actorId: admin, filaIds: [fReinaAE1, fAnunAE1, fInfAE1, fGrupoAE1, fMusicaAE1, fCarrozaAE1, fBatAE1, fBatBE1, fMusicaBE1],
    });
    await guardarPlanillaNoche(pool, {
      edicionId: edicion, versionId: version, nocheId: noche1, especialidadId: esp2,
      actorId: admin, filaIds: [fReinaAE2],
    });
    await guardarPlanillaNoche(pool, {
      edicionId: edicion, versionId: version, nocheId: noche2, especialidadId: esp1,
      actorId: admin, filaIds: [fReinaAE1, fAnunAE1, fInfAE1, fGrupoAE1, fMusicaAE1, fCarrozaAE1, fBatAE1, fBatBE1, fMusicaBE1],
    });
    await abrirNoche(pool, {
      edicionId: edicion, nocheId: noche1,
      claveOperacion: "bbbbbbbb-0000-4000-8000-000000000010", actorId: admin,
    });

    const planillaN1Antes = await obtenerPlanillaJurado(pool, { asignacionId: asig1, juradoId: jurado });
    assert.deepEqual(
      planillaN1Antes.filas.map((f) => f.id),
      [fReinaAE1, fAnunAE1, fInfAE1, fGrupoAE1, fMusicaAE1, fCarrozaAE1, fBatAE1, fBatBE1, fMusicaBE1],
    );

    // Cambiar compB en la versión mientras noche1 está OPEN y noche2 sigue DRAFT:
    // solo se propaga a noche2; noche1 queda intacta.
    await guardarOrdenDesfileComparsa(pool, {
      edicionId: edicion,
      versionId: version,
      comparsaId: compB,
      actorId: admin,
      bloques: [],
      pasadas: [
        { orden: 1, posicionDesfile: 1, sujetoId: sujMusicaB, criterios: [{ rubroId: rubroMusica, esObligacion: true }] },
        { orden: 2, posicionDesfile: 2, sujetoId: sujBatB, criterios: [{ rubroId: rubroBateria, esObligacion: true }] },
      ],
    });

    const n1 = await consultarPlanillaNoche(pool, {
      edicionId: edicion, versionId: version, nocheId: noche1, especialidadId: esp1,
    });
    const n2 = await consultarPlanillaNoche(pool, {
      edicionId: edicion, versionId: version, nocheId: noche2, especialidadId: esp1,
    });
    assert.deepEqual(n1.filaIds.slice(-2), [fBatBE1, fMusicaBE1]);
    assert.deepEqual(n2.filaIds.slice(-2), [fMusicaBE1, fBatBE1]);
  });
});

test("P18: rechaza obligaciones duplicadas, vínculos cruzados entre comparsas/sujetos y coexiste con ediciones históricas", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararBase(pool);
    await prepararEdicionHistorica(pool);

    // Obligación duplicada para el mismo sujeto y rubro en dos pasadas.
    await assert.rejects(
      () => guardarOrdenDesfileComparsa(pool, {
        edicionId: edicion,
        versionId: version,
        comparsaId: compA,
        actorId: admin,
        pasadas: [
          { orden: 1, posicionDesfile: 1, sujetoId: sujReinaA, criterios: [{ rubroId: rubroReinaComparsa, esObligacion: true }] },
          { orden: 2, posicionDesfile: 2, sujetoId: sujReinaA, criterios: [{ rubroId: rubroReinaComparsa, esObligacion: true }] },
          { orden: 3, posicionDesfile: 3, sujetoId: sujAnunA, criterios: [{ rubroId: rubroAnunciadora, esObligacion: true }] },
          { orden: 4, posicionDesfile: 4, sujetoId: sujInfA, criterios: [{ rubroId: rubroReinaInfantil, esObligacion: true }] },
          { orden: 5, posicionDesfile: 5, sujetoId: sujGrupoA, criterios: [{ rubroId: rubroGrupoAdulto, esObligacion: true }] },
          { orden: 6, posicionDesfile: 6, sujetoId: sujMusicaA, criterios: [{ rubroId: rubroMusica, esObligacion: true }] },
          { orden: 7, posicionDesfile: 7, sujetoId: sujCarrozaA, criterios: [{ rubroId: rubroCarroza, esObligacion: true }] },
          { orden: 8, posicionDesfile: 8, sujetoId: sujBatA, criterios: [{ rubroId: rubroBateria, esObligacion: true }] },
        ],
      }),
      (err) => err.codigo === "orden_desfile_invalido",
    );

    // Sujeto de compB dentro de compA debe ser rechazado.
    await assert.rejects(
      () => guardarOrdenDesfileComparsa(pool, {
        edicionId: edicion,
        versionId: version,
        comparsaId: compA,
        actorId: admin,
        pasadas: [
          { orden: 1, posicionDesfile: 1, sujetoId: sujBatB, criterios: [{ rubroId: rubroBateria, esObligacion: true }] },
        ],
      }),
      (err) => err.codigo === "orden_desfile_fuera_de_contexto",
    );

    // Rubro de otra edición/versión debe ser rechazado.
    await assert.rejects(
      () => guardarOrdenDesfileComparsa(pool, {
        edicionId: edicion,
        versionId: version,
        comparsaId: compA,
        actorId: admin,
        pasadas: [
          { orden: 1, posicionDesfile: 1, sujetoId: sujBatA, criterios: [{ rubroId: rubroHist, esObligacion: true }] },
        ],
      }),
      (err) => err.codigo === "orden_desfile_fuera_de_contexto",
    );

    // Edición histórica recibida permanece intacta y sin pasadas forzadas.
    const histOrden = await listarOrdenDesfileComparsa(pool, {
      edicionId: edicionHist, versionId: versionHist, comparsaId: compHist,
    });
    assert.equal(histOrden.usaPasadas, false);
    const { rows: [puntajeHist] } = await pool.query(
      "SELECT valor FROM puntaje_recibido WHERE fila_id = $1",
      [fHist],
    );
    assert.equal(puntajeHist.valor, 5);

    // La ruta HTTP acepta pasadas y bloques, y eliminarEdicion limpia las nuevas tablas sin dejar residuos.
    const app = express();
    app.use(crearRutasAdminPlanilla({
      pool,
      obtenerSesion: async () => ({ user: { id: admin } }),
    }));
    const srv = app.listen(0, "127.0.0.1");
    await once(srv, "listening");
    try {
      const base = `http://127.0.0.1:${srv.address().port}`;
      const res = await fetch(`${base}/${edicion}/versiones/${version}/comparsas/${compB}/orden-desfile`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bloques: [{ id: "b1", titulo: "Cierre B", tipo: "SEPARADOR", posicionDesfile: 2 }],
          pasadas: [
            { orden: 1, posicionDesfile: 1, sujetoId: sujBatB, criterios: [{ rubroId: rubroBateria, esObligacion: true }] },
            { orden: 2, posicionDesfile: 3, sujetoId: sujMusicaB, criterios: [{ rubroId: rubroMusica, esObligacion: true }] },
          ],
        }),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.usaPasadas, true);
      assert.equal(body.bloques.length, 1);
      assert.equal(body.elementos.length, 3);
    } finally {
      await new Promise((resolve) => srv.close(resolve));
    }

    // Copiar versión preserva pasadas y bloques remapeando IDs.
    const copia = await crearVersionDesde(pool, { edicionId: edicion, fuenteVersionId: version, actorId: admin });
    const ordenCopia = await listarOrdenDesfileComparsa(pool, {
      edicionId: edicion, versionId: copia.id, comparsaId: compB,
    });
    assert.equal(ordenCopia.usaPasadas, true);
    assert.equal(ordenCopia.bloques.length, 1);
    assert.equal(ordenCopia.pasadas.length, 2);

    // Eliminación completa de la edición limpia las tablas de pasadas y bloques.
    await eliminarEdicion(pool, { edicionId: edicion, actorId: admin });
    const { rows: [restos] } = await pool.query(
      `SELECT
         (SELECT count(*)::int FROM bloque_desfile_comparsa WHERE edicion_id = $1) AS bloques,
         (SELECT count(*)::int FROM pasada_desfile_comparsa WHERE edicion_id = $1) AS pasadas,
         (SELECT count(*)::int FROM pasada_desfile_criterio WHERE edicion_id = $1) AS criterios`,
      [edicion],
    );
    assert.deepEqual(restos, { bloques: 0, pasadas: 0, criterios: 0 });
  });
});
