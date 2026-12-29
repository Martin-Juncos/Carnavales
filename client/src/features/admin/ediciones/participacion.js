/*
 * Utilidades puras del paso «Participación por comparsa». Solo preparan datos y validan en cliente;
 * la API sigue siendo la autoridad de los topes y de las filas de planilla persistidas.
 */

export function claveParticipacion(comparsaId, rubroId) {
  return `${comparsaId}:${rubroId}`;
}

// Rubros raíz (sin padre) y subrubros agrupados por su padre. Los subrubros no compiten por separado.
export function jerarquiaRubros(rubros = []) {
  const raices = [...rubros].filter((rubro) => !rubro.padreId).sort((a, b) => a.orden - b.orden);
  const hijosPorPadre = new Map();
  for (const rubro of rubros) {
    if (!rubro.padreId) continue;
    if (!hijosPorPadre.has(rubro.padreId)) hijosPorPadre.set(rubro.padreId, []);
    hijosPorPadre.get(rubro.padreId).push(rubro);
  }
  for (const hijos of hijosPorPadre.values()) hijos.sort((a, b) => a.orden - b.orden);
  return { raices, hijosPorPadre };
}

export function filasPorComparsaRubro(filas = []) {
  const mapa = new Map();
  for (const fila of filas) {
    const clave = claveParticipacion(fila.comparsaId, fila.rubroPadreId ?? fila.rubroId);
    if (!mapa.has(clave)) mapa.set(clave, []);
    mapa.get(clave).push(fila);
  }
  return mapa;
}

// Ya hay presencia en el rubro cuando la planilla tiene filas no excluidas de esa comparsa.
export function participacionDesdePlanilla(filas = []) {
  const claves = new Set();
  for (const fila of filas) {
    if (fila.excluida) continue;
    claves.add(claveParticipacion(fila.comparsaId, fila.rubroPadreId ?? fila.rubroId));
  }
  return claves;
}

export function aceptaNominacion(rubro = {}) {
  return rubro.tipoRubro === "ALEATORIO" || ["PERSONA", "PAREJA", "GRUPO", "TRAJE"].includes(rubro.tipoSujeto);
}

export function sujetosDelTipo(sujetos = [], tipoSujeto) {
  return sujetos.filter((sujeto) => sujeto.tipoSujeto === tipoSujeto && sujeto.activo !== false);
}

export function nombreSujeto(sujeto = {}) {
  return sujeto.participanteNombre ?? sujeto.nombre ?? sujeto.id ?? "";
}

// Cuenta sujetos distintos, no filas: un mismo sujeto puede tener una fila por especialidad.
export function cupoNominados({ filas = [], comparsaId, rubroId, maximo }) {
  const propias = filas.filter(f => f.comparsaId === comparsaId && f.rubroId === rubroId);
  const sujetos = new Set(propias.filter((fila) => !fila.excluida).map((fila) => fila.sujetoId));
  const cantidad = sujetos.size;
  const limite = Number(maximo);
  const conTope = Number.isFinite(limite) && limite > 0;
  return {
    cantidad,
    maximo: conTope ? limite : null,
    excedido: conTope && cantidad >= limite,
  };
}

// Cuenta rubros distintos (no especialidades ni filas) en los que está nominada una persona.
export function nominacionesPersona({ filas = [], sujetoId }) {
  if (!sujetoId) return 0;
  const rubros = new Set(
    filas
      .filter((fila) => !fila.excluida && fila.sujetoId === sujetoId)
      .map((fila) => fila.rubroId),
  );
  return rubros.size;
}

// Forma exacta que espera api/src/modules/reglamento/planilla.js: sujeto × rubro × especialidad.
export function cuerpoNominacion({ sujetoId, especialidadId }) {
  return { sujetoId, especialidadId };
}

// Una PERSONA referencia a un participante; los demás sujetos llevan nombre propio.
export function cuerpoSujetoComparsa({ tipoSujeto, nombre, participanteId }) {
  if (tipoSujeto === "PERSONA") return { tipoSujeto: "PERSONA", participanteId };
  return { tipoSujeto, nombre };
}
