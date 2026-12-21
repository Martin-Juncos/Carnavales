// Planillas de control por pasada e informes nocturnos del Comisario.
// Cada emisión congela los datos en un JSON canónico y un PDF con SHA-256.
// Las rectificaciones agregan una versión nueva y conservan las anteriores.
// Los documentos son muestras para validación; no cierran votación ni sancionan.

import { ErrorDominio } from "../../shared/errores.js";
import { registrarAuditoria } from "../../shared/auditoria.js";
import {
  construirContenidoInforme,
  construirContenidoPlanilla,
  generarPdfDocumento,
  hashCanonico,
  sha256,
} from "./documento-contenido.js";
import { uuid } from "./operacion.js";

export class ErrorDocumentoComisario extends ErrorDominio {}

const FIRMANTES = ["COMISARIO", "REPRESENTANTE_LEGAL"];

const contexto = `
  FROM designacion_comisario d
  JOIN noche n ON n.id = d.noche_id AND n.edicion_id = d.edicion_id
  JOIN edicion e ON e.id = d.edicion_id
  JOIN usuario u ON u.id = d.usuario_id
  WHERE d.usuario_id = $1 AND n.id = $2 AND d.revocada_en IS NULL AND e.retirada_en IS NULL`;

function uuidRequerido(valor, codigo, mensaje, status = 400) {
  if (typeof valor !== "string" || !uuid.test(valor.trim())) {
    throw new ErrorDocumentoComisario(codigo, mensaje, status);
  }
  return valor.trim().toLowerCase();
}

function motivoValido(valor) {
  if (valor === undefined || valor === null || valor === "") return null;
  if (typeof valor !== "string") return undefined;
  const limpio = valor.trim();
  if (!limpio || limpio.length > 2000 || limpio.includes("\0")) return undefined;
  return limpio;
}

function errorBD(error) {
  if (error?.code === "23505") {
    if (error.constraint === "firma_documento_comisario_documento_id_firmante_key"
        || error.constraint === "firma_documento_comisario_operacion_id_key") {
      return new ErrorDocumentoComisario("firma_ya_registrada",
        "Ese firmante ya tiene una referencia registrada para el documento.", 409);
    }
    if (error.constraint === "documento_comisario_operacion_id_key") {
      return new ErrorDocumentoComisario("operacion_conflictiva",
        "La operación ya fue utilizada con otros datos.", 409);
    }
    return new ErrorDocumentoComisario("version_conflictiva",
      "La operación compite con otra emisión ya registrada.", 409);
  }
  if (error?.code === "23514" || error?.code === "23503") {
    const mensaje = String(error.message ?? "");
    if (mensaje.includes("FIRMA_REQUIERE_COMISARIO") || mensaje.includes("DOCUMENTO_REQUIERE_COMISARIO")) {
      return new ErrorDocumentoComisario("noche_no_disponible",
        "La designación del Comisario ya no está activa.", 404);
    }
    if (mensaje.includes("DOCUMENTO_VERSION_INVALIDA")) {
      return new ErrorDocumentoComisario("version_conflictiva",
        "La versión del documento no coincide con la última emitida.", 409);
    }
    if (mensaje.includes("DOCUMENTO_EDICION_NO_OPERATIVA") || mensaje.includes("FIRMA_EDICION_NO_OPERATIVA")) {
      return new ErrorDocumentoComisario("edicion_cerrada",
        "La edición ya no admite emisiones ni firmas de documentos.", 409);
    }
    if (mensaje.includes("FIRMA_DOCUMENTO_INVALIDO")) {
      return new ErrorDocumentoComisario("documento_no_disponible",
        "El documento indicado no existe en la jornada.", 404);
    }
    return new ErrorDocumentoComisario("documento_conflictivo",
      "El documento no pudo registrarse por una regla de integridad.", 409);
  }
  return error;
}

async function bloquearContexto(client, actorId, nocheId) {
  const { rows: [fila] } = await client.query(
    `SELECT e.id AS edicion_id, e.nombre AS edicion_nombre, e.anio, e.estado AS edicion_estado,
            n.id AS noche_id, n.nombre AS noche_nombre, n.orden AS noche_orden, n.fecha::text AS noche_fecha,
            d.ayudantes, u.id AS comisario_id, u.nombre AS comisario_nombre
       ${contexto}
       FOR SHARE OF n, e, d`,
    [actorId, nocheId],
  );
  if (!fila) {
    throw new ErrorDocumentoComisario("noche_no_disponible",
      "La jornada no está disponible para esta cuenta.", 404);
  }
  return fila;
}

