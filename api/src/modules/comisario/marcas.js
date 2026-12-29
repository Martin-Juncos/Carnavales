import { registrarAuditoria } from "../../shared/auditoria.js";
import { operacionValida } from "./operacion.js";

const tipos = new Set(["PRESENCIA", "INGRESO", "INICIO_BATERIA", "FIN_BATERIA", "INTERRUPCION", "REANUDACION", "SALIDA"]);
const contexto = `
  FROM orden_presentacion p
  JOIN noche n ON n.id=p.noche_id AND n.edicion_id=p.edicion_id
  JOIN edicion e ON e.id=p.edicion_id
  JOIN comparsa c ON c.id=p.comparsa_id AND c.edicion_id=e.id
  JOIN designacion_comisario d ON d.noche_id=n.id AND d.edicion_id=e.id
  WHERE d.usuario_id=$1 AND n.id=$2 AND p.id=$3 AND d.revocada_en IS NULL
    AND e.retirada_en IS NULL AND c.activa AND p.estado='SCHEDULED'`;

export const UMBRALES_TIEMPOS_DESFILE = Object.freeze({
  concentracionMinutosAntes: 15,
  concentracionAnticipacionMinimaSegundos: 900,
  retrasoCedeTurnoSegundos: 1800,
  desfileMaximoSegundos: 3600,
  bateriaMinimoSegundos: 300,
  bateriaMaximoSegundos: 480,
});

function segundosEntre(desde, hasta) {
  const a = Date.parse(desde ?? "");
  const b = Date.parse(hasta ?? "");
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / 1000);
}

export function resumenTiemposPasada(marcas = [], programadoEn = null) {
  const porTipo = (tipo) => marcas.find((m) => m.tipo === tipo) ?? null;
  const programado = programadoEn ?? porTipo("INGRESO")?.programadoEn ?? porTipo("PRESENCIA")?.programadoEn ?? null;
  const presencia = porTipo("PRESENCIA")?.observadaEn ?? null;
  const ingreso = porTipo("INGRESO")?.observadaEn ?? null;
  const salida = porTipo("SALIDA")?.observadaEn ?? null;
  const inicioBateria = porTipo("INICIO_BATERIA")?.observadaEn ?? null;
  const finBateria = porTipo("FIN_BATERIA")?.observadaEn ?? null;

  let interrupcionesSegundos = 0;
  let abierta = null;
  for (const marca of marcas) {
    if (marca.tipo === "INTERRUPCION") {
      abierta = marca.observadaEn;
    } else if (marca.tipo === "REANUDACION" && abierta) {
      const seg = segundosEntre(abierta, marca.observadaEn);
      if (seg !== null && seg >= 0) interrupcionesSegundos += seg;
      abierta = null;
    }
  }

  const concentracionAnticipacionSegundos = programado && presencia
    ? segundosEntre(presencia, programado)
    : null;
  const diffIngreso = programado && ingreso ? segundosEntre(programado, ingreso) : null;
  const retrasoIngresoSegundos = diffIngreso !== null ? Math.max(0, diffIngreso) : null;
  const cedeTurno = retrasoIngresoSegundos !== null
    && retrasoIngresoSegundos > UMBRALES_TIEMPOS_DESFILE.retrasoCedeTurnoSegundos;
  const desfileRaw = ingreso && salida ? segundosEntre(ingreso, salida) : null;
  const desfileSegundos = desfileRaw !== null && desfileRaw >= 0 ? desfileRaw : null;
  const bateriaRaw = inicioBateria && finBateria ? segundosEntre(inicioBateria, finBateria) : null;
  const bateriaSegundos = bateriaRaw !== null && bateriaRaw >= 0 ? bateriaRaw : null;

  const alertas = [];
  if (concentracionAnticipacionSegundos !== null
      && concentracionAnticipacionSegundos < UMBRALES_TIEMPOS_DESFILE.concentracionAnticipacionMinimaSegundos) {
    alertas.push("CONCENTRACION_TARDIA");
  }
  if (retrasoIngresoSegundos !== null && retrasoIngresoSegundos > 0) {
    alertas.push("RETRASO_INGRESO");
  }
  if (cedeTurno) {
    alertas.push("RETRASO_INGRESO_SUPERA_30_MIN");
  }
  if (desfileSegundos !== null && desfileSegundos > UMBRALES_TIEMPOS_DESFILE.desfileMaximoSegundos) {
    alertas.push("DESFILE_SUPERA_60_MIN");
  }
  if (bateriaSegundos !== null && bateriaSegundos < UMBRALES_TIEMPOS_DESFILE.bateriaMinimoSegundos) {
    alertas.push("BATERIA_INFERIOR_5_MIN");
  }
  if (bateriaSegundos !== null && bateriaSegundos > UMBRALES_TIEMPOS_DESFILE.bateriaMaximoSegundos) {
    alertas.push("BATERIA_SUPERA_8_MIN");
  }

  return {
    programadoEn: programado ? new Date(programado).toISOString() : null,
    concentracionAnticipacionSegundos,
    retrasoIngresoSegundos,
    cedeTurno,
    desfileSegundos,
    bateriaSegundos,
    interrupcionesSegundos,
    alertas,
    sinSancionAutomatica: true,
  };
}

