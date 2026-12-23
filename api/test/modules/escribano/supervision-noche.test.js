import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { crearRutasEscribano } from "../../../src/modules/escribano/escribano.routes.js";
import { manejarErrores } from "../../../src/http/manejo-errores.js";
import { cerrarNoche } from "../../../src/modules/escribano/cierres.js";
import { abrirEdicion } from "../../../src/modules/ediciones/apertura-edicion.js";
import { abrirNoche } from "../../../src/modules/ediciones/apertura-noche.js";
import { eliminarEdicion } from "../../../src/modules/ediciones/ediciones.js";
import { guardarPlanillaNoche } from "../../../src/modules/reglamento/planillas-noche.js";
import { activarSuplente, registrarSuplentes } from "../../../src/modules/votacion/asignaciones.js";
import { registrarAvancePlanillaJurado } from "../../../src/modules/votacion/avance-jurado.js";
import { obtenerPlanillaJurado } from "../../../src/modules/votacion/planillas-jurado.js";
import {
  confirmarAcuseTraspaso,
  congelarBorradorTraspaso,
  recibirPlanilla,
} from "../../../src/modules/votacion/recepcion-planillas.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";
import { confirmarDesfile } from "../../helpers/confirmar-desfile.js";

const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";

const admin = "u-admin-sup";
const escribano = "u-escribano-sup";
const juradoUno = "u-jurado-sup1";
const juradoDos = "u-jurado-sup2";
const suplenteUno = "u-suplente-sup1";
const suplenteDos = "u-suplente-sup2";

const clavesProhibidas = new Set(["valor", "puntaje", "puntajes", "noPresentado", "no_presentado"]);

function afirmarSinPuntajes(valor, ruta = "$") {
  if (Array.isArray(valor)) {
    valor.forEach((item, index) => afirmarSinPuntajes(item, `${ruta}[${index}]`));
    return;
  }
  if (valor && typeof valor === "object") {
    for (const [clave, subvalor] of Object.entries(valor)) {
      assert.equal(clavesProhibidas.has(clave), false, `Propiedad prohibida por D15 en ${ruta}.${clave}`);
      afirmarSinPuntajes(subvalor, `${ruta}.${clave}`);
    }
  }
}

