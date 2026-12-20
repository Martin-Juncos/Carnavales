import { ErrorConfiguracion } from "../ediciones/configuracion-edicion.js";
import { registrarAuditoria } from "../../shared/auditoria.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const desdeCandidatas = `
    FROM fila_planilla f
    JOIN rubro_version r ON r.id = f.rubro_version_id
    LEFT JOIN rubro_version rp ON rp.id = r.padre_id
    JOIN sujeto_evaluable s ON s.id = f.sujeto_id
    LEFT JOIN participante p ON p.id = s.participante_id
    JOIN comparsa c ON c.id = s.comparsa_id AND c.activa
    JOIN (
      SELECT ce.id AS comparsa_id,
             ROW_NUMBER() OVER (
               ORDER BY COALESCE(ope.orden_presentacion, 2147483647), ce.creada_en, ce.nombre, ce.id
             ) AS orden_presentacion
        FROM comparsa ce
        LEFT JOIN orden_presentacion ope
          ON ope.edicion_id = ce.edicion_id AND ope.noche_id = $3
         AND ope.comparsa_id = ce.id AND ope.estado = 'SCHEDULED'
       WHERE ce.edicion_id = $1 AND ce.activa
    ) op ON op.comparsa_id = c.id
    LEFT JOIN orden_desfile_comparsa odc
      ON odc.version_id = $2
     AND odc.comparsa_id = c.id
     AND odc.sujeto_id = f.sujeto_id
     AND odc.rubro_version_id = f.rubro_version_id
   WHERE f.edicion_id = $1 AND r.version_id = $2
     AND f.especialidad_id = $4 AND s.activo AND NOT f.excluida`;
const filasCandidatas = `SELECT f.id, f.rubro_version_id, op.orden_presentacion, odc.orden AS orden_desfile, r.orden AS orden_rubro, f.orden${desdeCandidatas}`;
// Mismas filas que filasCandidatas, con los nombres que muestra el panel.
const detalleCandidatas = `SELECT f.id, r.nombre AS rubro_nombre, rp.nombre AS rubro_padre_nombre, c.nombre AS comparsa_nombre,
  s.id AS sujeto_id, COALESCE(p.nombre_completo, s.nombre) AS sujeto_nombre, s.representacion AS sujeto_representacion,
  op.orden_presentacion, odc.orden AS orden_desfile, r.orden AS orden_rubro, f.orden${desdeCandidatas}`;

async function conContexto(pool, { edicionId, versionId, nocheId, especialidadId }, escribir, operacion) {
  const client = await pool.connect();
  const claves = [edicionId, versionId, nocheId, especialidadId];
  try {
    await client.query("BEGIN");
    const { rows: [noche] } = await client.query(
      `SELECT estado FROM noche WHERE edicion_id = $1 AND id = $2 AND tipo = 'COMPETENCIA'
        ${escribir ? "FOR UPDATE" : "FOR SHARE"}`, [edicionId, nocheId],
    );
    if (!noche) throw new ErrorConfiguracion("noche_inexistente", "La noche competitiva no existe en la edición.");
    if (escribir && noche.estado !== "DRAFT") {
      throw new ErrorConfiguracion("noche_no_editable", "Solo se configura una noche en borrador.");
    }
    for (const [tabla, id, codigo] of [
      ["version_reglamento", versionId, "version_inexistente"],
      ["especialidad", especialidadId, "especialidad_inexistente"],
    ]) {
      const { rowCount } = await client.query(`SELECT 1 FROM ${tabla} WHERE edicion_id = $1 AND id = $2`, [edicionId, id]);
      if (!rowCount) throw new ErrorConfiguracion(codigo, "El recurso no existe en la edición.");
    }
    const resultado = await operacion(client, claves, noche.estado);
    await client.query("COMMIT");
    return resultado;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

const seleccion = "edicion_id = $1 AND version_id = $2 AND noche_id = $3 AND especialidad_id = $4";

// Filas elegibles para la noche y especialidad, con nombres, aunque la selección ya esté guardada.
export async function listarCandidatasPlanillaNoche(pool, contexto) {
  return conContexto(pool, contexto, false, async (client, claves) => {
    const { rows } = await client.query(
      `${detalleCandidatas} ORDER BY op.orden_presentacion, COALESCE(CASE WHEN s.participante_id IS NOT NULL THEN MIN(odc.orden) OVER (PARTITION BY f.sujeto_id) ELSE odc.orden END, 2147483647), CASE WHEN s.participante_id IS NOT NULL THEN MIN(r.orden) OVER (PARTITION BY f.sujeto_id) ELSE r.orden END, CASE WHEN s.participante_id IS NOT NULL THEN MIN(f.orden) OVER (PARTITION BY f.sujeto_id) ELSE f.orden END, f.sujeto_id, COALESCE(odc.orden, 2147483647), r.orden, f.orden, f.id`, claves,
    );
    return {
      items: rows.map(({ id, rubro_nombre, rubro_padre_nombre, comparsa_nombre, sujeto_id, sujeto_nombre }) => ({
        id,
        rubroNombre: rubro_nombre,
        rubroPadreNombre: rubro_padre_nombre ?? null,
        comparsaNombre: comparsa_nombre,
        sujetoId: sujeto_id,
        sujetoNombre: sujeto_nombre ?? null,
      })),
    };
  });
}

export async function consultarPlanillaNoche(pool, contexto) {
  return conContexto(pool, contexto, false, async (client, claves, estado) => {
    const { rowCount } = await client.query(`SELECT 1 FROM configuracion_planilla_noche WHERE ${seleccion}`, claves);
    const configurada = rowCount > 0;
    if (!configurada && estado !== "DRAFT") return { configurada, filaIds: [] };
    const { rows } = await client.query(configurada
      ? `SELECT fila_id AS id FROM configuracion_planilla_noche_fila WHERE ${seleccion} ORDER BY orden`
      : `${filasCandidatas} ORDER BY op.orden_presentacion, COALESCE(CASE WHEN s.participante_id IS NOT NULL THEN MIN(odc.orden) OVER (PARTITION BY f.sujeto_id) ELSE odc.orden END, 2147483647), CASE WHEN s.participante_id IS NOT NULL THEN MIN(r.orden) OVER (PARTITION BY f.sujeto_id) ELSE r.orden END, CASE WHEN s.participante_id IS NOT NULL THEN MIN(f.orden) OVER (PARTITION BY f.sujeto_id) ELSE f.orden END, f.sujeto_id, COALESCE(odc.orden, 2147483647), r.orden, f.orden, f.id`, claves);
    return { configurada, filaIds: rows.map(({ id }) => id) };
  });
}

export async function guardarPlanillaNoche(pool, { actorId, filaIds: entrada, ...contexto }) {
  if (!Array.isArray(entrada) || entrada.some((id) => typeof id !== "string" || !uuid.test(id))) {
    throw new ErrorConfiguracion("filas_invalidas", "Se requiere una lista de identificadores de fila válidos.");
  }
  const filaIds = entrada.map((id) => id.toLowerCase());
  if (new Set(filaIds).size !== filaIds.length) {
    throw new ErrorConfiguracion("filas_invalidas", "No se puede repetir una fila.");
  }
  return conContexto(pool, contexto, true, async (client, claves) => {
    const { rowCount } = await client.query(`${filasCandidatas} AND f.id = ANY($5::uuid[])`, [...claves, filaIds]);
    if (rowCount !== filaIds.length) {
      throw new ErrorConfiguracion("filas_fuera_de_contexto", "Una o más filas no corresponden al desfile y la especialidad.");
    }
    await client.query(`DELETE FROM configuracion_planilla_noche_fila WHERE ${seleccion}`, claves);
    await client.query(`DELETE FROM configuracion_planilla_noche WHERE ${seleccion}`, claves);
    await client.query(
      `INSERT INTO configuracion_planilla_noche (edicion_id, version_id, noche_id, especialidad_id, vacia_confirmada)
       VALUES ($1, $2, $3, $4, $5)`, [...claves, filaIds.length === 0],
    );
    await client.query(
      `INSERT INTO configuracion_planilla_noche_fila
         (edicion_id, version_id, noche_id, especialidad_id, fila_id, rubro_id, orden)
       SELECT $1, $2, $3, $4, f.id, f.rubro_version_id, elegida.orden
         FROM unnest($5::uuid[]) WITH ORDINALITY AS elegida(id, orden)
         JOIN fila_planilla f ON f.id = elegida.id`, [...claves, filaIds],
    );
    await registrarAuditoria(client, {
      actorId,
      edicionId: contexto.edicionId,
      operacion: "planilla_noche_configurada",
      entidadTipo: "noche",
      entidadId: contexto.nocheId,
    });
    return { configurada: true, filaIds };
  });
}
