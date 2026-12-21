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

export async function consultarMarcas(pool, actorId, { nocheId, pasadaId }) {
  const { rows } = await pool.query(
    `SELECT statement_timestamp() AS "servidorEn", n.estado, m.tipo, m.version, m.fuente,
       m.observada_en AS "observadaEn", m.recibida_en AS "recibidaEn", m.programado_en AS "programadoEn"
     FROM (SELECT p.id, CASE WHEN e.estado='CLOSED' THEN 'CLOSED' ELSE n.estado END AS estado ${contexto}) n
     LEFT JOIN marca_desfile m ON m.pasada_id=n.id ORDER BY m.version`, [actorId, nocheId, pasadaId],
  );
  if (!rows.length) return null;
  const { servidorEn, estado } = rows[0];
  const marcas = rows.filter(m => m.tipo).map(({ servidorEn: _servidorEn, estado: _estado, ...marca }) => marca);
  return { servidorEn, estado, marcas };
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
