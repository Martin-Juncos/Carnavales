// Contenido y representación PDF de las actas individuales de registro de
// votación por jornada (extensión de P6D / excepción acotada a D15).
// Capa pura: sin acceso a base de datos ni HTTP.
// No afirma firma digital ni certificación legal (actas-diseno.md §7).

import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const ANCHO_PAGINA = 595.28;
const ALTO_PAGINA = 841.89;
const MARGEN_LATERAL = 50;
const MARGEN_INFERIOR = 74;
const ANCHO_UTIL = ANCHO_PAGINA - 2 * MARGEN_LATERAL;

const RUTA_LOGO_COLOR = new URL("./assets/logotipo-color.png", import.meta.url);
const RUTA_LOGO_NEGRO = new URL("./assets/logotipo-negro.png", import.meta.url);

let logosPromesa = null;

function cargarLogos() {
  if (!logosPromesa) {
    logosPromesa = Promise.all([readFile(RUTA_LOGO_COLOR), readFile(RUTA_LOGO_NEGRO)]).catch((error) => {
      logosPromesa = null;
      throw error;
    });
  }
  return logosPromesa;
}

// Paleta alineada al modelo de referencia y a la identidad de Carnavales Goyanos.
const COLOR_ROSE = rgb(0.784, 0.118, 0.42);
const COLOR_INK = rgb(0.102, 0.114, 0.141);
const COLOR_TEXT = rgb(0.22, 0.25, 0.3);
const COLOR_MUTED = rgb(0.42, 0.45, 0.5);
const COLOR_BORDER = rgb(0.76, 0.78, 0.82);
const COLOR_HEADER_BG = rgb(0.965, 0.97, 0.98);
const COLOR_ZEBRA_BG = rgb(0.988, 0.99, 0.995);

function texto(valor) {
  if (valor === null || valor === undefined) return "";
  if (typeof valor === "string") return valor;
  if (typeof valor === "number" || typeof valor === "boolean") return String(valor);
  return "";
}

export function paraPdf(valor) {
  return texto(valor)
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[\u201c\u201d]/g, "\"")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\u2026/g, "...")
    .replace(/[\u202f\u00a0]/g, " ")
    .replace(/[—–]/g, "-")
    .replace(/[^\u0020-\u007e\u00a0-\u00ff]/g, "?");
}

function entero(valor) {
  if (valor === null || valor === undefined || valor === "") return null;
  const n = Number(valor);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function formatearFechaEvaluacion(fechaNoche, recibidaEn) {
  if (fechaNoche) {
    if (fechaNoche instanceof Date && !Number.isNaN(fechaNoche.getTime())) {
      const iso = fechaNoche.toISOString().slice(0, 10);
      const [anio, mes, dia] = iso.split("-");
      return `${dia}/${mes}/${anio}`;
    }
    const cadena = String(fechaNoche).trim();
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(cadena);
    if (match) return `${match[3]}/${match[2]}/${match[1]}`;
    return cadena;
  }
  if (recibidaEn) {
    const d = new Date(recibidaEn);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString("es-AR", {
        timeZone: "America/Argentina/Buenos_Aires",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      });
    }
  }
  return "Sin fecha";
}

