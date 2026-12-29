// Actas oficiales de resultados (P6D): generación atómica, versionada,
// idempotente por operationId y con hash SHA-256 sobre los bytes emitidos.

import { createHash } from "node:crypto";
import { ErrorDominio } from "../../shared/errores.js";
import { VERSION_MOTOR_2027_V2_3 } from "../../shared/version-reglas.js";
import {
  consultarNochesPuntuablesCerradas,
  exigirEdicionCerrada,
  hidratarSnapshot,
} from "../resultados/resultados.js";
import { registrarAuditoria } from "../../shared/auditoria.js";
import {
  construirContenidoActa,
  construirOrdenPremiacionInverso,
  derivarPremiosDeSnapshot,
  generarCsv,
  generarPdf,
} from "./acta-contenido.js";
import {
  generarPdfClasificacion,
  generarPdfDesgloseComparsa,
  generarPdfExpedienteCompleto,
  generarPdfPenalizaciones,
  generarPdfPlanillasCustodia,
  generarPdfPremios,
} from "./expediente-documentos.js";

const patronUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const formatos = new Map([
  ["PDF", { extension: "pdf", contentType: "application/pdf" }],
  ["CSV", { extension: "csv", contentType: "text/csv; charset=utf-8" }],
  ["EXPEDIENTE_PDF", { extension: "pdf", contentType: "application/pdf" }],
  ["CLASIFICACION_PDF", { extension: "pdf", contentType: "application/pdf" }],
  ["PREMIOS_PDF", { extension: "pdf", contentType: "application/pdf" }],
  ["PENALIZACIONES_PDF", { extension: "pdf", contentType: "application/pdf" }],
  ["DESGLOSE_COMPARSA_PDF", { extension: "pdf", contentType: "application/pdf" }],
  ["PLANILLAS_CUSTODIA_PDF", { extension: "pdf", contentType: "application/pdf" }],
]);

export class ErrorActa extends ErrorDominio {}

