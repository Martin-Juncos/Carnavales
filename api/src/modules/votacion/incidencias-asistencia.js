// Detección, consulta y resolución de inconsistencias de asistencia entre jurados (P25).
// Invariantes:
// - Nunca altera puntajes ni rechaza recepciones por orden de llegada.
// - Nunca almacena notas numéricas 1..5 en la incidencia (solo flags noPresentado por especialidad).
// - Preserva secreto absoluto pre-apertura: solo consultable tras CLOSED + escrutinio_abierto en V2.3.
// - Nunca resuelve por mayoría; la resolución exige ESCRIBANO + motivo + referencia al acta.

import { ErrorDominio } from "../../shared/errores.js";
import { registrarAuditoria } from "../../shared/auditoria.js";
import { exigirEdicionCerrada } from "../resultados/resultados.js";

const patronUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class ErrorIncidenciaAsistencia extends ErrorDominio {}

function textoRequerido(valor, max, mensaje) {
  const limpio = typeof valor === "string" ? valor.trim() : "";
  if (!limpio || limpio.length > max || limpio.includes("\0")) {
    throw new ErrorIncidenciaAsistencia("campos_invalidos", mensaje, 400);
  }
  return limpio;
}

function uuidValido(valor, mensaje) {
  if (typeof valor !== "string" || !patronUuid.test(valor.trim())) {
    throw new ErrorIncidenciaAsistencia("campos_invalidos", mensaje, 400);
  }
  return valor.trim().toLowerCase();
}

function serializarIncidencia(fila) {
  return {
    id: fila.id,
    edicionId: fila.edicion_id,
    noche: {
      id: fila.noche_id,
      nombre: fila.noche_nombre ?? null,
      orden: fila.noche_orden ?? null,
    },
    versionId: fila.version_id,
    comparsa: {
      id: fila.comparsa_id,
      nombre: fila.comparsa_nombre ?? null,
    },
    sujeto: {
      id: fila.sujeto_id,
      nombre: fila.sujeto_nombre ?? null,
    },
    rubro: {
      id: fila.rubro_version_id,
      codigo: fila.rubro_codigo ?? null,
      nombre: fila.rubro_nombre ?? null,
    },
    pasadaId: fila.pasada_id ?? null,
    detalleEspecialidades: Array.isArray(fila.detalle_especialidades) ? fila.detalle_especialidades : [],
    estado: fila.estado,
    resolucionCocId: fila.resolucion_coc_id ?? null,
    motivoResolucion: fila.motivo_resolucion ?? null,
    referenciaActa: fila.referencia_acta ?? null,
    efectoAutorizado: fila.efecto_autorizado ?? null,
    detectadaEn: fila.detectada_en.toISOString(),
    actualizadaEn: fila.actualizada_en.toISOString(),
    resueltaEn: fila.resuelta_en ? fila.resuelta_en.toISOString() : null,
  };
}

/**
 * Compara los puntajes efectivamente recibidos en la noche para el mismo
 * (noche, versión, comparsa, sujeto, rubro). Ignora grises y planillas aún no recibidas.
 * Inserta o actualiza de forma idempotente únicamente cuando coexisten
 * no_presentado = true y no_presentado = false.
 */
