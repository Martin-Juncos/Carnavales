// Motor puro. La capa de aplicación traduce los bloqueos al contrato HTTP.
export class ErrorCalculo extends Error {
  constructor(codigo, mensaje) {
    super(mensaje);
    this.codigo = codigo;
  }
}

function round2(valor) {
  return Math.round((valor + Number.EPSILON) * 100) / 100;
}

function asignarPosiciones(lista, campoPuntaje) {
  const ordenada = [...lista].sort((a, b) => (b[campoPuntaje] - a[campoPuntaje]) || a.claveOrden.localeCompare(b.claveOrden));
  const conteos = new Map();
  for (const item of ordenada) {
    const k = item[campoPuntaje].toFixed(2);
    conteos.set(k, (conteos.get(k) ?? 0) + 1);
  }
  let posicion = 0;
  let puntajePrevio = null;
  return ordenada.map((item, indice) => {
    if (puntajePrevio === null || item[campoPuntaje] !== puntajePrevio) {
      posicion = indice + 1;
      puntajePrevio = item[campoPuntaje];
    }
    const empatado = (conteos.get(item[campoPuntaje].toFixed(2)) ?? 0) > 1;
    return { ...item, posicion, empatado };
  });
}

function jerarquia(rubros) {
  const rubroPorId = new Map(rubros.map((r) => [r.id, r]));
  const hijosPorPadre = new Map();
  for (const r of rubros) {
    if (r.padreId && rubroPorId.has(r.padreId)) {
      if (!hijosPorPadre.has(r.padreId)) hijosPorPadre.set(r.padreId, []);
      hijosPorPadre.get(r.padreId).push(r.id);
    }
  }
  return { rubroPorId, hijosPorPadre };
}

const claveRS = (rId, sId) => `${rId}:${sId}`;

export function calcularResultadosV1({ comparsas, sujetos, rubros, puntajes, penalizaciones, parametros }) {
  const { rubroPorId, hijosPorPadre } = jerarquia(rubros);
  const sujetoPorId = new Map(sujetos.map((s) => [s.id, s]));

  // 1. Suma de puntajes artísticos por (rubro hoja, sujeto)
  const artistico = new Map(); // `${rubroId}:${sujetoId}` -> number
  const sujetosPorRubro = new Map();
  const registrarScore = (rId, sId, delta) => {
    const k = claveRS(rId, sId);
    artistico.set(k, round2((artistico.get(k) ?? 0) + delta));
    if (!sujetosPorRubro.has(rId)) sujetosPorRubro.set(rId, new Set());
    sujetosPorRubro.get(rId).add(sId);
  };

  for (const p of puntajes) {
    const rubro = rubroPorId.get(p.rubroVersionId);
    if (!rubro || !rubro.evaluable || !sujetoPorId.has(p.sujetoId)) continue;
    if (hijosPorPadre.has(p.rubroVersionId)) continue; // D25: padre nunca recibe nota manual
    registrarScore(p.rubroVersionId, p.sujetoId, Number(p.valor));
  }

  // 2. Roll-up recursivo de rubros padre (suma de hijos — D25 / AGENTS.md §2)
  const resueltos = new Set();
  function resolverPadre(rubroId) {
    if (resueltos.has(rubroId)) return;
    resueltos.add(rubroId);
    const hijos = hijosPorPadre.get(rubroId);
    if (!hijos?.length) return;
    for (const hijoId of hijos) resolverPadre(hijoId);
    const sujetosEnHijos = new Set();
    for (const hijoId of hijos) {
      for (const sId of sujetosPorRubro.get(hijoId) ?? []) sujetosEnHijos.add(sId);
    }
    for (const sId of sujetosEnHijos) {
      let suma = 0;
      for (const hijoId of hijos) suma += artistico.get(claveRS(hijoId, sId)) ?? 0;
      registrarScore(rubroId, sId, suma);
    }
  }
  for (const r of rubros) resolverPadre(r.id);

  return clasificar({ comparsas, rubros, sujetoPorId, hijosPorPadre, sujetosPorRubro, artistico, penalizaciones, parametros });
}

function incompleto() {
  throw new ErrorCalculo("filas_incompletas", "Faltan filas o hay datos inconsistentes en las noches puntuables.");
}

function seleccionPendiente() {
  throw new ErrorCalculo("seleccion_pendiente", "Revisá la configuración: solo el fijo general Carro Alegórico admite varias estructuras por comparsa. La Carroza de Reina se computa por separado.");
}

