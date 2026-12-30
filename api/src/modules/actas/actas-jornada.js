// Actas individuales de registro de votación por jornada (extensión de P6D / excepción acotada a D15).
// Emisión, listado, descarga, verificación SHA-256 y armado de lote multipágina por noche.

import { randomUUID } from "node:crypto";
import { ErrorDominio } from "../../shared/errores.js";
import { registrarAuditoria } from "../../shared/auditoria.js";
import { reglasDeVersion } from "../../shared/version-reglas.js";
import {
  construirContenidoActaJornada,
  ensamblarLotePdf,
  generarPdfActaJornada,
  sha256,
} from "./acta-jornada-contenido.js";

const patronUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class ErrorActaJornada extends ErrorDominio {}

function uuidRequerido(valor, codigo, mensaje, status = 400) {
  if (typeof valor !== "string" || !patronUuid.test(valor.trim())) {
    throw new ErrorActaJornada(codigo, mensaje, status);
  }
  return valor.trim().toLowerCase();
}

function serializarActaJornada(fila) {
  return {
    id: fila.id,
    edicionId: fila.edicion_id,
    nocheId: fila.noche_id,
    planillaId: fila.planilla_id,
    numero: fila.numero,
    generadaEn: fila.generada_en.toISOString(),
    generadaPorNombre: fila.generada_por_nombre ?? null,
    hashPlanillaOrigen: fila.hash_planilla_origen,
    sha256: fila.hash_sha256,
    tamanioBytes: fila.tamanio_bytes,
    contentType: fila.content_type,
  };
}

const seleccionActaJornada = `
  SELECT a.id, a.edicion_id, a.noche_id, a.planilla_id, a.numero,
         a.generada_en, a.generada_por, u.nombre AS generada_por_nombre,
         a.hash_planilla_origen, a.hash_sha256, a.tamanio_bytes, a.content_type
    FROM acta_planilla_jornada a
    JOIN usuario u ON u.id = a.generada_por
`;

async function leerActaJornada(client, where, parametros) {
  const { rows } = await client.query(`${seleccionActaJornada} WHERE ${where}`, parametros);
  return rows[0] ? { fila: rows[0], dto: serializarActaJornada(rows[0]) } : null;
}

function resolverParticipanteGrupo(fila) {
  const comparsa = (fila.comparsa_nombre ?? "").trim();
  const sujeto = (fila.sujeto_nombre ?? "").trim();
  if (
    fila.tipo_sujeto === "COMPARSA"
    || !sujeto
    || (comparsa && sujeto.toLowerCase() === comparsa.toLowerCase())
  ) {
    return "Comparsa completa";
  }
  if (fila.tipo_sujeto === "GRUPO" && fila.grupo_integrantes) {
    return `${sujeto} (${fila.grupo_integrantes})`;
  }
  return sujeto;
}

