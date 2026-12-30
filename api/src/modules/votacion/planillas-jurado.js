// Lectura de contextos y planillas esperadas del Jurado. Solo expone la
// estructura que debe puntuar: nunca puntajes, ni siquiera después de recibida
// una planilla (D15). La identidad del jurado sale de la sesión, no del cliente.

import { ErrorAsignacion, uuidRequerido } from "./asignaciones.js";
import { acuse } from "./recepcion-planillas.js";

// Asignaciones activas del jurado. Una revocada no habilita ningún contexto.
export async function listarContextosJurado(pool, { juradoId }) {
  const { rows } = await pool.query(
    `SELECT a.id AS asignacion_id,
            pr.operation_id, pr.recibida_en,
            n.id AS noche_id, n.nombre AS noche_nombre, n.orden AS noche_orden,
            n.estado AS noche_estado, n.fecha::text AS noche_fecha,
            ed.id AS edicion_id, ed.nombre AS edicion_nombre, ed.anio AS edicion_anio,
            e.id AS especialidad_id, e.nombre AS especialidad_nombre, e.codigo AS especialidad_codigo
       FROM asignacion_jurado a
       LEFT JOIN planilla_recibida pr ON pr.asignacion_id = a.id
       JOIN noche n ON n.id = a.noche_id AND n.edicion_id = a.edicion_id
       JOIN edicion ed ON ed.id = a.edicion_id
       JOIN especialidad e ON e.id = a.especialidad_id AND e.edicion_id = a.edicion_id
      WHERE a.jurado_id = $1 AND a.estado = 'ACTIVA' AND n.tipo = 'COMPETENCIA'
        AND ed.retirada_en IS NULL
      ORDER BY ed.anio DESC, n.orden, e.orden, a.id`,
    [juradoId],
  );
  return {
    items: rows.map((fila) => ({
      asignacionId: fila.asignacion_id,
      acuse: fila.recibida_en ? acuse(fila) : null,
      noche: {
        id: fila.noche_id,
        nombre: fila.noche_nombre,
        orden: fila.noche_orden,
        estado: fila.noche_estado,
        fecha: fila.noche_fecha ?? null,
        edicion: { id: fila.edicion_id, nombre: fila.edicion_nombre, anio: fila.edicion_anio },
      },
      especialidad: {
        id: fila.especialidad_id,
        nombre: fila.especialidad_nombre,
        codigo: fila.especialidad_codigo,
      },
    })),
  };
}

async function asignacionVisible(pool, { asignacionId, juradoId }, paraEditar = false) {
  const id = uuidRequerido(asignacionId, "La asignación debe ser un identificador válido.");
  const { rows } = await pool.query(
    `SELECT a.id, a.edicion_id, a.noche_id, ed.retirada_en, ed.estado AS estado_edicion,
            n.nombre AS noche_nombre, n.orden AS noche_orden, n.estado AS noche_estado,
            e.id AS especialidad_id, e.nombre AS especialidad_nombre, e.codigo AS especialidad_codigo
       FROM asignacion_jurado a
       JOIN noche n ON n.id = a.noche_id AND n.edicion_id = a.edicion_id
       JOIN edicion ed ON ed.id = a.edicion_id
       JOIN especialidad e ON e.id = a.especialidad_id AND e.edicion_id = a.edicion_id
      WHERE a.id = $1 AND a.jurado_id = $2 AND a.estado = 'ACTIVA'
        AND n.tipo = 'COMPETENCIA' AND (ed.retirada_en IS NULL OR n.estado = 'CLOSED')
      ${paraEditar ? "FOR SHARE OF ed FOR UPDATE OF a" : "FOR SHARE OF a"}`,
    [id, juradoId],
  );
  const fila = rows[0];
  // El mismo 404 para una asignación ajena, revocada o inexistente evita
  // revelar la existencia de contextos que el jurado no puede consultar.
  if (!fila) {
    throw new ErrorAsignacion(
      "asignacion_no_encontrada",
      "La asignación no existe o no está activa para este jurado.",
    );
  }
  if (paraEditar && fila.retirada_en) {
    throw new ErrorAsignacion("edicion_retirada", "La edición retirada es de solo lectura.");
  }
  if (paraEditar && fila.estado_edicion === "CLOSED") {
    throw new ErrorAsignacion("edicion_cerrada", "La edición ya cerró su votación y no admite cambios operativos.");
  }
  return fila;
}