export async function consultarMarcas(pool, actorId, { nocheId, pasadaId }) {
  const { rows } = await pool.query(
    `SELECT statement_timestamp() AS "servidorEn", n.estado, n."pasadaProgramadoEn", m.tipo, m.version, m.fuente,
       m.observada_en AS "observadaEn", m.recibida_en AS "recibidaEn", m.programado_en AS "programadoEn"
     FROM (SELECT p.id, p.programado_en AS "pasadaProgramadoEn",
             CASE WHEN e.estado='CLOSED' THEN 'CLOSED' ELSE n.estado END AS estado ${contexto}) n
     LEFT JOIN marca_desfile m ON m.pasada_id=n.id ORDER BY m.version`, [actorId, nocheId, pasadaId],
  );
  if (!rows.length) return null;
  const { servidorEn, estado, pasadaProgramadoEn } = rows[0];
  const marcas = rows
    .filter(m => m.tipo)
    .map(({ servidorEn: _servidorEn, estado: _estado, pasadaProgramadoEn: _pasadaProgramadoEn, ...marca }) => marca);
  return {
    servidorEn,
    estado,
    marcas,
    resumenTiempos: resumenTiemposPasada(marcas, pasadaProgramadoEn),
  };
}

const error = (status, codigo) => ({ status, cuerpo: { error: codigo } });

export async function registrarMarca(pool, actorId, { nocheId, pasadaId }, datos) {
  if (!operacionValida(datos) || !tipos.has(datos.tipo)) return error(400, "marca_invalida");
  const { operationId, tipo, observadaEn, version } = datos;
  const client = await pool.connect();
  let confirmada = false;
  try {
    await client.query("BEGIN");
    const { rows: [pasada] } = await client.query(
      `SELECT p.edicion_id, p.comparsa_id, n.estado, e.estado AS edicion_estado ${contexto}
       FOR SHARE OF n, e, c, d FOR UPDATE OF p`, [actorId, nocheId, pasadaId],
    );
    if (!pasada) return error(404, "pasada_no_disponible");
    const { rows: [previa] } = await client.query(
      `SELECT pasada_id=$2 AND actor_id=$3 AND tipo=$4 AND observada_en=$5 AND version=$6 AS coincide
       FROM marca_desfile WHERE operacion_id=$1`, [operationId, pasadaId, actorId, tipo, observadaEn, version + 1],
    );
    if (previa && !previa.coincide) return error(409, "operacion_conflictiva");
    if (!previa) {
      if (pasada.edicion_estado === "CLOSED" || ["CLOSED", "SUSPENDED"].includes(pasada.estado)) {
        return error(409, "jornada_no_disponible");
      }
      await client.query(
        `INSERT INTO marca_desfile (operacion_id, pasada_id, actor_id, tipo, observada_en, version, edicion_id, comparsa_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [operationId, pasadaId, actorId, tipo, observadaEn, version + 1, pasada.edicion_id, pasada.comparsa_id],
      );
      await registrarAuditoria(client, { actorId, edicionId: pasada.edicion_id, operacion: "marca_desfile_registrada",
        entidadTipo: "marca_desfile", entidadId: operationId.toLowerCase() });
    }
    const cuerpo = await consultarMarcas(client, actorId, { nocheId, pasadaId });
    await client.query("COMMIT");
    confirmada = true;
    return { status: previa ? 200 : 201, cuerpo };
  } catch (e) {
    if (e.constraint === "marca_secuencia" || e.code === "23505") return error(409, "secuencia_conflictiva");
    throw e;
  } finally {
    if (!confirmada) await client.query("ROLLBACK").catch(() => {});
    client.release();
  }
}
