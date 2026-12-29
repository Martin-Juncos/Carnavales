// Registro append-only de resoluciones de la COC (P7 Goya 2027 V2.3).
// Exclusivo de ESCRIBANO. No adjunta archivos ni modifica votos o planillas.

import { ErrorDominio } from "../../shared/errores.js";

const patronUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const tiposValidos = new Set([
  "EMPATE",
  "EXCLUSION_COMPARSA",
  "IMPUGNACION",
  "ACLARACION_REGLAMENTO",
  "OTRA",
]);
const clavesAdjuntos = ["adjunto", "adjuntos", "archivo", "archivos", "pdf", "foto", "fotos", "documentoAdjunto"];

export class ErrorResolucionCoc extends ErrorDominio {}

function uuidValido(valor, mensaje) {
  if (typeof valor !== "string" || !patronUuid.test(valor.trim())) {
    throw new ErrorResolucionCoc("campos_invalidos", mensaje, 400);
  }
  return valor.trim().toLowerCase();
}

function textoAcotado(valor, max, mensaje) {
  const limpio = typeof valor === "string" ? valor.trim() : "";
  if (!limpio || limpio.length > max || limpio.includes("\0")) {
    throw new ErrorResolucionCoc("campos_invalidos", mensaje, 400);
  }
  return limpio;
}

function serializar(fila) {
  return {
    id: fila.id,
    operationId: fila.operation_id,
    edicionId: fila.edicion_id,
    tipo: fila.tipo,
    alcance: fila.alcance,
    decision: fila.decision,
    referenciaActa: fila.referencia_acta,
    autoridad: fila.autoridad,
    registradaPor: fila.registrada_por,
    registradaEn: fila.registrada_en.toISOString(),
  };
}

export async function listarResolucionesCoc(pool, { edicionId }) {
  const { rows: [edicion] } = await pool.query(
    "SELECT id FROM edicion WHERE id = $1 AND retirada_en IS NULL",
    [edicionId],
  );
  if (!edicion) throw new ErrorResolucionCoc("edicion_inexistente", "La edición no existe.", 404);
  const { rows } = await pool.query(
    `SELECT * FROM resolucion_coc
      WHERE edicion_id = $1
      ORDER BY registrada_en DESC, id`,
    [edicionId],
  );
  return { items: rows.map(serializar) };
}

export async function registrarResolucionCoc(pool, { edicionId, actorId, datos }) {
  if (datos && typeof datos === "object"
      && clavesAdjuntos.some((k) => datos[k] !== undefined && datos[k] !== null && datos[k] !== "")) {
    throw new ErrorResolucionCoc(
      "adjuntos_no_permitidos",
      "No se permiten archivos adjuntos; registrá solo la referencia al acta escrita.",
      400,
    );
  }
  const edicionNorm = edicionId.toLowerCase();
  const operationId = uuidValido(datos?.operationId, "El identificador de operación debe ser un UUID válido.");
  const tipo = typeof datos?.tipo === "string" ? datos.tipo.trim() : "";
  if (!tiposValidos.has(tipo)) {
    throw new ErrorResolucionCoc("resolucion_coc_invalida", "El tipo de resolución de la COC no es válido.", 400);
  }
  const alcance = textoAcotado(datos?.alcance, 500, "El alcance es obligatorio (máximo 500 caracteres).");
  const decision = textoAcotado(datos?.decision, 2000, "La decisión es obligatoria (máximo 2000 caracteres).");
  const referenciaActa = textoAcotado(datos?.referenciaActa, 500, "La referencia al acta escrita es obligatoria.");
  const autoridad = datos?.autoridad !== undefined && datos?.autoridad !== null
    ? textoAcotado(datos.autoridad, 200, "La autoridad indicada no es válida.")
    : "COC";

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('resolucion-coc:' || $1::text, 0))",
      [operationId],
    );
    const { rows: [previa] } = await client.query(
      "SELECT * FROM resolucion_coc WHERE operation_id = $1",
      [operationId],
    );
    if (previa) {
      const coincide = previa.edicion_id === edicionNorm
        && previa.registrada_por === actorId
        && previa.tipo === tipo
        && previa.alcance === alcance
        && previa.decision === decision
        && previa.referencia_acta === referenciaActa
        && previa.autoridad === autoridad;
      if (!coincide) {
        throw new ErrorResolucionCoc("operacion_conflictiva", "La operación ya fue utilizada con otros datos.", 409);
      }
      await client.query("COMMIT");
      return { repetida: true, resolucion: serializar(previa) };
    }

    const { rows: [edicion] } = await client.query(
      "SELECT id, retirada_en FROM edicion WHERE id = $1 FOR SHARE",
      [edicionNorm],
    );
    if (!edicion) throw new ErrorResolucionCoc("edicion_inexistente", "La edición no existe.", 404);
    if (edicion.retirada_en) throw new ErrorResolucionCoc("edicion_retirada", "La edición retirada es de solo lectura.", 409);

    const { rows: [creada] } = await client.query(
      `INSERT INTO resolucion_coc
         (operation_id, edicion_id, tipo, alcance, decision, referencia_acta, autoridad, registrada_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [operationId, edicionNorm, tipo, alcance, decision, referenciaActa, autoridad, actorId],
    );
    await client.query("COMMIT");
    return { repetida: false, resolucion: serializar(creada) };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
