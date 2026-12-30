// Contenido y representación PDF de las planillas e informes del Comisario.
// Capa pura: arma el JSON canónico que se conserva como evidencia y lo dibuja
// como muestra para validación. No incluye notas, puntajes ni datos del jurado.
// No afirma firma digital: solo reserva espacios para firma manuscrita.

import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { evaluarDimensiones, limitesComposicion } from "./controles.js";

const ANCHO_PAGINA = 595.28;
const ALTO_PAGINA = 841.89;
const MARGEN_LATERAL = 50;
const MARGEN_INFERIOR = 84;
const ANCHO_UTIL = ANCHO_PAGINA - 2 * MARGEN_LATERAL;

const RUTA_LOGO_COLOR = new URL("../actas/assets/logotipo-color.png", import.meta.url);
const RUTA_LOGO_NEGRO = new URL("../actas/assets/logotipo-negro.png", import.meta.url);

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

const COLOR_ROSE = rgb(0.784, 0.118, 0.42);
const COLOR_INK = rgb(0.102, 0.114, 0.141);
const COLOR_TEXT = rgb(0.22, 0.25, 0.3);
const COLOR_MUTED = rgb(0.42, 0.45, 0.5);
const COLOR_BORDER = rgb(0.76, 0.78, 0.82);
const COLOR_HEADER_BG = rgb(0.965, 0.97, 0.98);
const COLOR_ZEBRA_BG = rgb(0.988, 0.99, 0.995);
const COLOR_WARN_BG = rgb(1, 0.96, 0.9);
const COLOR_WARN_BORDER = rgb(0.85, 0.6, 0.2);

const CAMPOS_INCIDENTE = ["participantes", "evidencia", "servicio", "coc", "descargo", "resolucion"];
const ETIQUETAS_INCIDENTE = {
  participantes: "Participantes involucrados",
  evidencia: "Referencia de evidencia",
  servicio: "Comunicación al servicio técnico",
  coc: "Comunicación a la COC",
  descargo: "Descargo",
  resolucion: "Resolución de la COC",
};

const ETIQUETAS_COMPOSICION = {
  total: "Total de integrantes",
  bailarines: "Bailarines",
  menores: "Bailarines de 4 a 11 años",
  ritmistas: "Ritmistas",
  mayores11: "Mayores de 11 entre ritmistas",
};

function texto(valor) {
  if (valor === null || valor === undefined) return "";
  if (typeof valor === "string") return valor;
  if (typeof valor === "number" || typeof valor === "boolean") return String(valor);
  return "";
}

