import { analizarEstructuraCalculo } from "./precondiciones-calculo.js";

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
  if (!cantidad || new Set(noches).size !== cantidad || !puntajes.length) incompleto();
  const escala = 100 * cantidad;
  const { rubroPorId, hijosPorPadre } = jerarquia(rubros);
  const sujetoPorId = new Map(sujetos.map((s) => [s.id, s]));
  const raices = rubros.filter((r) => !r.padreId);
  const estructuras = new Set(["CARRO", "CARROZA_REINA"]);
  const { hallazgos, raizPorId } = analizarEstructuraCalculo(rubros);
  if (hallazgos.length) {
    if (hallazgos[0].codigo === "seleccion_pendiente") seleccionPendiente();
    incompleto();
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

// ---------------------------------------------------------------------------
// Aritmética racional exacta (BigInt) y motor Goya 2027 V2.3 (P3)
// ---------------------------------------------------------------------------

function absBig(x) {
  return x < 0n ? -x : x;
}

function gcdBig(a, b) {
  let x = absBig(a);
  let y = absBig(b);
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0n ? 1n : x;
}

function rat(num, den = 1n) {
  const n0 = BigInt(num);
  const d0 = BigInt(den);
  if (d0 === 0n) throw new ErrorCalculo("filas_incompletas", "Divisor nulo en cálculo exacto.");
  const sign = d0 < 0n ? -1n : 1n;
  const n = n0 * sign;
  const d = d0 * sign;
  if (n === 0n) return { num: 0n, den: 1n };
  const g = gcdBig(n, d);
  return { num: n / g, den: d / g };
}

const ratZero = rat(0n, 1n);

function ratAdd(a, b) {
  return rat(a.num * b.den + b.num * a.den, a.den * b.den);
}

function ratSub(a, b) {
  return rat(a.num * b.den - b.num * a.den, a.den * b.den);
}

function ratDivInt(a, divisor) {
  return rat(a.num, a.den * BigInt(divisor));
}

function ratMulInt(a, factor) {
  return rat(a.num * BigInt(factor), a.den);
}

function ratCmp(a, b) {
  const izq = a.num * b.den;
  const der = b.num * a.den;
  return izq < der ? -1 : izq > der ? 1 : 0;
}

function ratMax(a, b) {
  return ratCmp(a, b) >= 0 ? a : b;
}

function ratMaxZero(a) {
  return ratCmp(a, ratZero) >= 0 ? a : ratZero;
}

function decimalToRat(valor) {
  const texto = String(valor ?? 0).trim();
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(texto);
  if (match) {
    const [, signo, entero, dec = ""] = match;
    const den = 10n ** BigInt(dec.length);
    const num = BigInt(`${signo}${entero}${dec}`);
    return rat(num, den);
  }
  const num = Math.round(Number(valor) * 100);
  if (!Number.isFinite(num)) return ratZero;
  return rat(BigInt(num), 100n);
}

// Trunca exactamente a 2 decimales sin redondear (clampa en 0 si es negativo).
export function truncarRacional2(numOrRat, den = 1n) {
  const r = typeof numOrRat === "object" && numOrRat !== null && "num" in numOrRat
    ? rat(numOrRat.num, numOrRat.den)
    : rat(numOrRat, den);
  if (r.num <= 0n) return { centavos: 0n, numero: 0 };
  const centavos = (r.num * 100n) / r.den;
  return { centavos, numero: Number(centavos) / 100 };
}

function ratJson(r) {
  return { num: r.num.toString(), den: r.den.toString() };
}

const SELECCIONES_NOMINADO_C1 = new Set(["MEJOR_POR_NOCHE", "MEJOR_PROMEDIO_FINAL"]);
const ACUMULACIONES_IND_C1 = new Set(["PROMEDIO_NOCHES", "SUMA_NOCHES"]);
const CRITERIOS_DESEMPATE_C4 = new Set(["NETO", "BRUTO"]);
const PUESTO_DERIVADO_REINA = {
  1: "Reina del Carnaval",
  2: "Primera Princesa",
  3: "Segunda Princesa",
};

function validarEscenarioC1(parametros) {
  const escenario = parametros?.escenarioC1;
  if (!escenario || typeof escenario !== "object"
      || !SELECCIONES_NOMINADO_C1.has(escenario.seleccionNominado)
      || !ACUMULACIONES_IND_C1.has(escenario.acumulacionIndividuales)) {
    throw new ErrorCalculo(
      "regla_pendiente_c1",
      "El motor GOYA_2027_V2_3 requiere especificar el escenario C1 ratificado.",
    );
  }
  const criterioDesempateGenerales = parametros?.criterioDesempateGenerales ?? "NETO";
  if (!CRITERIOS_DESEMPATE_C4.has(criterioDesempateGenerales)) {
    throw new ErrorCalculo("filas_incompletas", "Criterio de desempate por generales inválido.");
  }
  return {
    seleccionNominado: escenario.seleccionNominado,
    acumulacionIndividuales: escenario.acumulacionIndividuales,
    criterioDesempateGenerales,
  };
}

function raizDe(rubroPorId, rubro) {
  let actual = rubro;
  const vistos = new Set();
  while (actual?.padreId) {
    if (vistos.has(actual.id)) incompleto();
    vistos.add(actual.id);
    actual = rubroPorId.get(actual.padreId);
  }
  if (!actual) incompleto();
  return actual;
}

function asignarPosicionesBig(lista, campoCents) {
  const ordenada = [...lista].sort((a, b) => (
    a[campoCents] > b[campoCents] ? -1 : a[campoCents] < b[campoCents] ? 1 : a.claveOrden.localeCompare(b.claveOrden)
  ));
  const conteos = new Map();
  for (const item of ordenada) {
    const k = item[campoCents].toString();
    conteos.set(k, (conteos.get(k) ?? 0) + 1);
  }
  let posicion = 0;
  let previo = null;
  return ordenada.map((item, idx) => {
    if (previo === null || item[campoCents] !== previo) {
      posicion = idx + 1;
      previo = item[campoCents];
    }
    const empatado = (conteos.get(item[campoCents].toString()) ?? 0) > 1;
    return { ...item, posicion, empatado };
  });
}

export function calcularResultados2027V23({
  comparsas,
  sujetos,
  rubros,
  puntajes,
  noches,
  penalizaciones = [],
  sustituciones = [],
  parametros,
}) {
  const { seleccionNominado, acumulacionIndividuales, criterioDesempateGenerales } = validarEscenarioC1(parametros);
  const cantidad = Array.isArray(noches) ? noches.length : 0;
  if (!cantidad || new Set(noches).size !== cantidad || !Array.isArray(puntajes) || !puntajes.length) incompleto();
  if ((parametros?.nochesSuspendidas ?? 0) > 0 && parametros?.divisorNochesSuspendidasC3 !== "NOCHES_VALIDAS") {
    throw new ErrorCalculo(
      "regla_pendiente_c3",
      "Hay jornadas competitivas suspendidas. El divisor sin tres jornadas válidas requiere resolución C3.",
    );
  }

  const { rubroPorId, hijosPorPadre } = jerarquia(rubros);
  const sujetoPorId = new Map(sujetos.map((s) => [s.id, s]));
  const raices = rubros.filter((r) => !r.padreId);
  const raizPorId = new Map(rubros.map((r) => [r.id, raizDe(rubroPorId, r)]));
  const estructuras = new Set(["CARRO", "CARROZA_REINA"]);

  // Validar que una comparsa no tenga dos carrozas de reina ni estructuras mezcladas.
  const fijosCarroza = new Map();
  const reinasInfantiles = new Map();
  const filasPresencia = new Map();
  const nochesAusentesPorRS = new Map(); // `${raizId}:${sujetoId}` -> Set(nocheId)
  const nochesSustituidasPorRS = new Map(); // `${raizId}:${sujetoId}` -> Set(nocheId)
  for (const sub of sustituciones) {
    if (!noches.includes(sub.nocheId)) continue;
    const raizSub = raizPorId.get(sub.rubroVersionId);
    if (!raizSub) continue;
    const kSub = `${raizSub.id}:${sub.titularSujetoId}`;
    if (!nochesSustituidasPorRS.has(kSub)) nochesSustituidasPorRS.set(kSub, new Set());
    nochesSustituidasPorRS.get(kSub).add(sub.nocheId);
  }
  // Mapas de trabajo:
  // hojaNotas: `${hojaId}:${sujetoId}:${nocheIdx}` -> { suma: bigint, cant: bigint }
  const hojaNotas = new Map();
  const sujetosPorRaiz = new Map();
  const sujetosPorRaizNoche = new Map(); // `${raizId}:${nocheIdx}` -> Set(sujetoId)
  const hojasPorRaizNocheSujeto = new Map(); // `${raizId}:${sujetoId}:${nocheIdx}` -> Map(hojaId -> {suma, cant})

  const registrar = (hoja, raiz, sujeto, indice, valor) => {
    const kHN = `${hoja.id}:${sujeto.id}:${indice}`;
    const prev = hojaNotas.get(kHN) ?? { suma: 0n, cant: 0n };
    prev.suma += BigInt(valor);
    prev.cant += 1n;
    hojaNotas.set(kHN, prev);

    if (!sujetosPorRaiz.has(raiz.id)) sujetosPorRaiz.set(raiz.id, new Set());
    sujetosPorRaiz.get(raiz.id).add(sujeto.id);

    const kRN = `${raiz.id}:${indice}`;
    if (!sujetosPorRaizNoche.has(kRN)) sujetosPorRaizNoche.set(kRN, new Set());
    sujetosPorRaizNoche.get(kRN).add(sujeto.id);

    const kRSN = `${raiz.id}:${sujeto.id}:${indice}`;
    if (!hojasPorRaizNocheSujeto.has(kRSN)) hojasPorRaizNocheSujeto.set(kRSN, new Map());
    const porHoja = hojasPorRaizNocheSujeto.get(kRSN);
    const prevH = porHoja.get(hoja.id) ?? { suma: 0n, cant: 0n };
    prevH.suma += BigInt(valor);
    prevH.cant += 1n;
    porHoja.set(hoja.id, prevH);
  };

  for (const p of puntajes) {
    const hoja = rubroPorId.get(p.rubroVersionId);
    const sujeto = sujetoPorId.get(p.sujetoId);
    const indice = noches.indexOf(p.nocheId);
    const valor = Number(p.valor);
    if (indice < 0 || !hoja?.evaluable || hijosPorPadre.has(hoja.id) || !sujeto
        || !Number.isInteger(valor) || valor < 0 || valor > 5 || (valor === 0) !== Boolean(p.noPresentado)) {
      incompleto();
    }
    const raiz = raizPorId.get(hoja.id);
    if (raiz.tipoSujeto === "CARROZA_REINA" && raiz.sumaAComparsa) {
      const k = `${raiz.id}:${sujeto.comparsaId}`;
      if (sujeto.tipoSujeto !== "CARROZA_REINA") incompleto();
      if (fijosCarroza.has(k) && fijosCarroza.get(k) !== sujeto.id) seleccionPendiente();
      fijosCarroza.set(k, sujeto.id);
    }
    if (raiz.sumaAComparsa && (estructuras.has(raiz.tipoSujeto) || estructuras.has(sujeto.tipoSujeto))
        && sujeto.tipoSujeto !== raiz.tipoSujeto) {
      incompleto();
    }
    if (raiz.reinaInfantil) {
      const k = `${raiz.id}:${sujeto.comparsaId}`;
      if (sujeto.tipoSujeto !== "PERSONA" || (reinasInfantiles.has(k) && reinasInfantiles.get(k) !== sujeto.id)) {
        incompleto();
      }
      reinasInfantiles.set(k, sujeto.id);
    }
    if (!filasPresencia.has(p.filaId)) filasPresencia.set(p.filaId, new Set());
    filasPresencia.get(p.filaId).add(indice);
    if (p.noPresentado === true) {
      const kAus = `${raiz.id}:${sujeto.id}`;
      if (!nochesAusentesPorRS.has(kAus)) nochesAusentesPorRS.set(kAus, new Set());
      nochesAusentesPorRS.get(kAus).add(p.nocheId);
    }
    registrar(hoja, raiz, sujeto, indice, valor);
  }
  for (const presentes of filasPresencia.values()) {
    if (presentes.size !== cantidad) incompleto();
  }

  // Penalizaciones activas agrupadas (una sola vez por raíz o por comparsa).
  const descuentoPorComparsaRaiz = new Map(); // `${comparsaId}:${raizId}` -> rat
  const descuentoGeneralPorComparsa = new Map(); // comparsaId -> rat
  const descalificadaPorComparsa = new Set();
  for (const pen of penalizaciones) {
    if (pen.impidePremiosComparsa) {
      descalificadaPorComparsa.add(pen.comparsaId);
    } else if (pen.tipo === "EXCESO_SHOW_BATERIA" && pen.rubroVersionId) {
      const raizPen = raizPorId.get(pen.rubroVersionId);
      if (raizPen) {
        const k = `${pen.comparsaId}:${raizPen.id}`;
        descuentoPorComparsaRaiz.set(k, ratAdd(descuentoPorComparsaRaiz.get(k) ?? ratZero, decimalToRat(pen.puntosDescuento)));
      }
    } else if (pen.tipo === "RETRASO_INGRESO" || pen.tipo === "RETRASO_SALIDA") {
      descuentoGeneralPorComparsa.set(
        pen.comparsaId,
        ratAdd(descuentoGeneralPorComparsa.get(pen.comparsaId) ?? ratZero, decimalToRat(pen.puntosDescuento)),
      );
    }
  }

  const raizCoreo = raices.find((r) => r.codigo === "coreografia") ?? null;
  const raizComision = raices.find((r) => r.codigo === "comision_de_frente") ?? null;
  const raizMejorGrupo = raices.find((r) => r.codigo === "mejor_grupo") ?? null;

  const sumaNotasSujetoRaizNoche = (raizId, sujetoId, indice) => {
    const porHoja = hojasPorRaizNocheSujeto.get(`${raizId}:${sujetoId}:${indice}`);
    if (!porHoja) return { suma: 0n, cant: 0n };
    let suma = 0n;
    let cant = 0n;
    for (const acc of porHoja.values()) {
      suma += acc.suma;
      cant += acc.cant;
    }
    return { suma, cant };
  };

  // 1. Rankings de premios individuales, aleatorios e infantiles (sin mezclar personas distintas).
  const resultadosRubroSujeto = [];
  const empates = [];

  for (const rubro of raices) {
    if (rubro.modalidadCalculo === "FIJO_GENERAL") continue;
    const sIds = [...(sujetosPorRaiz.get(rubro.id) ?? [])];
    if (!sIds.length) continue;

    const candidatos = sIds.map((sId) => {
      const sujeto = sujetoPorId.get(sId);
      let artistico = ratZero;
      let trajesDetalle = null;

      if (rubro.reinaInfantil) {
        const hijos = hijosPorPadre.get(rubro.id) ?? [];
        const series = [];
        for (const hijoId of hijos) {
          let sumaMedias = ratZero;
          const nochesTraje = [];
          for (let i = 0; i < cantidad; i += 1) {
            const acc = hojaNotas.get(`${hijoId}:${sId}:${i}`) ?? { suma: 0n, cant: 0n };
            const promNoche = acc.cant > 0n ? rat(acc.suma, acc.cant) : ratZero;
            sumaMedias = ratAdd(sumaMedias, promNoche);
            nochesTraje.push({ nocheId: noches[i], promedio: truncarRacional2(promNoche).numero });
          }
          const promTraje = ratDivInt(sumaMedias, cantidad);
          series.push({ rubroId: hijoId, promedio: promTraje, promedioTruncado: truncarRacional2(promTraje).numero, noches: nochesTraje });
        }
        series.sort((a, b) => ratCmp(b.promedio, a.promedio) || a.rubroId.localeCompare(b.rubroId));
        artistico = series[0]?.promedio ?? ratZero;
        trajesDetalle = series.map((s) => ({ rubroId: s.rubroId, promedio: s.promedioTruncado, noches: s.noches }));
      } else {
        let sumaMedias = ratZero;
        for (let i = 0; i < cantidad; i += 1) {
          const acc = sumaNotasSujetoRaizNoche(rubro.id, sId, i);
          const promNoche = acc.cant > 0n ? rat(acc.suma, acc.cant) : ratZero;
          sumaMedias = ratAdd(sumaMedias, promNoche);
        }
        artistico = ratDivInt(sumaMedias, cantidad);
      }

      const desc = descuentoPorComparsaRaiz.get(`${sujeto.comparsaId}:${rubro.id}`) ?? ratZero;
      const neto = ratMaxZero(ratSub(artistico, desc));
      const netoTrunc = truncarRacional2(neto);
      const nochesAusentes = [...(nochesAusentesPorRS.get(`${rubro.id}:${sId}`) ?? [])].sort();
      const nochesSustituidas = [...(nochesSustituidasPorRS.get(`${rubro.id}:${sId}`) ?? [])].sort();
      const esPersona = sujeto.tipoSujeto === "PERSONA";
      const elegiblePremio = !esPersona || (nochesAusentes.length === 0 && nochesSustituidas.length === 0);
      const motivoInelegibilidad = elegiblePremio
        ? null
        : nochesSustituidas.length > 0
          ? "SUSTITUCION_EN_JORNADA"
          : "AUSENCIA_EN_JORNADA";
      return {
        rubroVersionId: rubro.id,
        sujetoId: sId,
        comparsaId: sujeto.comparsaId,
        puntajeArtistico: truncarRacional2(artistico).numero,
        descuentoRubro: truncarRacional2(desc).numero,
        puntajeNeto: netoTrunc.numero,
        netoCents: netoTrunc.centavos,
        elegiblePremio,
        motivoInelegibilidad,
        claveOrden: sId,
        detalle: {
          exacto: ratJson(neto),
          elegiblePremio,
          ...(motivoInelegibilidad ? { motivoInelegibilidad } : {}),
          ...(nochesAusentes.length ? { nochesAusentes } : {}),
          ...(nochesSustituidas.length ? { nochesSustituidas } : {}),
          ...(trajesDetalle ? { trajes: trajesDetalle } : {}),
        },
      };
    });

    const elegibles = asignarPosicionesBig(candidatos.filter((c) => c.elegiblePremio), "netoCents");
    const inelegibles = [...candidatos.filter((c) => !c.elegiblePremio)]
      .sort((a, b) => (a.netoCents > b.netoCents ? -1 : a.netoCents < b.netoCents ? 1 : a.claveOrden.localeCompare(b.claveOrden)))
      .map((item, idx) => ({ ...item, posicion: elegibles.length + idx + 1, empatado: false }));
    const rankeados = [...elegibles, ...inelegibles];
    for (const item of rankeados) {
      const puestoDerivado = item.elegiblePremio && rubro.codigo === "reina_del_carnaval"
        ? (PUESTO_DERIVADO_REINA[item.posicion] ?? null)
        : null;
      resultadosRubroSujeto.push({
        rubroVersionId: item.rubroVersionId,
        sujetoId: item.sujetoId,
        comparsaId: item.comparsaId,
        puntajeArtistico: item.puntajeArtistico,
        descuentoRubro: item.descuentoRubro,
        puntajeNeto: item.puntajeNeto,
        posicion: item.posicion,
        empatado: item.empatado,
        detalle: {
          ...item.detalle,
          ...(puestoDerivado ? { puestoDerivado } : {}),
        },
      });
    }

    const puestosPremiados = Math.max(1, Number(rubro.puestosPremiados ?? 1));
    const porPos = new Map();
    for (const item of elegibles) {
      if (item.posicion > puestosPremiados) continue;
      if (!porPos.has(item.posicion)) porPos.set(item.posicion, []);
      porPos.get(item.posicion).push(item);
    }
    for (const [pos, grupo] of [...porPos.entries()].sort((a, b) => a[0] - b[0])) {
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

  // 2. Aporte por comparsa (Generales + Individuales - Descuentos).
  const rubrosGenerales = raices.filter((r) => r.modalidadCalculo === "FIJO_GENERAL" && r.sumaAComparsa);
  const rubrosIndContribuyentes = raices.filter((r) => (
    !r.categoriaEsInfantil && !r.reinaInfantil
    && (
      (r.modalidadCalculo === "FIJO_INDIVIDUAL" && r.sumaAComparsa === true)
      || r.modalidadCalculo === "ALEATORIO"
    )
  ));

  const categoriasElegibles = new Set(parametros.categoriasGenerales);
  const comparsasElegibles = comparsas.filter((c) => categoriasElegibles.has(c.categoria));

  const calculadas = comparsasElegibles.map((comparsa) => {
    let generalesBruto = ratZero;
    let puntajeFijos = ratZero;
    let puntajeCarros = ratZero;
    let descuentoRubros = ratZero;
    let descuentoCarros = ratZero;
    const carrosPorNoche = [];
    const coreografiaReutilizacion = [];
    const detalleRubros = [];
    const nochesGenerales = noches.map((nocheId) => ({ nocheId, total: 0 }));

    for (const rubro of rubrosGenerales) {
      let brutoRubro = ratZero;
      if (rubro.tipoSujeto === "CARRO") {
        for (let i = 0; i < cantidad; i += 1) {
          const candidatosCarro = [...(sujetosPorRaizNoche.get(`${rubro.id}:${i}`) ?? [])]
            .filter((sId) => sujetoPorId.get(sId)?.comparsaId === comparsa.id)
            .map((sId) => ({ sujetoId: sId, suma: sumaNotasSujetoRaizNoche(rubro.id, sId, i).suma }))
            .sort((a, b) => (b.suma > a.suma ? 1 : b.suma < a.suma ? -1 : a.sujetoId.localeCompare(b.sujetoId)));
          if (!candidatosCarro.length) continue;
          const maxSuma = candidatosCarro[0].suma;
          const empatados = candidatosCarro.filter((c) => c.suma === maxSuma);
          const elegido = empatados.length === 1
            ? { nocheId: noches[i], sujetoId: empatados[0].sujetoId, puntaje: Number(maxSuma) }
            : {
                nocheId: noches[i],
                sujetoId: null,
                candidatosIds: empatados.map((e) => e.sujetoId),
                puntaje: Number(maxSuma),
              };
          carrosPorNoche.push(elegido);
          const aporte = rat(maxSuma, 1n);
          brutoRubro = ratAdd(brutoRubro, aporte);
          nochesGenerales[i].total += Number(maxSuma);
        }
        const descCarro = descuentoPorComparsaRaiz.get(`${comparsa.id}:${rubro.id}`) ?? ratZero;
        descuentoCarros = ratAdd(descuentoCarros, descCarro);
        descuentoRubros = ratAdd(descuentoRubros, descCarro);
        puntajeCarros = ratAdd(puntajeCarros, ratMaxZero(ratSub(brutoRubro, descCarro)));
        generalesBruto = ratAdd(generalesBruto, brutoRubro);
        continue;
      }

      if (raizCoreo && rubro.id === raizCoreo.id) {
        const hojasCoreo = hijosPorPadre.get(rubro.id) ?? [];
        for (let i = 0; i < cantidad; i += 1) {
          let totalNoche = 0n;
          const comisionEnRaiz = raizComision
            ? [...(sujetosPorRaizNoche.get(`${raizComision.id}:${i}`) ?? [])]
                .filter((sId) => sujetoPorId.get(sId)?.comparsaId === comparsa.id)
            : [];
          const grupoEnMejor = raizMejorGrupo
            ? [...(sujetosPorRaizNoche.get(`${raizMejorGrupo.id}:${i}`) ?? [])]
                .filter((sId) => sujetoPorId.get(sId)?.comparsaId === comparsa.id)
            : [];

          for (const hId of hojasCoreo) {
            const hoja = rubroPorId.get(hId);
            if (hoja.codigo === "coreografia_comision_de_frente" && comisionEnRaiz.length > 0) continue;
            if (hoja.codigo === "evolucion_de_grupos" && grupoEnMejor.length > 0) continue;
            for (const sId of sujetosPorRaizNoche.get(`${rubro.id}:${i}`) ?? []) {
              if (sujetoPorId.get(sId)?.comparsaId !== comparsa.id) continue;
              const acc = hojaNotas.get(`${hId}:${sId}:${i}`);
              if (acc) totalNoche += acc.suma;
            }
          }

          let comisionSuma = null;
          if (comisionEnRaiz.length > 0) {
            comisionSuma = 0n;
            for (const sId of comisionEnRaiz) {
              comisionSuma += sumaNotasSujetoRaizNoche(raizComision.id, sId, i).suma;
            }
            totalNoche += comisionSuma;
          }

          let grupoSeleccionadoId = null;
          let grupoCandidatosIds = null;
          let grupoSumaOriginal = null;
          if (grupoEnMejor.length > 0) {
            const evaluados = grupoEnMejor.map((sId) => {
              const acc = sumaNotasSujetoRaizNoche(raizMejorGrupo.id, sId, i);
              const prom = acc.cant > 0n ? rat(acc.suma, acc.cant) : ratZero;
              return { sujetoId: sId, prom, suma: acc.suma };
            }).sort((a, b) => ratCmp(b.prom, a.prom) || (b.suma > a.suma ? 1 : b.suma < a.suma ? -1 : a.sujetoId.localeCompare(b.sujetoId)));
            const mejorProm = evaluados[0].prom;
            const empatados = evaluados.filter((e) => ratCmp(e.prom, mejorProm) === 0);
            grupoSumaOriginal = empatados[0].suma;
            if (empatados.length === 1) grupoSeleccionadoId = empatados[0].sujetoId;
            else grupoCandidatosIds = empatados.map((e) => e.sujetoId);
            totalNoche += grupoSumaOriginal;
          }

          if (comisionSuma !== null || grupoSumaOriginal !== null) {
            coreografiaReutilizacion.push({
              nocheId: noches[i],
              ...(comisionSuma !== null ? { comisionSuma: Number(comisionSuma) } : {}),
              ...(grupoSumaOriginal !== null ? {
                grupoSeleccionadoId,
                ...(grupoCandidatosIds ? { grupoCandidatosIds } : {}),
                grupoSumaOriginal: Number(grupoSumaOriginal),
              } : {}),
            });
          }

          brutoRubro = ratAdd(brutoRubro, rat(totalNoche, 1n));
          nochesGenerales[i].total += Number(totalNoche);
        }
      } else {
        for (let i = 0; i < cantidad; i += 1) {
          let totalNoche = 0n;
          for (const sId of sujetosPorRaizNoche.get(`${rubro.id}:${i}`) ?? []) {
            if (sujetoPorId.get(sId)?.comparsaId !== comparsa.id) continue;
            totalNoche += sumaNotasSujetoRaizNoche(rubro.id, sId, i).suma;
          }
          brutoRubro = ratAdd(brutoRubro, rat(totalNoche, 1n));
          nochesGenerales[i].total += Number(totalNoche);
        }
      }

      const descRubro = descuentoPorComparsaRaiz.get(`${comparsa.id}:${rubro.id}`) ?? ratZero;
      descuentoRubros = ratAdd(descuentoRubros, descRubro);
      const netoRubro = ratMaxZero(ratSub(brutoRubro, descRubro));
      puntajeFijos = ratAdd(puntajeFijos, netoRubro);
      generalesBruto = ratAdd(generalesBruto, brutoRubro);
      detalleRubros.push({
        rubroId: rubro.id,
        codigo: rubro.codigo,
        modo: "FIJO_GENERAL",
        bruto: truncarRacional2(brutoRubro).numero,
        descuento: truncarRacional2(descRubro).numero,
        puntaje: truncarRacional2(netoRubro).numero,
      });
    }

    // Individuales contribuyentes (11 fijos + 11 aleatorios).
    const trazabilidadIndividuales = [];
    let individualesBruto = ratZero;
    const nochesIndividuales = noches.map((nocheId) => ({ nocheId, total: 0 }));

    for (const rubro of rubrosIndContribuyentes) {
      const sIds = [...(sujetosPorRaiz.get(rubro.id) ?? [])]
        .filter((sId) => sujetoPorId.get(sId)?.comparsaId === comparsa.id);
      if (!sIds.length) continue;

      if (parametros.trazarSimulacion) {
        trazabilidadIndividuales.push({
          rubroId: rubro.id,
          sujetos: sIds.map((sujetoId) => {
            let suma = ratZero;
            const detalleNoches = noches.map((nocheId, i) => {
              const acc = sumaNotasSujetoRaizNoche(rubro.id, sujetoId, i);
              const promedio = acc.cant > 0n ? rat(acc.suma, acc.cant) : ratZero;
              suma = ratAdd(suma, promedio);
              return { nocheId, promedio: truncarRacional2(promedio).numero, exacto: ratJson(promedio) };
            });
            const promedioFinal = ratDivInt(suma, cantidad);
            return { sujetoId, noches: detalleNoches, promedioFinal: truncarRacional2(promedioFinal).numero,
              exactoFinal: ratJson(promedioFinal) };
          }),
        });
      }

      let aporteRubro = ratZero;
      if (seleccionNominado === "MEJOR_POR_NOCHE") {
        let sumaMejores = ratZero;
        for (let i = 0; i < cantidad; i += 1) {
          let mejorNoche = ratZero;
          for (const sId of sIds) {
            const acc = sumaNotasSujetoRaizNoche(rubro.id, sId, i);
            const prom = acc.cant > 0n ? rat(acc.suma, acc.cant) : ratZero;
            mejorNoche = ratMax(mejorNoche, prom);
          }
          sumaMejores = ratAdd(sumaMejores, mejorNoche);
          nochesIndividuales[i].total += truncarRacional2(mejorNoche).numero;
        }
        aporteRubro = acumulacionIndividuales === "PROMEDIO_NOCHES"
          ? ratDivInt(sumaMejores, cantidad)
          : sumaMejores;
      } else {
        // MEJOR_PROMEDIO_FINAL
        let mejorPromedioFinal = ratZero;
        for (const sId of sIds) {
          let sumaNoches = ratZero;
          for (let i = 0; i < cantidad; i += 1) {
            const acc = sumaNotasSujetoRaizNoche(rubro.id, sId, i);
            const prom = acc.cant > 0n ? rat(acc.suma, acc.cant) : ratZero;
            sumaNoches = ratAdd(sumaNoches, prom);
          }
          const promFinal = ratDivInt(sumaNoches, cantidad);
          mejorPromedioFinal = ratMax(mejorPromedioFinal, promFinal);
        }
        aporteRubro = acumulacionIndividuales === "PROMEDIO_NOCHES"
          ? mejorPromedioFinal
          : ratMulInt(mejorPromedioFinal, cantidad);
      }

      individualesBruto = ratAdd(individualesBruto, aporteRubro);
      detalleRubros.push({
        rubroId: rubro.id,
        codigo: rubro.codigo,
        modo: rubro.modalidadCalculo,
        puntaje: truncarRacional2(aporteRubro).numero,
        exacto: ratJson(aporteRubro),
      });
    }

    // La sanción se informa completa, pero su excedente no afecta a otros rubros.
    const generalesNetoRubros = ratAdd(puntajeFijos, puntajeCarros);
    const totalBruto = ratAdd(generalesBruto, individualesBruto);
    const descuentoGeneral = descuentoGeneralPorComparsa.get(comparsa.id) ?? ratZero;
    const generalesDesempateNeto = ratMaxZero(ratSub(generalesNetoRubros, descuentoGeneral));
    const totalNetoExacto = ratMaxZero(ratSub(ratAdd(generalesNetoRubros, individualesBruto), descuentoGeneral));

    const totalTrunc = truncarRacional2(totalNetoExacto);
    const genDesempateRat = criterioDesempateGenerales === "BRUTO" ? generalesBruto : generalesDesempateNeto;
    const genDesempateTrunc = truncarRacional2(genDesempateRat);

    return {
      comparsaId: comparsa.id,
      categoria: comparsa.categoria,
      puntajeFijos: truncarRacional2(puntajeFijos).numero,
      puntajeNominativos: truncarRacional2(individualesBruto).numero,
      puntajeCarros: truncarRacional2(puntajeCarros).numero,
      descuentoRubros: truncarRacional2(descuentoRubros).numero,
      descuentoGeneral: truncarRacional2(descuentoGeneral).numero,
      puntajeTotal: totalTrunc.numero,
      puntajeTotalCents: totalTrunc.centavos,
      generalesDesempateCents: genDesempateTrunc.centavos,
      descalificadaComparsa: descalificadaPorComparsa.has(comparsa.id),
      claveOrden: comparsa.id,
      detalle: {
        ...(parametros.trazarSimulacion && { trazabilidadIndividuales }),
        generalesBruto: truncarRacional2(generalesBruto).numero,
        generalesNetoRubros: truncarRacional2(generalesNetoRubros).numero,
        generalesNeto: truncarRacional2(generalesNetoRubros).numero,
        generalesDesempateNeto: truncarRacional2(generalesDesempateNeto).numero,
        individualesBruto: truncarRacional2(individualesBruto).numero,
        totalBruto: truncarRacional2(totalBruto).numero,
        descuentoRubros: truncarRacional2(descuentoRubros).numero,
        descuentoGeneral: truncarRacional2(descuentoGeneral).numero,
        totalNetoExacto: ratJson(totalNetoExacto),
        totalTruncado: totalTrunc.numero,
        nochesGenerales,
        nochesIndividuales,
        carrosPorNoche,
        carrosComputados: carrosPorNoche,
        coreografiaReutilizacion,
        rubros: detalleRubros,
        desempatePorGenerales: null,
        escenarioC1: { seleccionNominado, acumulacionIndividuales, criterioDesempateGenerales },
      },
    };
  });

  // Ordenar por total truncado ANTES de desempatar.
  const habilitadas = calculadas
    .filter((c) => !c.descalificadaComparsa)
    .sort((a, b) => (
      a.puntajeTotalCents > b.puntajeTotalCents ? -1
        : a.puntajeTotalCents < b.puntajeTotalCents ? 1
          : a.claveOrden.localeCompare(b.claveOrden)
    ));

  const posicionadas = [];
  if (habilitadas.length > 0) {
    const topCents = habilitadas[0].puntajeTotalCents;
    const lideresTotal = habilitadas.filter((c) => c.puntajeTotalCents === topCents);
    let idxInicioResto = lideresTotal.length;

    if (lideresTotal.length >= 2) {
      const maxGen = lideresTotal.reduce((m, c) => (c.generalesDesempateCents > m ? c.generalesDesempateCents : m), 0n);
      const ganadoras = lideresTotal.filter((c) => c.generalesDesempateCents === maxGen);
      if (ganadoras.length === 1) {
        const ganadora = ganadoras[0];
        ganadora.detalle.desempatePorGenerales = {
          resuelto: true,
          criterio: criterioDesempateGenerales,
          generalesPropios: Number(ganadora.generalesDesempateCents) / 100,
        };
        posicionadas.push({ ...ganadora, posicion: 1, empatado: false });
        const otras = lideresTotal.filter((c) => c !== ganadora);
        otras.forEach((c) => {
          c.detalle.desempatePorGenerales = {
            resuelto: true,
            criterio: criterioDesempateGenerales,
            generalesPropios: Number(c.generalesDesempateCents) / 100,
          };
          posicionadas.push({ ...c, posicion: 2, empatado: otras.length > 1 });
        });
      } else {
        ganadoras.forEach((c) => {
          c.detalle.desempatePorGenerales = {
            resuelto: false,
            criterio: criterioDesempateGenerales,
            generalesPropios: Number(c.generalesDesempateCents) / 100,
          };
          posicionadas.push({ ...c, posicion: 1, empatado: true });
        });
        empates.push({
          ambito: "COMPARSA",
          rubroVersionId: null,
          posicionEmpatada: 1,
          puntajeEmpatado: ganadoras[0].puntajeTotal,
          candidatosIds: ganadoras.map((c) => c.comparsaId),
        });
        const otras = lideresTotal.filter((c) => !ganadoras.includes(c));
        otras.forEach((c) => {
          posicionadas.push({ ...c, posicion: 1 + ganadoras.length, empatado: otras.length > 1 });
        });
      }
    } else {
      posicionadas.push({ ...lideresTotal[0], posicion: 1, empatado: false });
    }

    const resto = habilitadas.slice(idxInicioResto);
    const conteoResto = new Map();
    for (const c of resto) {
      const k = c.puntajeTotalCents.toString();
      conteoResto.set(k, (conteoResto.get(k) ?? 0) + 1);
    }
    let pos = idxInicioResto;
    let prev = null;
    for (let i = 0; i < resto.length; i += 1) {
      const c = resto[i];
      if (prev === null || c.puntajeTotalCents !== prev) {
        pos = idxInicioResto + i + 1;
        prev = c.puntajeTotalCents;
      }
      posicionadas.push({
        ...c,
        posicion: pos,
        empatado: (conteoResto.get(c.puntajeTotalCents.toString()) ?? 0) > 1,
      });
    }
  }

  const descalificadas = calculadas
    .filter((c) => c.descalificadaComparsa)
    .sort((a, b) => a.claveOrden.localeCompare(b.claveOrden))
    .map((c) => ({ ...c, posicion: null, empatado: false }));

  const limpiar = ({ claveOrden: _k, puntajeTotalCents: _pt, generalesDesempateCents: _gd, ...resto }) => resto;
  return {
    resultadosComparsa: [...posicionadas, ...descalificadas].map(limpiar),
    resultadosRubroSujeto,
    empates,
  };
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