export async function detectarYRegistrarIncidenciasAsistencia(
  client,
  { edicionId, nocheId, versionId, actorId = null },
) {
  // Sentencia separada: en READ COMMITTED la consulta posterior ve también
  // la recepción que acaba de liberar el bloqueo al confirmar su transacción.
  await client.query(
    "SELECT pg_advisory_xact_lock(hashtextextended('asistencia-noche:' || $1::text, 0))",
    [nocheId],
  );
  const { rows: contradicciones } = await client.query(
    `WITH recibidos AS (
       SELECT pr.version_id,
              a.noche_id,
              a.edicion_id,
              s.comparsa_id,
              f.sujeto_id,
              f.rubro_version_id,
              e.id AS especialidad_id,
              e.codigo AS especialidad_codigo,
              e.nombre AS especialidad_nombre,
              e.orden AS especialidad_orden,
              pu.no_presentado,
              (
                SELECT pdc.pasada_id
                  FROM instantanea_pasada_desfile_criterio pdc
                 WHERE pdc.noche_id = a.noche_id
                   AND pdc.version_id = pr.version_id
                   AND pdc.comparsa_id = s.comparsa_id
                   AND pdc.sujeto_id = f.sujeto_id
                   AND pdc.rubro_version_id = f.rubro_version_id
                   AND pdc.es_obligacion
                 LIMIT 1
              ) AS pasada_id
         FROM planilla_recibida pr
         JOIN asignacion_jurado a ON a.id = pr.asignacion_id
         JOIN especialidad e ON e.id = a.especialidad_id
         JOIN puntaje_recibido pu ON pu.planilla_id = pr.id
         JOIN fila_planilla f ON f.id = pu.fila_id
         JOIN sujeto_evaluable s ON s.id = f.sujeto_id
        WHERE a.edicion_id = $1
          AND a.noche_id = $2
          AND pr.version_id = $3
     )
     SELECT comparsa_id,
            sujeto_id,
            rubro_version_id,
            MAX(pasada_id::text)::uuid AS pasada_id,
            jsonb_agg(
              jsonb_build_object(
                'especialidadId', especialidad_id,
                'especialidadCodigo', especialidad_codigo,
                'especialidadNombre', especialidad_nombre,
                'noPresentado', no_presentado
              )
              ORDER BY especialidad_orden, especialidad_id
            ) AS detalle_especialidades
       FROM recibidos
      GROUP BY comparsa_id, sujeto_id, rubro_version_id
     HAVING bool_or(no_presentado) AND bool_or(NOT no_presentado)
      ORDER BY comparsa_id, sujeto_id, rubro_version_id`,
    [edicionId, nocheId, versionId],
  );

  let registradas = 0;
  for (const item of contradicciones) {
    const { rows: [guardada] } = await client.query(
      `INSERT INTO incidencia_asistencia
         (edicion_id, noche_id, version_id, comparsa_id, sujeto_id, rubro_version_id, pasada_id, detalle_especialidades)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
       ON CONFLICT (noche_id, version_id, comparsa_id, sujeto_id, rubro_version_id)
       DO UPDATE SET
         detalle_especialidades = CASE
           WHEN incidencia_asistencia.estado = 'PENDIENTE' THEN EXCLUDED.detalle_especialidades
           ELSE incidencia_asistencia.detalle_especialidades
         END
       RETURNING id, (xmax = 0) AS insertada`,
      [
        edicionId,
        nocheId,
        versionId,
        item.comparsa_id,
        item.sujeto_id,
        item.rubro_version_id,
        item.pasada_id ?? null,
        JSON.stringify(item.detalle_especialidades),
      ],
    );
    if (guardada?.insertada) {
      registradas += 1;
      await registrarAuditoria(client, {
        actorId,
        edicionId,
        operacion: "incidencia_asistencia_detectada",
        entidadTipo: "incidencia_asistencia",
        entidadId: guardada.id,
      });
    }
  }
  return registradas;
}

export async function listarIncidenciasAsistencia(pool, { edicionId }) {
  const edicionNorm = edicionId.toLowerCase();
  await exigirEdicionCerrada(pool, edicionNorm, { paraLectura: true });

  const { rows } = await pool.query(
    `SELECT ia.*,
            n.nombre AS noche_nombre, n.orden AS noche_orden,
            c.nombre AS comparsa_nombre,
            COALESCE(p.nombre_completo, s.nombre) AS sujeto_nombre,
            rv.codigo AS rubro_codigo, rv.nombre AS rubro_nombre
       FROM incidencia_asistencia ia
       JOIN noche n ON n.id = ia.noche_id
       JOIN comparsa c ON c.id = ia.comparsa_id
       JOIN sujeto_evaluable s ON s.id = ia.sujeto_id
       LEFT JOIN participante p ON p.id = s.participante_id
       JOIN rubro_version rv ON rv.id = ia.rubro_version_id
      WHERE ia.edicion_id = $1
      ORDER BY n.orden, c.nombre, rv.orden, ia.id`,
    [edicionNorm],
  );
  return { items: rows.map(serializarIncidencia) };
}

