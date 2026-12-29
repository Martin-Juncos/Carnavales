// Contenido y representaciones de las actas oficiales de resultados (P6D).
// Capa pura: recibe un snapshot ya publicado, arma un objeto serializable y
// renderiza CSV/PDF sin acceso a base de datos ni HTTP.
// Invariante D15: nunca incluye notas individuales por jurado.
// Diseño §7: no hay firma digital ni certificación definida, por lo que el
// texto generado no afirma ninguna de esas cosas.

import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

function texto(valor) {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === "string") return valor;
  if (typeof valor === "number" || typeof valor === "boolean") return String(valor);
  if (typeof valor === "object") {
    if (valor.nombre !== undefined && valor.nombre !== null) return texto(valor.nombre);
    if (valor.codigo !== undefined && valor.codigo !== null) return texto(valor.codigo);
  }
  return null;
}

function etiqueta(valor) {
  if (!valor || typeof valor !== "object") return texto(valor);
  const codigo = texto(valor.codigo);
  const nombre = texto(valor.nombre);
  if (codigo && nombre) return `${codigo} - ${nombre}`;
  return nombre ?? codigo ?? null;
}

function entero(valor) {
  if (valor === null || valor === undefined || valor === "") return null;
  const resultado = Number(valor);
  return Number.isFinite(resultado) ? Math.trunc(resultado) : null;
}

function numero(valor) {
  if (valor === null || valor === undefined || valor === "") return null;
  const resultado = Number(valor);
  return Number.isFinite(resultado) ? resultado : null;
}

function fecha(valor) {
  if (valor === null || valor === undefined || valor === "") return null;
  if (valor instanceof Date) {
    return Number.isNaN(valor.getTime()) ? null : valor.toISOString();
  }
  if (typeof valor === "number") {
    const fechaNumero = new Date(valor);
    return Number.isNaN(fechaNumero.getTime()) ? null : fechaNumero.toISOString();
  }
  return String(valor);
}

function textoResolucion(valor, resolverId = (id) => id) {
  if (valor === null || valor === undefined) return null;
  if (typeof valor !== "object") return String(valor);

  const idGanador = valor.ganadorId ?? valor.ganador_id;
  const ganador = texto(valor.ganador)
    ?? (idGanador === undefined || idGanador === null ? null : texto(resolverId(idGanador)) ?? texto(idGanador));
  const motivo = valor.motivo ?? valor.motivo_resolucion;
  const referencia = valor.referenciaActa ?? valor.referencia_acta;
  const partes = [
    ganador ? `Ganador: ${ganador}` : null,
    motivo ? `Motivo: ${texto(motivo)}` : null,
    referencia ? `Referencia: ${texto(referencia)}` : null,
  ].filter(Boolean);
  return partes.length > 0 ? partes.join("; ") : null;
}

const CUERPO_REINA = /reina\s+de(?:l)?\s+carnaval/i;
const PUESTOS_REINA = ["Reina del Carnaval", "Primera Princesa", "Segunda Princesa"];

function nombrePremioRubro(rubro, puesto, puestos) {
  const base = texto(rubro?.nombre) ?? texto(rubro?.codigo) ?? "Premio";
  if (puestos > 1 && CUERPO_REINA.test(base)) {
    return PUESTOS_REINA[puesto - 1] ?? `${base} (${puesto}.° puesto)`;
  }
  return puesto === 1 ? base : `${base} (${puesto}.° puesto)`;
}

