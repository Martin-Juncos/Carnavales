import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { abrirEdicion } from "../../../src/modules/ediciones/apertura-edicion.js";
import { abrirNoche } from "../../../src/modules/ediciones/apertura-noche.js";
import { eliminarEdicion } from "../../../src/modules/ediciones/ediciones.js";
import { cerrarEdicion, cerrarNoche } from "../../../src/modules/escribano/cierres.js";
import { guardarOrdenPresentacion } from "../../../src/modules/padron/padron-evento.js";
import { guardarPlanillaNoche } from "../../../src/modules/reglamento/planillas-noche.js";
import {
  listarIncidenciasAsistencia,
  resolverIncidenciaAsistencia,
} from "../../../src/modules/votacion/incidencias-asistencia.js";
import { recibirPlanilla } from "../../../src/modules/votacion/recepcion-planillas.js";
import {
  abrirEscrutinio,
  calcularResultadosEdicion,
  publicarResultadoEdicion,
} from "../../../src/modules/resultados/resultados.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";
import { guardarOrdenDesfileComparsa } from "../../../src/modules/reglamento/orden-desfile.js";
import { obtenerPlanillaJurado } from "../../../src/modules/votacion/planillas-jurado.js";

const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";

const admin = "u-admin";
const escribano = "u-esc";
const comisario = "u-com";
const j1 = "u-j1";
const j2 = "u-j2";
const j3 = "u-j3";

const ed = "15000000-0000-4000-8000-000000000027";
const ver = "35000000-0000-4000-8000-000000000001";
const n1 = "25000000-0000-4000-8000-000000000001";
const n2 = "25000000-0000-4000-8000-000000000002";
const n3 = "25000000-0000-4000-8000-000000000003";
const e1 = "45000000-0000-4000-8000-000000000001";
const e2 = "45000000-0000-4000-8000-000000000002";
const e3 = "45000000-0000-4000-8000-000000000003";
const comp = "55000000-0000-4000-8000-000000000001";

const rReina = "75000000-0000-4000-8000-000000000001";
const rC1 = "75000000-0000-4000-8000-000000000002"; // 5/4/3 coincidente
const rC2 = "75000000-0000-4000-8000-000000000003"; // 0/0/0 coincidente
const rC3 = "75000000-0000-4000-8000-000000000004"; // 0/4/4 incidencia
const rC4 = "75000000-0000-4000-8000-000000000005"; // 5/0/0 incidencia
const rC5 = "75000000-0000-4000-8000-000000000006"; // 0/0/Gris coincidente
const rC6 = "75000000-0000-4000-8000-000000000007"; // 4/5/Gris coincidente

