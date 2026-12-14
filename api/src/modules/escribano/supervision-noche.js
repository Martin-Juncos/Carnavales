import { huellaRecepcion } from "../votacion/huella-planilla.js";

function agruparFilasPorEspecialidad(filas) {
  const porEspecialidad = new Map();

  for (const fila of filas) {
    let grupo = porEspecialidad.get(fila.especialidad_id);
    if (!grupo) {
      grupo = { filaIds: new Set(), comparsas: [], comparsasPorId: new Map() };
      porEspecialidad.set(fila.especialidad_id, grupo);
    }
    grupo.filaIds.add(fila.fila_id);

    let comparsa = grupo.comparsasPorId.get(fila.comparsa_id);
    if (!comparsa) {
      comparsa = { id: fila.comparsa_id, nombre: fila.comparsa_nombre, filaIds: [] };
      grupo.comparsasPorId.set(fila.comparsa_id, comparsa);
      grupo.comparsas.push(comparsa);
    }
    comparsa.filaIds.push(fila.fila_id);
  }

  return porEspecialidad;
}

function construirProgresoComparsas(estructura, recibida, resueltasSet) {
  if (!estructura) return [];
  return estructura.comparsas.map((comparsa) => {
    const total = comparsa.filaIds.length;
    const resueltas = recibida
      ? total
      : comparsa.filaIds.filter((filaId) => resueltasSet.has(filaId)).length;
    return {
      id: comparsa.id,
      nombre: comparsa.nombre,
      resueltas,
      total,
    };
  });
}

/**
 * Consulta operativa en vivo de una noche competitiva para el Escribano.
 * Nunca devuelve puntajes ni notas numéricas (D15).
 */