export function derivarPremiosDeSnapshot(snapshot) {
  const datos = snapshot ?? {};
  const empates = datos.empates ?? [];
  const premios = [];

  const habilitadas = (datos.comparsas ?? []).filter((c) => !c.descalificadaComparsa && !c.descalificada);
  const lideresComparsa = habilitadas.filter((c) => c.posicion === 1);
  if (lideresComparsa.length > 0) {
    const empateComparsa = empates.find((e) => e.ambito === "COMPARSA" && e.estado === "RESUELTO");
    let ganadora = lideresComparsa.length === 1 && !lideresComparsa[0].empatado ? lideresComparsa[0] : null;
    let resolucion = null;
    if (empateComparsa?.resolucion) {
      const idGanador = empateComparsa.resolucion.ganadorId ?? empateComparsa.resolucion.ganador_id;
      const resuelta = habilitadas.find((c) => (c.comparsa?.id ?? c.comparsaId) === idGanador);
      if (resuelta) {
        ganadora = resuelta;
        resolucion = empateComparsa.resolucion;
      }
    }
    if (ganadora) {
      const nombreComparsa = texto(ganadora.comparsa?.nombre) ?? texto(ganadora.comparsaNombre) ?? texto(ganadora.nombre);
      premios.push({
        nombre: "Mejor Comparsa",
        modalidad: "GRUPAL",
        ambito: "COMPARSA",
        rubro: null,
        posicion: 1,
        ganador: nombreComparsa,
        comparsa: nombreComparsa,
        resolucion,
      });
    }
  }

  for (const bloque of datos.rubros ?? []) {
    const rubro = bloque?.rubro ?? {};
    if (rubro.padreId || !Array.isArray(bloque?.resultados) || bloque.resultados.length === 0) continue;
    const puestos = Math.max(1, Number(rubro.puestosPremiados ?? 1));
    const ordenados = [...bloque.resultados]
      .filter((r) => r.detalle?.elegiblePremio !== false)
      .sort(
        (a, b) => (a.posicion - b.posicion) || ((b.puntajeNeto ?? 0) - (a.puntajeNeto ?? 0)),
      );
    const usados = new Set();

    for (let puesto = 1; puesto <= puestos; puesto += 1) {
      const empate = empates.find(
        (e) => e.ambito === "RUBRO"
          && e.estado === "RESUELTO"
          && (e.posicionEmpatada ?? e.posicion) === puesto
          && ((rubro.id && e.rubro?.id === rubro.id) || (rubro.codigo && e.rubro?.codigo === rubro.codigo)),
      );
      let elegido = null;
      let resolucion = null;

      if (empate?.resolucion) {
        const idGanador = empate.resolucion.ganadorId ?? empate.resolucion.ganador_id;
        elegido = ordenados.find((r) => (r.sujeto?.id ?? r.sujetoId) === idGanador) ?? null;
        if (elegido) resolucion = empate.resolucion;
      }

      if (!elegido) {
        const directos = ordenados.filter(
          (r) => r.posicion === puesto && !usados.has(r.sujeto?.id ?? r.sujeto?.nombre),
        );
        if (directos.length === 1 && !directos[0].empatado) {
          elegido = directos[0];
        } else {
          // Si un empate previo ya fue resuelto, el candidato restante de esa posición ocupa el puesto siguiente.
          const remanentesPrevios = ordenados.filter((r) => {
            const clave = r.sujeto?.id ?? r.sujeto?.nombre;
            if (r.posicion >= puesto || usados.has(clave)) return false;
            return empates.some(
              (e) => e.ambito === "RUBRO"
                && e.estado === "RESUELTO"
                && (e.posicionEmpatada ?? e.posicion) === r.posicion
                && ((rubro.id && e.rubro?.id === rubro.id) || (rubro.codigo && e.rubro?.codigo === rubro.codigo)),
            );
          });
          if (remanentesPrevios.length === 1) {
            elegido = remanentesPrevios[0];
          } else if (remanentesPrevios.length > 1) {
            throw new Error(
              `Empate multi-puesto sin resolver completamente para el puesto ${puesto} del rubro ${rubro.nombre ?? rubro.codigo ?? rubro.id}.`,
            );
          }
        }
      }

      if (!elegido) continue;
      usados.add(elegido.sujeto?.id ?? elegido.sujeto?.nombre);
      const modalidad = ["PERSONA", "TRAJE"].includes(rubro.tipoSujeto) ? "INDIVIDUAL" : "GRUPAL";
      premios.push({
        nombre: nombrePremioRubro(rubro, puesto, puestos),
        modalidad,
        ambito: "RUBRO",
        rubro: { codigo: rubro.codigo ?? null, nombre: rubro.nombre ?? null },
        posicion: puesto,
        ganador: texto(elegido.sujeto?.nombre) ?? texto(elegido.sujeto) ?? null,
        comparsa: texto(elegido.comparsa?.nombre) ?? texto(elegido.comparsa) ?? null,
        resolucion,
        esInfantil: Boolean(rubro.categoriaEsInfantil),
      });
    }
  }

  return premios;
}

