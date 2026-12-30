const modosValidos = new Set(["FIJO_INDIVIDUAL", "FIJO_GENERAL", "ALEATORIO"]);
const estructuras = new Set(["CARRO", "CARROZA_REINA"]);

export function analizarEstructuraCalculo(rubros) {
  const hallazgos = [];
  const rubroPorId = new Map((Array.isArray(rubros) ? rubros : []).map((rubro) => [rubro.id, rubro]));
  const raizPorId = new Map();
  const agregados = new Set();
  const informar = (codigo, rubroId = null) => {
    const clave = `${codigo}:${rubroId ?? ""}`;
    if (agregados.has(clave)) return;
    agregados.add(clave);
    hallazgos.push({ codigo, rubroId });
  };
  const raices = (Array.isArray(rubros) ? rubros : []).filter((rubro) => !rubro.padreId);

  for (const tipo of estructuras) {
    const contribuyentes = raices.filter((rubro) => rubro.sumaAComparsa && rubro.tipoSujeto === tipo);
    if (contribuyentes.length > 1) informar("seleccion_pendiente", contribuyentes[0].id);
  }

  for (const rubro of Array.isArray(rubros) ? rubros : []) {
    let raiz = rubro;
    const vistos = new Set();
    while (raiz.padreId) {
      if (vistos.has(raiz.id)) {
        informar("filas_incompletas", rubro.id);
        raiz = null;
        break;
      }
      vistos.add(raiz.id);
      raiz = rubroPorId.get(raiz.padreId);
      if (!raiz) {
        informar("filas_incompletas", rubro.id);
        break;
      }
    }
    if (!raiz) continue;

    if (!modosValidos.has(raiz.modalidadCalculo)
        || (raiz.modalidadCalculo === "FIJO_GENERAL" && !raiz.sumaAComparsa)
        || (raiz.modalidadCalculo === "ALEATORIO" && raiz.sumaAComparsa)) {
      informar("filas_incompletas", raiz.id);
    }
    const esInfantil = Boolean(rubro.categoriaEsInfantil || raiz.categoriaEsInfantil || raiz.reinaInfantil);
    if (esInfantil && (rubro.sumaAComparsa || raiz.sumaAComparsa || raiz.modalidadCalculo === "FIJO_GENERAL")) {
      informar("filas_incompletas", raiz.id);
    }
    if (raiz.sumaAComparsa
        && (estructuras.has(raiz.tipoSujeto) || estructuras.has(rubro.tipoSujeto))
        && (raiz.modalidadCalculo !== "FIJO_GENERAL" || rubro.tipoSujeto !== raiz.tipoSujeto)) {
      informar("seleccion_pendiente", raiz.id);
    }
    if (raiz.reinaInfantil && (raiz.modalidadCalculo !== "FIJO_INDIVIDUAL"
        || rubro.tipoSujeto !== "PERSONA"
        || !Array.isArray(rubros) || !rubros.some((hijo) => hijo.padreId === raiz.id)
        || rubros.filter((hijo) => hijo.padreId === raiz.id).length > 2
        || (rubro !== raiz && rubro.padreId !== raiz.id))) {
      informar("filas_incompletas", raiz.id);
    }
    raizPorId.set(rubro.id, raiz);
  }

  return { hallazgos, raizPorId };
}