export async function consultarSupervisionNoche(pool, { edicionId, nocheId }) {
  const { rows: [noche] } = await pool.query(
    `SELECT n.id, n.nombre, n.orden, n.estado, n.cerrada_en,
            n.suspendida_en, n.motivo_suspension, n.referencia_acta_suspension,
            e.id AS edicion_id, e.nombre AS edicion_nombre, e.anio AS edicion_anio, e.estado AS edicion_estado,
            motivo_bloqueo_cierre_noche(n.id, n.estado) AS motivo
       FROM noche n
       JOIN edicion e ON e.id = n.edicion_id
      WHERE n.id = $1 AND n.edicion_id = $2 AND n.tipo = 'COMPETENCIA'
        AND (e.retirada_en IS NULL OR n.estado IN ('CLOSED', 'SUSPENDED'))`,
    [nocheId, edicionId],
  );
  if (!noche) return null;

  const base = {
    edicion: {
      id: noche.edicion_id,
      nombre: noche.edicion_nombre,
      anio: noche.edicion_anio,
      estado: noche.edicion_estado,
    },
    noche: {
      id: noche.id,
      nombre: noche.nombre,
      orden: noche.orden,
      estado: noche.estado,
      cerradaEn: noche.cerrada_en ? noche.cerrada_en.toISOString() : null,
      suspendidaEn: noche.suspendida_en ? noche.suspendida_en.toISOString() : null,
      motivoSuspension: noche.motivo_suspension ?? null,
      referenciaActaSuspension: noche.referencia_acta_suspension ?? null,
      puedeCerrar: noche.motivo === null,
      puedeSuspender: noche.estado === "OPEN" && noche.edicion_estado === "OPEN",
      motivoBloqueo: noche.motivo,
    },
    actualizadoEn: new Date().toISOString(),
  };

  const { rows: [instantanea] } = await pool.query(
    "SELECT id, version_id FROM instantanea_planillas_esperadas WHERE noche_id = $1",
    [noche.id],
  );

  if (!instantanea) {
    return {
      ...base,
      instantaneaDisponible: false,
      resumen: {
        enCarga: 0,
        confirmadas: 0,
        reemplazadas: 0,
        totalVotante: 0,
        porcentajeConfirmacion: 0,
      },
      planillas: [],
    };
  }

  const [{ rows: obligaciones }, { rows: filasEvaluables }] = await Promise.all([
    pool.query(
      `SELECT d.id AS detalle_id, d.asignacion_id AS asignacion_original_id,
              a.id AS asignacion_id,
              e.id AS especialidad_id, e.nombre AS especialidad_nombre,
              e.codigo AS especialidad_codigo, e.orden AS orden_especialidad,
              u.nombre AS jurado_nombre, u.correo AS jurado_correo,
              (s.asignacion_activa_id IS NOT NULL AND s.asignacion_activa_id <> d.asignacion_id) AS relevo,
              p.id AS planilla_recibida_id, p.operation_id, p.hash_contenido, p.recibida_en,
              bt.asignacion_id IS NOT NULL AS traspaso_congelado, bt.congelado_en, bt.puntajes AS borrador_puntajes,
              av.fila_ids_resueltas, av.actualizado_en AS avance_actualizado_en
         FROM instantanea_planilla_esperada_detalle d
         JOIN asignacion_jurado original ON original.id = d.asignacion_id
         LEFT JOIN suplentes_asignacion_jurado s ON s.detalle_esperado_id = d.id
         JOIN asignacion_jurado a ON a.id = COALESCE(s.asignacion_activa_id, d.asignacion_id)
         JOIN usuario u ON u.id = a.jurado_id
         JOIN especialidad e ON e.id = original.especialidad_id
         LEFT JOIN planilla_recibida p ON p.asignacion_id = a.id AND p.version_id = $2
         LEFT JOIN borrador_traspaso_jurado bt ON bt.asignacion_id = a.id AND bt.version_id = $2
         LEFT JOIN avance_planilla_jurado av ON av.asignacion_id = a.id AND av.version_id = $2
        WHERE d.instantanea_id = $1
        ORDER BY e.orden, u.nombre, d.id`,
      [instantanea.id, instantanea.version_id],
    ),
    pool.query(
      `SELECT p.especialidad_id, p.fila_id, c.id AS comparsa_id, c.nombre AS comparsa_nombre, op.orden_presentacion
         FROM configuracion_planilla_noche_fila p
         JOIN fila_planilla f ON f.id = p.fila_id AND NOT f.excluida
         JOIN rubro_version r ON r.id = p.rubro_id AND r.evaluable
         JOIN sujeto_evaluable s ON s.id = f.sujeto_id AND s.activo
         JOIN comparsa c ON c.id = s.comparsa_id AND c.activa
         JOIN orden_presentacion op ON op.noche_id = p.noche_id AND op.edicion_id = p.edicion_id
          AND op.comparsa_id = c.id AND op.estado = 'SCHEDULED'
        WHERE p.noche_id = $1 AND p.version_id = $2
        ORDER BY op.orden_presentacion, c.nombre, p.orden`,
      [noche.id, instantanea.version_id],
    ),
  ]);

  const estructuraPorEspecialidad = agruparFilasPorEspecialidad(filasEvaluables);
  const planillas = [];

  for (const fila of obligaciones) {
    const recibida = fila.planilla_recibida_id !== null;
    const estado = recibida
      ? "RECIBIDA"
      : fila.traspaso_congelado
        ? "TRASPASO_EN_CURSO"
        : "EN_CARGA";

    const estructura = estructuraPorEspecialidad.get(fila.especialidad_id);
    const total = estructura ? estructura.filaIds.size : 0;
    const resueltasSet = new Set();

    if (!recibida) {
      if (Array.isArray(fila.fila_ids_resueltas)) {
        for (const id of fila.fila_ids_resueltas) {
          if (estructura?.filaIds.has(id)) resueltasSet.add(id);
        }
      }
      if (fila.traspaso_congelado && Array.isArray(fila.borrador_puntajes)) {
        // Solo se leen los filaId para contar progreso; nunca se exponen valores (D15).
        for (const item of fila.borrador_puntajes) {
          if (typeof item?.filaId === "string" && estructura?.filaIds.has(item.filaId)) {
            resueltasSet.add(item.filaId);
          }
        }
      }
      if (fila.relevo) {
        const { rows: heredadas } = await pool.query(
          "SELECT fila_id FROM puntajes_heredados_traspaso($1)",
          [fila.asignacion_id],
        );
        for (const { fila_id } of heredadas) {
          if (estructura?.filaIds.has(fila_id)) resueltasSet.add(fila_id);
        }
      }
    }

    const resueltas = recibida ? total : resueltasSet.size;
    const porcentaje = total === 0
      ? (recibida ? 100 : 0)
      : Math.round((resueltas / total) * 100);
    const ultimoReporteEn = recibida
      ? fila.recibida_en.toISOString()
      : fila.traspaso_congelado && fila.congelado_en
        ? fila.congelado_en.toISOString()
        : fila.avance_actualizado_en
          ? fila.avance_actualizado_en.toISOString()
          : null;

    planillas.push({
      id: fila.detalle_id,
      asignacionId: fila.asignacion_id,
      especialidad: {
        id: fila.especialidad_id,
        nombre: fila.especialidad_nombre,
        codigo: fila.especialidad_codigo,
      },
      jurado: {
        nombre: fila.jurado_nombre,
        correo: fila.jurado_correo,
      },
      rol: fila.relevo ? "SUPLENTE" : "TITULAR",
      relevo: fila.relevo,
      estado,
      progreso: {
        resueltas,
        total,
        porcentaje,
        ultimoReporteEn,
        comparsas: construirProgresoComparsas(estructura, recibida, resueltasSet),
      },
      custodia: {
        estado: recibida ? "EN_CUSTODIA" : "EN_VOTACION",
        planillaId: fila.planilla_recibida_id ?? null,
        operationId: fila.operation_id ?? null,
        hashSha256: fila.hash_contenido ?? null,
        recibidaEn: fila.recibida_en ? fila.recibida_en.toISOString() : null,
      },
    });
  }

  const totalVotante = planillas.length;
  const confirmadas = planillas.filter((p) => p.estado === "RECIBIDA").length;
  const enCarga = totalVotante - confirmadas;
  const reemplazadas = planillas.filter((p) => p.relevo).length;
  const porcentajeConfirmacion = totalVotante
    ? Math.round((confirmadas / totalVotante) * 100)
    : 0;

  return {
    ...base,
    instantaneaDisponible: true,
    resumen: {
      enCarga,
      confirmadas,
      reemplazadas,
      totalVotante,
      porcentajeConfirmacion,
    },
    planillas,
  };
}