async function prepararEscenario(pool) {
  await pool.query(
    `INSERT INTO usuario (id, nombre, correo, correo_verificado)
     VALUES ($1, 'Admin', 'a-p25@example.test', true),
            ($2, 'Escribano', 'e-p25@example.test', true),
            ($3, 'Comisario', 'c-p25@example.test', true),
            ($4, 'J1', 'j1-p25@example.test', true),
            ($5, 'J2', 'j2-p25@example.test', true),
            ($6, 'J3', 'j3-p25@example.test', true)`,
    [admin, escribano, comisario, j1, j2, j3],
  );
  await pool.query(
    `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
     SELECT u.id, r.id, $1, false
       FROM (VALUES ($1,'ADMINISTRADOR'),($2,'ESCRIBANO'),($3,'COMISARIO'),($4,'JURADO'),($5,'JURADO'),($6,'JURADO')) AS u(id, codigo)
       JOIN rol r ON r.codigo = u.codigo`,
    [admin, escribano, comisario, j1, j2, j3],
  );
  await pool.query(
    `INSERT INTO edicion (id, nombre, anio, estado, creada_por, version_motor, version_plantilla)
     VALUES ($1, 'P25 Asistencia', 2027, 'CONFIGURING', $2, 'GOYA_2027_V2_3', 'GOYA_2027_V2_3')`,
    [ed, admin],
  );
  await pool.query(
    `INSERT INTO noche (id, edicion_id, orden, nombre, tipo)
     VALUES ($1, $4, 1, 'N1', 'COMPETENCIA'), ($2, $4, 2, 'N2', 'COMPETENCIA'), ($3, $4, 3, 'N3', 'COMPETENCIA')`,
    [n1, n2, n3, ed],
  );
  await abrirEdicion(pool, { edicionId: ed, claveOperacion: randomUUID(), actorId: admin });
  await pool.query(
    `INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por)
     VALUES ($1, $2, 1, 'BORRADOR', 'GOYA_2027_V2_3', $3)`,
    [ver, ed, admin],
  );
  await pool.query(
    "INSERT INTO escala_puntaje_version (version_id, edicion_id, minimo, maximo) VALUES ($1, $2, 1, 5)",
    [ver, ed],
  );
  await pool.query(
    `INSERT INTO especialidad (id, edicion_id, nombre, codigo, orden)
     VALUES ($1, $4, 'Baile', 'J1', 1), ($2, $4, 'Vestuario', 'J2', 2), ($3, $4, 'Batería', 'J3', 3)`,
    [e1, e2, e3, ed],
  );
  await pool.query(
    `INSERT INTO rubro_version (id, version_id, edicion_id, codigo, nombre, tipo_sujeto, tipo_rubro, orden, modalidad_calculo, suma_a_comparsa)
     VALUES ($1, $8, $9, 'reina_comp', 'Reina', 'PERSONA', 'NOMINATIVO', 1, 'FIJO_INDIVIDUAL', true),
            ($2, $8, $9, 'c1', 'C1 Coincide Pres', 'PERSONA', 'NOMINATIVO', 2, 'FIJO_INDIVIDUAL', false),
            ($3, $8, $9, 'c2', 'C2 Coincide Aus', 'PERSONA', 'NOMINATIVO', 3, 'FIJO_INDIVIDUAL', false),
            ($4, $8, $9, 'c3', 'C3 Incid 0-4-4', 'PERSONA', 'NOMINATIVO', 4, 'FIJO_INDIVIDUAL', false),
            ($5, $8, $9, 'c4', 'C4 Incid 5-0-0', 'PERSONA', 'NOMINATIVO', 5, 'FIJO_INDIVIDUAL', false),
            ($6, $8, $9, 'c5', 'C5 Coincide 0-0-G', 'PERSONA', 'NOMINATIVO', 6, 'FIJO_INDIVIDUAL', false),
            ($7, $8, $9, 'c6', 'C6 Coincide 4-5-G', 'PERSONA', 'NOMINATIVO', 7, 'FIJO_INDIVIDUAL', false)`,
    [rReina, rC1, rC2, rC3, rC4, rC5, rC6, ver, ed],
  );
  // c1..c4 en J1,J2,J3; c5,c6 solo en J1,J2 (gris en J3).
  for (const r of [rReina, rC1, rC2, rC3, rC4]) {
    await pool.query(
      "INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id) VALUES ($1,$2,$5),($1,$3,$5),($1,$4,$5)",
      [r, e1, e2, e3, ed],
    );
  }
  for (const r of [rC5, rC6]) {
    await pool.query(
      "INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id) VALUES ($1,$2,$4),($1,$3,$4)",
      [r, e1, e2, ed],
    );
  }
  await pool.query("INSERT INTO comparsa (id, edicion_id, nombre, categoria) VALUES ($1, $2, 'Porambá Ficticia', 'PRIMERA')", [comp, ed]);
  const sReina = "65000000-0000-4000-8000-000000000001";
  const part = "65100000-0000-4000-8000-000000000001";
  await pool.query("INSERT INTO participante (id, edicion_id, nombre_completo) VALUES ($1, $2, 'Reina Ficticia P25')", [part, ed]);
  await pool.query(
    "INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, participante_id) VALUES ($1, $2, $3, 'PERSONA', $4)",
    [sReina, ed, comp, part],
  );

  const filasPorEsp = new Map([[e1, []], [e2, []], [e3, []]]);
  const mapaFilas = new Map();
  const pasadas = [];
  let ord = 1;
  let numSuj = 1;
  for (const r of [rReina, rC1, rC2, rC3, rC4, rC5, rC6]) {
    let sujId = sReina;
    if (r !== rReina) {
      const pId = randomUUID();
      sujId = randomUUID();
      await pool.query("INSERT INTO participante (id, edicion_id, nombre_completo) VALUES ($1, $2, $3)", [pId, ed, `Persona Ficticia ${numSuj++}`]);
      await pool.query(
        "INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, participante_id) VALUES ($1, $2, $3, 'PERSONA', $4)",
        [sujId, ed, comp, pId],
      );
    }
    pasadas.push({ sujetoId: sujId, orden: numSuj, posicionDesfile: numSuj, criterios: [{ rubroId: r }] });
    for (const esp of [e1, e2, e3]) {
      if ((r === rC5 || r === rC6) && esp === e3) continue;
      const fid = randomUUID();
      await pool.query(
        "INSERT INTO fila_planilla (id, edicion_id, rubro_version_id, sujeto_id, especialidad_id, origen, orden) VALUES ($1,$2,$3,$4,$5,'MANUAL',$6)",
        [fid, ed, r, sujId, esp, ord++],
      );
      filasPorEsp.get(esp).push(fid);
      mapaFilas.set(`${r}:${esp}`, fid);
    }
  }
  await pool.query(
    "UPDATE version_reglamento SET estado = 'PUBLICADA', publicada_por = $2, publicada_en = CURRENT_TIMESTAMP WHERE id = $1",
    [ver, admin],
  );
  const desfile = { edicionId: ed, versionId: ver, comparsaId: comp, actorId: admin, pasadas };
  await guardarOrdenDesfileComparsa(pool, desfile);

  const asigsPorNoche = new Map();
  for (const nocheId of [n1, n2, n3]) {
    await pool.query(
      "INSERT INTO designacion_comisario (edicion_id, noche_id, usuario_id, ayudantes) VALUES ($1, $2, $3, ARRAY['A1','A2','A3'])",
      [ed, nocheId, comisario],
    );
    await guardarOrdenPresentacion(pool, {
      edicionId: ed, nocheId, actorId: admin, datos: { items: [{ comparsaId: comp, orden: 1 }] },
    });
    const mapEsp = new Map();
    for (const [esp, user] of [[e1, j1], [e2, j2], [e3, j3]]) {
      const aId = randomUUID();
      await pool.query(
        "INSERT INTO asignacion_jurado (id, edicion_id, noche_id, especialidad_id, jurado_id, creada_por) VALUES ($1,$2,$3,$4,$5,$6)",
        [aId, ed, nocheId, esp, user, admin],
      );
      await guardarPlanillaNoche(pool, {
        edicionId: ed, versionId: ver, nocheId, especialidadId: esp, actorId: admin, filaIds: filasPorEsp.get(esp),
      });
      mapEsp.set(esp, { aId, user });
    }
    asigsPorNoche.set(nocheId, mapEsp);
  }
  return { mapaFilas, asigsPorNoche, desfile };
}