export async function resolverIncidenciaAsistencia(pool, { edicionId, incidenciaId, actorId, datos }) {
  const edicionNorm = edicionId.toLowerCase();
  const incNorm = uuidValido(incidenciaId, "El identificador de incidencia no es válido.");
  const operationId = uuidValido(datos?.operationId, "El identificador de operación debe ser un UUID válido.");
  const motivo = textoRequerido(datos?.motivoResolucion, 2000, "El motivo de resolución es obligatorio.");
  const referenciaActa = textoRequerido(datos?.referenciaActa, 500, "La referencia al acta escrita es obligatoria.");
  const efectoAutorizado = datos?.efectoAutorizado !== undefined && datos?.efectoAutorizado !== null
    ? textoRequerido(datos.efectoAutorizado, 500, "El efecto autorizado no es válido.")
    : "CONSERVAR_VOTOS_ORIGINALES";

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('resolucion-coc:' || $1::text, 0))",
      [operationId],
    );
    await exigirEdicionCerrada(client, edicionNorm);

    const { rows: [inc] } = await client.query(
      "SELECT * FROM incidencia_asistencia WHERE id = $1 AND edicion_id = $2 FOR UPDATE",
      [incNorm, edicionNorm],
    );
    if (!inc) {
      throw new ErrorIncidenciaAsistencia("incidencia_inexistente", "La incidencia de asistencia no existe en la edición.", 404);
    }
    const { rows: [previa] } = await client.query(
      "SELECT id, registrada_por FROM resolucion_coc WHERE operation_id = $1",
      [operationId],
    );
    if (inc.estado === "RESUELTA") {
      if (previa?.id === inc.resolucion_coc_id && previa.registrada_por === actorId
          && inc.motivo_resolucion === motivo && inc.referencia_acta === referenciaActa
          && inc.efecto_autorizado === efectoAutorizado) {
        const { rows: [completa] } = await client.query(
          `SELECT ia.*, n.nombre AS noche_nombre, n.orden AS noche_orden,
                  c.nombre AS comparsa_nombre,
                  COALESCE(p.nombre_completo, s.nombre) AS sujeto_nombre,
                  rv.codigo AS rubro_codigo, rv.nombre AS rubro_nombre
             FROM incidencia_asistencia ia
             JOIN noche n ON n.id = ia.noche_id
             JOIN comparsa c ON c.id = ia.comparsa_id
             JOIN sujeto_evaluable s ON s.id = ia.sujeto_id
             LEFT JOIN participante p ON p.id = s.participante_id
             JOIN rubro_version rv ON rv.id = ia.rubro_version_id
            WHERE ia.id = $1`,
          [inc.id],
        );
        await client.query("COMMIT");
        return serializarIncidencia(completa);
      }
      throw new ErrorIncidenciaAsistencia("incidencia_ya_resuelta", "La incidencia ya fue resuelta anteriormente.", 409);
    }
    if (previa) {
      throw new ErrorIncidenciaAsistencia("operacion_conflictiva", "La operación ya fue utilizada con otros datos.", 409);
    }

    const { rows: [resCoc] } = await client.query(
      `INSERT INTO resolucion_coc
         (operation_id, edicion_id, tipo, alcance, decision, referencia_acta, autoridad, registrada_por)
       VALUES ($1, $2, 'INCIDENCIA_ASISTENCIA', $3, $4, $5, 'COC', $6)
       RETURNING id`,
      [
        operationId,
        edicionNorm,
        `Incidencia asistencia ${inc.id}`,
        `${efectoAutorizado}: ${motivo}`,
        referenciaActa,
        actorId,
      ],
    );

    await client.query(
      `UPDATE incidencia_asistencia
          SET estado = 'RESUELTA',
              resolucion_coc_id = $2,
              motivo_resolucion = $3,
              referencia_acta = $4,
              efecto_autorizado = $5,
              resuelta_por = $6
        WHERE id = $1`,
      [inc.id, resCoc.id, motivo, referenciaActa, efectoAutorizado, actorId],
    );

    await registrarAuditoria(client, {
      actorId,
      edicionId: edicionNorm,
      operacion: "incidencia_asistencia_resuelta",
      entidadTipo: "incidencia_asistencia",
      entidadId: inc.id,
    });

    const { rows: [actualizada] } = await client.query(
      `SELECT ia.*, n.nombre AS noche_nombre, n.orden AS noche_orden,
              c.nombre AS comparsa_nombre,
              COALESCE(p.nombre_completo, s.nombre) AS sujeto_nombre,
              rv.codigo AS rubro_codigo, rv.nombre AS rubro_nombre
         FROM incidencia_asistencia ia
         JOIN noche n ON n.id = ia.noche_id
         JOIN comparsa c ON c.id = ia.comparsa_id
         JOIN sujeto_evaluable s ON s.id = ia.sujeto_id
         LEFT JOIN participante p ON p.id = s.participante_id
         JOIN rubro_version rv ON rv.id = ia.rubro_version_id
        WHERE ia.id = $1`,
      [inc.id],
    );
    await client.query("COMMIT");
    return serializarIncidencia(actualizada);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
