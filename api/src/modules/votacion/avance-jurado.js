import { ErrorAsignacion, uuidRequerido } from "./asignaciones.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validarCuerpoAvance(asignacionIdParam, cuerpo) {
  const asignacionId = uuidRequerido(asignacionIdParam, "La asignación es obligatoria.").toLowerCase();
  if (!cuerpo || typeof cuerpo !== "object" || Array.isArray(cuerpo)) {
    throw new ErrorAsignacion("campos_invalidos", "El cuerpo del avance debe ser un objeto JSON.");
  }
  // D15: el endpoint de progreso jamás acepta valores de puntaje ni flags de evaluación.
  if (Object.hasOwn(cuerpo, "puntajes")) {
    throw new ErrorAsignacion("campos_invalidos", "El reporte de avance no admite puntajes.");
  }
  const versionId = uuidRequerido(cuerpo.versionId, "La versión del reglamento es obligatoria.").toLowerCase();
  if (!Array.isArray(cuerpo.filaIdsResueltas)) {
    throw new ErrorAsignacion("campos_invalidos", "La lista de filas resueltas debe ser un arreglo.");
  }

  const unicas = new Set();
  for (const item of cuerpo.filaIdsResueltas) {
    if (typeof item !== "string" || !uuid.test(item.trim())) {
      throw new ErrorAsignacion("campos_invalidos", "Cada fila resuelta debe ser un UUID válido.");
    }
    unicas.add(item.trim().toLowerCase());
  }

  let dispositivoId = null;
  if (cuerpo.dispositivoId !== undefined && cuerpo.dispositivoId !== null) {
    dispositivoId = uuidRequerido(cuerpo.dispositivoId, "El identificador de dispositivo es inválido.").toLowerCase();
  }

  return { asignacionId, versionId, filaIdsResueltas: [...unicas], dispositivoId };
}

/**
 * Persiste el conjunto de filas evaluables resueltas localmente por el jurado
 * sin recibir ni almacenar ningún valor numérico de puntuación (D15).
 */
export async function registrarAvancePlanillaJurado(pool, juradoId, asignacionIdParam, cuerpo) {
  const { asignacionId, versionId, filaIdsResueltas, dispositivoId } = validarCuerpoAvance(asignacionIdParam, cuerpo);
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const { rows: [noche] } = await client.query(
      `SELECT n.id, n.estado, ed.retirada_en, ed.estado AS estado_edicion
         FROM noche n
         JOIN asignacion_jurado a ON a.noche_id = n.id
         JOIN edicion ed ON ed.id = a.edicion_id
        WHERE a.id = $1 AND a.jurado_id = $2 AND n.tipo = 'COMPETENCIA'
        FOR SHARE OF n, ed`,
      [asignacionId, juradoId],
    );
    const { rows: [asignacion] } = noche
      ? await client.query(
          `SELECT especialidad_id
             FROM asignacion_jurado
            WHERE id = $1 AND jurado_id = $2 AND estado = 'ACTIVA'
            FOR UPDATE`,
          [asignacionId, juradoId],
        )
      : { rows: [] };

    if (!asignacion) {
      throw new ErrorAsignacion("asignacion_no_encontrada", "La asignación no existe o no está activa para este jurado.");
    }
    if (noche.retirada_en) {
      throw new ErrorAsignacion("edicion_retirada", "La edición retirada es de solo lectura.");
    }
    if (noche.estado_edicion === "CLOSED") {
      throw new ErrorAsignacion("edicion_cerrada", "La edición ya cerró su votación y no admite cambios operativos.");
    }

    const { rows: [suplencia] } = await client.query(
      "SELECT dispositivo_id FROM suplentes_asignacion_jurado WHERE asignacion_activa_id = $1",
      [asignacionId],
    );
    if (suplencia && (!suplencia.dispositivo_id || suplencia.dispositivo_id !== dispositivoId)) {
      throw new ErrorAsignacion("dispositivo_no_autorizado", "El reporte debe salir del dispositivo que abrió la planilla.");
    }

    const { rows: [instantanea] } = await client.query(
      "SELECT version_id, filas_configuradas FROM instantanea_planillas_esperadas WHERE noche_id = $1",
      [noche.id],
    );
    if (noche.estado !== "OPEN" || !instantanea?.filas_configuradas) {
      throw new ErrorAsignacion("planilla_no_receptiva", "La noche no admite el registro de avance de planillas.");
    }
    if (instantanea.version_id !== versionId) {
      throw new ErrorAsignacion("version_no_coincide", "La versión no coincide con el reglamento congelado.");
    }

    const { rows: filas } = await client.query(
      "SELECT fila_id FROM filas_recepcion_planilla($1, $2, $3) WHERE evaluable",
      [noche.id, versionId, asignacion.especialidad_id],
    );
    const requeridas = new Set(filas.map((f) => f.fila_id));

    const { rows: [recibida] } = await client.query(
      "SELECT recibida_en FROM planilla_recibida WHERE asignacion_id = $1",
      [asignacionId],
    );
    if (recibida) {
      await client.query("COMMIT");
      return {
        estado: "RECIBIDA",
        asignacionId,
        resueltas: requeridas.size,
        totalRequeridas: requeridas.size,
        actualizadoEn: recibida.recibida_en.toISOString(),
      };
    }

    const { rowCount: borradorCongelado } = await client.query(
      "SELECT 1 FROM borrador_traspaso_jurado WHERE asignacion_id = $1",
      [asignacionId],
    );
    if (borradorCongelado) {
      throw new ErrorAsignacion("borrador_traspaso_congelado", "La planilla está congelada para el traspaso.");
    }

    if (!filaIdsResueltas.every((id) => requeridas.has(id))) {
      throw new ErrorAsignacion("filas_avance_invalidas", "Una o más filas no pertenecen a la planilla evaluable.");
    }

    const { rows: [guardada] } = await client.query(
      `INSERT INTO avance_planilla_jurado (asignacion_id, version_id, fila_ids_resueltas, actualizado_en)
       VALUES ($1, $2, $3::uuid[], clock_timestamp())
       ON CONFLICT (asignacion_id) DO UPDATE
         SET version_id = EXCLUDED.version_id,
             fila_ids_resueltas = EXCLUDED.fila_ids_resueltas,
             actualizado_en = EXCLUDED.actualizado_en
       RETURNING actualizado_en`,
      [asignacionId, versionId, filaIdsResueltas],
    );

    const resueltasEfectivas = new Set(filaIdsResueltas);
    if (suplencia) {
      const { rows: heredadas } = await client.query(
        "SELECT fila_id FROM puntajes_heredados_traspaso($1)",
        [asignacionId],
      );
      for (const { fila_id } of heredadas) {
        if (requeridas.has(fila_id)) resueltasEfectivas.add(fila_id);
      }
    }

    await client.query("COMMIT");
    return {
      estado: "EN_CARGA",
      asignacionId,
      resueltas: resueltasEfectivas.size,
      totalRequeridas: requeridas.size,
      actualizadoEn: guardada.actualizado_en.toISOString(),
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