test("P25-119..123: detecta solo contradicciones reales (6 casos), preserva secreto pre-apertura, resuelve sin mutar votos y bloquea publicación con procedimiento aprobado", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    const { mapaFilas, asigsPorNoche, desfile } = await prepararEscenario(pool);
    const idsOriginales = new Map();

    const valores = {
      [rReina]: { [e1]: 4, [e2]: 4, [e3]: 4 },
      [rC1]: { [e1]: 5, [e2]: 4, [e3]: 3 }, // Presentación coincidente
      [rC2]: { [e1]: 0, [e2]: 0, [e3]: 0 }, // Ausencia coincidente
      [rC3]: { [e1]: 0, [e2]: 4, [e3]: 4 }, // Incidencia
      [rC4]: { [e1]: 5, [e2]: 0, [e3]: 0 }, // Incidencia
      [rC5]: { [e1]: 0, [e2]: 0 },          // Ausencia coincidente (J3 gris)
      [rC6]: { [e1]: 4, [e2]: 5 },          // Presentación coincidente (J3 gris)
    };

    const enviarNoche = async (nocheId, conContradiccion) => {
      await abrirNoche(pool, { edicionId: ed, nocheId, claveOperacion: randomUUID(), actorId: admin });
      const mapEsp = asigsPorNoche.get(nocheId);
      if (conContradiccion) {
        const { recorrido } = await obtenerPlanillaJurado(pool, { asignacionId: mapEsp.get(e1).aId, juradoId: j1 });
        for (const p of recorrido[0].elementos) idsOriginales.set(p.criterios[0].rubro.id, p.id);
        // La detección debe consultar la pasada congelada, no la recién guardada.
        await guardarOrdenDesfileComparsa(pool, desfile);
      }
      await Promise.all([e1, e2, e3].map(async (esp) => {
        const { aId, user } = mapEsp.get(esp);
        const puntajes = [];
        for (const r of [rReina, rC1, rC2, rC3, rC4, rC5, rC6]) {
          const fid = mapaFilas.get(`${r}:${esp}`);
          if (!fid) continue;
          const v = conContradiccion ? valores[r][esp] : 4;
          puntajes.push({ filaId: fid, valor: v, noPresentado: v === 0 });
        }
        await recibirPlanilla(pool, user, {
          operationId: randomUUID(),
          asignacionId: aId,
          versionId: ver,
          puntajes,
        });
      }));
      // Otro reemplazo tampoco debe borrar el vínculo de la incidencia ya detectada.
      if (conContradiccion) await guardarOrdenDesfileComparsa(pool, desfile);
      await cerrarNoche(pool, { edicionId: ed, nocheId, actorId: escribano });
    };

    await enviarNoche(n1, true);
    await enviarNoche(n2, false);
    await enviarNoche(n3, false);

    // Secreto pre-apertura: antes de cerrar edición y abrir escrutinio, listar debe dar 409.
    await assert.rejects(
      () => listarIncidenciasAsistencia(pool, { edicionId: ed }),
      (err) => err.status === 409,
    );

    await cerrarEdicion(pool, { edicionId: ed, actorId: escribano });
    await assert.rejects(
      () => listarIncidenciasAsistencia(pool, { edicionId: ed }),
      (err) => err.codigo === "escrutinio_no_abierto",
    );

    await abrirEscrutinio(pool, { edicionId: ed, actorId: escribano });
    const { items } = await listarIncidenciasAsistencia(pool, { edicionId: ed });
    assert.deepEqual(
      items.map((i) => i.rubro.codigo).sort(),
      ["c3", "c4"],
      "Solo deben registrarse incidencias para c3 (0/4/4) y c4 (5/0/0)",
    );

    // Ninguna incidencia almacena notas numéricas 1..5.
    for (const inc of items) {
      for (const det of inc.detalleEspecialidades) {
        assert.equal("valor" in det, false);
        assert.equal(typeof det.noPresentado, "boolean");
      }
    }

    // Bloqueo de publicación cuando las reglas ratificadas activan el procedimiento aprobado.
    const catalogoConProcedimiento = [{
      edicionId: ed,
      motor: "GOYA_2027_V2_3",
      versionId: ver,
      revision: "rev-p25",
      autoridad: "COC",
      fechaRatificacion: "2027-01-12",
      referenciaActa: "Acta COC P25",
      escenarioC1: { seleccionNominado: "MEJOR_POR_NOCHE", acumulacionIndividuales: "PROMEDIO_NOCHES" },
      bloquearPublicacionPorIncidenciasAsistencia: true,
    }];
    const snap = await calcularResultadosEdicion(pool, { edicionId: ed, actorId: escribano, datos: {} }, catalogoConProcedimiento);
    await assert.rejects(
      () => publicarResultadoEdicion(pool, { edicionId: ed, calculoId: snap.id, actorId: escribano }, catalogoConProcedimiento),
      (err) => err.codigo === "incidencias_asistencia_pendientes",
    );

    // Resolver ambas incidencias como Escribano con motivo y referencia de acta (sin alterar votos originales).
    let operacionAnterior;
    for (const inc of items) {
      const solicitud = {
        edicionId: ed,
        incidenciaId: inc.id,
        actorId: escribano,
        datos: {
          operationId: randomUUID(),
          motivoResolucion: "Verificado en video oficial de pasada",
          referenciaActa: "Acta COC Asistencia 01/2027",
          efectoAutorizado: "CONSERVAR_VOTOS_ORIGINALES",
        },
      };
      if (operacionAnterior) {
        await assert.rejects(resolverIncidenciaAsistencia(pool, {
          ...solicitud, datos: { ...solicitud.datos, operationId: operacionAnterior },
        }), { codigo: "operacion_conflictiva", status: 409 });
      }
      operacionAnterior = solicitud.datos.operationId;
      const resuelta = await resolverIncidenciaAsistencia(pool, solicitud);
      assert.equal(resuelta.estado, "RESUELTA");
      assert.ok(resuelta.resolucionCocId);
      assert.deepEqual(await resolverIncidenciaAsistencia(pool, solicitud), resuelta);
      for (const cambio of [{ operationId: randomUUID() }, { efectoAutorizado: "OTRO" }]) {
        await assert.rejects(resolverIncidenciaAsistencia(pool, {
          ...solicitud, datos: { ...solicitud.datos, ...cambio },
        }), { codigo: "incidencia_ya_resuelta", status: 409 });
      }
      assert.equal(inc.detalleEspecialidades.length, 3);
      assert.equal(inc.pasadaId, idsOriginales.get(inc.rubro.id));
    }

    // Verificar que las notas recibidas originales (p. ej. 0/4/4 en c3) siguen intactas.
    const { rows: notasC3 } = await pool.query(
      `SELECT pu.valor, pu.no_presentado
         FROM puntaje_recibido pu
         JOIN fila_planilla f ON f.id = pu.fila_id
         JOIN planilla_recibida pr ON pr.id = pu.planilla_id
         JOIN asignacion_jurado a ON a.id = pr.asignacion_id
        WHERE a.noche_id = $1 AND f.rubro_version_id = $2
        ORDER BY pu.valor`,
      [n1, rC3],
    );
    assert.deepEqual(
      notasC3.map((r) => ({ valor: r.valor, noPresentado: r.no_presentado })),
      [
        { valor: 0, noPresentado: true },
        { valor: 4, noPresentado: false },
        { valor: 4, noPresentado: false },
      ],
    );

    // Ahora sí permite publicar resultados oficiales.
    const pub = await publicarResultadoEdicion(pool, { edicionId: ed, calculoId: snap.id, actorId: escribano }, catalogoConProcedimiento);
    assert.equal(pub.estado, "PUBLICADO");
    await eliminarEdicion(pool, { edicionId: ed, actorId: admin });
    await assert.rejects(listarIncidenciasAsistencia(pool, { edicionId: ed }), { status: 404 });
  });
});