function uuidRequerido(valor, codigo, mensaje) {
  if (typeof valor !== "string" || !patronUuid.test(valor.trim())) {
    throw new ErrorActa(codigo, mensaje, 400);
  }
  return valor.trim().toLowerCase();
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function serializarActa(fila) {
  return {
    id: fila.id,
    edicionId: fila.edicion_id,
    calculoId: fila.calculo_id,
    numero: fila.numero,
    generadaEn: fila.generada_en.toISOString(),
    representaciones: (fila.representaciones ?? []).map((representacion) => ({
      formato: representacion.formato,
      contentType: representacion.content_type,
      tamanioBytes: representacion.tamanio_bytes,
      sha256: representacion.hash_sha256,
    })),
  };
}

const seleccionActa = `
  SELECT a.id, a.edicion_id, a.calculo_id, a.numero, a.generada_en,
         COALESCE(
           json_agg(
             json_build_object(
               'formato', r.formato,
               'content_type', r.content_type,
               'tamanio_bytes', r.tamanio_bytes,
               'hash_sha256', r.hash_sha256
             )
           ) FILTER (WHERE r.id IS NOT NULL),
           '[]'::json
         ) AS representaciones
    FROM acta_resultado a
    LEFT JOIN acta_representacion r ON r.acta_id = a.id
`;

async function leerActa(client, where, parametros) {
  const { rows } = await client.query(
    `${seleccionActa} WHERE ${where} GROUP BY a.id, a.edicion_id, a.calculo_id, a.numero, a.generada_en`,
    parametros,
  );
  return rows[0] ? serializarActa(rows[0]) : null;
}

async function leerPenalizaciones(client, edicionId, { incluirAnuladas = false } = {}) {
  const noches = await consultarNochesPuntuablesCerradas(client, edicionId);
  const { rows } = await client.query(
    `SELECT p.tipo, c.nombre AS comparsa, p.minutos, p.puntos_descuento AS "puntosDescuento",
            p.estado, p.motivo, p.referencia_acta AS "referenciaActa"
       FROM penalizacion p
       JOIN comparsa c ON c.id = p.comparsa_id
       JOIN noche n ON n.id = p.noche_id
      WHERE p.edicion_id = $1
        AND ($3::boolean OR p.estado = 'ACTIVA')
        AND n.id = ANY($2::uuid[])
      ORDER BY p.registrada_en, p.id`,
    [edicionId, noches.map(({ id }) => id), incluirAnuladas],
  );
  return rows;
}

async function leerResolucionesCocParaActa(client, edicionId) {
  const { rows } = await client.query(
    `SELECT id, tipo, alcance, decision, referencia_acta AS "referenciaActa",
            autoridad, registrada_en AS "registradaEn"
       FROM resolucion_coc
      WHERE edicion_id = $1
      ORDER BY registrada_en ASC, id`,
    [edicionId],
  );
  return rows;
}

async function leerPlanillasCustodiaParaActa(client, edicionId) {
  const { rows } = await client.query(
    `SELECT pr.id, pr.hash_contenido AS "hashContenido",
            n.nombre AS "nocheNombre", esp.nombre AS "especialidadNombre",
            u.nombre AS "juradoNombre"
       FROM planilla_recibida pr
       JOIN asignacion_jurado a ON a.id = pr.asignacion_id
       JOIN noche n ON n.id = a.noche_id
       JOIN especialidad esp ON esp.id = a.especialidad_id
       JOIN usuario u ON u.id = a.jurado_id
      WHERE a.edicion_id = $1
      ORDER BY n.orden, esp.orden, u.nombre`,
    [edicionId],
  );
  return rows;
}

export async function obtenerPremiacionEdicion(pool, { edicionId, calculoId } = {}) {
  const edicionNorm = uuidRequerido(edicionId, "edicion_inexistente", "La edición no existe.");
  await exigirEdicionCerrada(pool, edicionNorm, { paraLectura: true });

  let calculoTarget = null;
  if (calculoId) {
    calculoTarget = uuidRequerido(calculoId, "calculo_inexistente", "El cálculo indicado no existe.");
  } else {
    const { rows: [pub] } = await pool.query(
      `SELECT id FROM calculo_resultado
        WHERE edicion_id = $1 AND estado = 'PUBLICADO'
        ORDER BY numero DESC LIMIT 1`,
      [edicionNorm],
    );
    if (!pub) {
      throw new ErrorActa("resultado_no_publicado", "Todavía no hay un resultado publicado.", 409);
    }
    calculoTarget = pub.id;
  }

  const snapshot = await hidratarSnapshot(pool, calculoTarget);
  if (!snapshot || snapshot.edicionId !== edicionNorm) {
    throw new ErrorActa("calculo_inexistente", "El cálculo indicado no existe en esta edición.", 404);
  }
  const premiacion = construirOrdenPremiacionInverso(snapshot);
  return { edicionId: edicionNorm, calculoId: calculoTarget, ...premiacion };
}

export async function generarActa(pool, { edicionId, calculoId, actorId, datos }) {
  const edicionNorm = uuidRequerido(edicionId, "edicion_inexistente", "La edición no existe.");
  const calculoNorm = uuidRequerido(calculoId, "calculo_inexistente", "El cálculo indicado no existe.");
  const operationId = uuidRequerido(
    datos?.operationId,
    "operation_id_requerido",
    "El identificador de operación debe ser un UUID válido.",
  );
  if (datos?.confirmar !== true) {
    throw new ErrorActa("confirmacion_requerida", "La emisión requiere confirmación explícita.", 400);
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('acta-op:' || $1::text, 0))",
      [operationId],
    );
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('actas:' || $1::text, 0))",
      [edicionNorm],
    );

    const edicion = await exigirEdicionCerrada(client, edicionNorm, { paraLectura: true });

    const existente = await leerActa(client, "a.operation_id = $1", [operationId]);
    if (existente) {
      if (existente.edicionId !== edicionNorm || existente.calculoId !== calculoNorm) {
        throw new ErrorActa("operacion_conflictiva", "La operación ya fue utilizada.", 409);
      }
      const { rows: [cabecera] } = await client.query(
        "SELECT generada_por FROM acta_resultado WHERE operation_id = $1",
        [operationId],
      );
      if (cabecera.generada_por !== actorId) {
        throw new ErrorActa("operacion_conflictiva", "La operación ya fue utilizada.", 409);
      }
      await client.query("COMMIT");
      return { repetida: true, acta: existente };
    }

    const { rows: [calculo] } = await client.query(
      "SELECT id, estado, version_reglamento_id FROM calculo_resultado WHERE id = $1 AND edicion_id = $2 FOR SHARE",
      [calculoNorm, edicionNorm],
    );
    if (!calculo) {
      throw new ErrorActa("calculo_inexistente", "El cálculo indicado no existe en esta edición.", 404);
    }
    if (calculo.estado !== "PUBLICADO") {
      throw new ErrorActa("resultado_no_publicado", "El acta requiere un resultado publicado.", 409);
    }

    const snapshot = await hidratarSnapshot(client, calculo.id);
    const penalizaciones = await leerPenalizaciones(client, edicionNorm);
    const { rows: [actor] } = await client.query(
      "SELECT nombre FROM usuario WHERE id = $1",
      [actorId],
    );

    const { rows: [{ siguiente }] } = await client.query(
      "SELECT COALESCE(MAX(numero), 0)::int + 1 AS siguiente FROM acta_resultado WHERE edicion_id = $1",
      [edicionNorm],
    );

    const contenido = construirContenidoActa({
      edicion: {
        id: edicion.id,
        nombre: edicion.nombre,
        anio: edicion.anio,
        cerradaEn: edicion.cerrada_en?.toISOString() ?? null,
      },
      snapshot,
      premios: derivarPremiosDeSnapshot(snapshot),
      penalizaciones,
      numero: siguiente,
      generadaEn: new Date().toISOString(),
      generador: { id: actorId, nombre: actor?.nombre ?? actorId },
    });

    const [csv, pdf] = await Promise.all([generarCsv(contenido), generarPdf(contenido)]);
    const representaciones = [
      { formato: "CSV", contenido: csv, contentType: formatos.get("CSV").contentType },
      { formato: "PDF", contenido: pdf, contentType: formatos.get("PDF").contentType },
    ];

    if (edicion.version_motor === VERSION_MOTOR_2027_V2_3) {
      const premiacion = construirOrdenPremiacionInverso(snapshot);
      const penalizacionesCompletas = await leerPenalizaciones(client, edicionNorm, { incluirAnuladas: true });
      const resolucionesCoc = await leerResolucionesCocParaActa(client, edicionNorm);
      const planillasCustodia = await leerPlanillasCustodiaParaActa(client, edicionNorm);
      const baseExp = {
        edicion: { id: edicion.id, nombre: edicion.nombre, anio: edicion.anio },
        numero: siguiente,
        snapshot,
        premiacion,
        penalizaciones: penalizacionesCompletas,
        resolucionesCoc,
        planillasCustodia,
      };
      const [
        expedientePdf,
        clasificacionPdf,
        premiosPdf,
        penalizacionesPdf,
        desglosePdf,
        custodiaPdf,
      ] = await Promise.all([
        generarPdfExpedienteCompleto(baseExp),
        generarPdfClasificacion(baseExp),
        generarPdfPremios(baseExp),
        generarPdfPenalizaciones(baseExp),
        generarPdfDesgloseComparsa(baseExp),
        generarPdfPlanillasCustodia(baseExp),
      ]);
      representaciones.push(
        { formato: "EXPEDIENTE_PDF", contenido: expedientePdf, contentType: "application/pdf" },
        { formato: "CLASIFICACION_PDF", contenido: clasificacionPdf, contentType: "application/pdf" },
        { formato: "PREMIOS_PDF", contenido: premiosPdf, contentType: "application/pdf" },
        { formato: "PENALIZACIONES_PDF", contenido: penalizacionesPdf, contentType: "application/pdf" },
        { formato: "DESGLOSE_COMPARSA_PDF", contenido: desglosePdf, contentType: "application/pdf" },
        { formato: "PLANILLAS_CUSTODIA_PDF", contenido: custodiaPdf, contentType: "application/pdf" },
      );
    }

    const { rows: [cabecera] } = await client.query(
      `INSERT INTO acta_resultado (edicion_id, calculo_id, numero, generada_por, operation_id)
       VALUES ($1, $2, $3, $4, $5) RETURNING id, generada_en`,
      [edicionNorm, calculoNorm, siguiente, actorId, operationId],
    );

    for (const representacion of representaciones) {
      await client.query(
        `INSERT INTO acta_representacion
           (acta_id, edicion_id, formato, contenido, hash_sha256, tamanio_bytes, content_type)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          cabecera.id,
          edicionNorm,
          representacion.formato,
          representacion.contenido,
          sha256(representacion.contenido),
          representacion.contenido.length,
          representacion.contentType,
        ],
      );
    }

    const acta = await leerActa(client, "a.id = $1", [cabecera.id]);
    await client.query("COMMIT");
    return { repetida: false, acta };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error?.code === "23505" && error?.constraint === "acta_resultado_operation_id_key") {
      throw new ErrorActa("operacion_conflictiva", "La operación ya fue utilizada.", 409);
    }
    throw error;
  } finally {
    client.release();
  }
}

async function esEscribano(pool, actorId) {
  if (!actorId) return false;
  const { rowCount } = await pool.query(
    `SELECT 1
       FROM usuario_rol ur
       JOIN rol r ON r.id = ur.rol_id
      WHERE ur.usuario_id = $1 AND r.codigo = 'ESCRIBANO'
      LIMIT 1`,
    [actorId],
  );
  return rowCount > 0;
}

export async function listarActas(pool, { edicionId, actorId }) {
  const edicionNorm = uuidRequerido(edicionId, "edicion_inexistente", "La edición no existe.");
  await exigirEdicionCerrada(pool, edicionNorm, { paraLectura: true });
  const { rows } = await pool.query(
    `${seleccionActa} WHERE a.edicion_id = $1 GROUP BY a.id, a.edicion_id, a.calculo_id, a.numero, a.generada_en
      ORDER BY a.numero DESC`,
    [edicionNorm],
  );
  const puedeVerCustodia = actorId ? await esEscribano(pool, actorId) : true;
  return {
    items: rows.map((fila) => {
      const acta = serializarActa(fila);
      if (puedeVerCustodia) return acta;
      return {
        ...acta,
        representaciones: acta.representaciones.filter((r) => r.formato !== "PLANILLAS_CUSTODIA_PDF"),
      };
    }),
  };
}

async function leerRepresentacion(pool, { edicionId, actaId, formato }) {
  const edicionNorm = uuidRequerido(edicionId, "edicion_inexistente", "La edición no existe.");
  const actaNorm = uuidRequerido(actaId, "acta_inexistente", "El acta no existe.");
  await exigirEdicionCerrada(pool, edicionNorm, { paraLectura: true });
  const { rows: [fila] } = await pool.query(
    `SELECT r.contenido, r.hash_sha256, r.formato, r.content_type, a.numero
       FROM acta_representacion r
       JOIN acta_resultado a ON a.id = r.acta_id AND a.edicion_id = r.edicion_id
      WHERE a.edicion_id = $1 AND r.acta_id = $2 AND r.formato = $3`,
    [edicionNorm, actaNorm, formato],
  );
  if (!fila) throw new ErrorActa("acta_inexistente", "El acta o la representación solicitada no existe.", 404);
  return fila;
}

export async function descargarActa(pool, parametros) {
  const fila = await leerRepresentacion(pool, parametros);
  if (fila.formato === "PLANILLAS_CUSTODIA_PDF" && !(await esEscribano(pool, parametros.actorId))) {
    throw new ErrorActa("sin_permiso", "La custodia de planillas recibidas está reservada al Escribano.", 403);
  }
  await registrarAuditoria(pool, {
    actorId: parametros.actorId, operacion: `acta_resultado_descargada_${fila.formato.toLowerCase()}`,
    entidadTipo: "acta_resultado", entidadId: parametros.actaId.toLowerCase(), edicionId: parametros.edicionId,
  });
  const configuracion = formatos.get(fila.formato);
  const sufijo = fila.formato === "PDF" || fila.formato === "CSV" ? "" : `-${fila.formato.toLowerCase()}`;
  return {
    contenido: fila.contenido,
    contentType: fila.content_type,
    filename: `acta-${parametros.edicionId.toLowerCase()}-v${fila.numero}${sufijo}.${configuracion.extension}`,
    sha256: fila.hash_sha256,
  };
}

export async function verificarActa(pool, parametros) {
  const fila = await leerRepresentacion(pool, parametros);
  if (fila.formato === "PLANILLAS_CUSTODIA_PDF" && parametros.actorId && !(await esEscribano(pool, parametros.actorId))) {
    throw new ErrorActa("sin_permiso", "La custodia de planillas recibidas está reservada al Escribano.", 403);
  }
  const hashRecalculado = sha256(fila.contenido);
  return {
    coincide: hashRecalculado === fila.hash_sha256,
    hashAlmacenado: fila.hash_sha256,
    hashRecalculado,
  };
}

export function normalizarFormato(valor) {
  if (typeof valor !== "string" || !formatos.has(valor.toUpperCase())) {
    throw new ErrorActa("formato_invalido", "El formato debe ser PDF o CSV.", 400);
  }
  return valor.toUpperCase();
}