function paraPdf(valor) {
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

function iso(valor) {
  if (!valor) return null;
  const fecha = valor instanceof Date ? valor : new Date(valor);
  return Number.isNaN(fecha.getTime()) ? null : fecha.toISOString();
}

function formatearFechaHora(valor) {
  const normal = iso(valor);
  if (!normal) return "sin registrar";
  return new Date(normal).toLocaleString("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  });
}

function formatearHora(valor) {
  const normal = iso(valor);
  if (!normal) return "sin registrar";
  return new Date(normal).toLocaleTimeString("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  });
}

function formatearFecha(valor) {
  const normal = iso(valor ? `${valor}T12:00:00-03:00` : null);
  if (!normal) return "sin fecha";
  return new Date(normal).toLocaleDateString("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    day: "2-digit", month: "2-digit", year: "numeric",
  });
}

function formatearDuracion(segundos) {
  if (segundos === null || segundos === undefined) return "sin calcular";
  const total = Math.max(0, Math.trunc(segundos));
  const minutos = Math.floor(total / 60);
  const resto = total % 60;
  return minutos > 0 ? `${minutos} min ${resto} s` : `${resto} s`;
}

function diferencias(declarado, observado) {
  const resultado = {};
  for (const clave of Object.keys(limitesComposicion)) {
    const a = entero(declarado?.[clave]);
    const b = entero(observado?.[clave]);
    resultado[clave] = a === null || b === null ? null : b - a;
  }
  return resultado;
}

function alertasDe(observado, categoria) {
  if (categoria !== "PRIMERA" || !observado) return [];
  return Object.keys(limitesComposicion).filter((clave) =>
    clave === "menores"
      ? entero(observado[clave]) > limitesComposicion[clave]
      : entero(observado[clave]) < limitesComposicion[clave]);
}

function duracion(desde, hasta) {
  const a = Date.parse(desde ?? "");
  const b = Date.parse(hasta ?? "");
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
  return Math.round((b - a) / 1000);
}

function desarrolloDesdeMarcas(marcas) {
  const porTipo = (tipo) => marcas.find((m) => m.tipo === tipo) ?? null;
  const ingreso = porTipo("INGRESO");
  const salida = porTipo("SALIDA");
  const inicioBateria = porTipo("INICIO_BATERIA");
  const finBateria = porTipo("FIN_BATERIA");
  const interrupciones = [];
  let abierta = null;
  for (const marca of marcas) {
    if (marca.tipo === "INTERRUPCION") {
      if (abierta) interrupciones.push({ inicio: abierta.observadaEn, fin: null, segundos: null });
      abierta = marca;
    } else if (marca.tipo === "REANUDACION") {
      interrupciones.push({
        inicio: abierta?.observadaEn ?? null,
        fin: marca.observadaEn,
        segundos: abierta ? duracion(abierta.observadaEn, marca.observadaEn) : null,
      });
      abierta = null;
    }
  }
  if (abierta) interrupciones.push({ inicio: abierta.observadaEn, fin: null, segundos: null });
  const completas = interrupciones.filter((i) => i.segundos !== null);
  return {
    presencia: porTipo("PRESENCIA")?.observadaEn ?? null,
    ingreso: ingreso?.observadaEn ?? null,
    inicioBateria: inicioBateria?.observadaEn ?? null,
    finBateria: finBateria?.observadaEn ?? null,
    salida: salida?.observadaEn ?? null,
    desfileSegundos: duracion(ingreso?.observadaEn, salida?.observadaEn),
    bateriaSegundos: duracion(inicioBateria?.observadaEn, finBateria?.observadaEn),
    interrupciones,
    interrupcionSegundos: interrupciones.length
      ? completas.reduce((total, i) => total + i.segundos, 0) : 0,
    interrupcionAbierta: interrupciones.some((i) => i.fin === null),
  };
}

function normalizarConteos(controles, categoria) {
  return controles.filter((c) => c.tipo === "CONTEO").map((control) => {
    const declarado = control.datos?.declarado ?? {};
    const observado = control.datos?.observado ?? {};
    return {
      operacionId: control.operationId,
      version: control.version,
      observadaEn: control.observadaEn,
      recibidaEn: control.recibidaEn,
      declarado: Object.fromEntries(Object.keys(limitesComposicion).map((k) => [k, entero(declarado[k])])),
      observado: Object.fromEntries(Object.keys(limitesComposicion).map((k) => [k, entero(observado[k])])),
      diferencias: diferencias(declarado, observado),
      alertas: alertasDe(observado, categoria),
      listaConsultada: Boolean(control.datos?.listaConsultada),
      observaciones: texto(control.datos?.observaciones) || null,
    };
  });
}

function normalizarDimensiones(controles) {
  return controles.filter((c) => c.tipo === "DIMENSIONES").map((control) => {
    const evaluacion = evaluarDimensiones(control.datos);
    return {
      operacionId: control.operationId,
      version: control.version,
      observadaEn: control.observadaEn,
      recibidaEn: control.recibidaEn,
      referenciaActaInicial: texto(control.datos?.referenciaActaInicial).trim(),
      cronometrosSincronizados: typeof control.datos?.cronometrosSincronizados === "boolean"
        ? control.datos.cronometrosSincronizados
        : null,
      observaciones: texto(control.datos?.observaciones) || null,
      estructuras: evaluacion.estructurasEvaluadas.map((e) => ({
        tipo: texto(e.tipo),
        nombre: texto(e.nombre).trim(),
        anchoM: Number(e.anchoM),
        largoM: Number(e.largoM),
        alertas: e.alertas,
      })),
      alertas: evaluacion.alertas,
    };
  });
}

function normalizarIncidentes(controles) {
  const incidentes = controles.filter((c) => c.tipo === "INCIDENTE");
  const ampliaciones = controles.filter((c) => c.tipo === "AMPLIACION");
  return incidentes.map((incidente) => {
    const propias = ampliaciones
      .filter((a) => a.datos?.incidenteId?.toLowerCase() === incidente.operationId)
      .sort((a, b) => a.version - b.version);
    const campos = {};
    for (const clave of CAMPOS_INCIDENTE) {
      if (texto(incidente.datos?.[clave]).trim()) campos[clave] = texto(incidente.datos[clave]).trim();
    }
    return {
      operacionId: incidente.operationId,
      version: incidente.version,
      descripcion: texto(incidente.datos?.descripcion).trim(),
      observadaEn: incidente.observadaEn,
      recibidaEn: incidente.recibidaEn,
      campos,
      ampliaciones: propias.map((a) => ({
        operacionId: a.operationId,
        version: a.version,
        observadaEn: a.observadaEn,
        recibidaEn: a.recibidaEn,
        campos: Object.fromEntries(CAMPOS_INCIDENTE
          .filter((clave) => texto(a.datos?.[clave]).trim())
          .map((clave) => [clave, texto(a.datos[clave]).trim()])),
      })),
    };
  });
}

function tieneCampo(incidente, clave) {
  return incidente.campos[clave] || incidente.ampliaciones.some(a => a.campos[clave]);
}

function pendientesDePasada({ marcas, conteos, incidentes }) {
  const pendientes = [];
  const tipos = new Set(marcas.map((m) => m.tipo));
  if (!tipos.has("PRESENCIA")) pendientes.push("Sin constancia de presencia.");
  if (!tipos.has("INGRESO")) pendientes.push("Sin marca de ingreso.");
  if (tipos.has("INGRESO") && !tipos.has("SALIDA")) pendientes.push("Desfile sin marca de salida.");
  if (tipos.has("INICIO_BATERIA") && !tipos.has("FIN_BATERIA")) pendientes.push("Batería sin fin registrado.");
  if (tipos.has("FIN_BATERIA") && !tipos.has("INICIO_BATERIA")) pendientes.push("Fin de batería sin inicio registrado.");
  if (desarrolloDesdeMarcas(marcas).interrupcionAbierta) pendientes.push("Interrupción sin reanudación.");
  if (conteos.length === 0) pendientes.push("Sin conteo de integrantes.");
  const sinDescargo = incidentes.filter((i) => !tieneCampo(i, "descargo")).length;
  if (sinDescargo) pendientes.push(`Incidentes sin descargo registrado: ${sinDescargo}.`);
  const sinResolucion = incidentes.filter((i) => !tieneCampo(i, "resolucion")).length;
  if (sinResolucion) pendientes.push(`Incidentes sin resolución de la COC: ${sinResolucion}.`);
  return pendientes;
}

function rectificacionDesde(version, motivo, reemplaza) {
  if (version <= 1) return null;
  return {
    motivo: texto(motivo),
    reemplaza: reemplaza
      ? { id: reemplaza.id, version: reemplaza.version, generadoEn: iso(reemplaza.generadoEn) }
      : null,
  };
}

function normalizarPasada(pasada) {
  return {
    id: pasada.id,
    orden: entero(pasada.orden),
    comparsa: texto(pasada.comparsa),
    categoria: texto(pasada.categoria),
    programadoEn: iso(pasada.programadoEn),
  };
}

export function construirContenidoPlanilla({
  edicion,
  noche,
  comisario,
  pasada,
  version,
  motivoRectificacion = null,
  reemplaza = null,
  generadoEn,
  marcas,
  controles,
}) {
  const pasadaNormal = normalizarPasada(pasada);
  const conteos = normalizarConteos(controles, pasadaNormal.categoria);
  const dimensiones = normalizarDimensiones(controles);
  const incidentes = normalizarIncidentes(controles);
  return {
    muestra: "MUESTRA PARA VALIDACIÓN",
    tipo: "PLANILLA_PASADA",
    version: entero(version) ?? 1,
    edicion: { id: texto(edicion.id), nombre: texto(edicion.nombre), anio: entero(edicion.anio) },
    noche: {
      id: texto(noche.id),
      nombre: texto(noche.nombre),
      orden: entero(noche.orden),
      fecha: iso(noche.fecha)?.slice(0, 10) ?? null,
    },
    comisario: {
      id: texto(comisario.id),
      nombre: texto(comisario.nombre),
      ayudantes: (comisario.ayudantes ?? []).map(texto).filter(Boolean),
    },
    pasada: pasadaNormal,
    generadoEn: iso(generadoEn) ?? new Date().toISOString(),
    marcas: marcas.map((m) => ({
      tipo: texto(m.tipo),
      fuente: m.fuente,
      programadoEn: iso(m.programadoEn),
      version: entero(m.version),
      observadaEn: iso(m.observadaEn),
      recibidaEn: iso(m.recibidaEn),
    })),
    desarrollo: desarrolloDesdeMarcas(marcas),
    conteos,
    dimensiones,
    incidentes,
    pendientes: pendientesDePasada({ marcas, conteos, incidentes }),
    rectificacion: rectificacionDesde(entero(version) ?? 1, motivoRectificacion, reemplaza),
  };
}

export function construirContenidoInforme({
  edicion,
  noche,
  comisario,
  version,
  motivoRectificacion = null,
  reemplaza = null,
  generadoEn,
  pasadas,
  marcasPorPasada,
  controles,
}) {
  const generales = controles.filter((c) => c.pasadaId === null || c.pasadaId === undefined);
  const incidentesGenerales = normalizarIncidentes(generales);
  const detalle = pasadas.map((pasada) => {
    const marcas = marcasPorPasada.get(pasada.id) ?? [];
    const propios = controles.filter((c) => c.pasadaId === pasada.id);
    const conteos = normalizarConteos(propios, pasada.categoria);
    const dimensiones = normalizarDimensiones(propios);
    const incidentes = normalizarIncidentes(propios);
    return {
      pasada: normalizarPasada(pasada),
      desarrollo: desarrolloDesdeMarcas(marcas),
      marcas,
      conteos,
      dimensiones,
      incidentes,
      pendientes: pendientesDePasada({ marcas, conteos, incidentes }),
    };
  });
  const pasadaSinContenido = [
    ...detalle.flatMap((p) => p.pendientes.map((m) => `${p.pasada.comparsa}: ${m}`)),
    ...(detalle.length === 0 ? ["La jornada no tiene comparsas activas programadas."] : []),
    ...incidentesGenerales.filter((i) => !tieneCampo(i, "resolucion"))
      .map((i) => `Incidente general sin resolución de la COC: ${i.descripcion}`),
  ];
  return {
    muestra: "MUESTRA PARA VALIDACIÓN",
    tipo: "INFORME_NOCHE",
    version: entero(version) ?? 1,
    edicion: { id: texto(edicion.id), nombre: texto(edicion.nombre), anio: entero(edicion.anio) },
    noche: {
      id: texto(noche.id),
      nombre: texto(noche.nombre),
      orden: entero(noche.orden),
      fecha: iso(noche.fecha)?.slice(0, 10) ?? null,
    },
    comisario: {
      id: texto(comisario.id),
      nombre: texto(comisario.nombre),
      ayudantes: (comisario.ayudantes ?? []).map(texto).filter(Boolean),
    },
    generadoEn: iso(generadoEn) ?? new Date().toISOString(),
    totales: {
      pasadas: detalle.length,
      conConteo: detalle.filter((p) => p.conteos.length > 0).length,
      incidentes: detalle.reduce((total, p) => total + p.incidentes.length, 0) + incidentesGenerales.length,
      pendientes: pasadaSinContenido.length,
    },
    pasadas: detalle,
    incidentesGenerales,
    pendientes: pasadaSinContenido,
    rectificacion: rectificacionDesde(entero(version) ?? 1, motivoRectificacion, reemplaza),
  };
}

export function hashCanonico(contenido) {
  // jsonb no conserva el orden de claves de JavaScript.
  const json = JSON.stringify(contenido, (_, valor) =>
    valor && typeof valor === "object" && !Array.isArray(valor)
      ? Object.fromEntries(Object.keys(valor).sort().map(k => [k, valor[k]])) : valor);
  return sha256(json);
}

function codigoCorto(hash) {
  const limpio = texto(hash).trim().toUpperCase();
  if (limpio.length < 12) return null;
  const prefijo = limpio.slice(0, 12);
  return `${prefijo.slice(0, 4)}-${prefijo.slice(4, 8)}-${prefijo.slice(8, 12)}`;
}

export async function generarPdfDocumento(contenido, { codigoVerificacion } = {}) {
  const documento = await PDFDocument.create();
  const planilla = contenido.tipo === "PLANILLA_PASADA";
  const numero = String(entero(contenido.version) ?? 1).padStart(3, "0");
  const tituloDocumento = planilla ? "PLANILLA DE CONTROL DE DESFILE" : "INFORME NOCTURNO DEL COMISARIO";
  documento.setTitle(`${tituloDocumento} N° ${numero}`);
  documento.setSubject("Muestra para validación del modelo documental del Comisario de Corsos");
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

  function partir(valor, ancho, tamano, font = fuente) {
    const limpio = paraPdf(valor).trim();
    if (!limpio) return [""];
    const cortar = (palabra) => {
      const partes = [];
      let actual = "";
      for (const caracter of palabra) {
        const candidata = actual + caracter;
        if (actual && font.widthOfTextAtSize(candidata, tamano) > ancho) {
          partes.push(actual);
          actual = caracter;
        } else actual = candidata;
      }
      if (actual) partes.push(actual);
      return partes;
    };
    const lineas = [];
    let actual = "";
    for (const palabra of limpio.split(/\s+/).filter(Boolean)) {
      const candidata = actual ? `${actual} ${palabra}` : palabra;
      if (font.widthOfTextAtSize(candidata, tamano) <= ancho) {
        actual = candidata;
        continue;
      }
      if (actual) lineas.push(actual);
      if (font.widthOfTextAtSize(palabra, tamano) > ancho) {
        const partes = cortar(palabra);
        lineas.push(...partes.slice(0, -1));
        actual = partes[partes.length - 1] ?? "";
      } else actual = palabra;
    }
    if (actual) lineas.push(actual);
    return lineas.length ? lineas : [""];
  }

  function dibujarCabecera(primera) {
    const altoLogo = primera ? 38 : 26;
    const escala = altoLogo / logoColor.height;
    const yLogo = ALTO_PAGINA - (primera ? 66 : 52);
    pagina.drawImage(logoColor, {
      x: MARGEN_LATERAL, y: yLogo, width: logoColor.width * escala, height: altoLogo,
    });
    const etiqueta = paraPdf(planilla ? "Planilla N°" : "Informe N°");
    pagina.drawText(etiqueta, {
      x: ANCHO_PAGINA - MARGEN_LATERAL - fuenteNegrita.widthOfTextAtSize(etiqueta, 9.5),
      y: ALTO_PAGINA - 44, size: 9.5, font: fuenteNegrita, color: COLOR_INK,
    });
    pagina.drawText(numero, {
      x: ANCHO_PAGINA - MARGEN_LATERAL - fuente.widthOfTextAtSize(numero, 10.5),
      y: ALTO_PAGINA - 58, size: 10.5, font: fuente, color: COLOR_TEXT,
    });
    if (primera) {
      pagina.drawText(paraPdf(tituloDocumento), {
        x: MARGEN_LATERAL, y: ALTO_PAGINA - 92, size: 12.5, font: fuenteNegrita, color: COLOR_INK,
      });
      pagina.drawText(paraPdf("Registro de control del desfile · Documento de muestra"), {
        x: MARGEN_LATERAL, y: ALTO_PAGINA - 108, size: 9.5, font: fuente, color: COLOR_TEXT,
      });
      pagina.drawLine({
        start: { x: MARGEN_LATERAL, y: ALTO_PAGINA - 120 },
        end: { x: ANCHO_PAGINA - MARGEN_LATERAL, y: ALTO_PAGINA - 120 },
        thickness: 1.6, color: COLOR_ROSE,
      });
      y = ALTO_PAGINA - 138;
    } else {
      pagina.drawText(paraPdf(`${tituloDocumento} · Continuación`), {
        x: MARGEN_LATERAL + logoColor.width * escala + 12,
        y: ALTO_PAGINA - 44, size: 9.5, font: fuenteNegrita, color: COLOR_INK,
      });
      pagina.drawLine({
        start: { x: MARGEN_LATERAL, y: ALTO_PAGINA - 64 },
        end: { x: ANCHO_PAGINA - MARGEN_LATERAL, y: ALTO_PAGINA - 64 },
        thickness: 1.2, color: COLOR_ROSE,
      });
      y = ALTO_PAGINA - 82;
    }
  }

  function nuevaPagina(primera = false) {
    pagina = documento.addPage([ANCHO_PAGINA, ALTO_PAGINA]);
    paginas.push(pagina);
    dibujarCabecera(primera);
  }

  function asegurar(alto) {
    if (y - alto < MARGEN_INFERIOR) nuevaPagina(false);
  }

  nuevaPagina(true);

  // Aviso de muestra: debe verse en cada página, no solo en la primera.
  function dibujarAvisoMuestra() {
    const alto = 20;
    asegurar(alto + 14);
    pagina.drawRectangle({
      x: MARGEN_LATERAL, y: y - alto, width: ANCHO_UTIL, height: alto,
      borderWidth: 1, borderColor: COLOR_WARN_BORDER, color: COLOR_WARN_BG,
    });
    const aviso = paraPdf("MUESTRA PARA VALIDACIÓN · DOCUMENTO NO OFICIAL");
    const ancho = fuenteNegrita.widthOfTextAtSize(aviso, 9);
    pagina.drawText(aviso, {
      x: MARGEN_LATERAL + (ANCHO_UTIL - ancho) / 2, y: y - 14,
      size: 9, font: fuenteNegrita, color: COLOR_INK,
    });
    y -= alto + 12;
  }

  dibujarAvisoMuestra();

  function tituloSeccion(valor) {
    asegurar(34);
    pagina.drawText(paraPdf(valor), {
      x: MARGEN_LATERAL, y: y - 11, size: 10.5, font: fuenteNegrita, color: COLOR_ROSE,
    });
    y -= 17;
    pagina.drawLine({
      start: { x: MARGEN_LATERAL, y }, end: { x: ANCHO_PAGINA - MARGEN_LATERAL, y },
      thickness: 0.8, color: COLOR_BORDER,
    });
    y -= 10;
  }

  function parrafo(valor, { tamano = 9, color = COLOR_TEXT, sangria = 0, altoLinea = 12.5 } = {}) {
    const lineas = partir(valor, ANCHO_UTIL - sangria, tamano);
    lineas.forEach((linea) => {
      asegurar(altoLinea);
      pagina.drawText(linea, {
        x: MARGEN_LATERAL + sangria, y: y - tamano,
        size: tamano, font: fuente, color,
      });
      y -= altoLinea;
    });
    y -= 3;
  }

  function parrafoNegrita(valor, { tamano = 9, color = COLOR_INK } = {}) {
    asegurar(tamano + 6);
    pagina.drawText(paraPdf(valor), {
      x: MARGEN_LATERAL, y: y - tamano, size: tamano, font: fuenteNegrita, color,
    });
    y -= tamano + 5;
  }

  function grilla(campos, columnas = 3) {
    const anchoCol = ANCHO_UTIL / columnas;
    for (let inicio = 0; inicio < campos.length; inicio += columnas) {
      const grupo = campos.slice(inicio, inicio + columnas);
      const bloques = grupo.map((campo) => ({
        label: paraPdf(campo.etiqueta),
        lineas: partir(campo.valor ?? "—", anchoCol - 12, 8.5),
      }));
      const alto = 15 + Math.max(1, ...bloques.map((b) => b.lineas.length)) * 11 + 8;
      asegurar(alto);
      bloques.forEach((bloque, indice) => {
        const centro = MARGEN_LATERAL + indice * anchoCol + anchoCol / 2;
        const anchoLabel = fuenteNegrita.widthOfTextAtSize(bloque.label, 8.5);
        pagina.drawText(bloque.label, {
          x: centro - anchoLabel / 2, y: y - 8.5, size: 8.5, font: fuenteNegrita, color: COLOR_INK,
        });
        bloque.lineas.forEach((linea, lineaIndice) => {
          const ancho = fuente.widthOfTextAtSize(linea, 8.5);
          pagina.drawText(linea, {
            x: centro - ancho / 2, y: y - 22 - lineaIndice * 11,
            size: 8.5, font: fuente, color: COLOR_TEXT,
          });
        });
      });
      y -= alto;
    }
  }

  function tabla(columnas, filas, { tamano = 8, altoFilaMin = 18 } = {}) {
    const rellenoX = 4;
    const altoLinea = tamano * 1.3;
    const lineasEncabezado = columnas.map((col) =>
      partir(col.titulo, Math.max(col.ancho - rellenoX * 2, 10), tamano, fuenteNegrita));
    const altoEncabezado = Math.max(1, ...lineasEncabezado.map((l) => l.length)) * altoLinea + 8;

    function dibujarFila(ySuperior, alto, celdas, { encabezado = false, zebra = false, negrita = false } = {}) {
      if (encabezado) {
        pagina.drawRectangle({
          x: MARGEN_LATERAL, y: ySuperior - alto, width: ANCHO_UTIL, height: alto, color: COLOR_HEADER_BG,
        });
      } else if (zebra) {
        pagina.drawRectangle({
          x: MARGEN_LATERAL, y: ySuperior - alto, width: ANCHO_UTIL, height: alto, color: COLOR_ZEBRA_BG,
        });
      }
      pagina.drawRectangle({
        x: MARGEN_LATERAL, y: ySuperior - alto, width: ANCHO_UTIL, height: alto,
        borderWidth: encabezado ? 1 : 0.75, borderColor: COLOR_BORDER,
      });
      let xDivision = MARGEN_LATERAL;
      for (let i = 0; i < columnas.length - 1; i += 1) {
        xDivision += columnas[i].ancho;
        pagina.drawLine({
          start: { x: xDivision, y: ySuperior }, end: { x: xDivision, y: ySuperior - alto },
          thickness: 0.75, color: COLOR_BORDER,
        });
      }
      let x = MARGEN_LATERAL;
      celdas.forEach((lineas, indice) => {
        const col = columnas[indice];
        const font = encabezado || negrita ? fuenteNegrita : fuente;
        const altoContenido = lineas.length * altoLinea;
        const offset = (alto - altoContenido) / 2;
        lineas.forEach((linea, lineaIndice) => {
          const ancho = font.widthOfTextAtSize(linea, tamano);
          pagina.drawText(linea, {
            x: col.alinear === "centro" ? x + (col.ancho - ancho) / 2 : x + rellenoX,
            y: ySuperior - offset - tamano - lineaIndice * altoLinea + 1.5,
            size: tamano, font, color: COLOR_TEXT,
          });
        });
        x += col.ancho;
      });
    }

    function dibujarEncabezado() {
      asegurar(altoEncabezado + 10);
      dibujarFila(y, altoEncabezado, lineasEncabezado, { encabezado: true });
      y -= altoEncabezado;
    }

    dibujarEncabezado();
    filas.forEach((fila, indiceFila) => {
      const celdas = fila.map((valor, indice) =>
        partir(valor, Math.max(columnas[indice].ancho - rellenoX * 2, 10), tamano));
      const alto = Math.max(altoFilaMin,
        Math.max(1, ...celdas.map((l) => l.length)) * altoLinea + 6);
      if (y - alto < MARGEN_INFERIOR) {
        nuevaPagina(false);
        dibujarEncabezado();
      }
      dibujarFila(y, alto, celdas, { zebra: indiceFila % 2 === 1 });
      y -= alto;
    });
    y -= 8;
  }

  function bloqueFirmas(columnas) {
    const alto = 132;
    asegurar(alto);
    pagina.drawLine({
      start: { x: MARGEN_LATERAL, y }, end: { x: ANCHO_PAGINA - MARGEN_LATERAL, y },
      thickness: 1, color: COLOR_BORDER,
    });
    y -= 16;
    const ancho = ANCHO_UTIL / columnas.length;
    const anchoLinea = Math.min(140, ancho - 24);
    columnas.forEach((col, indice) => {
      const centro = MARGEN_LATERAL + indice * ancho + ancho / 2;
      const titulo = paraPdf(col.titulo);
      const anchoTitulo = fuenteNegrita.widthOfTextAtSize(titulo, 9);
      pagina.drawText(titulo, {
        x: centro - anchoTitulo / 2, y: y - 9, size: 9, font: fuenteNegrita, color: COLOR_INK,
      });
      const aclaracion = partir(col.aclaracion ?? "", ancho - 16, 8)[0] ?? "";
      const anchoAclaracion = fuente.widthOfTextAtSize(aclaracion, 8);
      pagina.drawText(aclaracion, {
        x: centro - anchoAclaracion / 2, y: y - 23, size: 8, font: fuente, color: COLOR_MUTED,
      });
      const yLinea = y - 70;
      pagina.drawLine({
        start: { x: centro - anchoLinea / 2, y: yLinea },
        end: { x: centro + anchoLinea / 2, y: yLinea },
        thickness: 1, color: COLOR_BORDER,
      });
      const etiqueta = paraPdf("Firma y aclaración");
      pagina.drawText(etiqueta, {
        x: centro - fuente.widthOfTextAtSize(etiqueta, 7.5) / 2, y: yLinea - 12,
        size: 7.5, font: fuente, color: COLOR_TEXT,
      });
    });
    y -= 100;
    parrafo("Referencia del ejemplar firmado: ______________________________________________", {
      tamano: 8.5, color: COLOR_MUTED,
    });
  }

  function desarrollo(campo) {
    parrafo("Horarios orientativos de dispositivo (Goya). Duraciones sin descontar interrupciones.");
    grilla([
      { etiqueta: "Presencia", valor: formatearHora(campo.presencia) },
      { etiqueta: "Ingreso", valor: formatearHora(campo.ingreso) },
      { etiqueta: "Salida", valor: formatearHora(campo.salida) },
      { etiqueta: "Duración del desfile", valor: formatearDuracion(campo.desfileSegundos) },
      { etiqueta: "Inicio batería", valor: formatearHora(campo.inicioBateria) },
      { etiqueta: "Fin batería", valor: formatearHora(campo.finBateria) },
      { etiqueta: "Duración de batería", valor: formatearDuracion(campo.bateriaSegundos) },
      { etiqueta: "Interrupciones", valor: formatearDuracion(campo.interrupcionSegundos) },
    ]);
    if (campo.interrupciones.length) {
      const filas = campo.interrupciones.map((i, indice) => [
        String(indice + 1), formatearHora(i.inicio), formatearHora(i.fin), formatearDuracion(i.segundos),
      ]);
      tabla([
        { titulo: "N°", ancho: ANCHO_UTIL * 0.08, alinear: "centro" },
        { titulo: "Interrupción", ancho: ANCHO_UTIL * 0.36 },
        { titulo: "Reanudación", ancho: ANCHO_UTIL * 0.36 },
        { titulo: "Duración", ancho: ANCHO_UTIL * 0.2, alinear: "centro" },
      ], filas);
    }
    if (campo.interrupcionAbierta) {
      parrafo("Hay una interrupción sin reanudación registrada.", { tamano: 8.5, color: COLOR_MUTED });
    }
  }

  function conteos(items) {
    if (!items.length) {
      parrafo("Sin conteo de integrantes registrado.", { tamano: 9, color: COLOR_MUTED });
      return;
    }
    items.forEach((conteo, indice) => {
      parrafoNegrita(`Conteo ${indice + 1} · ${formatearFechaHora(conteo.observadaEn)}`, { tamano: 9 });
      const filas = Object.keys(limitesComposicion).map((clave) => [
        ETIQUETAS_COMPOSICION[clave] ?? clave,
        String(conteo.declarado[clave] ?? "—"),
        String(conteo.observado[clave] ?? "—"),
        conteo.diferencias[clave] === null ? "—"
          : (conteo.diferencias[clave] > 0 ? `+${conteo.diferencias[clave]}` : String(conteo.diferencias[clave])),
      ]);
      tabla([
        { titulo: "Grupo", ancho: ANCHO_UTIL * 0.46 },
        { titulo: "Declarado", ancho: ANCHO_UTIL * 0.16, alinear: "centro" },
        { titulo: "Observado", ancho: ANCHO_UTIL * 0.16, alinear: "centro" },
        { titulo: "Diferencia", ancho: ANCHO_UTIL * 0.22, alinear: "centro" },
      ], filas, { tamano: 8.5 });
      parrafo(`Lista de buena fe: ${conteo.listaConsultada ? "consultada" : "sin consultar"}.`, { tamano: 8.5 });
      if (conteo.alertas.length) {
        parrafo(`Revisar composición: ${conteo.alertas.map((k) => ETIQUETAS_COMPOSICION[k]).join(", ")}. Sin sanción automática.`, {
          tamano: 8.5, color: COLOR_WARN_BORDER,
        });
      }
      if (conteo.observaciones) parrafo(`Observaciones: ${conteo.observaciones}`, { tamano: 8.5 });
    });
  }

  function dimensiones(items) {
    if (!items?.length) return;
    items.forEach((registro, indice) => {
      parrafoNegrita(`Control de dimensiones ${indice + 1} · ${formatearFechaHora(registro.observadaEn)}`, { tamano: 9 });
      parrafo(`Acta inicial: ${registro.referenciaActaInicial}.`, { tamano: 8.5 });
      if (registro.cronometrosSincronizados !== null) {
        parrafo(`Cronómetros sincronizados: ${registro.cronometrosSincronizados ? "sí" : "no"}.`, { tamano: 8.5 });
      }
      const filas = (registro.estructuras ?? []).map((e) => [
        e.tipo === "CARROZA_REINA" ? "Carroza reina" : "Carro",
        e.nombre,
        String(e.anchoM),
        String(e.largoM),
      ]);
      if (filas.length) {
        tabla([
          { titulo: "Tipo", ancho: ANCHO_UTIL * 0.24 },
          { titulo: "Nombre", ancho: ANCHO_UTIL * 0.44 },
          { titulo: "Ancho (m)", ancho: ANCHO_UTIL * 0.16, alinear: "centro" },
          { titulo: "Largo (m)", ancho: ANCHO_UTIL * 0.16, alinear: "centro" },
        ], filas, { tamano: 8.5 });
      }
      if (registro.alertas?.length) {
        parrafo(`Alertas informativas: ${registro.alertas.join("; ")}. Sin sanción automática.`, {
          tamano: 8.5, color: COLOR_WARN_BORDER,
        });
      }
      if (registro.observaciones) parrafo(`Observaciones: ${registro.observaciones}`, { tamano: 8.5 });
    });
  }

  function incidentes(items) {
    if (!items.length) {
      parrafo("Sin incidentes registrados.", { tamano: 9, color: COLOR_MUTED });
      return;
    }
    items.forEach((incidente, indice) => {
      parrafoNegrita(`Incidente ${indice + 1} · ${formatearFechaHora(incidente.observadaEn)}`, { tamano: 9 });
      parrafo(incidente.descripcion || "Sin descripción.", { tamano: 9 });
      for (const clave of CAMPOS_INCIDENTE) {
        if (incidente.campos[clave]) {
          parrafo(`${ETIQUETAS_INCIDENTE[clave]}: ${incidente.campos[clave]}`, { tamano: 8.5, sangria: 10 });
        }
      }
      for (const ampliacion of incidente.ampliaciones) {
        parrafoNegrita(`Ampliación ${formatearFechaHora(ampliacion.observadaEn)}`);
        for (const [clave, valor] of Object.entries(ampliacion.campos)) {
          parrafo(`${ETIQUETAS_INCIDENTE[clave]}: ${valor}`, {
            tamano: 8.5, sangria: 10, color: COLOR_MUTED,
          });
        }
      }
    });
  }

  function pendientes(items) {
    if (!items.length) {
      parrafo("Sin pendientes detectados al emitir esta muestra.", { tamano: 9, color: COLOR_MUTED });
      return;
    }
    for (const item of items) parrafo(`· ${item}`, { tamano: 8.8, sangria: 8 });
  }

  function rectificacion(datos) {
    if (!datos) return;
    tituloSeccion("Rectificación");
    parrafo(`Motivo: ${datos.motivo}`, { tamano: 9 });
    if (datos.reemplaza) {
      parrafo(`Reemplaza la versión ${datos.reemplaza.version}`
        + ` (${formatearFechaHora(datos.reemplaza.generadoEn)}).`, { tamano: 8.5, color: COLOR_MUTED });
    }
  }

  tituloSeccion("Datos del registro");
  const campos = [
    { etiqueta: "Edición", valor: `${contenido.edicion.nombre}${contenido.edicion.anio ? ` (${contenido.edicion.anio})` : ""}` },
    { etiqueta: "Noche", valor: contenido.noche.nombre },
    { etiqueta: "Fecha", valor: formatearFecha(contenido.noche.fecha) },
    { etiqueta: "Comisario", valor: contenido.comisario.nombre },
    { etiqueta: "Emitido", valor: formatearFechaHora(contenido.generadoEn) },
    { etiqueta: "Versión", valor: String(contenido.version) },
  ];
  if (planilla) {
    campos.push(
      { etiqueta: "Comparsa", valor: contenido.pasada.comparsa },
      { etiqueta: "Orden", valor: contenido.pasada.orden === null ? "sin orden" : String(contenido.pasada.orden) },
      { etiqueta: "Categoría", valor: contenido.pasada.categoria || "sin categoría" },
      { etiqueta: "Programada", valor: formatearHora(contenido.pasada.programadoEn) },
    );
  } else {
    campos.push(
      { etiqueta: "Comparsas", valor: String(contenido.totales.pasadas) },
      { etiqueta: "Con conteo", valor: String(contenido.totales.conConteo) },
      { etiqueta: "Incidentes", valor: String(contenido.totales.incidentes) },
    );
  }
  grilla(campos);
  parrafo(`Ayudantes: ${contenido.comisario.ayudantes.join(", ") || "sin registrar"}`);

  if (planilla) {
    tituloSeccion("Desarrollo del desfile");
    desarrollo(contenido.desarrollo);
    tituloSeccion("Composición observada");
    conteos(contenido.conteos);
    if (contenido.dimensiones?.length) {
      tituloSeccion("Control de dimensiones");
      dimensiones(contenido.dimensiones);
    }
    tituloSeccion("Incidentes y constancias");
    incidentes(contenido.incidentes);
    tituloSeccion("Pendientes al emitir");
    pendientes(contenido.pendientes);
    rectificacion(contenido.rectificacion);
    asegurar(165);
    tituloSeccion("Firmas");
    bloqueFirmas([
      { titulo: "Comisario de Corsos", aclaracion: contenido.comisario.nombre },
      { titulo: "Representante legal", aclaracion: "Aclaración, DNI y teléfono" },
    ]);
  } else {
    tituloSeccion("Resumen de la noche");
    tabla([
      { titulo: "Orden", ancho: ANCHO_UTIL * 0.09, alinear: "centro" },
      { titulo: "Comparsa", ancho: ANCHO_UTIL * 0.3 },
      { titulo: "Ingreso", ancho: ANCHO_UTIL * 0.15, alinear: "centro" },
      { titulo: "Salida", ancho: ANCHO_UTIL * 0.15, alinear: "centro" },
      { titulo: "Conteo", ancho: ANCHO_UTIL * 0.16, alinear: "centro" },
      { titulo: "Incidentes", ancho: ANCHO_UTIL * 0.15, alinear: "centro" },
    ], contenido.pasadas.map((p) => [
      p.pasada.orden === null ? "—" : String(p.pasada.orden),
      p.pasada.comparsa,
      formatearHora(p.desarrollo.ingreso),
      formatearHora(p.desarrollo.salida),
      p.conteos.length ? String(p.conteos.length) : "sin conteo",
      String(p.incidentes.length),
    ]), { tamano: 8 });

    tituloSeccion("Desarrollo por pasada");
    if (!contenido.pasadas.length) {
      parrafo("La jornada no tiene comparsas activas programadas.", { tamano: 9, color: COLOR_MUTED });
    }
    contenido.pasadas.forEach((p) => {
      asegurar(155);
      parrafo(`${p.pasada.orden ?? "—"}. ${p.pasada.comparsa} · Programada: ${formatearFechaHora(p.pasada.programadoEn)}`,
        { tamano: 10, color: COLOR_ROSE });
      desarrollo(p.desarrollo);
      conteos(p.conteos);
      if (p.dimensiones?.length) dimensiones(p.dimensiones);
      incidentes(p.incidentes);
      if (p.pendientes.length) {
        parrafo(`Pendientes: ${p.pendientes.join(" ")}`, { tamano: 8, sangria: 8, color: COLOR_WARN_BORDER });
      }
    });

    tituloSeccion("Incidentes generales de la jornada");
    incidentes(contenido.incidentesGenerales);
    tituloSeccion("Pendientes al emitir");
    pendientes(contenido.pendientes);
    rectificacion(contenido.rectificacion);
    asegurar(165);
    tituloSeccion("Firmas");
    bloqueFirmas([
      { titulo: "Comisario de Corsos", aclaracion: contenido.comisario.nombre },
      { titulo: "Representante legal", aclaracion: "Aclaración, DNI y teléfono" },
      { titulo: "Recibido por Escribano/a", aclaracion: "Aclaración y fecha" },
    ]);
  }

  const totalPaginas = paginas.length;
  const altoLogoPie = 18;
  const escalaPie = altoLogoPie / logoNegro.height;
  paginas.forEach((paginaActual, indice) => {
    paginaActual.drawLine({
      start: { x: MARGEN_LATERAL, y: 58 }, end: { x: ANCHO_PAGINA - MARGEN_LATERAL, y: 58 },
      thickness: 1, color: COLOR_BORDER,
    });
    paginaActual.drawImage(logoNegro, {
      x: MARGEN_LATERAL, y: 28, width: logoNegro.width * escalaPie, height: altoLogoPie,
    });
    const codigo = codigoCorto(codigoVerificacion);
    if (codigo) {
      paginaActual.drawText(paraPdf(`Cód. ${codigo}`), {
        x: MARGEN_LATERAL + logoNegro.width * escalaPie + 14, y: 35,
        size: 7.5, font: fuente, color: COLOR_MUTED,
      });
    }
    const numeroPagina = `Página ${indice + 1} de ${totalPaginas}`;
    const anchoNumero = fuente.widthOfTextAtSize(numeroPagina, 8);
    paginaActual.drawText(paraPdf("MUESTRA · NO OFICIAL"), {
      x: ANCHO_PAGINA - MARGEN_LATERAL - anchoNumero - 88, y: 35,
      size: 7.5, font: fuenteNegrita, color: COLOR_WARN_BORDER,
    });
    paginaActual.drawText(numeroPagina, {
      x: ANCHO_PAGINA - MARGEN_LATERAL - anchoNumero, y: 35,
      size: 8, font: fuenteNegrita, color: COLOR_INK,
    });
  });

  return Buffer.from(await documento.save());
}

export function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}