export async function obtenerPlanillaJurado(pool, { asignacionId, juradoId, dispositivoId }) {
  const idAsignacion = uuidRequerido(asignacionId, "La asignación debe ser un identificador válido.");
  // La comprobación de la asignación y la lectura de filas van en la misma
  // transacción. FOR SHARE bloquea cualquier revocación concurrente: no se
  // puede entregar la planilla de una asignación que deja de estar activa.
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (dispositivoId !== undefined) {
      dispositivoId = uuidRequerido(dispositivoId, "El dispositivo es obligatorio.").toLowerCase();
      await client.query(
        `SELECT n.id FROM noche n JOIN asignacion_jurado a ON a.noche_id = n.id
          WHERE a.id = $1 AND a.jurado_id = $2 FOR SHARE OF n`, [idAsignacion, juradoId],
      );
    }
    const asignacion = await asignacionVisible(client, { asignacionId: idAsignacion, juradoId }, dispositivoId !== undefined);
    const { rows: [recibida] } = await client.query(
      "SELECT asignacion_id, operation_id, recibida_en FROM planilla_recibida WHERE asignacion_id = $1",
      [asignacion.id],
    );
    const { rows: [suplencia] } = await client.query(
      "SELECT dispositivo_id FROM suplentes_asignacion_jurado WHERE asignacion_activa_id = $1", [asignacion.id],
    );
    const { rows: versiones } = await client.query(
      asignacion.noche_estado === "DRAFT"
        ? `SELECT id FROM version_reglamento WHERE edicion_id = $1
             AND estado IN ('BORRADOR', 'PUBLICADA', 'CONGELADA') ORDER BY numero DESC LIMIT 1`
        : "SELECT version_id AS id, filas_configuradas FROM instantanea_planillas_esperadas WHERE noche_id = $1",
      [asignacion.noche_estado === "DRAFT" ? asignacion.edicion_id : asignacion.noche_id],
    );
    const versionId = versiones[0]?.id;
    const configurada = versiones[0]?.filas_configuradas === true;
    const receptiva = !recibida && configurada && asignacion.noche_estado === "OPEN";
    const filas = versionId
      ? await client.query(
          `SELECT f.id, ${configurada ? "seleccion.orden" : "f.orden"}, f.origen,
                  r.id AS rubro_id, r.codigo AS rubro_codigo, r.nombre AS rubro_nombre,
                  r.tipo_rubro, r.padre_id, r.evaluable, r.permite_no_presentado,
                  rp.codigo AS rubro_padre_codigo, rp.nombre AS rubro_padre_nombre,
                  s.id AS sujeto_id, s.tipo_sujeto, s.nombre AS sujeto_nombre,
                  p.nombre_completo AS participante_nombre,
                  c.id AS comparsa_id, c.nombre AS comparsa_nombre,
                  c.color_primario AS comparsa_color_primario
             FROM fila_planilla f
             JOIN rubro_version r ON r.id = f.rubro_version_id
             LEFT JOIN rubro_version rp ON rp.id = r.padre_id
             JOIN sujeto_evaluable s ON s.id = f.sujeto_id
             LEFT JOIN participante p ON p.id = s.participante_id
             JOIN comparsa c ON c.id = s.comparsa_id
             ${configurada ? `JOIN configuracion_planilla_noche_fila seleccion
               ON seleccion.fila_id = f.id AND seleccion.noche_id = $4 AND seleccion.version_id = $2
              AND seleccion.especialidad_id = $3` : ""}
            WHERE f.edicion_id = $1 AND r.version_id = $2 AND f.especialidad_id = $3
              AND NOT f.excluida
            ORDER BY ${configurada ? "seleccion.orden" : "f.orden"}, f.id`,
          [asignacion.edicion_id, versionId, asignacion.especialidad_id, ...(configurada ? [asignacion.noche_id] : [])],
        )
      : { rows: [] };
    const sujetosConDetalle = [...new Set(filas.rows.map((f) => f.sujeto_id))];
    const detalles = sujetosConDetalle.length
      ? await client.query(
          `SELECT s.id, s.representacion,
                  COALESCE(
                    (SELECT array_agg(p.nombre_completo ORDER BY p.nombre_completo)
                       FROM integrante_grupo ig JOIN participante p ON p.id = ig.participante_id
                      WHERE ig.sujeto_id = s.id),
                    ARRAY[]::text[]
                  ) AS integrantes
             FROM sujeto_evaluable s WHERE s.id = ANY($1::uuid[])`,
          [sujetosConDetalle],
        )
      : { rows: [] };
    const detallePorSujeto = new Map(detalles.rows.map((d) => [d.id, d]));
    if (dispositivoId) {
      if (!suplencia || !receptiva || !filas.rowCount) {
        throw new ErrorAsignacion("planilla_no_receptiva", "La planilla no se puede abrir para editar.");
      }
      if (suplencia.dispositivo_id && suplencia.dispositivo_id !== dispositivoId) {
        throw new ErrorAsignacion("dispositivo_no_autorizado", "La planilla está abierta en otro dispositivo.");
      }
      if ((await client.query("SELECT 1 FROM borrador_traspaso_jurado WHERE asignacion_id = $1", [asignacion.id])).rowCount) {
        throw new ErrorAsignacion("borrador_traspaso_congelado", "La planilla está congelada para el traspaso.");
      }
      if (!suplencia.dispositivo_id) await client.query(
        "UPDATE suplentes_asignacion_jurado SET dispositivo_id = $2 WHERE asignacion_activa_id = $1",
        [asignacion.id, dispositivoId],
      );
    }
    const { rows: heredadas } = suplencia ? await client.query(
      "SELECT fila_id FROM puntajes_heredados_traspaso($1) ORDER BY fila_id", [asignacion.id],
    ) : { rows: [] };
    const comparsaIds = [...new Set(filas.rows.map((f) => f.comparsa_id))];
    const { rows: comparsasRows } = comparsaIds.length
      ? await client.query(
          `SELECT c.id, c.nombre, c.logo_data_url, c.color_primario,
                  ${versionId
                    ? `EXISTS (
                         SELECT 1 FROM orden_desfile_comparsa odc
                          WHERE odc.version_id = $2 AND odc.comparsa_id = c.id
                       ) AS orden_desfile_personalizado`
                    : "false AS orden_desfile_personalizado"}
             FROM comparsa c
            WHERE c.id = ANY($1::uuid[])
            ORDER BY c.nombre, c.id`,
          versionId ? [comparsaIds, versionId] : [comparsaIds],
        )
      : { rows: [] };
    const { rows: escalaRows } = versionId
      ? await client.query(
          "SELECT minimo, maximo FROM escala_puntaje_version WHERE version_id = $1 AND edicion_id = $2",
          [versionId, asignacion.edicion_id],
        )
      : { rows: [] };
    const escala = escalaRows[0]
      ? { minimo: escalaRows[0].minimo, maximo: escalaRows[0].maximo }
      : null;
    await client.query("COMMIT");

    return {
      asignacionId: asignacion.id,
      acuse: recibida ? acuse(recibida) : null,
      versionId: versionId ?? null,
      escala,
      recepcionHabilitada: receptiva && (!suplencia || Boolean(dispositivoId)),
      ...(suplencia && { requiereDispositivo: true }),
      ...(heredadas.length && { filasHeredadas: heredadas.map(({ fila_id }) => fila_id) }),
      noche: {
        id: asignacion.noche_id,
        nombre: asignacion.noche_nombre,
        orden: asignacion.noche_orden,
        estado: asignacion.noche_estado,
      },
      especialidad: {
        id: asignacion.especialidad_id,
        nombre: asignacion.especialidad_nombre,
        codigo: asignacion.especialidad_codigo,
      },
      comparsas: comparsasRows.map((c) => ({
        id: c.id,
        nombre: c.nombre,
        ...(c.orden_desfile_personalizado ? { ordenDesfilePersonalizado: true } : {}),
        ...(c.logo_data_url ? { logoDataUrl: c.logo_data_url } : {}),
        ...(c.color_primario ? { colorPrimario: c.color_primario } : {}),
      })),
      filas: filas.rows.map((fila) => ({
        id: fila.id,
        orden: fila.orden,
        origen: fila.origen,
        evaluable: fila.evaluable,
        rubro: {
          id: fila.rubro_id,
          codigo: fila.rubro_codigo,
          nombre: fila.rubro_nombre,
          tipo: fila.tipo_rubro,
          padreId: fila.padre_id,
          padreCodigo: fila.rubro_padre_codigo ?? null,
          padreNombre: fila.rubro_padre_nombre ?? null,
          permiteNoPresentado: fila.permite_no_presentado,
        },
        sujeto: {
          id: fila.sujeto_id,
          tipo: fila.tipo_sujeto,
          nombre: fila.sujeto_nombre ?? fila.participante_nombre,
          representacion: detallePorSujeto.get(fila.sujeto_id)?.representacion ?? null,
          integrantes: Array.isArray(detallePorSujeto.get(fila.sujeto_id)?.integrantes)
            ? detallePorSujeto.get(fila.sujeto_id).integrantes
            : [],
          comparsa: {
            id: fila.comparsa_id,
            nombre: fila.comparsa_nombre,
            ...(fila.comparsa_color_primario ? { colorPrimario: fila.comparsa_color_primario } : {}),
          },
        },
      })),
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
