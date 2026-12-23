import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { crearRutasJurado } from "../../../src/modules/votacion/jurado.routes.js";
import { activarSuplente, registrarSuplentes } from "../../../src/modules/votacion/asignaciones.js";
import { abrirEdicion } from "../../../src/modules/ediciones/apertura-edicion.js";
import { abrirNoche } from "../../../src/modules/ediciones/apertura-noche.js";
import { guardarPlanillaNoche } from "../../../src/modules/reglamento/planillas-noche.js";
import { congelarBorradorTraspaso, recibirPlanilla } from "../../../src/modules/votacion/recepcion-planillas.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";
import { confirmarDesfile } from "../../helpers/confirmar-desfile.js";

const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";

const admin = "u-admin-av";
const juradoUno = "u-jurado-av1";
const juradoDos = "u-jurado-av2";
const juradoTres = "u-jurado-av3";
const escribano = "u-escribano-av";

async function prepararEscenario(pool) {
  const edicionId = randomUUID();
  const versionId = randomUUID();
  const nocheUno = randomUUID();
  const nocheDos = randomUUID();
  const especialidadId = randomUUID();
  const comparsaId = randomUUID();
  const sujetoId = randomUUID();
  const rubroUno = randomUUID();
  const rubroDos = randomUUID();
  const filaUno = randomUUID();
  const filaDos = randomUUID();
  const filaInfo = randomUUID();
  const asignacionActiva = randomUUID();
  const asignacionAjena = randomUUID();
  const asignacionRevocada = randomUUID();

  await pool.query(
    `INSERT INTO usuario (id, nombre, correo, correo_verificado) VALUES
       ($1, 'Admin', 'admin-av@example.test', true),
       ($2, 'Jurado Uno', 'j1-av@example.test', true),
       ($3, 'Jurado Dos', 'j2-av@example.test', true),
       ($4, 'Jurado Tres', 'j3-av@example.test', true),
       ($5, 'Escribano', 'esc-av@example.test', true)`,
    [admin, juradoUno, juradoDos, juradoTres, escribano],
  );
  await pool.query(
    `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
     SELECT u.id, r.id, $1, false
       FROM (VALUES ($2::text, 'ADMINISTRADOR'), ($3::text, 'JURADO'),
                    ($4::text, 'JURADO'), ($5::text, 'JURADO'), ($6::text, 'ESCRIBANO')) AS u(id, codigo)
       JOIN rol r ON r.codigo = u.codigo`,
    [admin, admin, juradoUno, juradoDos, juradoTres, escribano],
  );
  await pool.query(
    "INSERT INTO edicion (id, nombre, anio, estado, creada_por) VALUES ($1, 'Carnaval 2027', 2027, 'CONFIGURING', $2)",
    [edicionId, admin],
  );
  await pool.query(
    "INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por) VALUES ($1, $2, 1, 'BORRADOR', 'Base', $3)",
    [versionId, edicionId, admin],
  );
  await pool.query(
    `INSERT INTO noche (id, edicion_id, orden, nombre, tipo, estado) VALUES
       ($1, $2, 1, 'Primera noche', 'COMPETENCIA', 'DRAFT'),
       ($3, $2, 2, 'Segunda noche', 'COMPETENCIA', 'DRAFT')`,
    [nocheUno, edicionId, nocheDos],
  );
  await pool.query(
    "INSERT INTO especialidad (id, edicion_id, nombre, codigo, orden) VALUES ($1, $2, 'Vestuario', 'J1', 1)",
    [especialidadId, edicionId],
  );
  await pool.query(
    `INSERT INTO designacion_comisario (edicion_id, noche_id, usuario_id, ayudantes)
     VALUES ($1, $2, $3, ARRAY['Uno', 'Dos', 'Tres'])`,
    [edicionId, nocheUno, admin],
  );
  await pool.query(
    "INSERT INTO comparsa (id, edicion_id, nombre, categoria) VALUES ($1, $2, 'Aramí', 'PRIMERA')",
    [comparsaId, edicionId],
  );
  await pool.query(
    `INSERT INTO orden_presentacion (edicion_id, noche_id, comparsa_id, orden_presentacion) VALUES
       ($1, $2, $4, 1),
       ($1, $3, $4, 1)`,
    [edicionId, nocheUno, nocheDos, comparsaId],
  );
  await pool.query(
    "INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, nombre) VALUES ($1, $2, $3, 'CARRO', 'Carro 1')",
    [sujetoId, edicionId, comparsaId],
  );
  await pool.query(
    `INSERT INTO rubro_version (id, edicion_id, version_id, codigo, nombre, tipo_sujeto, tipo_rubro, nominados_maximos, evaluable, orden, modalidad_calculo, suma_a_comparsa) VALUES
       ($1, $2, $3, 'R1', 'Diseño', 'CARRO', 'ALEATORIO', 3, true, 1, 'ALEATORIO', false),
       ($4, $2, $3, 'R2', 'Terminación', 'CARRO', 'ALEATORIO', 3, true, 2, 'ALEATORIO', false),
       ($5, $2, $3, 'R3', 'Informativo', 'CARRO', 'ALEATORIO', 3, false, 3, 'ALEATORIO', false)`,
    [rubroUno, edicionId, versionId, rubroDos, randomUUID()],
  );
  const { rows: [rubroInfoRow] } = await pool.query(
    "SELECT id FROM rubro_version WHERE version_id = $1 AND codigo = 'R3'",
    [versionId],
  );
  await pool.query(
    `INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id) VALUES
       ($1, $2, $3), ($4, $2, $3), ($5, $2, $3)`,
    [rubroUno, especialidadId, edicionId, rubroDos, rubroInfoRow.id],
  );
  await pool.query(
    "INSERT INTO escala_puntaje_version (version_id, edicion_id, minimo, maximo) VALUES ($1, $2, 1, 5)",
    [versionId, edicionId],
  );
  await pool.query(
    `INSERT INTO fila_planilla (id, edicion_id, rubro_version_id, sujeto_id, especialidad_id, origen, orden, excluida) VALUES
       ($1, $2, $3, $4, $5, 'GENERADA', 1, false),
       ($6, $2, $7, $4, $5, 'GENERADA', 2, false),
       ($8, $2, $9, $4, $5, 'GENERADA', 3, false)`,
    [filaUno, edicionId, rubroUno, sujetoId, especialidadId, filaDos, rubroDos, filaInfo, rubroInfoRow.id],
  );
  await pool.query(
    `INSERT INTO asignacion_jurado (id, edicion_id, jurado_id, noche_id, especialidad_id, creada_por, estado, revocada_por, revocada_en) VALUES
       ($1, $2, $3, $4, $5, $6, 'ACTIVA', NULL, NULL),
       ($7, $2, $8, $4, $5, $6, 'ACTIVA', NULL, NULL),
       ($9, $2, $3, $10, $5, $6, 'REVOCADA', $6, now())`,
    [asignacionActiva, edicionId, juradoUno, nocheUno, especialidadId, admin,
      asignacionAjena, juradoDos, asignacionRevocada, nocheDos],
  );

  await guardarPlanillaNoche(pool, {
    actorId: admin,
    edicionId,
    versionId,
    nocheId: nocheUno,
    especialidadId,
    filaIds: [filaUno, filaDos, filaInfo],
  });
  await confirmarDesfile(pool, edicionId, versionId, admin);
  await pool.query(
    "UPDATE version_reglamento SET estado = 'PUBLICADA', publicada_por = $2, publicada_en = now() WHERE id = $1",
    [versionId, admin],
  );
  await abrirEdicion(pool, { edicionId, actorId: admin, claveOperacion: randomUUID() });

  return {
    edicionId,
    versionId,
    nocheUno,
    especialidadId,
    filaUno,
    filaDos,
    filaInfo,
    asignacionActiva,
    asignacionAjena,
    asignacionRevocada,
  };
}

