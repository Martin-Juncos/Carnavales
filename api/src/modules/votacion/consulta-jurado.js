// Consultas de apoyo para la navegación del Jurado: orden de pasada efectivo,
// reglamento vigente en solo lectura y reporte de problemas. La identidad sale
// siempre de la sesión y se exige una asignación activa del jurado.

import { randomUUID } from "node:crypto";
import { ErrorAsignacion } from "./asignaciones.js";
import { listarOrdenPasadaEfectivo } from "../padron/orden-pasada.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function asignacionEnNoche(pool, { juradoId, nocheId }) {
  if (typeof nocheId !== "string" || !uuid.test(nocheId)) {
    throw new ErrorAsignacion("noche_inexistente", "La noche no existe.", 404);
  }
  const { rows: [fila] } = await pool.query(
    `SELECT n.edicion_id, n.nombre AS noche_nombre
       FROM asignacion_jurado a
       JOIN noche n ON n.id = a.noche_id AND n.edicion_id = a.edicion_id
      WHERE a.jurado_id = $1 AND a.noche_id = $2 AND a.estado = 'ACTIVA'
      LIMIT 1`,
    [juradoId, nocheId],
  );
  if (!fila) {
    throw new ErrorAsignacion("noche_no_disponible", "La noche no está asignada a este jurado.", 404);
  }
  return fila;
}

export async function consultarOrdenPasadaJurado(pool, { juradoId, nocheId }) {
  const asignacion = await asignacionEnNoche(pool, { juradoId, nocheId });
  const items = await listarOrdenPasadaEfectivo(pool, {
    edicionId: asignacion.edicion_id,
    nocheId,
  });
  return { nocheId, nocheNombre: asignacion.noche_nombre, items };
}

