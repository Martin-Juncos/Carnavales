export const tiposSujeto = ["PERSONA", "PAREJA", "GRUPO", "TRAJE", "CARRO", "CARROZA_REINA", "BATERIA", "BANDA_MUSICAL", "TEMA_INEDITO", "COMPARSA"];
export const normalizarTexto = (valor) => String(valor ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
const separar = (texto) => String(texto ?? "").split(/[;|\n]/).map((s) => s.trim()).filter(Boolean);

export function nuevaFila(datos = {}) {
  return { nombre: "", tipoSujeto: "PERSONA", cargo: "", representacion: "", integrantes: [],
    rubrosDeclarados: [], rubroIds: [], sujetoId: null, origen: "", revisado: false, omitir: false, ...datos };
}

export function interpretarTabla(tabla, hoja = "CSV") {
  const encabezado = tabla.findIndex((fila) => fila.some((celda) => ["nombre", "nombre completo", "nombre del pasista"].includes(normalizarTexto(celda))));
  if (encabezado < 0) throw new Error("Falta una columna «nombre». Usá la plantilla o renombrá esa columna.");
  const columnas = tabla[encabezado].map(normalizarTexto);
  const indice = (...nombres) => columnas.findIndex((c) => nombres.includes(c));
  const campos = {
    nombre: indice("nombre", "nombre completo", "nombre del pasista"),
    tipo: indice("tipo", "tipo sujeto"), cargo: indice("cargo", "rol"),
    representacion: indice("representacion", "representa"),
    integrantes: indice("integrantes"), rubros: indice("rubros", "rubro", "rubro competencia"),
  };
  return tabla.slice(encabezado + 1).flatMap((fila, i) => {
    if (!fila.some((c) => String(c ?? "").trim())) return [];
    const tipo = String(fila[campos.tipo] ?? "PERSONA").trim().toUpperCase();
    return [nuevaFila({
      nombre: String(fila[campos.nombre] ?? "").trim(),
      tipoSujeto: tiposSujeto.includes(tipo) ? tipo : "",
      cargo: String(fila[campos.cargo] ?? "").trim(),
      representacion: String(fila[campos.representacion] ?? "").trim(),
      integrantes: separar(fila[campos.integrantes]), rubrosDeclarados: separar(fila[campos.rubros]),
      origen: `${hoja} · fila ${encabezado + i + 2}`,
    })];
  });
}

// Propuesta conservadora. La disposición espacial es evidencia, no una regla de
// identidad: todas las filas exigen revisión incluso cuando el texto es legible.
export function interpretarLineasPdf(lineas) {
  const filas = [];
  let actual = null;
  for (const linea of lineas) {
    const izquierda = linea.izquierda?.trim() ?? "";
    const centro = linea.centro?.trim() ?? "";
    const derecha = linea.derecha?.trim() ?? "";
    if (/^\d+$/.test([izquierda, centro, derecha].filter(Boolean).join(""))) continue;
    if (/nombre del pasista|rubro competencia|ita vera|primera pasada/i.test(centro)) continue;
    const encabezado = /^(grupo(?: musical| infantil)?|carro aleg[oó]rico|bater[ií]a|pareja(?: de baile)?|solista|destaque|figura de destaque|reina|reinita|anunciador|embajador|porta |estandarte|cordoner|bastoner|maestro)/i.test(izquierda);
    if (encabezado || (!actual && centro && !/nombre|pasista/i.test(centro))) {
      const grupo = /^grupo/i.test(izquierda);
      const tipoSujeto = /^grupo musical/i.test(izquierda) ? "BANDA_MUSICAL"
        : grupo ? "GRUPO" : /^carro/i.test(izquierda) ? "CARRO"
          : /^bater/i.test(izquierda) ? "BATERIA" : /^pareja/i.test(izquierda) ? "PAREJA" : "PERSONA";
      actual = nuevaFila({
        tipoSujeto, nombre: ["GRUPO", "BANDA_MUSICAL", "CARRO", "BATERIA"].includes(tipoSujeto)
          ? izquierda.replace(/^[^:]+:\s*/, "").trim() : centro,
        cargo: izquierda.split(/[-:]|representa/i)[0].trim(),
        representacion: izquierda.split(/representa\s*:\s*/i).slice(1).join(" "),
        origen: `Página ${linea.pagina}`,
      });
      filas.push(actual);
      if (tipoSujeto === "GRUPO" && centro) actual.integrantes.push(centro);
    } else if (actual && centro && !/^(nombre|rubro|competencia|puntaje)/i.test(centro)) {
      if (actual.tipoSujeto === "GRUPO") actual.integrantes.push(centro);
      else actual.nombre = `${actual.nombre} ${centro}`.trim();
    }
    if (actual && derecha && !/^(puntaje|\.|rubro|competencia|ver el|puntuar)/i.test(derecha)) {
      actual.rubrosDeclarados.push(derecha);
    }
  }
  return filas.filter((f) => f.nombre || f.integrantes.length);
}

export function sugerirRubros(filas, rubros) {
  return filas.map((fila) => ({
    ...fila,
    rubroIds: rubros.filter((r) => r.tipoSujeto === fila.tipoSujeto
      && fila.rubrosDeclarados.some((texto) => normalizarTexto(texto) === normalizarTexto(r.nombre)))
      .map((r) => r.id),
  }));
}