/**
 * Recalcula la huella SHA-256 de una planilla recibida a partir de sus votos
 * propios almacenados (excluyendo filas heredadas de relevos anteriores) y
 * verifica que las filas heredadas sigan íntegras. Nunca devuelve puntajes (D15).
 */
export async function verificarCustodiaPlanilla(pool, { edicionId, nocheId, planillaId }) {
  const { rows: [planilla] } = await pool.query(
    `SELECT p.id, p.asignacion_id, p.version_id, p.hash_contenido
       FROM planilla_recibida p
       JOIN asignacion_jurado a ON a.id = p.asignacion_id
       JOIN noche n ON n.id = a.noche_id AND n.edicion_id = a.edicion_id
       JOIN edicion e ON e.id = n.edicion_id
      WHERE p.id = $1 AND a.noche_id = $2 AND a.edicion_id = $3
        AND n.tipo = 'COMPETENCIA' AND (e.retirada_en IS NULL OR n.estado IN ('CLOSED', 'SUSPENDED'))`,
    [planillaId, nocheId, edicionId],
  );
  if (!planilla) return null;

  const [{ rows: recibidos }, { rows: heredados }] = await Promise.all([
    pool.query(
      `SELECT fila_id, valor, no_presentado, autor_id
         FROM puntaje_recibido
        WHERE planilla_id = $1
        ORDER BY fila_id`,
      [planilla.id],
    ),
    pool.query(
      "SELECT fila_id, valor, no_presentado, autor_id FROM puntajes_heredados_traspaso($1)",
      [planilla.asignacion_id],
    ),
  ]);

  const heredadosPorFila = new Map(heredados.map((h) => [h.fila_id, h]));
  const recibidosPorFila = new Map(recibidos.map((r) => [r.fila_id, r]));

  const heredadosIntegros = heredados.every((h) => {
    const r = recibidosPorFila.get(h.fila_id);
    return Boolean(
      r
      && r.valor === h.valor
      && r.no_presentado === h.no_presentado
      && r.autor_id === h.autor_id,
    );
  });

  const propios = recibidos
    .filter((r) => !heredadosPorFila.has(r.fila_id))
    .sort((a, b) => (a.fila_id < b.fila_id ? -1 : a.fila_id > b.fila_id ? 1 : 0))
    .map((r) => ({
      filaId: r.fila_id,
      valor: r.valor,
      noPresentado: r.no_presentado,
    }));

  const hashRecalculado = huellaRecepcion(planilla.asignacion_id, planilla.version_id, propios);

  return {
    planillaId: planilla.id,
    coincide: heredadosIntegros && hashRecalculado === planilla.hash_contenido,
    hashAlmacenado: planilla.hash_contenido,
    hashRecalculado,
    verificadaEn: new Date().toISOString(),
  };
}
