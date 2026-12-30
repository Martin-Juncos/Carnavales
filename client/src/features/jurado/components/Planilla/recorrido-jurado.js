// Helpers puros para el recorrido común por pasadas, celdas grises y progreso del jurado (P23/P24).

export function construirRecorridoLocal(planilla) {
  if (Array.isArray(planilla?.recorrido) && planilla.recorrido.length > 0) {
    return planilla.recorrido;
  }
  const porComparsa = new Map();
  for (const f of planilla?.filas ?? []) {
    const comp = f.sujeto?.comparsa;
    if (!comp?.id) continue;
    if (!porComparsa.has(comp.id)) {
      porComparsa.set(comp.id, { comparsa: comp, filas: [] });
    }
    porComparsa.get(comp.id).filas.push(f);
  }
  const heredadas = new Set(planilla?.filasHeredadas ?? []);
  return [...porComparsa.values()].map(({ comparsa, filas }) => {
    const porSujeto = new Map();
    for (const f of filas) {
      const sid = f.sujeto?.id ?? f.id;
      if (!porSujeto.has(sid)) porSujeto.set(sid, []);
      porSujeto.get(sid).push(f);
    }
    let ord = 0;
    const elementos = [...porSujeto.entries()].map(([sid, lista]) => {
      ord += 1;
      const primera = lista[0];
      return {
        tipo: "PASADA",
        id: `sint-${comparsa.id}-${sid}`,
        orden: ord,
        posicionDesfile: ord,
        bloqueId: null,
        bloqueTitulo: null,
        esInformativa: false,
        sujeto: primera.sujeto,
        criterios: lista.map((f) => ({
          corresponde: true,
          esInformativo: false,
          filaId: f.id,
          evaluable: Boolean(f.evaluable),
          heredada: heredadas.has(f.id),
          rubro: f.rubro,
        })),
      };
    });
    return { comparsa, elementos };
  });
}

export function tieneRecorridoEstructurado(planilla) {
  if (!Array.isArray(planilla?.recorrido) || planilla.recorrido.length === 0) return false;
  return planilla.recorrido.some((comp) =>
    (comp.elementos ?? []).some((el) =>
      el.tipo === "BLOQUE"
      // La API y el recorrido local reservan «sint-» para la síntesis histórica.
      || (el.tipo === "PASADA" && el.id && !el.id.startsWith("sint-"))
      || el.esInformativa
      || (el.criterios ?? []).some((c) => !c.corresponde || c.esInformativo),
    ),
  );
}

export function contarProgresoPasada(pasada, requeridas, puntajes = {}) {
  let total = 0;
  let completadas = 0;
  for (const crit of pasada?.criterios ?? []) {
    if (!crit.corresponde || crit.esInformativo || !crit.filaId || !requeridas.has(crit.filaId)) continue;
    total += 1;
    const valor = puntajes[crit.filaId];
    if (valor === 0 || (Number.isInteger(valor) && valor >= 1 && valor <= 5)) {
      completadas += 1;
    }
  }
  return { completadas, requeridas: total };
}

export function buscarProximaPasadaEvaluacion(
  pasadas = [],
  indiceActual = -1,
  requeridas = new Set(),
  puntajes = {},
  { soloPendientes = false } = {},
) {
  for (let i = indiceActual + 1; i < pasadas.length; i += 1) {
    const { completadas, requeridas: total } = contarProgresoPasada(pasadas[i], requeridas, puntajes);
    if (total === 0) continue;
    if (!soloPendientes || completadas < total) {
      return i;
    }
  }
  return -1;
}

export function bloquesActivosPorPosicion(elementos = []) {
  const mapa = new Map();
  let bloqueActual = null;
  for (const el of elementos) {
    if (el.tipo === "BLOQUE") {
      if (el.tipoBloque === "FIN_BLOQUE") {
        bloqueActual = null;
      } else if (el.tipoBloque === "INICIO_BLOQUE" || el.tipoBloque === "BLOQUE") {
        bloqueActual = el.titulo;
      }
      mapa.set(el.id, el.titulo);
    } else {
      mapa.set(el.id, el.bloqueTitulo ?? bloqueActual ?? "Bloque principal");
    }
  }
  return mapa;
}