export function construirOrdenPremiacionInverso(snapshot, premios = derivarPremiosDeSnapshot(snapshot)) {
  const datos = snapshot ?? {};
  const premiosRubro = premios.filter((p) => p.ambito === "RUBRO");
  const premiosInfantiles = premiosRubro.filter((p) => p.esInfantil === true);
  const premiosMayores = premiosRubro.filter((p) => p.esInfantil !== true);
  const princesas = premiosMayores.filter((p) => p.nombre === "Primera Princesa" || p.nombre === "Segunda Princesa");
  const premiosIndividuales = premiosMayores.filter((p) => p.modalidad === "INDIVIDUAL");

  // Ordenar puestos múltiples de un mismo rubro de manera inversa (ej. Segunda Princesa -> Primera Princesa -> Reina).
  const porRubro = new Map();
  const ordenRubros = [];
  for (const premio of premiosMayores) {
    const clave = premio.rubro?.codigo ?? premio.rubro?.nombre ?? premio.nombre;
    if (!porRubro.has(clave)) {
      porRubro.set(clave, []);
      ordenRubros.push(clave);
    }
    porRubro.get(clave).push(premio);
  }
  const mayoresInverso = ordenRubros.flatMap((clave) =>
    [...porRubro.get(clave)].sort((a, b) => (b.posicion ?? 1) - (a.posicion ?? 1)));

  // Comparsas habilitadas en orden inverso de mérito: campeona (posición 1, o ganadora de empate resuelto) al final.
  const empateComparsaResuelto = (datos.empates ?? []).find(
    (e) => e.ambito === "COMPARSA" && e.estado === "RESUELTO" && e.resolucion,
  );
  const ganadoraEmpateId = empateComparsaResuelto?.resolucion?.ganadorId
    ?? empateComparsaResuelto?.resolucion?.ganador_id
    ?? null;
  const esGanadoraEmpate = (c) => Boolean(ganadoraEmpateId && (c.comparsa?.id ?? c.comparsaId) === ganadoraEmpateId);

  const comparsasInverso = (datos.comparsas ?? [])
    .filter((c) => !c.descalificadaComparsa && !c.descalificada && Number.isFinite(Number(c.posicion)))
    .sort((a, b) => {
      const diffPos = Number(b.posicion) - Number(a.posicion);
      if (diffPos !== 0) return diffPos;
      return Number(esGanadoraEmpate(a)) - Number(esGanadoraEmpate(b));
    })
    .map((c) => {
      const nombreComparsa = texto(c.comparsa?.nombre) ?? texto(c.comparsaNombre) ?? texto(c.nombre);
      const campeona = Number(c.posicion) === 1 && (!c.empatado || esGanadoraEmpate(c));
      return {
        nombre: campeona ? "Mejor Comparsa (Campeona)" : `Comparsa (${c.posicion}.° puesto)`,
        modalidad: "GRUPAL",
        ambito: "COMPARSA",
        rubro: null,
        posicion: Number(c.posicion),
        ganador: nombreComparsa,
        comparsa: nombreComparsa,
        esInfantil: false,
      };
    });

  return {
    premios,
    premiosInfantiles,
    premiosIndividuales,
    princesas,
    ordenPremiacionInverso: [...premiosInfantiles, ...mayoresInverso, ...comparsasInverso],
  };
}