// Una unidad es 1/(100 * noches válidas) puntos. Notas, descuentos y promedios
// son enteros en esa escala, incluso cuando el divisor es tres.
export function calcularResultados2027({ comparsas, sujetos, rubros, puntajes, noches, penalizaciones, parametros }) {
  const cantidad = noches.length;
  if (!cantidad || cantidad > 3 || new Set(noches).size !== cantidad || !puntajes.length) incompleto();
  const escala = 100 * cantidad;
  const { rubroPorId, hijosPorPadre } = jerarquia(rubros);
  const sujetoPorId = new Map(sujetos.map((s) => [s.id, s]));
  const raices = rubros.filter((r) => !r.padreId);
  const estructuras = new Set(["CARRO", "CARROZA_REINA"]);
  for (const tipo of estructuras) {
    if (raices.filter((r) => r.sumaAComparsa && r.tipoSujeto === tipo).length > 1) seleccionPendiente();
  }
  const raizPorId = new Map();
  for (const rubro of rubros) {
    let raiz = rubro;
    const vistos = new Set();
    while (raiz.padreId) {
      if (vistos.has(raiz.id)) incompleto();
      vistos.add(raiz.id);
      raiz = rubroPorId.get(raiz.padreId);
      if (!raiz) incompleto();
    }
    if (!["FIJO_INDIVIDUAL", "FIJO_GENERAL", "ALEATORIO"].includes(raiz.modalidadCalculo)
        || (raiz.modalidadCalculo === "FIJO_GENERAL" && !raiz.sumaAComparsa)
        || (raiz.modalidadCalculo === "ALEATORIO" && raiz.sumaAComparsa)) incompleto();
    if (raiz.sumaAComparsa && (estructuras.has(raiz.tipoSujeto) || estructuras.has(rubro.tipoSujeto))
        && (raiz.modalidadCalculo !== "FIJO_GENERAL" || rubro.tipoSujeto !== raiz.tipoSujeto)) seleccionPendiente();
    if (raiz.reinaInfantil && (raiz.modalidadCalculo !== "FIJO_INDIVIDUAL" || rubro.tipoSujeto !== "PERSONA"
        || !hijosPorPadre.has(raiz.id) || hijosPorPadre.get(raiz.id).length > 2
        || (rubro !== raiz && rubro.padreId !== raiz.id))) incompleto();
    raizPorId.set(rubro.id, raiz);
  }

  const filas = new Map();
  const grupos = new Map();
  const sujetosPorRubro = new Map();
  const fijos = new Map();
  const reinasInfantiles = new Map();
  for (const p of puntajes) {
    const hoja = rubroPorId.get(p.rubroVersionId);
    const sujeto = sujetoPorId.get(p.sujetoId);
    const indice = noches.indexOf(p.nocheId);
    const valor = Number(p.valor);
    if (indice < 0 || !hoja?.evaluable || hijosPorPadre.has(hoja.id) || !sujeto
        || !Number.isInteger(valor) || valor < 0 || valor > 5 || (valor === 0) !== p.noPresentado) incompleto();
    const raiz = raizPorId.get(hoja.id);
    if (raiz.reinaInfantil) {
      const clave = `${raiz.id}:${sujeto.comparsaId}`;
      if (sujeto.tipoSujeto !== "PERSONA"
          || (reinasInfantiles.has(clave) && reinasInfantiles.get(clave) !== sujeto.id)) incompleto();
      reinasInfantiles.set(clave, sujeto.id);
    }
    if (raiz.sumaAComparsa) {
      const clave = `${raiz.id}:${sujeto.comparsaId}`;
      if ((estructuras.has(raiz.tipoSujeto) || estructuras.has(sujeto.tipoSujeto))
          && sujeto.tipoSujeto !== raiz.tipoSujeto) incompleto();
      if (raiz.tipoSujeto !== "CARRO" && fijos.has(clave) && fijos.get(clave) !== sujeto.id) seleccionPendiente();
      fijos.set(clave, sujeto.id);
    }
    if (!filas.has(p.filaId)) filas.set(p.filaId, new Set());
    filas.get(p.filaId).add(indice);
    const k = claveRS(raiz.id, sujeto.id);
    // §417: cada traje conserva su serie completa para la misma candidata.
    const serie = raiz.reinaInfantil ? hoja.id : raiz.id;
    if (!grupos.has(k)) grupos.set(k, new Map());
    const series = grupos.get(k);
    if (!series.has(serie)) series.set(serie, Array(cantidad).fill(0));
    series.get(serie)[indice] += valor;
    if (!sujetosPorRubro.has(raiz.id)) sujetosPorRubro.set(raiz.id, new Set());
    sujetosPorRubro.get(raiz.id).add(sujeto.id);
  }
  for (const presentes of filas.values()) if (presentes.size !== cantidad) incompleto();

  const artistico = new Map();
  const detalles = new Map();
  for (const r of raices) {
    const divisor = r.modalidadCalculo === "FIJO_GENERAL" ? 1 : cantidad;
    for (const id of sujetosPorRubro.get(r.id) ?? []) {
      const k = claveRS(r.id, id);
      const series = [...grupos.get(k)].map(([rubroId, totales]) => ({
        rubroId, suma: totales.reduce((a, b) => a + b, 0),
        noches: noches.map((nocheId, i) => ({ nocheId, total: totales[i] })),
      })).sort((a, b) => b.suma - a.suma || a.rubroId.localeCompare(b.rubroId));
      const { suma, noches: totalesNocturnos } = series[0];
      artistico.set(k, suma * (escala / divisor));
      detalles.set(k, {
        modalidadCalculo: r.modalidadCalculo, divisor, suma,
        noches: totalesNocturnos, ...(r.reinaInfantil ? { trajes: series } : {}),
      });
    }
  }
  const descuentos = penalizaciones.map((p) => ({
    ...p, puntosDescuento: Math.round(Number(p.puntosDescuento) * 100) * cantidad,
  }));
  const resultado = clasificar({ comparsas, rubros: raices, sujetoPorId, hijosPorPadre,
    sujetosPorRubro, artistico, penalizaciones: descuentos, parametros, soloMejorCarro: true });

  // Solo después de clasificar: redondeo de mitades hacia arriba para mostrar.
  const mostrar = (unidades) => Math.floor((2 * unidades + cantidad) / (2 * cantidad)) / 100;
  for (const r of resultado.resultadosRubroSujeto) {
    r.detalle = { ...detalles.get(claveRS(r.rubroVersionId, r.sujetoId)), netoUnidades: r.puntajeNeto, escala };
    for (const campo of ["puntajeArtistico", "descuentoRubro", "puntajeNeto"]) r[campo] = mostrar(r[campo]);
  }
  for (const c of resultado.resultadosComparsa) {
    c.detalle.totalUnidades = c.puntajeTotal;
    c.detalle.escala = escala;
    for (const aporte of [...c.detalle.rubros, ...c.detalle.carrosComputados]) {
      aporte.unidades = aporte.puntaje;
      aporte.puntaje = mostrar(aporte.puntaje);
    }
    for (const campo of ["puntajeFijos", "puntajeNominativos", "puntajeCarros", "descuentoRubros", "descuentoGeneral", "puntajeTotal"]) {
      c[campo] = mostrar(c[campo]);
    }
  }
  for (const e of resultado.empates) e.puntajeEmpatado = mostrar(e.puntajeEmpatado);
  return resultado;
}

