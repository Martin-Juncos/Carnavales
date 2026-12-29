// Consolidado multinoche de incidencias de desfile para el Escribano.
// Solo consulta marcas y controles del Comisario; no consulta planillas ni puntajes.
// Las alertas nunca generan sanciones automáticas ni exclusiones sin resolución.

import { ErrorDominio } from "../../shared/errores.js";
import { evaluarDimensiones, limitesComposicion } from "./controles.js";
import { resumenTiemposPasada } from "./marcas.js";

const grupos = Object.keys(limitesComposicion);

function alertasConteo(observado, categoria) {
  if (categoria !== "PRIMERA" || !observado) return [];
  return grupos.filter((k) =>
    k === "menores" ? observado[k] > limitesComposicion[k] : observado[k] < limitesComposicion[k]);
}

function firmaAlertas(alertas) {
  return [...alertas].sort().join("|");
}

export function evaluarConsolidadoIncidencias({
  noches = [],
  comparsas = [],
  pasadas = [],
  marcas = [],
  controles = [],
}) {
  const nochesValidas = [];
  const nochesOmitidas = [];
  for (const noche of noches) {
    if (noche.tipo === "COMPETENCIA" && noche.estado !== "SUSPENDED") {
      nochesValidas.push({
        id: noche.id,
        orden: noche.orden,
        nombre: noche.nombre,
        estado: noche.estado,
      });
    } else {
      nochesOmitidas.push({
        id: noche.id,
        orden: noche.orden,
        nombre: noche.nombre,
        tipo: noche.tipo,
        estado: noche.estado,
      });
    }
  }

  const marcasPorPasada = new Map();
  for (const marca of marcas) {
    const lista = marcasPorPasada.get(marca.pasadaId) ?? [];
    lista.push(marca);
    marcasPorPasada.set(marca.pasadaId, lista);
  }

  const controlesPorPasada = new Map();
  const incidentesGenerales = [];
  for (const control of controles) {
    if (control.pasadaId) {
      const lista = controlesPorPasada.get(control.pasadaId) ?? [];
      lista.push(control);
      controlesPorPasada.set(control.pasadaId, lista);
    } else if (control.tipo === "INCIDENTE") {
      incidentesGenerales.push({
        operacionId: control.operationId,
        nocheId: control.nocheId,
        observadaEn: control.observadaEn,
        descripcion: control.datos?.descripcion ?? "",
      });
    }
  }

  const pasadasPorComparsaNoche = new Map();
  for (const pasada of pasadas) {
    pasadasPorComparsaNoche.set(`${pasada.comparsaId}:${pasada.nocheId}`, pasada);
  }

  const resultadoComparsas = comparsas.map((comparsa) => {
    const detalleNoches = [];
    const firmasIncumplimiento = [];

    for (const noche of nochesValidas) {
      const pasada = pasadasPorComparsaNoche.get(`${comparsa.id}:${noche.id}`);
      if (!pasada) continue;
      const marcasPasada = marcasPorPasada.get(pasada.id) ?? [];
      const controlesPasada = controlesPorPasada.get(pasada.id) ?? [];
      const ultimoConteo = controlesPasada.findLast((c) => c.tipo === "CONTEO") ?? null;
      const alertasIntegrantes = ultimoConteo
        ? alertasConteo(ultimoConteo.datos?.observado, comparsa.categoria)
        : [];
      const ultimaDimension = controlesPasada.findLast((c) => c.tipo === "DIMENSIONES") ?? null;
      const dimensionesAlertas = ultimaDimension
        ? evaluarDimensiones(ultimaDimension.datos).alertas
        : [];
      const resumenTiempos = resumenTiemposPasada(marcasPasada, pasada.programadoEn);
      const incidentes = controlesPasada
        .filter((c) => c.tipo === "INCIDENTE")
        .map((c) => ({
          operacionId: c.operationId,
          observadaEn: c.observadaEn,
          descripcion: c.datos?.descripcion ?? "",
        }));

      if (alertasIntegrantes.length > 0) {
        firmasIncumplimiento.push(firmaAlertas(alertasIntegrantes));
      }

      detalleNoches.push({
        nocheId: noche.id,
        nocheNombre: noche.nombre,
        pasadaId: pasada.id,
        alertasIntegrantes,
        dimensionesAlertas,
        resumenTiempos,
        incidentes,
      });
    }

    const nochesConIncumplimientoIntegrantes = firmasIncumplimiento.length;
    const estadoIntegrantes = nochesConIncumplimientoIntegrantes >= 3
      ? "REQUIERE_RESOLUCION_EXCLUSION"
      : nochesConIncumplimientoIntegrantes > 0
        ? "ALERTA_NO_EXCLUYENTE"
        : "SIN_INCUMPLIMIENTOS";
    const incumplimientosDistintosEntreNoches = nochesConIncumplimientoIntegrantes >= 3
      && new Set(firmasIncumplimiento).size > 1;

    return {
      id: comparsa.id,
      nombre: comparsa.nombre,
      categoria: comparsa.categoria,
      nochesConIncumplimientoIntegrantes,
      estadoIntegrantes,
      requiereResolucionExclusion: nochesConIncumplimientoIntegrantes >= 3,
      excluidaAutomaticamente: false,
      elegibilidadIndividualAfectada: false,
      incumplimientosDistintosEntreNoches,
      noches: detalleNoches,
    };
  });

  return {
    nochesValidas,
    nochesOmitidas,
    comparsas: resultadoComparsas,
    incidentesGenerales,
    sinSancionAutomatica: true,
  };
}

export async function consolidarIncidenciasEdicion(pool, { edicionId }) {
  const { rows: [edicion] } = await pool.query(
    `SELECT id, nombre, anio, version_motor AS "versionMotor", estado
       FROM edicion
      WHERE id = $1 AND retirada_en IS NULL`,
    [edicionId],
  );
  if (!edicion) {
    throw new ErrorDominio("edicion_inexistente", "La edición no existe.", 404);
  }

  const [{ rows: noches }, { rows: comparsas }, { rows: pasadas }, { rows: marcas }, { rows: controles }] =
    await Promise.all([
      pool.query(
        `SELECT id, orden, nombre, tipo, estado
           FROM noche
          WHERE edicion_id = $1
          ORDER BY orden, id`,
        [edicionId],
      ),
      pool.query(
        `SELECT id, nombre, categoria
           FROM comparsa
          WHERE edicion_id = $1 AND activa
          ORDER BY nombre, id`,
        [edicionId],
      ),
      pool.query(
        `SELECT id, noche_id AS "nocheId", comparsa_id AS "comparsaId",
                orden_presentacion AS orden, programado_en AS "programadoEn"
           FROM orden_presentacion
          WHERE edicion_id = $1 AND estado = 'SCHEDULED'
          ORDER BY noche_id, orden_presentacion`,
        [edicionId],
      ),
      pool.query(
        `SELECT pasada_id AS "pasadaId", tipo, version,
                observada_en AS "observadaEn", programado_en AS "programadoEn"
           FROM marca_desfile
          WHERE edicion_id = $1
          ORDER BY pasada_id, version`,
        [edicionId],
      ),
      pool.query(
        `SELECT operacion_id AS "operationId", noche_id AS "nocheId", pasada_id AS "pasadaId",
                tipo, version, observada_en AS "observadaEn", datos
           FROM control_desfile
          WHERE edicion_id = $1
          ORDER BY noche_id, pasada_id NULLS FIRST, version`,
        [edicionId],
      ),
    ]);

  return {
    edicion,
    ...evaluarConsolidadoIncidencias({ noches, comparsas, pasadas, marcas, controles }),
  };
}