export function construirContenidoActa({
  edicion,
  snapshot,
  premios,
  penalizaciones,
  numero: numeroActa,
  generadaEn,
  generador,
} = {}) {
  const datos = snapshot ?? {};

  const comparsas = (datos.comparsas ?? []).map((fila) => ({
    nombre: texto(fila.comparsa?.nombre) ?? texto(fila.comparsaNombre) ?? texto(fila.nombre) ?? null,
    categoria: texto(fila.comparsa?.categoria) ?? texto(fila.categoria) ?? null,
    posicion: entero(fila.posicion),
    descalificada: Boolean(fila.descalificadaComparsa ?? fila.descalificada ?? false),
    puntajeFijos: numero(fila.puntajeFijos ?? fila.puntaje_fijos),
    puntajeNominativos: numero(fila.puntajeNominativos ?? fila.puntaje_nominativos),
    puntajeCarros: numero(fila.puntajeCarros ?? fila.puntaje_carros),
    descuentoRubros: numero(fila.descuentoRubros ?? fila.descuento_rubros),
    descuentoGeneral: numero(fila.descuentoGeneral ?? fila.descuento_general),
    puntajeTotal: numero(fila.puntajeTotal ?? fila.puntaje_total),
  }));

  const rubros = (datos.rubros ?? []).map((rubro) => ({
    codigo: texto(rubro.rubro?.codigo) ?? texto(rubro.codigo) ?? null,
    nombre: texto(rubro.rubro?.nombre) ?? texto(rubro.nombre) ?? null,
    resultados: (rubro.resultados ?? []).map((resultado) => ({
      sujeto: texto(resultado.sujeto?.nombre) ?? texto(resultado.sujeto) ?? null,
      comparsa: texto(resultado.comparsa?.nombre) ?? texto(resultado.comparsa) ?? null,
      posicion: entero(resultado.posicion),
      puntajeNeto: numero(resultado.puntajeNeto ?? resultado.puntaje_neto),
      empatado: Boolean(resultado.empatado ?? false),
    })),
  }));

  const empates = (datos.empates ?? []).map((empate) => {
    const candidatos = (empate.candidatos ?? []).map(
      (candidato) => texto(candidato?.nombre) ?? texto(candidato) ?? null,
    ).filter((nombre) => nombre !== null);
    const nombresPorId = new Map((empate.candidatos ?? []).map((candidato) => [
      texto(candidato?.id),
      texto(candidato?.nombre) ?? texto(candidato) ?? null,
    ]));

    return {
      ambito: texto(empate.ambito),
      rubro: etiqueta(empate.rubro),
      posicion: entero(empate.posicion ?? empate.posicionEmpatada),
      candidatos,
      resolucion: textoResolucion(
        empate.resolucion,
        (id) => nombresPorId.get(texto(id)) ?? null,
      ),
    };
  });

  return {
    numero: entero(numeroActa),
    edicion: {
      id: texto(edicion?.id),
      nombre: texto(edicion?.nombre),
      anio: entero(edicion?.anio),
      cerradaEn: fecha(edicion?.cerradaEn ?? edicion?.cerrada_en),
    },
    calculo: {
      id: texto(datos.id),
      numero: entero(datos.numero),
      algoritmo: texto(datos.algoritmo),
      publicadoEn: fecha(datos.publicadoEn ?? datos.publicado_en),
      hashEntradas: texto(datos.hashEntradas ?? datos.hash_entradas),
    },
    generadaEn: fecha(generadaEn),
    generador: {
      id: texto(generador?.id),
      nombre: texto(generador?.nombre),
    },
    comparsas,
    rubros,
    premios: (premios ?? []).map((premio) => ({
      nombre: texto(premio.nombre),
      modalidad: texto(premio.modalidad),
      ambito: texto(premio.ambito),
      rubro: etiqueta(premio.rubro),
      posicion: entero(premio.posicion),
      ganador: texto(premio.ganador) ?? texto(premio.ganadorNombre) ?? null,
      comparsa: texto(premio.comparsa),
      resolucion: textoResolucion(premio.resolucion),
    })),
    penalizaciones: (penalizaciones ?? []).map((penalizacion) => ({
      tipo: texto(penalizacion.tipo),
      comparsa: texto(penalizacion.comparsa),
      minutos: numero(penalizacion.minutos),
      motivo: texto(penalizacion.motivo),
      referenciaActa: texto(penalizacion.referenciaActa ?? penalizacion.referencia_acta),
    })),
    empates,
  };
}

function celdaTexto(valor) {
  return valor === null || valor === undefined ? "" : String(valor);
}

function celdaNumero(valor) {
  const resultado = numero(valor);
  return resultado === null ? "" : resultado.toFixed(2);
}

function celdaSiNo(valor) {
  return valor ? "Sí" : "No";
}