function formatearFechaHoraRecepcion(valor) {
  if (!valor) return "sin fecha registrada";
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return String(valor);
  return d.toLocaleString("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
}

function partirTexto(valor, ancho, tamano, fuente) {
  const limpio = paraPdf(valor).trim();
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

function codigoVerificacionCorto(hash) {
  const limpio = texto(hash).trim().toUpperCase();
  if (limpio.length < 12) return null;
  const prefijo = limpio.slice(0, 12);
  return `${prefijo.slice(0, 4)}-${prefijo.slice(4, 8)}-${prefijo.slice(8, 12)}`;
}

export function construirContenidoActaJornada({
  numero,
  edicion,
  noche,
  especialidad,
  escribano,
  jurado,
  relevo = false,
  juradosIntervinientes,
  planilla,
  generadaEn,
  items,
} = {}) {
  const numeroEntero = entero(numero);
  const numeroFormateado = numeroEntero == null ? "0000" : String(numeroEntero).padStart(4, "0");
  const listaJurados = Array.isArray(juradosIntervinientes) && juradosIntervinientes.length > 0
    ? juradosIntervinientes.map((j) => ({
        id: texto(j.id),
        nombre: texto(j.nombre) || "Jurado sin nombre",
        rol: texto(j.rol) || "TITULAR",
      }))
    : [{ id: texto(jurado?.id), nombre: texto(jurado?.nombre) || "Jurado sin nombre", rol: "TITULAR" }];

  const itemsNormalizados = (items ?? []).map((item, indice) => {
    const noPresentado = Boolean(item.noPresentado ?? item.no_presentado);
    const valorNum = entero(item.valor);
    return {
      orden: indice + 1,
      rubro: texto(item.rubro) || "-",
      itemEvaluado: texto(item.itemEvaluado ?? item.item_evaluado) || "-",
      comparsa: texto(item.comparsa) || "-",
      participanteGrupo: texto(item.participanteGrupo ?? item.participante_grupo) || "-",
      valor: valorNum,
      noPresentado,
      puntajeTexto: noPresentado ? "No se presentó (0)" : (valorNum == null ? "-" : String(valorNum)),
      autorNombre: texto(item.autorNombre ?? item.autor_nombre) || texto(jurado?.nombre),
    };
  });

  const autoresUnicos = new Set(itemsNormalizados.map((i) => i.autorNombre).filter(Boolean));

  return {
    numero: numeroEntero,
    numeroFormateado,
    edicion: {
      id: texto(edicion?.id),
      nombre: texto(edicion?.nombre) || "Edición",
      anio: entero(edicion?.anio),
    },
    noche: {
      id: texto(noche?.id),
      orden: entero(noche?.orden),
      nombre: texto(noche?.nombre) || "Jornada",
      fechaTexto: formatearFechaEvaluacion(noche?.fecha, planilla?.recibidaEn),
    },
    especialidad: {
      id: texto(especialidad?.id),
      codigo: texto(especialidad?.codigo),
      nombre: texto(especialidad?.nombre) || "Especialidad",
    },
    escribano: {
      id: texto(escribano?.id),
      nombre: texto(escribano?.nombre) || "Escribano/a",
    },
    jurado: {
      id: texto(jurado?.id),
      nombre: texto(jurado?.nombre) || "Jurado",
    },
    relevo: Boolean(relevo),
    juradosIntervinientes: listaJurados,
    mostrarAutorPorFila: Boolean(relevo) && autoresUnicos.size > 1,
    planilla: {
      id: texto(planilla?.id),
      operationId: texto(planilla?.operationId ?? planilla?.operation_id),
      hashContenido: texto(planilla?.hashContenido ?? planilla?.hash_contenido),
      codigoVerificacion: codigoVerificacionCorto(planilla?.hashContenido ?? planilla?.hash_contenido),
      recibidaEn: planilla?.recibidaEn ? new Date(planilla.recibidaEn).toISOString() : null,
      recibidaLegible: formatearFechaHoraRecepcion(planilla?.recibidaEn),
    },
    generadaEn: generadaEn ? new Date(generadaEn).toISOString() : new Date().toISOString(),
    items: itemsNormalizados,
  };
}

export async function generarPdfActaJornada(contenido) {
  const documento = await PDFDocument.create();
  documento.setTitle(`Acta de registro de votación N° ${contenido.numeroFormateado}`);
  documento.setSubject("Acta individual de registro de votación por jornada");
  documento.setProducer("Sistema Carnavales 2027");
  documento.setCreator("Sistema Carnavales 2027");

  const [fuente, fuenteNegrita, [bytesLogoColor, bytesLogoNegro]] = await Promise.all([
    documento.embedFont(StandardFonts.Helvetica),
    documento.embedFont(StandardFonts.HelveticaBold),
    cargarLogos(),
  ]);
  const logoColor = await documento.embedPng(bytesLogoColor);
  const logoNegro = await documento.embedPng(bytesLogoNegro);

  const paginas = [];
  let pagina = null;
  let y = 0;

  function dibujarCabeceraPagina(esPrimera) {
    const altoLogo = esPrimera ? 40 : 28;
    const escalaLogo = altoLogo / logoColor.height;
    const yLogo = ALTO_PAGINA - (esPrimera ? 68 : 54);

    pagina.drawImage(logoColor, {
      x: MARGEN_LATERAL,
      y: yLogo,
      width: logoColor.width * escalaLogo,
      height: altoLogo,
    });

    const etiquetaNumero = paraPdf("Acta N°");
    const valorNumero = paraPdf(contenido.numeroFormateado);
    pagina.drawText(etiquetaNumero, {
      x: ANCHO_PAGINA - MARGEN_LATERAL - fuenteNegrita.widthOfTextAtSize(etiquetaNumero, 10.5),
      y: ALTO_PAGINA - 46,
      size: 10.5,
      font: fuenteNegrita,
      color: COLOR_INK,
    });
    pagina.drawText(valorNumero, {
      x: ANCHO_PAGINA - MARGEN_LATERAL - fuente.widthOfTextAtSize(valorNumero, 10.5),
      y: ALTO_PAGINA - 61,
      size: 10.5,
      font: fuente,
      color: COLOR_TEXT,
    });

    if (esPrimera) {
      pagina.drawText(paraPdf("ACTA DE REGISTRO DE VOTACIÓN"), {
        x: MARGEN_LATERAL,
        y: ALTO_PAGINA - 94,
        size: 12.5,
        font: fuenteNegrita,
        color: COLOR_INK,
      });
      pagina.drawText(paraPdf("Registro documental de calificaciones emitidas por el jurado"), {
        x: MARGEN_LATERAL,
        y: ALTO_PAGINA - 111,
        size: 10,
        font: fuente,
        color: COLOR_TEXT,
      });
      pagina.drawLine({
        start: { x: MARGEN_LATERAL, y: ALTO_PAGINA - 126 },
        end: { x: ANCHO_PAGINA - MARGEN_LATERAL, y: ALTO_PAGINA - 126 },
        thickness: 1.6,
        color: COLOR_ROSE,
      });
      y = ALTO_PAGINA - 146;
    } else {
      pagina.drawText(paraPdf("ACTA DE REGISTRO DE VOTACIÓN · Continuación"), {
        x: MARGEN_LATERAL + logoColor.width * escalaLogo + 12,
        y: ALTO_PAGINA - 46,
        size: 9.5,
        font: fuenteNegrita,
        color: COLOR_INK,
      });
      pagina.drawLine({
        start: { x: MARGEN_LATERAL, y: ALTO_PAGINA - 68 },
        end: { x: ANCHO_PAGINA - MARGEN_LATERAL, y: ALTO_PAGINA - 68 },
        thickness: 1.2,
        color: COLOR_ROSE,
      });
      y = ALTO_PAGINA - 88;
    }
  }

  function nuevaPagina(esPrimera = false) {
    pagina = documento.addPage([ANCHO_PAGINA, ALTO_PAGINA]);
    paginas.push(pagina);
    dibujarCabeceraPagina(esPrimera);
  }

  function asegurarEspacio(alto) {
    if (y - alto < MARGEN_INFERIOR) {
      nuevaPagina(false);
    }
  }

  nuevaPagina(true);

  // Grilla de metadatos (2 filas × 3 columnas centradas como el modelo de referencia).
  function dibujarFilaMetadatos(campos) {
    const anchoCol = ANCHO_UTIL / campos.length;
    const tamanoLabel = 9.5;
    const tamanoValor = 9.5;
    const altoLineaValor = 13;

    const bloques = campos.map((campo) => ({
      label: paraPdf(campo.label),
      lineasValor: partirTexto(campo.valor, anchoCol - 12, tamanoValor, fuente),
    }));
    const maxLineas = Math.max(1, ...bloques.map((b) => b.lineasValor.length));
    const altoBloque = 16 + maxLineas * altoLineaValor + 10;
    asegurarEspacio(altoBloque);

    bloques.forEach((bloque, idx) => {
      const centroX = MARGEN_LATERAL + idx * anchoCol + anchoCol / 2;
      const anchoLabel = fuenteNegrita.widthOfTextAtSize(bloque.label, tamanoLabel);
      pagina.drawText(bloque.label, {
        x: centroX - anchoLabel / 2,
        y: y - tamanoLabel,
        size: tamanoLabel,
        font: fuenteNegrita,
        color: COLOR_INK,
      });
      bloque.lineasValor.forEach((linea, lineaIdx) => {
        const anchoLinea = fuente.widthOfTextAtSize(linea, tamanoValor);
        pagina.drawText(linea, {
          x: centroX - anchoLinea / 2,
          y: y - 16 - tamanoValor - lineaIdx * altoLineaValor,
          size: tamanoValor,
          font: fuente,
          color: COLOR_TEXT,
        });
      });
    });

    y -= altoBloque;
  }

  const edicionEtiqueta = contenido.edicion.anio
    ? `${contenido.edicion.nombre} (${contenido.edicion.anio})`
    : contenido.edicion.nombre;

  dibujarFilaMetadatos([
    { label: "Noche de evaluación", valor: contenido.noche.nombre },
    { label: "Fecha de evaluación", valor: contenido.noche.fechaTexto },
    { label: "Escribano/a interviniente", valor: contenido.escribano.nombre },
  ]);

  dibujarFilaMetadatos([
    { label: "Jurado interviniente", valor: contenido.jurado.nombre },
    { label: "Especialidad", valor: contenido.especialidad.nombre },
    { label: "Edición", valor: edicionEtiqueta },
  ]);

  if (contenido.relevo && contenido.juradosIntervinientes.length > 1) {
    const nombresRelevo = contenido.juradosIntervinientes
      .map((j) => `${j.nombre} (${j.rol === "TITULAR" ? "Titular" : "Suplente"})`)
      .join(" -> ");
    const textoRelevo = `Relevo registrado: ${nombresRelevo}`;
    const lineasRelevo = partirTexto(textoRelevo, ANCHO_UTIL, 8.5, fuente);
    asegurarEspacio(lineasRelevo.length * 12 + 8);
    lineasRelevo.forEach((linea) => {
      pagina.drawText(linea, {
        x: MARGEN_LATERAL,
        y: y - 8.5,
        size: 8.5,
        font: fuente,
        color: COLOR_MUTED,
      });
      y -= 12;
    });
    y -= 6;
  }

  // Sección de ítems votados.
  y -= 6;
  asegurarEspacio(36);
  pagina.drawText(paraPdf("Ítems votados"), {
    x: MARGEN_LATERAL,
    y: y - 10,
    size: 10.5,
    font: fuenteNegrita,
    color: COLOR_INK,
  });
  y -= 22;

  if (contenido.items.length === 0) {
    const mensajeVacio = "Planilla sin filas puntuables; recepción oficial confirmada sin calificaciones numéricas.";
    const lineas = partirTexto(mensajeVacio, ANCHO_UTIL - 20, 9, fuente);
    const altoCaja = lineas.length * 13 + 16;
    asegurarEspacio(altoCaja + 12);
    pagina.drawRectangle({
      x: MARGEN_LATERAL,
      y: y - altoCaja,
      width: ANCHO_UTIL,
      height: altoCaja,
      borderWidth: 1,
      borderColor: COLOR_BORDER,
      color: COLOR_HEADER_BG,
    });
    lineas.forEach((linea, idx) => {
      pagina.drawText(linea, {
        x: MARGEN_LATERAL + 10,
        y: y - 11 - 9 - idx * 13,
        size: 9,
        font: fuente,
        color: COLOR_TEXT,
      });
    });
    y -= altoCaja + 14;
  } else {
    const columnas = contenido.mostrarAutorPorFila
      ? [
          { titulo: "N°", ancho: ANCHO_UTIL * 0.055, alinear: "centro" },
          { titulo: "Rubro", ancho: ANCHO_UTIL * 0.165, alinear: "izquierda" },
          { titulo: "Ítem evaluado", ancho: ANCHO_UTIL * 0.19, alinear: "izquierda" },
          { titulo: "Comparsa", ancho: ANCHO_UTIL * 0.16, alinear: "izquierda" },
          { titulo: "Participante / Grupo", ancho: ANCHO_UTIL * 0.19, alinear: "izquierda" },
          { titulo: "Autor", ancho: ANCHO_UTIL * 0.125, alinear: "izquierda" },
          { titulo: "Puntaje", ancho: ANCHO_UTIL * 0.115, alinear: "centro", negrita: true },
        ]
      : [
          { titulo: "N°", ancho: ANCHO_UTIL * 0.06, alinear: "centro" },
          { titulo: "Rubro", ancho: ANCHO_UTIL * 0.18, alinear: "izquierda" },
          { titulo: "Ítem evaluado", ancho: ANCHO_UTIL * 0.22, alinear: "izquierda" },
          { titulo: "Comparsa", ancho: ANCHO_UTIL * 0.18, alinear: "izquierda" },
          { titulo: "Participante / Grupo", ancho: ANCHO_UTIL * 0.23, alinear: "izquierda" },
          { titulo: "Puntaje", ancho: ANCHO_UTIL * 0.13, alinear: "centro", negrita: true },
        ];

    const tamano = contenido.mostrarAutorPorFila ? 7.8 : 8.5;
    const rellenoX = 5;
    const rellenoY = 5.5;
    const altoLinea = tamano * 1.3;

    const encabezadoLineas = columnas.map((col) =>
      partirTexto(col.titulo, Math.max(col.ancho - rellenoX * 2, 10), tamano, fuenteNegrita));
    const maxLineasEncabezado = Math.max(1, ...encabezadoLineas.map((l) => l.length));
    const altoEncabezado = maxLineasEncabezado * altoLinea + rellenoY * 2;

    function dibujarBordesFila(ySuperior, altoFila, { esEncabezado = false, esZebra = false } = {}) {
      if (esEncabezado) {
        pagina.drawRectangle({
          x: MARGEN_LATERAL,
          y: ySuperior - altoFila,
          width: ANCHO_UTIL,
          height: altoFila,
          color: COLOR_HEADER_BG,
        });
      } else if (esZebra) {
        pagina.drawRectangle({
          x: MARGEN_LATERAL,
          y: ySuperior - altoFila,
          width: ANCHO_UTIL,
          height: altoFila,
          color: COLOR_ZEBRA_BG,
        });
      }

      pagina.drawRectangle({
        x: MARGEN_LATERAL,
        y: ySuperior - altoFila,
        width: ANCHO_UTIL,
        height: altoFila,
        borderWidth: esEncabezado ? 1 : 0.75,
        borderColor: COLOR_BORDER,
      });

      let xDiv = MARGEN_LATERAL;
      for (let i = 0; i < columnas.length - 1; i += 1) {
        xDiv += columnas[i].ancho;
        pagina.drawLine({
          start: { x: xDiv, y: ySuperior },
          end: { x: xDiv, y: ySuperior - altoFila },
          thickness: 0.75,
          color: COLOR_BORDER,
        });
      }
    }

    function dibujarEncabezadoTabla() {
      asegurarEspacio(altoEncabezado + 22);
      const yInicio = y;
      dibujarBordesFila(yInicio, altoEncabezado, { esEncabezado: true });

      let x = MARGEN_LATERAL;
      columnas.forEach((col, colIdx) => {
        const lineas = encabezadoLineas[colIdx];
        const altoContenido = lineas.length * altoLinea;
        const offsetVertical = (altoEncabezado - altoContenido) / 2;
        lineas.forEach((linea, lineaIdx) => {
          const anchoTxt = fuenteNegrita.widthOfTextAtSize(linea, tamano);
          const xTxt = x + (col.ancho - anchoTxt) / 2;
          pagina.drawText(linea, {
            x: Math.max(x + rellenoX, xTxt),
            y: yInicio - offsetVertical - tamano - lineaIdx * altoLinea + 1.5,
            size: tamano,
            font: fuenteNegrita,
            color: COLOR_INK,
          });
        });
        x += col.ancho;
      });
      y -= altoEncabezado;
    }

    dibujarEncabezadoTabla();

    contenido.items.forEach((item, idxFila) => {
      const valores = contenido.mostrarAutorPorFila
        ? [
            String(item.orden),
            item.rubro,
            item.itemEvaluado,
            item.comparsa,
            item.participanteGrupo,
            item.autorNombre,
            item.puntajeTexto,
          ]
        : [
            String(item.orden),
            item.rubro,
            item.itemEvaluado,
            item.comparsa,
            item.participanteGrupo,
            item.puntajeTexto,
          ];

      const celdasLineas = valores.map((valor, colIdx) => {
        const col = columnas[colIdx];
        const fuenteCelda = col.negrita ? fuenteNegrita : fuente;
        return partirTexto(valor, Math.max(col.ancho - rellenoX * 2, 10), tamano, fuenteCelda);
      });
      const maxLineas = Math.max(1, ...celdasLineas.map((l) => l.length));
      const altoFila = Math.max(22, maxLineas * altoLinea + rellenoY * 2);

      if (y - altoFila < MARGEN_INFERIOR) {
        nuevaPagina(false);
        dibujarEncabezadoTabla();
      }

      const yInicio = y;
      dibujarBordesFila(yInicio, altoFila, { esZebra: idxFila % 2 === 1 });

      let x = MARGEN_LATERAL;
      celdasLineas.forEach((lineas, colIdx) => {
        const col = columnas[colIdx];
        const fuenteCelda = col.negrita ? fuenteNegrita : fuente;
        const altoContenido = lineas.length * altoLinea;
        const offsetVertical = (altoFila - altoContenido) / 2;
        lineas.forEach((linea, lineaIdx) => {
          const anchoTxt = fuenteCelda.widthOfTextAtSize(linea, tamano);
          const xTxt = col.alinear === "centro"
            ? x + (col.ancho - anchoTxt) / 2
            : x + rellenoX;
          pagina.drawText(linea, {
            x: xTxt,
            y: yInicio - offsetVertical - tamano - lineaIdx * altoLinea + 1.5,
            size: tamano,
            font: fuenteCelda,
            color: col.negrita ? COLOR_INK : COLOR_TEXT,
          });
        });
        x += col.ancho;
      });
      y -= altoFila;
    });
    y -= 16;
  }

  // Bloque CONSTANCIA Y CONFORMIDAD (texto limpio sin jerga técnica).
  function dibujarConstancia() {
    const tituloPrefijo = "CONSTANCIA Y CONFORMIDAD";
    const separacionPrefijo = 5;
    const cuerpo = paraPdf(
      `Se deja constancia de que los rubros, ítems, comparsas, participantes o grupos y las calificaciones ` +
      `consignadas en la presente acta corresponden exactamente a los votos emitidos por el jurado durante la ` +
      `noche de evaluación indicada, registrados oficialmente el ${contenido.planilla.recibidaLegible}.`,
    );

    const tamano = 8.8;
    const altoLinea = 12.6;
    const anchoPrefijo = fuenteNegrita.widthOfTextAtSize(tituloPrefijo, tamano) + separacionPrefijo;

    // Primera línea comparte espacio con el prefijo en negrita; las siguientes usan ANCHO_UTIL completo.
    const palabras = cuerpo.split(/\s+/).filter(Boolean);
    const lineasCuerpo = [];
    let actual = "";
    let limiteActual = Math.max(60, ANCHO_UTIL - anchoPrefijo);
    for (const palabra of palabras) {
      const candidata = actual ? `${actual} ${palabra}` : palabra;
      if (fuente.widthOfTextAtSize(candidata, tamano) <= limiteActual) {
        actual = candidata;
      } else {
        lineasCuerpo.push(actual);
        actual = palabra;
        limiteActual = ANCHO_UTIL;
      }
    }
    if (actual) lineasCuerpo.push(actual);

    const altoTotal = lineasCuerpo.length * altoLinea + 18;
    asegurarEspacio(altoTotal);

    const yTexto = y;
    pagina.drawText(tituloPrefijo, {
      x: MARGEN_LATERAL,
      y: yTexto - tamano,
      size: tamano,
      font: fuenteNegrita,
      color: COLOR_INK,
    });

    lineasCuerpo.forEach((linea, idx) => {
      pagina.drawText(linea, {
        x: idx === 0 ? MARGEN_LATERAL + anchoPrefijo : MARGEN_LATERAL,
        y: yTexto - tamano - idx * altoLinea,
        size: tamano,
        font: fuente,
        color: COLOR_TEXT,
      });
    });

    y -= altoTotal;
  }

  dibujarConstancia();

  // Bloque de firmas: nunca se divide entre dos páginas.
  const columnasFirma = contenido.relevo && contenido.juradosIntervinientes.length > 1
    ? [
        ...contenido.juradosIntervinientes.map((j) => ({
          lineasTitulo: [j.rol === "TITULAR" ? "Firma del Jurado titular" : "Firma del Jurado suplente"],
          aclaracion: j.nombre,
        })),
        {
          lineasTitulo: ["Firma del Escribano/a", "interviniente"],
          aclaracion: contenido.escribano.nombre,
        },
      ]
    : [
        {
          lineasTitulo: ["Firma del Jurado", "votante"],
          aclaracion: contenido.jurado.nombre,
        },
        {
          lineasTitulo: ["Firma del Escribano/a", "interviniente"],
          aclaracion: contenido.escribano.nombre,
        },
      ];

  const altoFirmas = 114;
  asegurarEspacio(altoFirmas);

  pagina.drawLine({
    start: { x: MARGEN_LATERAL, y },
    end: { x: ANCHO_PAGINA - MARGEN_LATERAL, y },
    thickness: 1,
    color: COLOR_BORDER,
  });
  y -= 18;

  const anchoColFirma = ANCHO_UTIL / columnasFirma.length;
  const anchoLineaFirma = Math.min(150, anchoColFirma - 24);
  columnasFirma.forEach((col, idx) => {
    const centroX = MARGEN_LATERAL + idx * anchoColFirma + anchoColFirma / 2;
    col.lineasTitulo.forEach((linea, lineaIdx) => {
      const t = paraPdf(linea);
      const anchoT = fuente.widthOfTextAtSize(t, 9.5);
      pagina.drawText(t, {
        x: centroX - anchoT / 2,
        y: y - 9.5 - lineaIdx * 12.5,
        size: 9.5,
        font: fuente,
        color: COLOR_TEXT,
      });
    });

    const yLineaFirma = y - 62;
    pagina.drawLine({
      start: { x: centroX - anchoLineaFirma / 2, y: yLineaFirma },
      end: { x: centroX + anchoLineaFirma / 2, y: yLineaFirma },
      thickness: 1,
      color: COLOR_BORDER,
    });

    const etiquetaAclaracion = paraPdf("Aclaración");
    const anchoAcl = fuente.widthOfTextAtSize(etiquetaAclaracion, 8.5);
    pagina.drawText(etiquetaAclaracion, {
      x: centroX - anchoAcl / 2,
      y: yLineaFirma - 13,
      size: 8.5,
      font: fuente,
      color: COLOR_TEXT,
    });

    const nombreAclaracion = partirTexto(col.aclaracion, anchoColFirma - 14, 8, fuente)[0] ?? "";
    const anchoNom = fuente.widthOfTextAtSize(nombreAclaracion, 8);
    pagina.drawText(nombreAclaracion, {
      x: centroX - anchoNom / 2,
      y: yLineaFirma - 24,
      size: 8,
      font: fuente,
      color: COLOR_MUTED,
    });
  });

  // Pie de página en todas las hojas.
  const totalPaginas = paginas.length;
  const altoLogoPie = 20;
  const escalaPie = altoLogoPie / logoNegro.height;
  paginas.forEach((paginaActual, idx) => {
    paginaActual.drawLine({
      start: { x: MARGEN_LATERAL, y: 56 },
      end: { x: ANCHO_PAGINA - MARGEN_LATERAL, y: 56 },
      thickness: 1,
      color: COLOR_BORDER,
    });

    paginaActual.drawImage(logoNegro, {
      x: MARGEN_LATERAL,
      y: 26,
      width: logoNegro.width * escalaPie,
      height: altoLogoPie,
    });

    if (contenido.planilla.codigoVerificacion) {
      paginaActual.drawText(paraPdf(`Cód. ${contenido.planilla.codigoVerificacion}`), {
        x: MARGEN_LATERAL + logoNegro.width * escalaPie + 14,
        y: 34,
        size: 7.5,
        font: fuente,
        color: COLOR_MUTED,
      });
    }

    const numeroPagina = `Página ${idx + 1} de ${totalPaginas}`;
    const anchoNum = fuente.widthOfTextAtSize(numeroPagina, 8.5);
    const etiquetaPie = "DOCUMENTO DE REGISTRO  ";
    const anchoEtiqueta = fuente.widthOfTextAtSize(etiquetaPie, 8.5);

    paginaActual.drawText(etiquetaPie, {
      x: ANCHO_PAGINA - MARGEN_LATERAL - anchoNum - anchoEtiqueta,
      y: 34,
      size: 8.5,
      font: fuente,
      color: COLOR_MUTED,
    });
    paginaActual.drawText(numeroPagina, {
      x: ANCHO_PAGINA - MARGEN_LATERAL - anchoNum,
      y: 34,
      size: 8.5,
      font: fuenteNegrita,
      color: COLOR_INK,
    });
  });

  return Buffer.from(await documento.save());
}

export async function ensamblarLotePdf(buffersPdf) {
  const destino = await PDFDocument.create();
  destino.setTitle("Lote de actas de registro de votación por jornada");
  destino.setSubject("Actas individuales de registro de votación");
  destino.setProducer("Sistema Carnavales 2027");
  destino.setCreator("Sistema Carnavales 2027");

  for (const buffer of buffersPdf) {
    const origen = await PDFDocument.load(buffer);
    const paginas = await destino.copyPages(origen, origen.getPageIndices());
    for (const pagina of paginas) {
      destino.addPage(pagina);
    }
  }

  return Buffer.from(await destino.save());
}

export function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}