function edicionDe(fila) {
  return { id: fila.edicion_id, nombre: fila.edicion_nombre, anio: fila.anio };
}

function nocheDe(fila) {
  return {
    id: fila.noche_id,
    nombre: fila.noche_nombre,
    orden: fila.noche_orden,
    fecha: fila.noche_fecha,
  };
}

function comisarioDe(fila) {
  return {
    id: fila.comisario_id,
    nombre: fila.comisario_nombre,
    ayudantes: fila.ayudantes ?? [],
  };
}

async function leerPasadas(client, { edicionId, nocheId, pasadaId = null }) {
  const { rows } = await client.query(
    `SELECT p.id, p.orden_presentacion AS orden, c.nombre AS comparsa, c.categoria,
            p.programado_en AS "programadoEn"
       FROM orden_presentacion p
       JOIN comparsa c ON c.id = p.comparsa_id AND c.edicion_id = p.edicion_id
      WHERE p.noche_id = $1 AND p.edicion_id = $2 AND p.estado = 'SCHEDULED' AND c.activa
        AND ($3::uuid IS NULL OR p.id = $3)
      ORDER BY p.orden_presentacion FOR SHARE OF p, c`,
    [nocheId, edicionId, pasadaId],
  );
  if (pasadaId && rows.length === 0) {
    throw new ErrorDocumentoComisario("pasada_no_disponible",
      "La pasada no está disponible en esta jornada.", 404);
  }
  return rows;
}

async function leerMarcas(client, { nocheId, pasadaId = null }) {
  const { rows } = await client.query(
    `SELECT m.pasada_id AS "pasadaId", m.tipo, m.version, m.fuente, m.programado_en AS "programadoEn", m.observada_en AS "observadaEn",
            m.recibida_en AS "recibidaEn"
       FROM marca_desfile m
       JOIN orden_presentacion p ON p.id = m.pasada_id AND p.edicion_id = m.edicion_id
      WHERE p.noche_id = $1 AND ($2::uuid IS NULL OR m.pasada_id = $2)
      ORDER BY m.pasada_id, m.version`,
    [nocheId, pasadaId],
  );
  return rows;
}

async function leerControles(client, { nocheId, pasadaId = null }) {
  const { rows } = await client.query(
    `SELECT pasada_id AS "pasadaId", operacion_id AS "operationId", tipo, datos, version,
            observada_en AS "observadaEn", recibida_en AS "recibidaEn"
       FROM control_desfile
      WHERE noche_id = $1 AND ($2::uuid IS NULL OR pasada_id IS NOT DISTINCT FROM $2::uuid)
      ORDER BY pasada_id NULLS FIRST, version`,
    [nocheId, pasadaId],
  );
  return rows;
}

function agruparMarcas(marcas) {
  const porPasada = new Map();
  for (const marca of marcas) {
    if (!porPasada.has(marca.pasadaId)) porPasada.set(marca.pasadaId, []);
    porPasada.get(marca.pasadaId).push(marca);
  }
  return porPasada;
}

async function construirContenido(client, { fila, pasadaId, version, motivoRectificacion, reemplaza }) {
  const edicion = edicionDe(fila);
  const noche = nocheDe(fila);
  const comisario = comisarioDe(fila);
  const generadoEn = new Date().toISOString();
  if (!pasadaId) {
    const pasadas = await leerPasadas(client, { edicionId: edicion.id, nocheId: noche.id });
    const marcas = await leerMarcas(client, { nocheId: noche.id });
    const controles = await leerControles(client, { nocheId: noche.id });
    return construirContenidoInforme({
      edicion, noche, comisario, version, motivoRectificacion, reemplaza, generadoEn,
      pasadas, marcasPorPasada: agruparMarcas(marcas), controles,
    });
  }
  const [pasada] = await leerPasadas(client, { edicionId: edicion.id, nocheId: noche.id, pasadaId });
  const marcas = await leerMarcas(client, { nocheId: noche.id, pasadaId });
  const controles = await leerControles(client, { nocheId: noche.id, pasadaId });
  return construirContenidoPlanilla({
    edicion, noche, comisario, pasada, version, motivoRectificacion, reemplaza, generadoEn, marcas, controles,
  });
}