// Un único modelo de secciones alimenta ambos formatos: ninguno puede
// incorporar datos que el otro no muestre (§11 del diseño).
function seccionesDe(contenido) {
  return [
    {
      titulo: "Cabecera del acta",
      filas: [
        ["Acta oficial de resultados"],
        ["Número de acta", celdaTexto(contenido.numero)],
        ["Edición", celdaTexto(contenido.edicion?.id), celdaTexto(contenido.edicion?.nombre),
          "Año", celdaTexto(contenido.edicion?.anio), "Cerrada en", celdaTexto(contenido.edicion?.cerradaEn)],
        ["Cálculo", celdaTexto(contenido.calculo?.id), "Número", celdaTexto(contenido.calculo?.numero),
          "Algoritmo", celdaTexto(contenido.calculo?.algoritmo),
          "Publicado en", celdaTexto(contenido.calculo?.publicadoEn),
          "Hash de entradas", celdaTexto(contenido.calculo?.hashEntradas)],
        ["Generada en", celdaTexto(contenido.generadaEn)],
        ["Generador", celdaTexto(contenido.generador?.id), celdaTexto(contenido.generador?.nombre)],
      ],
    },
    {
      titulo: "Clasificación de comparsas",
      filas: [
        ["Nombre", "Categoría", "Posición", "Descalificada", "Fijos", "Nominativos",
          "Carros", "Descuento rubros", "Descuento general", "Total"],
        ...(contenido.comparsas ?? []).map((comparsa) => [
          celdaTexto(comparsa.nombre), celdaTexto(comparsa.categoria), celdaTexto(comparsa.posicion),
          celdaSiNo(comparsa.descalificada), celdaNumero(comparsa.puntajeFijos),
          celdaNumero(comparsa.puntajeNominativos), celdaNumero(comparsa.puntajeCarros),
          celdaNumero(comparsa.descuentoRubros), celdaNumero(comparsa.descuentoGeneral),
          celdaNumero(comparsa.puntajeTotal),
        ]),
      ],
    },
    {
      titulo: "Desglose por rubro",
      filas: [
        ["Código", "Rubro", "Sujeto", "Comparsa", "Posición", "Puntaje neto", "Empatado"],
        ...(contenido.rubros ?? []).flatMap((rubro) => (rubro.resultados ?? []).map((resultado) => [
          celdaTexto(rubro.codigo), celdaTexto(rubro.nombre), celdaTexto(resultado.sujeto),
          celdaTexto(resultado.comparsa), celdaTexto(resultado.posicion),
          celdaNumero(resultado.puntajeNeto), celdaSiNo(resultado.empatado),
        ])),
      ],
    },
    {
      titulo: "Premios",
      filas: [
        ["Nombre", "Modalidad", "Ámbito", "Rubro", "Posición", "Ganador", "Comparsa", "Resolución"],
        ...(contenido.premios ?? []).map((premio) => [
          celdaTexto(premio.nombre), celdaTexto(premio.modalidad), celdaTexto(premio.ambito),
          celdaTexto(premio.rubro), celdaTexto(premio.posicion), celdaTexto(premio.ganador),
          celdaTexto(premio.comparsa), celdaTexto(premio.resolucion),
        ]),
      ],
    },
    {
      titulo: "Penalizaciones",
      filas: [
        ["Tipo", "Comparsa", "Minutos", "Motivo", "Referencia del acta"],
        ...(contenido.penalizaciones ?? []).map((penalizacion) => [
          celdaTexto(penalizacion.tipo), celdaTexto(penalizacion.comparsa),
          celdaNumero(penalizacion.minutos), celdaTexto(penalizacion.motivo),
          celdaTexto(penalizacion.referenciaActa),
        ]),
      ],
    },
    {
      titulo: "Resoluciones de empate",
      filas: [
        ["Ámbito", "Rubro", "Posición", "Candidatos", "Resolución"],
        ...(contenido.empates ?? []).map((empate) => [
          celdaTexto(empate.ambito), celdaTexto(empate.rubro), celdaTexto(empate.posicion),
          celdaTexto((empate.candidatos ?? []).join("; ")), celdaTexto(empate.resolucion),
        ]),
      ],
    },
  ];
}

function celdaCsv(valor) {
  const contenido = celdaTexto(valor);
  const neutralizado = /^[\t\r]|^\s*[=+\-@]/.test(contenido) ? `'${contenido}` : contenido;
  return `"${neutralizado.replace(/"/g, '""')}"`;
}

export function generarCsv(contenido) {
  const lineas = [];
  for (const seccion of seccionesDe(contenido)) {
    lineas.push([seccion.titulo]);
    for (const fila of seccion.filas) lineas.push(fila.map(celdaCsv));
  }
  return Buffer.from(`\uFEFF${lineas.map((fila) => fila.join(",")).join("\r\n")}\r\n`, "utf8");
}

const ANCHO_PAGINA = 595.28;
const ALTO_PAGINA = 841.89;
const MARGEN_LATERAL = 46;
const MARGEN_SUPERIOR = 104;
const MARGEN_INFERIOR = 80;
const ANCHO_UTIL = ANCHO_PAGINA - 2 * MARGEN_LATERAL;
const RUTA_LOGO_COLOR = new URL("./assets/logotipo-color.png", import.meta.url);
const RUTA_LOGO_NEGRO = new URL("./assets/logotipo-negro.png", import.meta.url);

// Paleta de identidad del sistema, expresada en el espacio 0..1 de pdf-lib.
const COLOR_ROSE = rgb(0.914, 0.118, 0.388);
const COLOR_INK = rgb(0, 0, 0);
const COLOR_MUTED = rgb(0.502, 0.486, 0.486);
const COLOR_LINE = rgb(0.82, 0.82, 0.82);
const COLOR_FILL = rgb(0.972, 0.965, 0.969);
const COLOR_WHITE = rgb(1, 1, 1);

// Helvetica con codificación WinAnsi cubre acentos y eñe; el resto se
// sustituye para que un carácter externo no invalide toda la generación.
function paraPdf(valor) {
  return celdaTexto(valor)
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[\u201c\u201d]/g, "\"")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\u2026/g, "...")
    .replace(/[\u202f\u00a0]/g, " ")
    .replace(/[—–]/g, "-")
    .replace(/[^\u0020-\u007e\u00a0-\u00ff]/g, "?");
}