function clasificar({ comparsas, rubros, sujetoPorId, hijosPorPadre, sujetosPorRubro, artistico, penalizaciones, parametros, soloMejorCarro = false }) {
  // 3. Penalizaciones activas agrupadas
  const descuentoBateria = new Map(); // `${comparsaId}:${rubroId}` -> number
  const descuentoGeneralPorComparsa = new Map();
  const descalificadaPorComparsa = new Set();
  for (const pen of penalizaciones) {
    if (pen.impidePremiosComparsa) {
      descalificadaPorComparsa.add(pen.comparsaId);
    } else if (pen.tipo === "EXCESO_SHOW_BATERIA" && pen.rubroVersionId) {
      const k = `${pen.comparsaId}:${pen.rubroVersionId}`;
      descuentoBateria.set(k, round2((descuentoBateria.get(k) ?? 0) + Number(pen.puntosDescuento)));
    } else if (pen.tipo === "RETRASO_INGRESO" || pen.tipo === "RETRASO_SALIDA") {
      descuentoGeneralPorComparsa.set(
        pen.comparsaId,
        round2((descuentoGeneralPorComparsa.get(pen.comparsaId) ?? 0) + Number(pen.puntosDescuento)),
      );
    }
  }

  const cacheDescuentoBateria = new Map();
  function descuentoBateriaEfectivo(comparsaId, rubroId, visitados = new Set()) {
    const cacheKey = `${comparsaId}:${rubroId}`;
    if (cacheDescuentoBateria.has(cacheKey)) return cacheDescuentoBateria.get(cacheKey);
    if (visitados.has(rubroId)) return 0;
    visitados.add(rubroId);
    let total = descuentoBateria.get(cacheKey) ?? 0;
    for (const hijoId of hijosPorPadre.get(rubroId) ?? []) {
      total = round2(total + descuentoBateriaEfectivo(comparsaId, hijoId, visitados));
    }
    cacheDescuentoBateria.set(cacheKey, total);
    return total;
  }

  // 4. Resultados y ranking por rubro evaluable (o padre con hijos evaluables)
  const netoPorRS = new Map(); // `${rubroId}:${sujetoId}` -> { artistico, descuento, neto, comparsaId }
  const resultadosRubroSujeto = [];
  const empates = [];

  for (const rubro of rubros) {
    const sIds = [...(sujetosPorRubro.get(rubro.id) ?? [])];
    if (sIds.length === 0) continue;
    const candidatos = sIds.map((sId) => {
      const sujeto = sujetoPorId.get(sId);
      const art = artistico.get(claveRS(rubro.id, sId)) ?? 0;
      const desc = descuentoBateriaEfectivo(sujeto.comparsaId, rubro.id);
      const neto = round2(Math.max(0, art - desc));
      netoPorRS.set(claveRS(rubro.id, sId), { artistico: art, descuento: desc, neto, comparsaId: sujeto.comparsaId });
      return {
        rubroVersionId: rubro.id,
        sujetoId: sId,
        comparsaId: sujeto.comparsaId,
        puntajeArtistico: art,
        descuentoRubro: desc,
        puntajeNeto: neto,
        claveOrden: sId,
      };
    });
    const rankeados = asignarPosiciones(candidatos, "puntajeNeto");
    for (const item of rankeados) {
      resultadosRubroSujeto.push({
        rubroVersionId: item.rubroVersionId,
        sujetoId: item.sujetoId,
        comparsaId: item.comparsaId,
        puntajeArtistico: item.puntajeArtistico,
        descuentoRubro: item.descuentoRubro,
        puntajeNeto: item.puntajeNeto,
        posicion: item.posicion,
        empatado: item.empatado,
      });
    }
    if (!rubro.padreId) {
      const puestosPremiados = Math.max(1, Number(rubro.puestosPremiados ?? 1));
      const porPosicion = new Map();
      for (const item of rankeados) {
        if (item.posicion > puestosPremiados) continue;
        if (!porPosicion.has(item.posicion)) porPosicion.set(item.posicion, []);
        porPosicion.get(item.posicion).push(item);
      }
      for (const [pos, grupo] of [...porPosicion.entries()].sort((a, b) => a[0] - b[0])) {
        if (grupo.length >= 2) {
          empates.push({
            ambito: "RUBRO",
            rubroVersionId: rubro.id,
            posicionEmpatada: pos,
            puntajeEmpatado: grupo[0].puntajeNeto,
            candidatosIds: grupo.map((x) => x.sujetoId),
          });
        }
      }
    }
  }

  // 5. Resultado general de comparsas (D24 + A10 + D14)
  const rubrosRaizComparsa = rubros.filter(
    (r) => !r.padreId && r.sumaAComparsa && !r.reinaInfantil
      && r.tipoRubro !== "ALEATORIO" && (r.evaluable || hijosPorPadre.has(r.id)),
  );
  const categoriasElegibles = new Set(parametros.categoriasGenerales);
  const comparsasElegibles = comparsas.filter((c) => categoriasElegibles.has(c.categoria));

  const calculadas = comparsasElegibles.map((comparsa) => {
    let puntajeFijos = 0;
    let puntajeNominativos = 0;
    let descuentoRubros = 0;
    let descuentoCarros = 0;
    const carrosTotales = new Map(); // sujetoId -> total artístico
    const detalleRubros = [];

    for (const rubro of rubrosRaizComparsa) {
      const filasComparsa = [...(sujetosPorRubro.get(rubro.id) ?? [])]
        .filter((sId) => sujetoPorId.get(sId)?.comparsaId === comparsa.id)
        .map((sId) => ({ sId, ...netoPorRS.get(claveRS(rubro.id, sId)) }));

      if (filasComparsa.length === 0) continue;

      const descRubroComparsa = descuentoBateriaEfectivo(comparsa.id, rubro.id);
      descuentoRubros = round2(descuentoRubros + descRubroComparsa);

      if (rubro.tipoSujeto === "CARRO") {
        descuentoCarros = round2(descuentoCarros + descRubroComparsa);
        for (const f of filasComparsa) {
          carrosTotales.set(f.sId, round2((carrosTotales.get(f.sId) ?? 0) + f.artistico));
        }
      } else if (rubro.tipoRubro === "NOMINATIVO") {
        const mejor = Math.max(...filasComparsa.map((f) => f.neto));
        puntajeNominativos = round2(puntajeNominativos + mejor);
        detalleRubros.push({ rubroId: rubro.id, codigo: rubro.codigo, modo: "MEJOR_NOMINATIVO", puntaje: mejor });
      } else {
        // Rubro fijo (tipo_rubro NULL): suma neta; si hubiera múltiples sujetos con batería descontada se aplica una sola vez
        const sumaArt = round2(filasComparsa.reduce((acc, f) => acc + f.artistico, 0));
        const netoRubro = round2(Math.max(0, sumaArt - descRubroComparsa));
        puntajeFijos = round2(puntajeFijos + netoRubro);
        detalleRubros.push({ rubroId: rubro.id, codigo: rubro.codigo, modo: "FIJO", puntaje: netoRubro });
      }
    }

    const carrosOrdenados = [...carrosTotales.entries()]
      .map(([sujetoId, puntaje]) => ({ sujetoId, puntaje }))
      .sort((a, b) => (b.puntaje - a.puntaje) || a.sujetoId.localeCompare(b.sujetoId));
    const carrosComputados = carrosOrdenados.slice(0, soloMejorCarro ? 1 : parametros.maxCarrosComparsa);
    // En 2027 el máximo aporta una vez. El orden de UUID no adjudica un empate.
    if (soloMejorCarro && carrosOrdenados.length > 1 && carrosOrdenados[0].puntaje === carrosOrdenados[1].puntaje) {
      const { puntaje } = carrosOrdenados[0];
      const candidatosIds = carrosOrdenados.filter((c) => c.puntaje === puntaje).map((c) => c.sujetoId);
      carrosComputados[0] = { sujetoId: null, candidatosIds, puntaje };
    }
    const puntajeCarros = round2(Math.max(0, carrosComputados.reduce((acc, c) => acc + c.puntaje, 0) - descuentoCarros));

    const descuentoGeneral = descuentoGeneralPorComparsa.get(comparsa.id) ?? 0;
    const puntajeTotal = round2(Math.max(0, puntajeFijos + puntajeNominativos + puntajeCarros - descuentoGeneral));
    const descalificadaComparsa = descalificadaPorComparsa.has(comparsa.id);

    return {
      comparsaId: comparsa.id,
      categoria: comparsa.categoria,
      puntajeFijos,
      puntajeNominativos,
      puntajeCarros,
      descuentoRubros,
      descuentoGeneral,
      puntajeTotal,
      descalificadaComparsa,
      claveOrden: comparsa.id,
      detalle: { rubros: detalleRubros, carrosComputados },
    };
  });

  const habilitadas = asignarPosiciones(
    calculadas.filter((c) => !c.descalificadaComparsa),
    "puntajeTotal",
  );
  const descalificadas = calculadas
    .filter((c) => c.descalificadaComparsa)
    .sort((a, b) => a.claveOrden.localeCompare(b.claveOrden))
    .map((c) => ({ ...c, posicion: null, empatado: false }));

  const resultadosComparsa = [...habilitadas, ...descalificadas].map(({ claveOrden: _k, ...resto }) => resto);
  const lideresComparsa = habilitadas.filter((c) => c.posicion === 1);
  if (lideresComparsa.length >= 2) {
    empates.push({
      ambito: "COMPARSA",
      rubroVersionId: null,
      posicionEmpatada: 1,
      puntajeEmpatado: lideresComparsa[0].puntajeTotal,
      candidatosIds: lideresComparsa.map((c) => c.comparsaId),
    });
  }

  return { resultadosComparsa, resultadosRubroSujeto, empates };
}