function serializarDocumento(fila) {
  const firmas = (fila.firmas ?? []).map((firma) => ({
    firmante: firma.firmante,
    referencia: firma.referencia,
    registradaEn: firma.registradaEn ?? firma.registrada_en ?? null,
    registradaPorNombre: firma.registradaPorNombre ?? firma.registrada_por_nombre ?? null,
  }));
  const registrados = new Set(firmas.map((firma) => firma.firmante));
  return {
    id: fila.id,
    edicionId: fila.edicion_id,
    nocheId: fila.noche_id,
    pasadaId: fila.pasada_id,
    tipo: fila.tipo,
    version: fila.version,
    comparsa: fila.contenido?.pasada?.comparsa ?? fila.comparsa ?? null,
    orden: fila.contenido?.pasada?.orden ?? fila.orden ?? null,
    generadoEn: fila.generado_en instanceof Date ? fila.generado_en.toISOString() : fila.generado_en,
    generadoPorNombre: fila.contenido?.comisario?.nombre ?? fila.generado_por_nombre ?? null,
    reemplazaId: fila.reemplaza_id ?? null,
    motivoRectificacion: fila.motivo_rectificacion ?? null,
    hashContenido: fila.hash_contenido,
    sha256: fila.hash_sha256,
    tamanioBytes: fila.tamanio_bytes,
    contentType: fila.content_type,
    muestra: true,
    firmas,
    firmasPendientes: FIRMANTES.filter((firmante) => !registrados.has(firmante)),
    ...(fila.contenido !== undefined ? { contenido: fila.contenido } : {}),
  };
}

const seleccionListado = `
  SELECT d.id, d.edicion_id, d.noche_id, d.pasada_id, d.tipo, d.version, d.generado_en,
         u.nombre AS generado_por_nombre, d.reemplaza_id, d.motivo_rectificacion,
         d.hash_contenido, d.hash_sha256, d.tamanio_bytes, d.content_type, d.contenido,
         c.nombre AS comparsa, p.orden_presentacion AS orden,
         COALESCE(
           json_agg(json_build_object(
             'firmante', f.firmante,
             'referencia', f.referencia,
             'registradaEn', f.registrada_en,
             'registradaPorNombre', uf.nombre
           ) ORDER BY f.firmante) FILTER (WHERE f.id IS NOT NULL),
           '[]'
         ) AS firmas
    FROM documento_comisario d
    JOIN usuario u ON u.id = d.generado_por
    LEFT JOIN orden_presentacion p ON p.id = d.pasada_id
    LEFT JOIN comparsa c ON c.id = p.comparsa_id
    LEFT JOIN firma_documento_comisario f ON f.documento_id = d.id
    LEFT JOIN usuario uf ON uf.id = f.registrada_por
`;

async function leerDocumento(client, { edicionId, nocheId, documentoId }) {
  const { rows: [fila] } = await client.query(
    `${seleccionListado}
     WHERE d.id = $1 AND d.edicion_id = $2 AND d.noche_id = $3
     GROUP BY d.id, u.nombre, c.nombre, p.orden_presentacion`,
    [documentoId, edicionId, nocheId],
  );
  return fila ? serializarDocumento(fila) : null;
}

async function documentosDe(client, { edicionId, nocheId, pasadaId = null }) {
  const { rows } = await client.query(
    `${seleccionListado}
     WHERE d.edicion_id = $1 AND d.noche_id = $2
       AND d.pasada_id IS NOT DISTINCT FROM $3::uuid
     GROUP BY d.id, u.nombre, c.nombre, p.orden_presentacion
     ORDER BY p.orden_presentacion NULLS LAST, d.tipo, d.version DESC`,
    [edicionId, nocheId, pasadaId],
  );
  return rows.map(fila => {
    const { contenido: _contenido, ...resumen } = serializarDocumento(fila);
    return resumen;
  });
}