export async function consultarReglamentoJurado(pool, { juradoId, edicionId }) {
  if (typeof edicionId !== "string" || !uuid.test(edicionId)) {
    throw new ErrorAsignacion("edicion_inexistente", "La edición no existe.", 404);
  }
  const { rowCount } = await pool.query(
    `SELECT 1 FROM asignacion_jurado a
       JOIN noche n ON n.id = a.noche_id AND n.edicion_id = a.edicion_id
      WHERE a.jurado_id = $1 AND a.edicion_id = $2 AND a.estado = 'ACTIVA'
      LIMIT 1`,
    [juradoId, edicionId],
  );
  if (!rowCount) {
    throw new ErrorAsignacion("edicion_no_disponible", "La edición no está asignada a este jurado.", 404);
  }
  const { rows: [version] } = await pool.query(
    `SELECT v.id, v.numero, v.estado, v.fuente, e.nombre AS edicion_nombre, e.anio
       FROM version_reglamento v JOIN edicion e ON e.id = v.edicion_id
      WHERE v.edicion_id = $1 AND v.estado IN ('PUBLICADA', 'CONGELADA')
      ORDER BY v.numero DESC LIMIT 1`,
    [edicionId],
  );
  if (!version) {
    return { version: null, edicion: { id: edicionId }, rubros: [], requisitos: [], premios: [], escala: null };
  }
  const [rubros, requisitos, premios, escala, rubroEspecialidades, especialidadesAsignadas] = await Promise.all([
    pool.query(
      `SELECT id, codigo, nombre, padre_id, orden, tipo_sujeto, tipo_rubro,
              modalidad_calculo, puestos_premiados, nominados_maximos,
              nominados_maximos_por_comparsa, evaluable, permite_no_presentado
         FROM rubro_version WHERE version_id = $1 AND edicion_id = $2
        ORDER BY orden, id`,
      [version.id, edicionId],
    ),
    pool.query(
      `SELECT id, codigo, nombre, cantidad_minima, puede_puntuar, orden
         FROM requisito_version WHERE version_id = $1 AND edicion_id = $2
        ORDER BY orden, id`,
      [version.id, edicionId],
    ),
    pool.query(
      `SELECT id, nombre, modalidad, orden
         FROM premio_version WHERE version_id = $1 AND edicion_id = $2
        ORDER BY orden, id`,
      [version.id, edicionId],
    ),
    pool.query(
      "SELECT minimo, maximo FROM escala_puntaje_version WHERE version_id = $1 AND edicion_id = $2",
      [version.id, edicionId],
    ),
    pool.query(
      `SELECT re.rubro_version_id, e.id, e.codigo, e.nombre
         FROM rubro_especialidad re
         JOIN rubro_version rv ON rv.id = re.rubro_version_id
         JOIN especialidad e ON e.id = re.especialidad_id AND e.edicion_id = re.edicion_id
        WHERE rv.version_id = $1 AND rv.edicion_id = $2
        ORDER BY e.orden, e.id`,
      [version.id, edicionId],
    ),
    pool.query(
      `SELECT DISTINCT e.id, e.codigo, e.nombre, e.orden
         FROM asignacion_jurado a
         JOIN especialidad e ON e.id = a.especialidad_id AND e.edicion_id = a.edicion_id
        WHERE a.jurado_id = $1 AND a.edicion_id = $2 AND a.estado = 'ACTIVA'
        ORDER BY e.orden, e.id`,
      [juradoId, edicionId],
    ),
  ]);
  const especialidadesPorRubro = new Map();
  for (const fila of rubroEspecialidades.rows) {
    if (!especialidadesPorRubro.has(fila.rubro_version_id)) {
      especialidadesPorRubro.set(fila.rubro_version_id, []);
    }
    especialidadesPorRubro.get(fila.rubro_version_id).push({
      id: fila.id,
      codigo: fila.codigo,
      nombre: fila.nombre,
    });
  }
  return {
    version: {
      id: version.id,
      numero: version.numero,
      estado: version.estado,
      fuente: version.fuente,
    },
    edicion: { id: edicionId, nombre: version.edicion_nombre, anio: version.anio },
    escala: escala.rows[0] ?? null,
    especialidadesAsignadas: especialidadesAsignadas.rows.map((fila) => ({
      id: fila.id,
      codigo: fila.codigo,
      nombre: fila.nombre,
    })),
    rubros: rubros.rows.map((fila) => ({
      id: fila.id,
      codigo: fila.codigo,
      nombre: fila.nombre,
      padreId: fila.padre_id,
      orden: fila.orden,
      tipoSujeto: fila.tipo_sujeto,
      tipoRubro: fila.tipo_rubro,
      modalidadCalculo: fila.modalidad_calculo,
      puestosPremiados: fila.puestos_premiados,
      nominadosMaximos: fila.nominados_maximos,
      nominadosMaximosPorComparsa: fila.nominados_maximos_por_comparsa,
      evaluable: fila.evaluable,
      permiteNoPresentado: fila.permite_no_presentado,
      especialidades: especialidadesPorRubro.get(fila.id) ?? [],
    })),
    requisitos: requisitos.rows.map((fila) => ({
      id: fila.id,
      codigo: fila.codigo,
      nombre: fila.nombre,
      cantidadMinima: fila.cantidad_minima,
      puedePuntuar: fila.puede_puntuar,
      orden: fila.orden,
    })),
    premios: premios.rows.map((fila) => ({
      id: fila.id,
      nombre: fila.nombre,
      modalidad: fila.modalidad,
      orden: fila.orden,
    })),
  };
}

export async function registrarReporteProblema(pool, { juradoId, datos }) {
  const descripcion = typeof datos?.descripcion === "string" ? datos.descripcion.trim() : "";
  if (descripcion === "" || descripcion.length > 2000) {
    throw new ErrorAsignacion(
      "descripcion_invalida",
      "Describí el problema entre 1 y 2000 caracteres.",
      400,
    );
  }
  let nocheId = null;
  let edicionId = null;
  const nocheCruda = datos?.nocheId;
  if (nocheCruda !== undefined && nocheCruda !== null && nocheCruda !== "") {
    const asignacion = await asignacionEnNoche(pool, { juradoId, nocheId: nocheCruda });
    nocheId = nocheCruda;
    edicionId = asignacion.edicion_id;
  }

  const id = randomUUID();
  try {
    await pool.query(
      `INSERT INTO reporte_problema_jurado (id, jurado_id, noche_id, edicion_id, descripcion)
       VALUES ($1, $2, $3, $4, $5)`,
      [id, juradoId, nocheId, edicionId, descripcion],
    );
  } catch (error) {
    if (error?.code === "23503" && error.constraint === "reporte_problema_jurado_noche_edicion_fk") {
      throw new ErrorAsignacion("noche_no_disponible", "La noche no está asignada a este jurado.", 404);
    }
    throw error;
  }
  return { id, recibidoEn: new Date().toISOString() };
}