async function prepararEscenario(pool) {
  const edicionId = randomUUID();
  const versionId = randomUUID();
  const nocheId = randomUUID();
  const espArtistica = randomUUID();
  const espBateria = randomUUID();
  const comparsaArami = randomUUID();
  const comparsaAymara = randomUUID();
  const sujetoArami = randomUUID();
  const sujetoAymara = randomUUID();
  const rubroUno = randomUUID();
  const rubroDos = randomUUID();
  const rubroBateria = randomUUID();
  const filaAramiUno = randomUUID();
  const filaAramiDos = randomUUID();
  const filaAymaraUno = randomUUID();
  const filaBateriaArami = randomUUID();
  const asigArtistica = randomUUID();
  const asigBateria = randomUUID();

  await pool.query(
    `INSERT INTO usuario (id, nombre, correo, correo_verificado) VALUES
       ($1, 'Admin', 'admin-sup@example.test', true),
       ($2, 'Escribano', 'esc-sup@example.test', true),
       ($3, 'Jurado Titular', 'titular-sup@example.test', true),
       ($4, 'Jurado Batería', 'bateria-sup@example.test', true),
       ($5, 'Suplente Uno', 'sup1@example.test', true),
       ($6, 'Suplente Dos', 'sup2@example.test', true)`,
    [admin, escribano, juradoUno, juradoDos, suplenteUno, suplenteDos],
  );
  await pool.query(
    `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
     SELECT u.id, r.id, $1, false
       FROM (VALUES ($2::text, 'ADMINISTRADOR'), ($3::text, 'ESCRIBANO'),
                    ($4::text, 'JURADO'), ($5::text, 'JURADO'),
                    ($6::text, 'JURADO'), ($7::text, 'JURADO')) AS u(id, codigo)
       JOIN rol r ON r.codigo = u.codigo`,
    [admin, admin, escribano, juradoUno, juradoDos, suplenteUno, suplenteDos],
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
    "INSERT INTO noche (id, edicion_id, orden, nombre, tipo, estado) VALUES ($1, $2, 1, 'Noche inaugural', 'COMPETENCIA', 'DRAFT')",
    [nocheId, edicionId],
  );
  await pool.query(
    `INSERT INTO designacion_comisario (edicion_id, noche_id, usuario_id, ayudantes)
     VALUES ($1, $2, $3, ARRAY['Uno', 'Dos', 'Tres'])`,
    [edicionId, nocheId, admin],
  );
  await pool.query(
    `INSERT INTO especialidad (id, edicion_id, nombre, codigo, orden) VALUES
       ($1, $2, 'Evaluación artística', 'ART', 1),
       ($3, $2, 'Batería', 'BAT', 2)`,
    [espArtistica, edicionId, espBateria],
  );
  await pool.query(
    `INSERT INTO comparsa (id, edicion_id, nombre, categoria) VALUES
       ($1, $2, 'Aramí', 'PRIMERA'),
       ($3, $2, 'Aymará', 'PRIMERA')`,
    [comparsaArami, edicionId, comparsaAymara],
  );
  await pool.query(
    `INSERT INTO orden_presentacion (edicion_id, noche_id, comparsa_id, orden_presentacion) VALUES
       ($1, $2, $3, 1),
       ($1, $2, $4, 2)`,
    [edicionId, nocheId, comparsaArami, comparsaAymara],
  );
  await pool.query(
    `INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, nombre) VALUES
       ($1, $2, $3, 'CARRO', 'Carro Aramí'),
       ($4, $2, $5, 'CARRO', 'Carro Aymará')`,
    [sujetoArami, edicionId, comparsaArami, sujetoAymara, comparsaAymara],
  );
  await pool.query(
    `INSERT INTO rubro_version (id, edicion_id, version_id, codigo, nombre, tipo_sujeto, tipo_rubro, nominados_maximos, evaluable, orden, modalidad_calculo, suma_a_comparsa) VALUES
       ($1, $2, $3, 'R1', 'Vestuario', 'CARRO', 'ALEATORIO', 3, true, 1, 'ALEATORIO', false),
       ($4, $2, $3, 'R2', 'Puesta', 'CARRO', 'ALEATORIO', 3, true, 2, 'ALEATORIO', false),
       ($5, $2, $3, 'R3', 'Ritmo', 'CARRO', 'ALEATORIO', 3, true, 3, 'ALEATORIO', false)`,
    [rubroUno, edicionId, versionId, rubroDos, rubroBateria],
  );
  await pool.query(
    `INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id) VALUES
       ($1, $2, $3), ($4, $2, $3), ($5, $6, $3)`,
    [rubroUno, espArtistica, edicionId, rubroDos, rubroBateria, espBateria],
  );
  await pool.query(
    "INSERT INTO escala_puntaje_version (version_id, edicion_id, minimo, maximo) VALUES ($1, $2, 1, 5)",
    [versionId, edicionId],
  );
  await pool.query(
    `INSERT INTO fila_planilla (id, edicion_id, rubro_version_id, sujeto_id, especialidad_id, origen, orden, excluida) VALUES
       ($1, $2, $3, $4, $5, 'GENERADA', 1, false),
       ($6, $2, $7, $4, $5, 'GENERADA', 2, false),
       ($8, $2, $3, $9, $5, 'GENERADA', 3, false),
       ($10, $2, $11, $4, $12, 'GENERADA', 4, false)`,
    [
      filaAramiUno, edicionId, rubroUno, sujetoArami, espArtistica,
      filaAramiDos, rubroDos,
      filaAymaraUno, sujetoAymara,
      filaBateriaArami, rubroBateria, espBateria,
    ],
  );
  await pool.query(
    `INSERT INTO asignacion_jurado (id, edicion_id, jurado_id, noche_id, especialidad_id, creada_por, estado) VALUES
       ($1, $2, $3, $4, $5, $6, 'ACTIVA'),
       ($7, $2, $8, $4, $9, $6, 'ACTIVA')`,
    [asigArtistica, edicionId, juradoUno, nocheId, espArtistica, admin,
      asigBateria, juradoDos, espBateria],
  );

  await registrarSuplentes(pool, {
    id: asigArtistica,
    suplenteIds: [suplenteUno, suplenteDos],
    actorId: admin,
  });

  await guardarPlanillaNoche(pool, {
    actorId: admin,
    edicionId,
    versionId,
    nocheId,
    especialidadId: espArtistica,
    filaIds: [filaAramiUno, filaAramiDos, filaAymaraUno],
  });
  await guardarPlanillaNoche(pool, {
    actorId: admin,
    edicionId,
    versionId,
    nocheId,
    especialidadId: espBateria,
    filaIds: [filaBateriaArami],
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
    nocheId,
    comparsaArami,
    comparsaAymara,
    filaAramiUno,
    filaAramiDos,
    filaAymaraUno,
    filaBateriaArami,
    asigArtistica,
    asigBateria,
  };
}

async function conServidor(pool, run) {
  const app = express();
  const obtenerSesion = async (request) => {
    const id = request.headers["x-usuario-prueba"];
    return id ? { user: { id } } : null;
  };
  app.use("/api/escribano", crearRutasEscribano({ pool, obtenerSesion }));
  app.use(manejarErrores);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}/api/escribano`;
  try {
    await run(base);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
}

test("supervisión de la jornada cubre RBAC, noche sin instantánea, avance en vivo, relevos, custodia SHA-256 y D15", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    const ctx = await prepararEscenario(pool);

    await conServidor(pool, async (base) => {
      const rutaSupervision = `${base}/ediciones/${ctx.edicionId}/noches/${ctx.nocheId}/supervision`;

      // RBAC: 401 sin sesión, 403 para jurado y admin, 404 para noche inexistente
      assert.equal((await fetch(rutaSupervision)).status, 401);
      assert.equal((await fetch(rutaSupervision, { headers: { "x-usuario-prueba": juradoUno } })).status, 403);
      assert.equal((await fetch(rutaSupervision, { headers: { "x-usuario-prueba": admin } })).status, 403);
      assert.equal(
        (await fetch(`${base}/ediciones/${ctx.edicionId}/noches/${randomUUID()}/supervision`, {
          headers: { "x-usuario-prueba": escribano },
        })).status,
        404,
      );

      // En DRAFT: sin instantánea
      const enDraft = await fetch(rutaSupervision, { headers: { "x-usuario-prueba": escribano } });
      assert.equal(enDraft.status, 200);
      const bodyDraft = await enDraft.json();
      assert.equal(bodyDraft.instantaneaDisponible, false);
      assert.deepEqual(bodyDraft.planillas, []);
      afirmarSinPuntajes(bodyDraft);

      // Abrimos la noche
      await abrirNoche(pool, { edicionId: ctx.edicionId, nocheId: ctx.nocheId, actorId: admin, claveOperacion: randomUUID() });

      // Abrimos la planilla artística en el dispositivo del titular y reportamos 1 fila resuelta
      const dispTitular = randomUUID();
      await obtenerPlanillaJurado(pool, { asignacionId: ctx.asigArtistica, juradoId: juradoUno, dispositivoId: dispTitular });
      await registrarAvancePlanillaJurado(pool, juradoUno, ctx.asigArtistica, {
        versionId: ctx.versionId,
        filaIdsResueltas: [ctx.filaAramiUno],
        dispositivoId: dispTitular,
      });

      // El jurado de batería confirma oficialmente su planilla
      await recibirPlanilla(pool, juradoDos, {
        operationId: randomUUID(),
        asignacionId: ctx.asigBateria,
        versionId: ctx.versionId,
        puntajes: [{ filaId: ctx.filaBateriaArami, valor: 5, noPresentado: false }],
      });

      // Consultamos supervisión en vivo
      const enVivo = await fetch(rutaSupervision, { headers: { "x-usuario-prueba": escribano } });
      assert.equal(enVivo.status, 200);
      const bodyVivo = await enVivo.json();
      afirmarSinPuntajes(bodyVivo);
      assert.equal(bodyVivo.instantaneaDisponible, true);
      assert.deepEqual(bodyVivo.resumen, {
        enCarga: 1,
        confirmadas: 1,
        reemplazadas: 0,
        totalVotante: 2,
        porcentajeConfirmacion: 50,
      });

      const art = bodyVivo.planillas.find((p) => p.especialidad.codigo === "ART");
      assert.equal(art.estado, "EN_CARGA");
      assert.equal(art.rol, "TITULAR");
      assert.equal(art.jurado.correo, "titular-sup@example.test");
      assert.equal(art.progreso.resueltas, 1);
      assert.equal(art.progreso.total, 3);
      assert.equal(art.progreso.porcentaje, 33);
      assert.deepEqual(art.progreso.comparsas, [
        { id: ctx.comparsaArami, nombre: "Aramí", resueltas: 1, total: 2 },
        { id: ctx.comparsaAymara, nombre: "Aymará", resueltas: 0, total: 1 },
      ]);
      assert.equal(art.custodia.estado, "EN_VOTACION");

      const bat = bodyVivo.planillas.find((p) => p.especialidad.codigo === "BAT");
      assert.equal(bat.estado, "RECIBIDA");
      assert.equal(bat.custodia.estado, "EN_CUSTODIA");
      assert.ok(bat.custodia.planillaId);
      assert.match(bat.custodia.hashSha256, /^[0-9a-f]{64}$/);

      // Verificar SHA-256 de la planilla de batería
      const verifBat = await fetch(
        `${base}/ediciones/${ctx.edicionId}/noches/${ctx.nocheId}/planillas/${bat.custodia.planillaId}/verificar`,
        { headers: { "x-usuario-prueba": escribano } },
      );
      assert.equal(verifBat.status, 200);
      const bodyVerifBat = await verifBat.json();
      afirmarSinPuntajes(bodyVerifBat);
      assert.equal(bodyVerifBat.coincide, true);
      assert.equal(bodyVerifBat.hashAlmacenado, bat.custodia.hashSha256);
      assert.equal(bodyVerifBat.hashRecalculado, bat.custodia.hashSha256);

      // Congelamos borrador para traspaso en la planilla artística
      const opTraspaso = randomUUID();
      const { acuse } = await congelarBorradorTraspaso(pool, juradoUno, ctx.asigArtistica, {
        operationId: opTraspaso,
        versionId: ctx.versionId,
        dispositivoId: dispTitular,
        puntajes: [
          { filaId: ctx.filaAramiUno, valor: 4, noPresentado: false },
          { filaId: ctx.filaAramiDos, valor: 3, noPresentado: false },
        ],
      });
      await confirmarAcuseTraspaso(pool, juradoUno, ctx.asigArtistica, {
        operationId: opTraspaso,
        dispositivoId: dispTitular,
        confirmacionId: acuse.confirmacionId,
      });

      const duranteTraspaso = await (await fetch(rutaSupervision, { headers: { "x-usuario-prueba": escribano } })).json();
      afirmarSinPuntajes(duranteTraspaso);
      const artTraspaso = duranteTraspaso.planillas.find((p) => p.especialidad.codigo === "ART");
      assert.equal(artTraspaso.estado, "TRASPASO_EN_CURSO");
      assert.equal(artTraspaso.progreso.resueltas, 2);
      assert.equal(artTraspaso.progreso.total, 3);

      // Activamos suplente y el suplente completa la fila faltante
      const asigSuplente = await activarSuplente(pool, {
        id: ctx.asigArtistica,
        juradoId: suplenteUno,
        actorId: admin,
      });
      const dispSuplente = randomUUID();
      await obtenerPlanillaJurado(pool, { asignacionId: asigSuplente.id, juradoId: suplenteUno, dispositivoId: dispSuplente });

      // Supervisión tras relevo muestra reemplazada y las 2 filas heredadas ya contabilizadas
      const trasRelevo = await (await fetch(rutaSupervision, { headers: { "x-usuario-prueba": escribano } })).json();
      afirmarSinPuntajes(trasRelevo);
      assert.equal(trasRelevo.resumen.reemplazadas, 1);
      const artSuplente = trasRelevo.planillas.find((p) => p.especialidad.codigo === "ART");
      assert.equal(artSuplente.rol, "SUPLENTE");
      assert.equal(artSuplente.relevo, true);
      assert.equal(artSuplente.jurado.nombre, "Suplente Uno");
      assert.equal(artSuplente.progreso.resueltas, 2);

      // El suplente envía la planilla oficial (solo la fila restante)
      await recibirPlanilla(pool, suplenteUno, {
        operationId: randomUUID(),
        asignacionId: asigSuplente.id,
        versionId: ctx.versionId,
        dispositivoId: dispSuplente,
        puntajes: [{ filaId: ctx.filaAymaraUno, valor: 5, noPresentado: false }],
      });

      const completa = await (await fetch(rutaSupervision, { headers: { "x-usuario-prueba": escribano } })).json();
      afirmarSinPuntajes(completa);
      assert.deepEqual(completa.resumen, {
        enCarga: 0,
        confirmadas: 2,
        reemplazadas: 1,
        totalVotante: 2,
        porcentajeConfirmacion: 100,
      });
      assert.equal(completa.noche.puedeCerrar, true);

      // Verificar SHA-256 de la planilla completada por suplente (debe excluir filas heredadas en hash y validar herencia)
      const artRecibida = completa.planillas.find((p) => p.especialidad.codigo === "ART");
      const verifArt = await fetch(
        `${base}/ediciones/${ctx.edicionId}/noches/${ctx.nocheId}/planillas/${artRecibida.custodia.planillaId}/verificar`,
        { headers: { "x-usuario-prueba": escribano } },
      );
      assert.equal(verifArt.status, 200);
      const bodyVerifArt = await verifArt.json();
      afirmarSinPuntajes(bodyVerifArt);
      assert.equal(bodyVerifArt.coincide, true);
      assert.equal(bodyVerifArt.hashAlmacenado, artRecibida.custodia.hashSha256);

      // Planilla inexistente -> 404
      assert.equal(
        (await fetch(
          `${base}/ediciones/${ctx.edicionId}/noches/${ctx.nocheId}/planillas/${randomUUID()}/verificar`,
          { headers: { "x-usuario-prueba": escribano } },
        )).status,
        404,
      );
    });
  });
});

test("eliminar_edicion_completa limpia también filas en avance_planilla_jurado", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    const ctx = await prepararEscenario(pool);
    await abrirNoche(pool, { edicionId: ctx.edicionId, nocheId: ctx.nocheId, actorId: admin, claveOperacion: randomUUID() });
    await registrarAvancePlanillaJurado(pool, juradoDos, ctx.asigBateria, {
      versionId: ctx.versionId,
      filaIdsResueltas: [ctx.filaBateriaArami],
    });
    // Recibimos las planillas y cerramos la noche formalmente para habilitar eliminación completa
    const dispTitular = randomUUID();
    await obtenerPlanillaJurado(pool, { asignacionId: ctx.asigArtistica, juradoId: juradoUno, dispositivoId: dispTitular });
    await recibirPlanilla(pool, juradoUno, {
      operationId: randomUUID(),
      asignacionId: ctx.asigArtistica,
      versionId: ctx.versionId,
      dispositivoId: dispTitular,
      puntajes: [
        { filaId: ctx.filaAramiUno, valor: 4, noPresentado: false },
        { filaId: ctx.filaAramiDos, valor: 5, noPresentado: false },
        { filaId: ctx.filaAymaraUno, valor: 3, noPresentado: false },
      ],
    });
    await recibirPlanilla(pool, juradoDos, {
      operationId: randomUUID(),
      asignacionId: ctx.asigBateria,
      versionId: ctx.versionId,
      puntajes: [{ filaId: ctx.filaBateriaArami, valor: 5, noPresentado: false }],
    });
    await cerrarNoche(pool, { edicionId: ctx.edicionId, nocheId: ctx.nocheId, actorId: escribano });
    await eliminarEdicion(pool, { edicionId: ctx.edicionId, actorId: admin });

    const { rowCount } = await pool.query("SELECT 1 FROM avance_planilla_jurado");
    assert.equal(rowCount, 0);
  });
});