export async function cargarItemsPlanilla(client, { edicionId, nocheId, planilla }) {
  const { rows } = await client.query(
    `SELECT pu.fila_id, pu.valor, pu.no_presentado,
            u_aut.id AS autor_id, u_aut.nombre AS autor_nombre,
            rv.codigo AS rubro_codigo, rv.nombre AS rubro_nombre,
            rv_padre.nombre AS rubro_padre_nombre,
            cat.nombre AS categoria_nombre,
            c.nombre AS comparsa_nombre,
            s.tipo_sujeto, s.representacion,
            COALESCE(pa.nombre_completo, s.nombre) AS sujeto_nombre,
            (SELECT string_agg(p_int.nombre_completo, ', ' ORDER BY p_int.nombre_completo)
               FROM integrante_grupo ig
               JOIN participante p_int ON p_int.id = ig.participante_id
              WHERE ig.sujeto_id = s.id) AS grupo_integrantes
       FROM puntaje_recibido pu
       JOIN fila_planilla f ON f.id = pu.fila_id
       JOIN rubro_version rv ON rv.id = f.rubro_version_id
       LEFT JOIN rubro_version rv_padre ON rv_padre.id = rv.padre_id
       LEFT JOIN categoria_rubro cat ON cat.id = rv.categoria_id
       JOIN sujeto_evaluable s ON s.id = f.sujeto_id
       LEFT JOIN participante pa ON pa.id = s.participante_id
       JOIN comparsa c ON c.id = s.comparsa_id
       LEFT JOIN usuario u_aut ON u_aut.id = pu.autor_id
       LEFT JOIN configuracion_planilla_noche_fila cfg
         ON cfg.noche_id = $2 AND cfg.version_id = $3
        AND cfg.especialidad_id = $4 AND cfg.fila_id = pu.fila_id
       LEFT JOIN orden_presentacion op
         ON op.edicion_id = $5 AND op.noche_id = $2
        AND op.comparsa_id = c.id AND op.estado = 'SCHEDULED'
      WHERE pu.planilla_id = $1
      ORDER BY COALESCE(op.orden_presentacion, 999999), c.nombre, COALESCE(cfg.orden, f.orden), rv.orden, f.id`,
    [planilla.id, nocheId, planilla.version_id, planilla.especialidad_id, edicionId],
  );

  return rows.map((fila) => ({
    rubro: fila.rubro_padre_nombre ?? fila.categoria_nombre ?? fila.rubro_codigo,
    itemEvaluado: fila.rubro_nombre,
    comparsa: fila.comparsa_nombre,
    participanteGrupo: resolverParticipanteGrupo(fila),
    valor: fila.valor,
    noPresentado: fila.no_presentado,
    autorNombre: fila.autor_nombre ?? planilla.jurado_nombre,
  }));
}

async function cargarCadenaJurados(client, asignacionId) {
  const { rows } = await client.query(
    `WITH RECURSIVE cadena(asignacion_id, profundidad) AS (
       SELECT $1::uuid, 0
       UNION ALL
       SELECT r.anterior_id, c.profundidad + 1
         FROM relevo_asignacion_jurado r
         JOIN cadena c ON c.asignacion_id = r.sucesora_id
     )
     SELECT a.jurado_id AS id, u.nombre,
            CASE WHEN c.profundidad = (SELECT MAX(profundidad) FROM cadena) THEN 'TITULAR' ELSE 'SUPLENTE' END AS rol
       FROM cadena c
       JOIN asignacion_jurado a ON a.id = c.asignacion_id
       JOIN usuario u ON u.id = a.jurado_id
      ORDER BY c.profundidad DESC`,
    [asignacionId],
  );
  return rows;
}

async function emitirActaParaPlanilla(client, { edicion, noche, planilla, actorId, actorNombre, operationId }) {
  const items = await cargarItemsPlanilla(client, { edicionId: edicion.id, nocheId: noche.id, planilla });
  const juradosIntervinientes = await cargarCadenaJurados(client, planilla.asignacion_id);

  const { rows: [{ siguiente }] } = await client.query(
    "SELECT COALESCE(MAX(numero), 0)::int + 1 AS siguiente FROM acta_planilla_jornada WHERE edicion_id = $1",
    [edicion.id],
  );

  const generadaEn = new Date().toISOString();
  const contenido = construirContenidoActaJornada({
    numero: siguiente,
    edicion: { id: edicion.id, nombre: edicion.nombre, anio: edicion.anio },
    noche: { id: noche.id, orden: noche.orden, nombre: noche.nombre, fecha: noche.fecha },
    especialidad: {
      id: planilla.especialidad_id,
      codigo: planilla.especialidad_codigo,
      nombre: planilla.especialidad_nombre,
    },
    escribano: { id: actorId, nombre: actorNombre },
    jurado: { id: planilla.jurado_id, nombre: planilla.jurado_nombre },
    relevo: juradosIntervinientes.length > 1,
    juradosIntervinientes,
    planilla: {
      id: planilla.id,
      operationId: planilla.operation_id,
      hashContenido: planilla.hash_contenido,
      recibidaEn: planilla.recibida_en,
    },
    generadaEn,
    items,
  });

  const pdfBuffer = await generarPdfActaJornada(contenido);
  const hashPdf = sha256(pdfBuffer);

  const { rows: [creada] } = await client.query(
    `INSERT INTO acta_planilla_jornada
       (edicion_id, noche_id, planilla_id, numero, generada_por, operation_id,
        hash_planilla_origen, contenido, hash_sha256, tamanio_bytes, content_type)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'application/pdf')
     RETURNING id`,
    [
      edicion.id,
      noche.id,
      planilla.id,
      siguiente,
      actorId,
      operationId,
      planilla.hash_contenido,
      pdfBuffer,
      hashPdf,
      pdfBuffer.length,
    ],
  );

  const { dto } = await leerActaJornada(client, "a.id = $1", [creada.id]);
  return { acta: dto, pdfBuffer };
}