function fechaLegible(valor) {
  if (!valor) return null;
  const fechaValor = new Date(valor);
  if (Number.isNaN(fechaValor.getTime())) return String(valor);
  return fechaValor.toLocaleString("es-AR", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "America/Argentina/Buenos_Aires",
  });
}

// Divide un texto en líneas que entran en el ancho indicado. Las palabras
// más anchas que la columna se cortan por caracteres para no desbordar.
function partirTexto(valor, ancho, tamano, fuente) {
  const limpio = paraPdf(valor);
  if (!limpio) return [""];

  function cortarPalabra(palabra) {
    const partes = [];
    let actual = "";
    for (const caracter of palabra) {
      const candidata = actual + caracter;
      if (actual && fuente.widthOfTextAtSize(candidata, tamano) > ancho) {
        partes.push(actual);
        actual = caracter;
      } else {
        actual = candidata;
      }
    }
    if (actual) partes.push(actual);
    return partes;
  }

  const lineas = [];
  let actual = "";
  for (const palabra of limpio.split(/\s+/).filter(Boolean)) {
    const candidata = actual ? `${actual} ${palabra}` : palabra;
    if (fuente.widthOfTextAtSize(candidata, tamano) <= ancho) {
      actual = candidata;
      continue;
    }
    if (actual) {
      lineas.push(actual);
      actual = "";
    }
    if (fuente.widthOfTextAtSize(palabra, tamano) > ancho) {
      const partes = cortarPalabra(palabra);
      lineas.push(...partes.slice(0, -1));
      actual = partes[partes.length - 1] ?? "";
    } else {
      actual = palabra;
    }
  }
  if (actual) lineas.push(actual);
  return lineas.length > 0 ? lineas : [""];
}

// Columnas con más contenido textual reciben más espacio que las numéricas.
function pesoColumna(encabezado) {
  const textoEncabezado = paraPdf(encabezado).toLowerCase();
  if (/(nombre|comparsa|sujeto|motivo|resolución|resolucion|candidatos|referencia|hash|algoritmo|rubro)/.test(textoEncabezado)) {
    return 2.4;
  }
  if (/(categoría|categoria|ganador|descripción|descripcion)/.test(textoEncabezado)) return 1.4;
  return 1;
}

function anchosDeColumna(encabezados) {
  const pesos = encabezados.map(pesoColumna);
  const total = pesos.reduce((suma, peso) => suma + peso, 0);
  return pesos.map((peso) => (peso / total) * ANCHO_UTIL);
}