export async function consultarDocumentos(pool, actorId, { nocheId, pasadaId = null }) {
  const noche = uuidRequerido(nocheId, "noche_no_disponible", "La jornada no está disponible.", 404);
  const pasada = pasadaId === null || pasadaId === undefined ? null
    : uuidRequerido(pasadaId, "pasada_no_disponible", "La pasada no está disponible.", 404);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const fila = await bloquearContexto(client, actorId, noche);
    const edicion = edicionDe(fila);
    const { pendientes } = await construirContenido(client, { fila, pasadaId: pasada, version: 1 });
    const items = await documentosDe(client, { edicionId: edicion.id, nocheId: noche, pasadaId: pasada });
    await client.query("COMMIT");
    return { status: 200, cuerpo: { muestra: true, items, pendientes } };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function ultimaVersion(client, { tipo, nocheId, pasadaId = null }) {
  const { rows: [fila] } = await client.query(
    `SELECT id, version, generado_en
       FROM documento_comisario
      WHERE tipo = $1 AND noche_id = $2
        AND pasada_id IS NOT DISTINCT FROM $3::uuid
      ORDER BY version DESC
      LIMIT 1
      FOR UPDATE`,
    [tipo, nocheId, pasadaId],
  );
  return fila ?? null;
}

export async function emitirDocumento(pool, actorId, { nocheId, pasadaId = null }, datos) {
  const noche = uuidRequerido(nocheId, "noche_no_disponible", "La jornada no está disponible.", 404);
  const pasada = pasadaId === null || pasadaId === undefined ? null
    : uuidRequerido(pasadaId, "pasada_no_disponible", "La pasada no está disponible.", 404);
  if (!datos || typeof datos !== "object" || Array.isArray(datos)) {
    throw new ErrorDocumentoComisario("documento_invalido", "Los datos del documento no son válidos.", 400);
  }
  const operationId = uuidRequerido(datos.operationId, "operation_id_requerido",
    "El identificador de operación debe ser un UUID válido.", 400);
  if (datos.confirmar !== true) {
    throw new ErrorDocumentoComisario("confirmacion_requerida",
      "La emisión requiere confirmación explícita después de revisar los pendientes.", 400);
  }
  const motivo = motivoValido(datos.motivoRectificacion);
  const reemplazaId = datos.reemplazaId == null ? null
    : uuidRequerido(datos.reemplazaId, "documento_invalido", "La versión anterior debe identificarse con un UUID.");
  if (motivo === undefined) {
    throw new ErrorDocumentoComisario("documento_invalido",
      "El motivo de rectificación admite hasta 2000 caracteres.", 400);
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('documento-comisario:' || $1::text, 0))",
      [`${noche}:${pasada ?? "noche"}`],
    );
    const fila = await bloquearContexto(client, actorId, noche);
    const edicion = edicionDe(fila);
    const tipo = pasada ? "PLANILLA_PASADA" : "INFORME_NOCHE";

    const { rows: [previa] } = await client.query(
      `SELECT id, noche_id, pasada_id, tipo, version, generado_por, motivo_rectificacion, reemplaza_id
         FROM documento_comisario
        WHERE operacion_id = $1`,
      [operationId],
    );
    if (previa) {
      const equivalente = previa.noche_id === noche
        && previa.pasada_id === pasada
        && previa.tipo === tipo
        && previa.reemplaza_id === reemplazaId
        && previa.generado_por === actorId
        && (previa.motivo_rectificacion ?? null) === motivo;
      if (!equivalente) {
        throw new ErrorDocumentoComisario("operacion_conflictiva",
          "La operación ya fue utilizada con otros datos.", 409);
      }
      const documento = await leerDocumento(client, { edicionId: edicion.id, nocheId: noche, documentoId: previa.id });
      await client.query("COMMIT");
      return { status: 200, cuerpo: documento };
    }

    if (fila.edicion_estado === "CLOSED") {
      throw new ErrorDocumentoComisario("edicion_cerrada",
        "La votación completa de la edición ya está cerrada.", 409);
    }

    const ultimo = await ultimaVersion(client, { tipo, nocheId: noche, pasadaId: pasada });
    if (ultimo && !motivo) {
      throw new ErrorDocumentoComisario("motivo_rectificacion_requerido",
        "La nueva versión reemplaza una anterior y requiere motivo de rectificación.", 400);
    }
    if (!ultimo && motivo) {
      throw new ErrorDocumentoComisario("motivo_sin_rectificacion",
        "La primera versión no admite motivo de rectificación.", 400);
    }
    if ((ultimo?.id ?? null) !== reemplazaId) {
      throw new ErrorDocumentoComisario("version_conflictiva",
        "Revisá la última versión antes de rectificar.", 409);
    }
    const version = ultimo ? ultimo.version + 1 : 1;

    const contenido = await construirContenido(client, {
      fila, pasadaId: pasada, version, motivoRectificacion: motivo,
      reemplaza: ultimo ? { id: ultimo.id, version: ultimo.version, generadoEn: ultimo.generado_en } : null,
    });
    const hashContenido = hashCanonico(contenido);
    const pdf = await generarPdfDocumento(contenido, { codigoVerificacion: hashContenido });
    const hashPdf = sha256(pdf);

    const { rows: [creado] } = await client.query(
      `INSERT INTO documento_comisario
         (edicion_id, noche_id, pasada_id, tipo, version, operacion_id, generado_por,
          reemplaza_id, motivo_rectificacion, contenido, hash_contenido,
          contenido_pdf, hash_sha256, tamanio_bytes, content_type)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'application/pdf')
       RETURNING id`,
      [
        edicion.id, noche, pasada, tipo, version, operationId, actorId,
        ultimo?.id ?? null, motivo, contenido, hashContenido,
        pdf, hashPdf, pdf.length,
      ],
    );
    const documento = await leerDocumento(client, { edicionId: edicion.id, nocheId: noche, documentoId: creado.id });
    await client.query("COMMIT");
    return { status: 201, cuerpo: documento };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw errorBD(error);
  } finally {
    client.release();
  }
}