function exigirCustodia(versionMotor, estado) {
  if (reglasDeVersion(versionMotor).custodiaPdfSoloCerrada && estado !== "CLOSED") {
    throw new ErrorActaJornada("noche_no_habilitada", "Los PDF de custodia requieren una jornada cerrada.", 409);
  }
}

async function bloquearNocheYEdicion(client, edicionId, nocheId) {
  // Orden canónico de bloqueos: noche FOR SHARE -> edicion FOR SHARE (evita 40P01).
  const { rows: [noche] } = await client.query(
    "SELECT id, orden, nombre, fecha, tipo, estado FROM noche WHERE id = $1 AND edicion_id = $2 FOR SHARE",
    [nocheId, edicionId],
  );
  const { rows: [edicion] } = await client.query(
    "SELECT id, nombre, anio, version_motor, estado, retirada_en FROM edicion WHERE id = $1 FOR SHARE",
    [edicionId],
  );

  if (!edicion) {
    throw new ErrorActaJornada("edicion_inexistente", "La edición no existe.", 404);
  }
  if (edicion.retirada_en) {
    throw new ErrorActaJornada("edicion_retirada", "La edición retirada es de solo lectura.", 409);
  }
  if (!noche || noche.tipo !== "COMPETENCIA") {
    throw new ErrorActaJornada("noche_inexistente", "La noche competitiva no existe en la edición.", 404);
  }
  exigirCustodia(edicion.version_motor, noche.estado);
  if (noche.estado !== "OPEN" && noche.estado !== "CLOSED") {
    throw new ErrorActaJornada(
      "noche_no_habilitada",
      "La jornada debe estar abierta o cerrada para emitir actas.",
      409,
    );
  }

  return { edicion, noche };
}