async function conServidor(pool, run) {
  const app = express();
  const obtenerSesion = async (request) => {
    const id = request.headers["x-usuario-prueba"];
    return id ? { user: { id } } : null;
  };
  app.use("/api/jurado", crearRutasJurado({ pool, obtenerSesion }));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}/api/jurado`;
  try {
    await run(base);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
}

async function enviarAvance(base, actor, asignacionId, body) {
  return fetch(`${base}/planillas/${asignacionId}/avance`, {
    method: "PUT",
    headers: {
      ...(actor ? { "x-usuario-prueba": actor } : {}),
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

test("avance de planilla del jurado valida RBAC, apertura, filas evaluables, suplentes e idempotencia sin puntajes", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    const ctx = await prepararEscenario(pool);

    await conServidor(pool, async (base) => {
      // Sin sesión -> 401
      const sinSesion = await enviarAvance(base, null, ctx.asignacionActiva, {
        versionId: ctx.versionId,
        filaIdsResueltas: [],
      });
      assert.equal(sinSesion.status, 401);

      // Rol incorrecto -> 403
      const rolIncorrecto = await enviarAvance(base, escribano, ctx.asignacionActiva, {
        versionId: ctx.versionId,
        filaIdsResueltas: [],
      });
      assert.equal(rolIncorrecto.status, 403);

      // Noche en DRAFT -> 409 planilla_no_receptiva
      const enDraft = await enviarAvance(base, juradoUno, ctx.asignacionActiva, {
        versionId: ctx.versionId,
        filaIdsResueltas: [ctx.filaUno],
      });
      assert.equal(enDraft.status, 409);
      assert.equal((await enDraft.json()).error, "planilla_no_receptiva");

      // Abrimos la noche
      await abrirNoche(pool, { edicionId: ctx.edicionId, nocheId: ctx.nocheUno, actorId: admin, claveOperacion: randomUUID() });

      // Asignación ajena y revocada -> 404
      assert.equal((await enviarAvance(base, juradoUno, ctx.asignacionAjena, {
        versionId: ctx.versionId, filaIdsResueltas: [],
      })).status, 404);
      assert.equal((await enviarAvance(base, juradoUno, ctx.asignacionRevocada, {
        versionId: ctx.versionId, filaIdsResueltas: [],
      })).status, 404);

      // Cuerpo con puntajes -> 400 (invariante D15)
      const conPuntajes = await enviarAvance(base, juradoUno, ctx.asignacionActiva, {
        versionId: ctx.versionId,
        filaIdsResueltas: [ctx.filaUno],
        puntajes: [{ filaId: ctx.filaUno, valor: 5 }],
      });
      assert.equal(conPuntajes.status, 400);
      assert.equal((await conPuntajes.json()).error, "campos_invalidos");

      // Versión errónea -> 409
      const otraVersion = await enviarAvance(base, juradoUno, ctx.asignacionActiva, {
        versionId: randomUUID(),
        filaIdsResueltas: [ctx.filaUno],
      });
      assert.equal(otraVersion.status, 409);
      assert.equal((await otraVersion.json()).error, "version_no_coincide");

      // Fila informativa o inexistente -> 422
      const filaInvalida = await enviarAvance(base, juradoUno, ctx.asignacionActiva, {
        versionId: ctx.versionId,
        filaIdsResueltas: [ctx.filaInfo],
      });
      assert.equal(filaInvalida.status, 422);
      assert.equal((await filaInvalida.json()).error, "filas_avance_invalidas");

      // Upsert válido con duplicados -> deduplica y guarda 1 de 2
      const primero = await enviarAvance(base, juradoUno, ctx.asignacionActiva, {
        versionId: ctx.versionId,
        filaIdsResueltas: [ctx.filaUno, ctx.filaUno],
      });
      assert.equal(primero.status, 200);
      const cuerpo1 = await primero.json();
      assert.equal(cuerpo1.estado, "EN_CARGA");
      assert.equal(cuerpo1.resueltas, 1);
      assert.equal(cuerpo1.totalRequeridas, 2);
      assert.ok(cuerpo1.actualizadoEn);

      // Upsert posterior actualiza el progreso a 2 de 2
      const segundo = await enviarAvance(base, juradoUno, ctx.asignacionActiva, {
        versionId: ctx.versionId,
        filaIdsResueltas: [ctx.filaUno, ctx.filaDos],
      });
      assert.equal(segundo.status, 200);
      const cuerpo2 = await segundo.json();
      assert.equal(cuerpo2.resueltas, 2);
      assert.equal(cuerpo2.totalRequeridas, 2);

      // Tras recibir oficialmente la planilla -> responde 200 RECIBIDA sin modificar
      await recibirPlanilla(pool, juradoUno, {
        operationId: randomUUID(),
        asignacionId: ctx.asignacionActiva,
        versionId: ctx.versionId,
        puntajes: [
          { filaId: ctx.filaUno, valor: 4, noPresentado: false },
          { filaId: ctx.filaDos, valor: 5, noPresentado: false },
        ],
      });
      const trasRecibir = await enviarAvance(base, juradoUno, ctx.asignacionActiva, {
        versionId: ctx.versionId,
        filaIdsResueltas: [],
      });
      assert.equal(trasRecibir.status, 200);
      assert.equal((await trasRecibir.json()).estado, "RECIBIDA");
    });
  });
});

test("avance de planilla con suplentes exige dispositivo autorizado y bloquea si el borrador está congelado", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    const ctx = await prepararEscenario(pool);
    await registrarSuplentes(pool, {
      id: ctx.asignacionActiva,
      suplenteIds: [juradoDos, juradoTres],
      actorId: admin,
    });
    await abrirNoche(pool, { edicionId: ctx.edicionId, nocheId: ctx.nocheUno, actorId: admin, claveOperacion: randomUUID() });

    const dispositivoId = randomUUID();
    await conServidor(pool, async (base) => {
      // Sin abrir edición (sin dispositivo) -> 409 dispositivo_no_autorizado
      const sinDispositivo = await enviarAvance(base, juradoUno, ctx.asignacionActiva, {
        versionId: ctx.versionId,
        filaIdsResueltas: [ctx.filaUno],
        dispositivoId,
      });
      assert.equal(sinDispositivo.status, 409);
      assert.equal((await sinDispositivo.json()).error, "dispositivo_no_autorizado");

      // Abrimos edición en el dispositivo
      const abrir = await fetch(`${base}/planillas/${ctx.asignacionActiva}/abrir-edicion`, {
        method: "POST",
        headers: { "x-usuario-prueba": juradoUno, "content-type": "application/json" },
        body: JSON.stringify({ dispositivoId }),
      });
      assert.equal(abrir.status, 200);

      // Otro dispositivo -> 409
      const otroDispositivo = await enviarAvance(base, juradoUno, ctx.asignacionActiva, {
        versionId: ctx.versionId,
        filaIdsResueltas: [ctx.filaUno],
        dispositivoId: randomUUID(),
      });
      assert.equal(otroDispositivo.status, 409);

      // Dispositivo autorizado -> 200
      const ok = await enviarAvance(base, juradoUno, ctx.asignacionActiva, {
        versionId: ctx.versionId,
        filaIdsResueltas: [ctx.filaUno],
        dispositivoId,
      });
      assert.equal(ok.status, 200);
      assert.equal((await ok.json()).resueltas, 1);

      // Al congelar borrador para traspaso -> 409 borrador_traspaso_congelado
      const opTraspaso = randomUUID();
      const { acuse } = await congelarBorradorTraspaso(pool, juradoUno, ctx.asignacionActiva, {
        operationId: opTraspaso,
        versionId: ctx.versionId,
        dispositivoId,
        puntajes: [{ filaId: ctx.filaUno, valor: 3, noPresentado: false }],
      });
      await fetch(`${base}/planillas/${ctx.asignacionActiva}/confirmar-traspaso`, {
        method: "POST",
        headers: { "x-usuario-prueba": juradoUno, "content-type": "application/json" },
        body: JSON.stringify({ operationId: opTraspaso, dispositivoId, confirmacionId: acuse.confirmacionId }),
      });

      const trasCongelar = await enviarAvance(base, juradoUno, ctx.asignacionActiva, {
        versionId: ctx.versionId,
        filaIdsResueltas: [ctx.filaUno, ctx.filaDos],
        dispositivoId,
      });
      assert.equal(trasCongelar.status, 409);
      assert.equal((await trasCongelar.json()).error, "borrador_traspaso_congelado");

      // Activar suplente y verificar que suma la fila heredada al reporte del suplente
      const relevada = await activarSuplente(pool, { id: ctx.asignacionActiva, juradoId: juradoTres, actorId: admin });
      const dispSuplente = randomUUID();
      await fetch(`${base}/planillas/${relevada.id}/abrir-edicion`, {
        method: "POST",
        headers: { "x-usuario-prueba": juradoTres, "content-type": "application/json" },
        body: JSON.stringify({ dispositivoId: dispSuplente }),
      });
      const avanceSuplente = await enviarAvance(base, juradoTres, relevada.id, {
        versionId: ctx.versionId,
        filaIdsResueltas: [ctx.filaDos],
        dispositivoId: dispSuplente,
      });
      assert.equal(avanceSuplente.status, 200);
      const bodySuplente = await avanceSuplente.json();
      assert.equal(bodySuplente.resueltas, 2);
      assert.equal(bodySuplente.totalRequeridas, 2);
    });
  });
});