export async function generarPdf(contenido) {
  const documento = await PDFDocument.create();
  documento.setTitle("Acta oficial de resultados");
  documento.setSubject("Acta oficial de resultados del Carnaval");
  documento.setProducer("Sistema Carnavales 2027");
  documento.setCreator("Sistema Carnavales 2027");

  const [fuente, fuenteNegrita, bytesLogoColor, bytesLogoNegro] = await Promise.all([
    documento.embedFont(StandardFonts.Helvetica),
    documento.embedFont(StandardFonts.HelveticaBold),
    readFile(RUTA_LOGO_COLOR),
    readFile(RUTA_LOGO_NEGRO),
  ]);
  const logoColor = await documento.embedPng(bytesLogoColor);
  const logoNegro = await documento.embedPng(bytesLogoNegro);

  const paginas = [];
  let pagina = documento.addPage([ANCHO_PAGINA, ALTO_PAGINA]);
  paginas.push(pagina);
  let y = ALTO_PAGINA - MARGEN_SUPERIOR;

  function nuevaPagina() {
    pagina = documento.addPage([ANCHO_PAGINA, ALTO_PAGINA]);
    paginas.push(pagina);
    y = ALTO_PAGINA - MARGEN_SUPERIOR;
  }

  function asegurarEspacio(alto) {
    if (y - alto < MARGEN_INFERIOR) nuevaPagina();
  }

  function dibujarParrafo(valor, { tamano = 10, negrita = false, color = COLOR_INK, altoLinea = tamano * 1.35 } = {}) {
    const fuenteUsada = negrita ? fuenteNegrita : fuente;
    for (const linea of partirTexto(valor, ANCHO_UTIL, tamano, fuenteUsada)) {
      asegurarEspacio(altoLinea);
      pagina.drawText(linea, { x: MARGEN_LATERAL, y: y - tamano, size: tamano, font: fuenteUsada, color });
      y -= altoLinea;
    }
  }

  function dibujarTituloSeccion(titulo) {
    asegurarEspacio(34);
    y -= 10;
    pagina.drawRectangle({
      x: MARGEN_LATERAL,
      y: y - 2,
      width: 28,
      height: 3,
      color: COLOR_ROSE,
    });
    pagina.drawText(paraPdf(titulo), {
      x: MARGEN_LATERAL,
      y: y - 16,
      size: 12,
      font: fuenteNegrita,
      color: COLOR_INK,
    });
    y -= 26;
  }

  function dibujarTabla(encabezados, filas) {
    const tamano = encabezados.length >= 9 ? 7 : encabezados.length >= 7 ? 7.6 : 8.6;
    const relleno = 4;
    const altoLinea = tamano * 1.28;
    const anchos = anchosDeColumna(encabezados);

    function lineasDeFila(celdas, fuenteUsada, tamanoUsado) {
      return celdas.map((celda, indice) =>
        partirTexto(celda, Math.max(anchos[indice] - relleno * 2, 8), tamanoUsado, fuenteUsada));
    }

    const lineasEncabezado = lineasDeFila(encabezados, fuenteNegrita, tamano);
    const altoEncabezado = Math.max(1, ...lineasEncabezado.map((l) => l.length)) * altoLinea + relleno * 2;

    function dibujarEncabezado() {
      asegurarEspacio(altoEncabezado);
      pagina.drawRectangle({
        x: MARGEN_LATERAL,
        y: y - altoEncabezado,
        width: ANCHO_UTIL,
        height: altoEncabezado,
        color: COLOR_ROSE,
      });
      let x = MARGEN_LATERAL;
      lineasEncabezado.forEach((lineas, indice) => {
        lineas.forEach((linea, lineaIndice) => {
          pagina.drawText(linea, {
            x: x + relleno,
            y: y - relleno - tamano - lineaIndice * altoLinea,
            size: tamano,
            font: fuenteNegrita,
            color: COLOR_WHITE,
          });
        });
        x += anchos[indice];
      });
      y -= altoEncabezado;
    }

    dibujarEncabezado();

    filas.forEach((celdas, indiceFila) => {
      const lineas = lineasDeFila(celdas, fuente, tamano);
      const cantidadLineas = Math.max(1, ...lineas.map((linea) => linea.length));
      const altoFila = cantidadLineas * altoLinea + relleno * 2;

      if (y - altoFila < MARGEN_INFERIOR) {
        nuevaPagina();
        dibujarEncabezado();
      }

      if (indiceFila % 2 === 1) {
        pagina.drawRectangle({
          x: MARGEN_LATERAL,
          y: y - altoFila,
          width: ANCHO_UTIL,
          height: altoFila,
          color: COLOR_FILL,
        });
      }

      let x = MARGEN_LATERAL;
      lineas.forEach((lineasCelda, indiceColumna) => {
        lineasCelda.forEach((linea, lineaIndice) => {
          pagina.drawText(linea, {
            x: x + relleno,
            y: y - relleno - tamano - lineaIndice * altoLinea,
            size: tamano,
            font: fuente,
            color: COLOR_INK,
          });
        });
        x += anchos[indiceColumna];
      });

      pagina.drawLine({
        start: { x: MARGEN_LATERAL, y: y - altoFila },
        end: { x: ANCHO_PAGINA - MARGEN_LATERAL, y: y - altoFila },
        thickness: 0.5,
        color: COLOR_LINE,
      });
      y -= altoFila;
    });
    y -= 8;
  }

  // Encabezado del documento en la primera página: título y edición.
  pagina.drawText("ACTA OFICIAL DE RESULTADOS", {
    x: MARGEN_LATERAL,
    y: y - 4,
    size: 18,
    font: fuenteNegrita,
    color: COLOR_INK,
  });
  y -= 30;

  const nombreEdicion = contenido.edicion?.nombre
    ? `${contenido.edicion.nombre}${contenido.edicion.anio ? ` · ${contenido.edicion.anio}` : ""}`
    : "Edición sin identificar";
  dibujarParrafo(nombreEdicion, { tamano: 11, negrita: true, color: COLOR_ROSE, altoLinea: 16 });
  const generada = fechaLegible(contenido.generadaEn);
  if (generada) dibujarParrafo(`Generada el ${generada}`, { tamano: 9, color: COLOR_MUTED, altoLinea: 13 });
  y -= 14;

  for (const seccion of seccionesDe(contenido)) {
    dibujarTituloSeccion(seccion.titulo);
    const largoPrimeraFila = seccion.filas[0]?.length ?? 0;
    const tablaUniforme = seccion.filas.every((fila) => fila.length === largoPrimeraFila);

    if (!tablaUniforme) {
      const filas = seccion.titulo === "Cabecera del acta"
        ? seccion.filas.filter((fila) => !(fila.length === 1 && /^acta oficial de resultados$/i.test(fila[0])))
        : seccion.filas;
      for (const fila of filas) {
        dibujarParrafo(fila.filter((celda) => celda !== "").join(" · "), {
          tamano: 9,
          altoLinea: 13,
        });
        y -= 3;
      }
      y -= 8;
      continue;
    }

    const [encabezados = [], ...filas] = seccion.filas;
    dibujarTabla(encabezados, filas);
  }

  // Bloque visual de firmas manuscritas para el cierre de escrutinio (no forma parte del CSV).
  asegurarEspacio(96);
  y -= 10;
  dibujarTituloSeccion("Firmas de conformidad");
  const cargosFirmas = ["Escribano/a Público/a", "Comisario de Corsos", "Representantes de Comparsas"];
  const anchoFirma = (ANCHO_UTIL - 32) / 3;
  asegurarEspacio(48);
  const yLinea = y - 22;
  cargosFirmas.forEach((cargo, idx) => {
    const xInicio = MARGEN_LATERAL + idx * (anchoFirma + 16);
    pagina.drawLine({
      start: { x: xInicio, y: yLinea },
      end: { x: xInicio + anchoFirma, y: yLinea },
      thickness: 0.7,
      color: COLOR_MUTED,
    });
    pagina.drawText(paraPdf(cargo), {
      x: xInicio,
      y: yLinea - 12,
      size: 7.5,
      font: fuente,
      color: COLOR_MUTED,
    });
  });
  y = yLinea - 24;

  const totalPaginas = paginas.length;
  const altoLogoPie = 18;
  paginas.forEach((paginaActual, indice) => {
    const escalaPie = altoLogoPie / logoNegro.height;
    paginaActual.drawImage(logoNegro, {
      x: MARGEN_LATERAL,
      y: 28,
      width: logoNegro.width * escalaPie,
      height: altoLogoPie,
    });

    const pie = paraPdf("Sistema Carnavales 2027 · Documento oficial de resultados");
    paginaActual.drawText(pie, {
      x: MARGEN_LATERAL + logoNegro.width * escalaPie + 12,
      y: 36,
      size: 7.5,
      font: fuente,
      color: COLOR_MUTED,
    });

    const numeroPagina = `Página ${indice + 1} de ${totalPaginas}`;
    paginaActual.drawText(numeroPagina, {
      x: ANCHO_PAGINA - MARGEN_LATERAL - fuente.widthOfTextAtSize(numeroPagina, 8),
      y: 36,
      size: 8,
      font: fuenteNegrita,
      color: COLOR_INK,
    });

    paginaActual.drawLine({
      start: { x: MARGEN_LATERAL, y: 58 },
      end: { x: ANCHO_PAGINA - MARGEN_LATERAL, y: 58 },
      thickness: 0.6,
      color: COLOR_LINE,
    });
  });

  // El encabezado se dibuja al final para repetirlo en todas las páginas con
  // el número de acta ya asignado por la base de datos.
  const numeroActa = contenido.numero == null
    ? "ACTA OFICIAL"
    : `ACTA N.º ${String(contenido.numero).padStart(4, "0")}`;
  const altoLogo = 28;
  const escalaLogo = altoLogo / logoColor.height;
  paginas.forEach((paginaActual) => {
    paginaActual.drawImage(logoColor, {
      x: MARGEN_LATERAL,
      y: ALTO_PAGINA - 52,
      width: logoColor.width * escalaLogo,
      height: altoLogo,
    });
    paginaActual.drawText(numeroActa, {
      x: ANCHO_PAGINA - MARGEN_LATERAL - fuenteNegrita.widthOfTextAtSize(numeroActa, 10),
      y: ALTO_PAGINA - 42,
      size: 10,
      font: fuenteNegrita,
      color: COLOR_ROSE,
    });
    paginaActual.drawLine({
      start: { x: MARGEN_LATERAL, y: ALTO_PAGINA - 66 },
      end: { x: ANCHO_PAGINA - MARGEN_LATERAL, y: ALTO_PAGINA - 66 },
      thickness: 1,
      color: COLOR_ROSE,
    });
  });

  return Buffer.from(await documento.save());
}

export function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}