export async function generarActaPlanillaJornada(pool, { edicionId, nocheId, planillaId, actorId, datos }) {
  const edicionNorm = uuidRequerido(edicionId, "edicion_inexistente", "La edición no existe.", 404);
  const nocheNorm = uuidRequerido(nocheId, "noche_inexistente", "La noche competitiva no existe en la edición.", 404);
  const planillaNorm = uuidRequerido(planillaId, "planilla_inexistente", "La planilla recibida no existe en esa noche.", 404);
  const operationId = uuidRequerido(
    datos?.operationId,
    "operation_id_requerido",
    "El identificador de operación debe ser un UUID válido.",
    400,
  );
  if (datos?.confirmar !== true) {
    throw new ErrorActaJornada("confirmacion_requerida", "La emisión del acta requiere confirmación explícita.", 400);
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('acta-jornada-op:' || $1::text, 0))",
      [operationId],
    );
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('actas-jornada:' || $1::text, 0))",
      [edicionNorm],
    );

    const { edicion, noche } = await bloquearNocheYEdicion(client, edicionNorm, nocheNorm);
    const existente = await leerActaJornada(client, "a.operation_id = $1", [operationId]);
    if (existente) {
      if (
        existente.fila.edicion_id !== edicionNorm
        || existente.fila.noche_id !== nocheNorm
        || existente.fila.planilla_id !== planillaNorm
        || existente.fila.generada_por !== actorId
      ) {
        throw new ErrorActaJornada("operacion_conflictiva", "La operación ya fue utilizada.", 409);
      }
      await client.query("COMMIT");
      return { repetida: true, acta: existente.dto };
    }

    const { rows: [planilla] } = await client.query(
      `SELECT pr.id, pr.operation_id, pr.asignacion_id, pr.version_id, pr.hash_contenido, pr.recibida_en,
              a.jurado_id, u_jur.nombre AS jurado_nombre,
              e.id AS especialidad_id, e.codigo AS especialidad_codigo, e.nombre AS especialidad_nombre
         FROM planilla_recibida pr
         JOIN asignacion_jurado a ON a.id = pr.asignacion_id
         JOIN usuario u_jur ON u_jur.id = a.jurado_id
         JOIN especialidad e ON e.id = a.especialidad_id
        WHERE pr.id = $1 AND a.edicion_id = $2 AND a.noche_id = $3
          FOR SHARE OF pr`,
      [planillaNorm, edicionNorm, nocheNorm],
    );
    if (!planilla) {
      throw new ErrorActaJornada("planilla_inexistente", "La planilla recibida no existe en esa noche.", 404);
    }

    const { rows: [actor] } = await client.query("SELECT nombre FROM usuario WHERE id = $1", [actorId]);
    const { acta } = await emitirActaParaPlanilla(client, {
      edicion,
      noche,
      planilla,
      actorId,
      actorNombre: actor?.nombre ?? actorId,
      operationId,
    });

    await client.query("COMMIT");
    return { repetida: false, acta };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error?.code === "23505" && error.constraint === "acta_planilla_jornada_operation_id_key") {
      throw new ErrorActaJornada("operacion_conflictiva", "La operación ya fue utilizada.", 409);
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function listarActasJornada(pool, { edicionId, nocheId }) {
  const edicionNorm = uuidRequerido(edicionId, "edicion_inexistente", "La edición no existe.", 404);
  const nocheNorm = uuidRequerido(nocheId, "noche_inexistente", "La noche competitiva no existe en la edición.", 404);

  const { rows: [noche] } = await pool.query(
    `SELECT n.id, n.estado, e.version_motor
       FROM noche n
       JOIN edicion e ON e.id = n.edicion_id
      WHERE n.id = $1 AND n.edicion_id = $2 AND n.tipo = 'COMPETENCIA'
        AND (e.retirada_en IS NULL OR n.estado IN ('CLOSED', 'SUSPENDED'))`,
    [nocheNorm, edicionNorm],
  );
  if (!noche) {
    throw new ErrorActaJornada("noche_inexistente", "La noche competitiva no existe en la edición.", 404);
  }

  exigirCustodia(noche.version_motor, noche.estado);
  const { rows } = await pool.query(
    `${seleccionActaJornada}
      WHERE a.edicion_id = $1 AND a.noche_id = $2
      ORDER BY a.numero DESC`,
    [edicionNorm, nocheNorm],
  );
  return { items: rows.map(serializarActaJornada) };
}

async function leerArchivoActaJornada(pool, { edicionId, nocheId, actaId }) {
  const edicionNorm = uuidRequerido(edicionId, "edicion_inexistente", "La edición no existe.", 404);
  const nocheNorm = uuidRequerido(nocheId, "noche_inexistente", "La noche competitiva no existe en la edición.", 404);
  const actaNorm = uuidRequerido(actaId, "acta_inexistente", "El acta solicitada no existe.", 404);

  const { rows: [fila] } = await pool.query(
    `SELECT a.id, a.numero, a.hash_sha256, a.content_type, e.version_motor, n.estado,
            CASE WHEN e.version_motor = 'GOYA_2026_V1' OR n.estado = 'CLOSED' THEN a.contenido END AS contenido
       FROM acta_planilla_jornada a
       JOIN noche n ON n.id = a.noche_id AND n.edicion_id = a.edicion_id
       JOIN edicion e ON e.id = a.edicion_id
      WHERE a.id = $1 AND a.edicion_id = $2 AND a.noche_id = $3
        AND n.tipo = 'COMPETENCIA' AND (e.retirada_en IS NULL OR n.estado IN ('CLOSED', 'SUSPENDED'))`,
    [actaNorm, edicionNorm, nocheNorm],
  );
  if (!fila) {
    throw new ErrorActaJornada("acta_inexistente", "El acta solicitada no existe.", 404);
  }
  exigirCustodia(fila.version_motor, fila.estado);
  return fila;
}

export async function descargarActaJornada(pool, { edicionId, nocheId, actaId, actorId }) {
  const fila = await leerArchivoActaJornada(pool, { edicionId, nocheId, actaId });
  await registrarAuditoria(pool, {
    actorId, operacion: "acta_jornada_descargada", entidadTipo: "acta_planilla_jornada", entidadId: fila.id, edicionId,
  });
  return {
    contenido: fila.contenido,
    sha256: fila.hash_sha256,
    contentType: fila.content_type,
    filename: `acta-jornada-${String(fila.numero).padStart(4, "0")}.pdf`,
  };
}

export async function verificarActaJornada(pool, { edicionId, nocheId, actaId }) {
  const fila = await leerArchivoActaJornada(pool, { edicionId, nocheId, actaId });
  const hashRecalculado = sha256(fila.contenido);
  return {
    coincide: hashRecalculado === fila.hash_sha256,
    hashAlmacenado: fila.hash_sha256,
    hashRecalculado,
  };
}

export async function generarLoteActasJornada(pool, { edicionId, nocheId, actorId, datos }) {
  const edicionNorm = uuidRequerido(edicionId, "edicion_inexistente", "La edición no existe.", 404);
  const nocheNorm = uuidRequerido(nocheId, "noche_inexistente", "La noche competitiva no existe en la edición.", 404);
  if (datos?.confirmar !== true) {
    throw new ErrorActaJornada("confirmacion_requerida", "La emisión del lote requiere confirmación explícita.", 400);
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('actas-jornada:' || $1::text, 0))",
      [edicionNorm],
    );

    const { edicion, noche } = await bloquearNocheYEdicion(client, edicionNorm, nocheNorm);

    const { rows: planillas } = await client.query(
      `SELECT pr.id, pr.operation_id, pr.asignacion_id, pr.version_id, pr.hash_contenido, pr.recibida_en,
              a.jurado_id, u_jur.nombre AS jurado_nombre,
              e.id AS especialidad_id, e.codigo AS especialidad_codigo, e.nombre AS especialidad_nombre
         FROM planilla_recibida pr
         JOIN asignacion_jurado a ON a.id = pr.asignacion_id
         JOIN usuario u_jur ON u_jur.id = a.jurado_id
         JOIN especialidad e ON e.id = a.especialidad_id
        WHERE a.edicion_id = $1 AND a.noche_id = $2
        ORDER BY e.orden, u_jur.nombre, pr.id
          FOR SHARE OF pr`,
      [edicionNorm, nocheNorm],
    );
    if (planillas.length === 0) {
      throw new ErrorActaJornada(
        "sin_planillas_recibidas",
        "Todavía no hay planillas recibidas para imprimir en esta jornada.",
        409,
      );
    }

    const { rows: [actor] } = await client.query("SELECT nombre FROM usuario WHERE id = $1", [actorId]);
    const actorNombre = actor?.nombre ?? actorId;

    const { rows: existentesFilas } = await client.query(
      `SELECT DISTINCT ON (planilla_id) id, planilla_id, numero, contenido
         FROM acta_planilla_jornada
        WHERE edicion_id = $1 AND noche_id = $2
        ORDER BY planilla_id, numero DESC`,
      [edicionNorm, nocheNorm],
    );
    const existentesPorPlanilla = new Map(existentesFilas.map((fila) => [fila.planilla_id, fila]));

    const buffers = [];
    const numeros = [];
    const actaIds = [];
    for (const planilla of planillas) {
      const existente = existentesPorPlanilla.get(planilla.id);
      if (existente) {
        buffers.push(existente.contenido);
        actaIds.push(existente.id);
        numeros.push(existente.numero);
      } else {
        const { acta, pdfBuffer } = await emitirActaParaPlanilla(client, {
          edicion,
          noche,
          planilla,
          actorId,
          actorNombre,
          operationId: randomUUID(),
        });
        buffers.push(pdfBuffer);
        actaIds.push(acta.id);
        numeros.push(acta.numero);
      }
    }

    const contenido = await ensamblarLotePdf(buffers);
    await client.query(
      `INSERT INTO auditoria (actor_id, operacion, entidad_tipo, entidad_id, edicion_id)
       SELECT $1, 'acta_jornada_descargada_lote', 'acta_planilla_jornada', id::text, $2
         FROM unnest($3::uuid[]) AS documentos(id)`,
      [actorId, edicionNorm, actaIds],
    );
    await client.query("COMMIT");
    return {
      contenido,
      cantidad: buffers.length,
      numeros,
      filename: `actas-jornada-noche-${noche.orden}.pdf`,
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