async function documentoPropio(pool, actorId, { nocheId, documentoId }, { contenido = false } = {}) {
  const noche = uuidRequerido(nocheId, "noche_no_disponible", "La jornada no está disponible.", 404);
  const id = uuidRequerido(documentoId, "documento_no_disponible", "El documento no está disponible.", 404);
  const { rows: [fila] } = await pool.query(
    `SELECT d.id, d.edicion_id, d.noche_id, d.pasada_id, d.tipo, d.version,
            d.generado_en, u.nombre AS generado_por_nombre, d.reemplaza_id,
            d.motivo_rectificacion, d.hash_contenido, d.hash_sha256, d.tamanio_bytes,
            d.content_type, d.contenido_pdf, d.contenido,
            n.orden AS noche_orden, p.orden_presentacion AS orden, c.nombre AS comparsa
       FROM documento_comisario d
       JOIN usuario u ON u.id = d.generado_por
       JOIN designacion_comisario dc
         ON dc.noche_id = d.noche_id AND dc.edicion_id = d.edicion_id
       JOIN edicion e ON e.id = d.edicion_id
       JOIN noche n ON n.id = d.noche_id AND n.edicion_id = d.edicion_id
       LEFT JOIN orden_presentacion p ON p.id = d.pasada_id
       LEFT JOIN comparsa c ON c.id = p.comparsa_id
      WHERE d.id = $1 AND d.noche_id = $2 AND dc.usuario_id = $3
        AND dc.revocada_en IS NULL AND e.retirada_en IS NULL`,
    [id, noche, actorId],
  );
  if (!fila) {
    throw new ErrorDocumentoComisario("documento_no_disponible",
      "El documento no está disponible para esta cuenta.", 404);
  }
  const { rows: firmas } = await pool.query(
    `SELECT f.firmante, f.referencia, f.registrada_en AS "registradaEn",
            u.nombre AS "registradaPorNombre"
       FROM firma_documento_comisario f
       JOIN usuario u ON u.id = f.registrada_por
      WHERE f.documento_id = $1
      ORDER BY f.firmante`,
    [id],
  );
  const documento = serializarDocumento({ ...fila, firmas });
  return { documento, fila: contenido ? fila : { ...fila, contenido: undefined } };
}

export async function consultarDocumento(pool, actorId, { nocheId, documentoId }) {
  const { documento } = await documentoPropio(pool, actorId, { nocheId, documentoId }, { contenido: true });
  return { status: 200, cuerpo: documento };
}

export async function descargarDocumento(pool, actorId, { nocheId, documentoId }) {
  const { fila } = await documentoPropio(pool, actorId, { nocheId, documentoId });
  await registrarAuditoria(pool, {
    actorId,
    operacion: "documento_comisario_descargado",
    entidadTipo: "documento_comisario",
    entidadId: fila.id,
    edicionId: fila.edicion_id,
  });
  const prefijo = fila.tipo === "PLANILLA_PASADA"
    ? `planilla-control-pasada-${fila.orden ?? "sin-orden"}`
    : `informe-nocturno-noche-${fila.noche_orden ?? "sin-orden"}`;
  return {
    contenido: fila.contenido_pdf,
    sha256: fila.hash_sha256,
    contentType: fila.content_type,
    version: fila.version,
    filename: `${prefijo}-v${String(fila.version).padStart(3, "0")}.pdf`,
  };
}

export async function verificarDocumento(pool, actorId, { nocheId, documentoId }) {
  const { fila } = await documentoPropio(pool, actorId, { nocheId, documentoId });
  const hashRecalculado = sha256(fila.contenido_pdf);
  return {
    status: 200,
    cuerpo: {
      coincide: hashRecalculado === fila.hash_sha256,
      hashAlmacenado: fila.hash_sha256,
      hashRecalculado,
      version: fila.version,
      tipo: fila.tipo,
      muestra: true,
    },
  };
}

export async function registrarFirma(pool, actorId, { nocheId, documentoId }, datos) {
  const noche = uuidRequerido(nocheId, "noche_no_disponible", "La jornada no está disponible.", 404);
  const id = uuidRequerido(documentoId, "documento_no_disponible", "El documento no está disponible.", 404);
  if (!datos || typeof datos !== "object" || Array.isArray(datos)
      || !FIRMANTES.includes(datos.firmante)
      || typeof datos.referencia !== "string" || !datos.referencia.trim()
      || datos.referencia.trim().length > 500 || datos.referencia.includes("\0")) {
    throw new ErrorDocumentoComisario("firma_invalida",
      "Indicá el firmante y la referencia del ejemplar firmado.", 400);
  }
  if (datos.confirmar !== true) {
    throw new ErrorDocumentoComisario("confirmacion_requerida",
      "El registro de la firma requiere confirmación explícita.", 400);
  }
  const operationId = uuidRequerido(datos.operationId, "operation_id_requerido",
    "El identificador de operación debe ser un UUID válido.", 400);
  const referencia = datos.referencia.trim();

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('firma-documento-comisario:' || $1::text, 0))",
      [`${id}:${datos.firmante}`],
    );
    const fila = await bloquearContexto(client, actorId, noche);
    const { rows: [documento] } = await client.query(
      `SELECT id, edicion_id, noche_id FROM documento_comisario
        WHERE id = $1 AND noche_id = $2 AND edicion_id = $3
        FOR SHARE`,
      [id, noche, fila.edicion_id],
    );
    if (!documento) {
      throw new ErrorDocumentoComisario("documento_no_disponible",
        "El documento no está disponible para esta cuenta.", 404);
    }
    const { rows: [previa] } = await client.query(
      `SELECT id, documento_id, firmante, referencia, registrada_por
         FROM firma_documento_comisario WHERE operacion_id = $1`,
      [operationId],
    );
    if (previa) {
      if (previa.documento_id !== id || previa.firmante !== datos.firmante
          || previa.referencia !== referencia || previa.registrada_por !== actorId) {
        throw new ErrorDocumentoComisario("operacion_conflictiva",
          "La operación ya fue utilizada con otros datos.", 409);
      }
    } else {
      if (fila.edicion_estado === "CLOSED") {
        throw new ErrorDocumentoComisario("edicion_cerrada",
          "La votación completa de la edición ya está cerrada.", 409);
      }
      await client.query(
        `INSERT INTO firma_documento_comisario
           (documento_id, edicion_id, firmante, referencia, operacion_id, registrada_por)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [id, fila.edicion_id, datos.firmante, referencia, operationId, actorId],
      );
    }
    const { rows: [firma] } = await client.query(
      `SELECT f.firmante, f.referencia, f.registrada_en AS "registradaEn",
              u.nombre AS "registradaPorNombre"
         FROM firma_documento_comisario f
         JOIN usuario u ON u.id = f.registrada_por
        WHERE f.documento_id = $1 AND f.firmante = $2`,
      [id, datos.firmante],
    );
    await client.query("COMMIT");
    return { status: previa ? 200 : 201, cuerpo: { documentoId: id, ...firma } };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw errorBD(error);
  } finally {
    client.release();
  }
}
