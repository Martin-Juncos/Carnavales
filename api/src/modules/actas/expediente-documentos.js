// Generadores PDF puros del expediente documental Goya 2027 V2.3 (P7).
// Emiten documentos independientes y expediente consolidado sobre el mismo
// snapshot publicado, sin incluir notas individuales de jurados en copias públicas.

import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const ANCHO = 595.28;
const ALTO = 841.89;
const MARGEN = 48;
const ANCHO_UTIL = ANCHO - 2 * MARGEN;
const COLOR_TITULO = rgb(0.784, 0.118, 0.42);
const COLOR_TEXTO = rgb(0.15, 0.17, 0.21);
const COLOR_MUTED = rgb(0.42, 0.45, 0.5);

function limpiar(valor) {
  return String(valor ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[\u201c\u201d]/g, "\"")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\u2026/g, "...")
    .replace(/[\u202f\u00a0]/g, " ")
    .replace(/[—–]/g, "-")
    .replace(/[^\u0020-\u007e\u00a0-\u00ff]/g, "?");
}

function envolver(texto, font, tamano, anchoMax) {
  const palabras = limpiar(texto).trim().split(/\s+/).filter(Boolean);
  if (!palabras.length) return [""];
  const lineas = [];
  let actual = "";
  for (const palabra of palabras) {
    const candidata = actual ? `${actual} ${palabra}` : palabra;
    if (font.widthOfTextAtSize(candidata, tamano) <= anchoMax) {
      actual = candidata;
    } else {
      if (actual) lineas.push(actual);
      actual = palabra;
    }
  }
  if (actual) lineas.push(actual);
  return lineas;
}

async function renderizarSecciones({ titulo, subtitulo, secciones }) {
  const doc = await PDFDocument.create();
  doc.setTitle(limpiar(titulo));
  doc.setProducer("Sistema Carnavales 2027");
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  let page = doc.addPage([ANCHO, ALTO]);
  let y = ALTO - MARGEN;

  const nuevaPagina = () => {
    page = doc.addPage([ANCHO, ALTO]);
    y = ALTO - MARGEN;
  };
  const asegurar = (alto) => {
    if (y - alto < MARGEN) nuevaPagina();
  };

  page.drawText(limpiar(titulo), { x: MARGEN, y: y - 14, size: 14, font: bold, color: COLOR_TITULO });
  y -= 24;
  if (subtitulo) {
    page.drawText(limpiar(subtitulo), { x: MARGEN, y: y - 9, size: 9, font, color: COLOR_MUTED });
    y -= 18;
  }
  page.drawLine({
    start: { x: MARGEN, y },
    end: { x: ANCHO - MARGEN, y },
    thickness: 1.2,
    color: COLOR_TITULO,
  });
  y -= 14;

  for (const seccion of secciones) {
    asegurar(30);
    page.drawText(limpiar(seccion.titulo), { x: MARGEN, y: y - 11, size: 11, font: bold, color: COLOR_TITULO });
    y -= 18;
    const lineas = seccion.lineas?.length ? seccion.lineas : ["Sin registros."];
    for (const linea of lineas) {
      const partes = envolver(linea, font, 9, ANCHO_UTIL);
      for (const parte of partes) {
        asegurar(13);
        page.drawText(parte, { x: MARGEN, y: y - 9, size: 9, font, color: COLOR_TEXTO });
        y -= 12.5;
      }
    }
    y -= 10;
  }

  return Buffer.from(await doc.save());
}

function seccionClasificacion(snapshot) {
  const filas = (snapshot?.comparsas ?? []).map((c) => {
    const nombre = c.comparsa?.nombre ?? c.comparsaNombre ?? c.nombre ?? "Comparsa";
    const estado = c.descalificadaComparsa ? "Descalificada" : `${c.posicion ?? "-"}.°`;
    return `${estado} · ${nombre} — Total: ${c.puntajeTotal} pts (Generales/Fijos: ${c.puntajeFijos}, Individuales: ${c.puntajeNominativos}, Carros: ${c.puntajeCarros}, Desc. Rubros: ${c.descuentoRubros}, Desc. General: ${c.descuentoGeneral})`;
  });
  return { titulo: "Clasificación general", lineas: filas };
}

function seccionPremiacion(premiacion) {
  const lineas = (premiacion?.ordenPremiacionInverso ?? []).map((item, idx) =>
    `${idx + 1}. ${item.nombre}: ${item.ganador ?? "-"}${item.comparsa && item.ambito !== "COMPARSA" ? ` (${item.comparsa})` : ""}`);
  return { titulo: "Premiación en orden inverso", lineas };
}

function seccionPenalizaciones(penalizaciones = []) {
  const lineas = penalizaciones.map((p) =>
    `[${p.estado ?? "ACTIVA"}] ${p.comparsa} · ${p.tipo}${p.minutos ? ` (${p.minutos} min)` : ""} · Desc: ${p.puntosDescuento ?? 0} pts · Ref: ${p.referenciaActa} · ${p.motivo}`);
  return { titulo: "Penalizaciones registradas", lineas };
}

function seccionResolucionesCoc(resolucionesCoc = []) {
  const lineas = resolucionesCoc.map((r) =>
    `[${r.tipo}] ${r.alcance} · ${r.decision} · Ref: ${r.referenciaActa} · Autoridad: ${r.autoridad}`);
  return { titulo: "Resoluciones de la COC", lineas };
}

function seccionDesgloseComparsas(snapshot) {
  const lineas = [];
  for (const bloque of snapshot?.rubros ?? []) {
    const rubroNombre = bloque.rubro?.nombre ?? bloque.rubro?.codigo ?? "Rubro";
    for (const r of bloque.resultados ?? []) {
      const sujeto = r.sujeto?.nombre ?? "Sujeto";
      const comparsa = r.comparsa?.nombre ?? "";
      lineas.push(`${rubroNombre} · ${sujeto}${comparsa ? ` (${comparsa})` : ""} — Posición ${r.posicion} · Neto: ${r.puntajeNeto} pts`);
    }
  }
  return { titulo: "Desglose por rubro y comparsa", lineas };
}

function seccionCustodia(planillasCustodia = []) {
  const lineas = planillasCustodia.map((p) =>
    `${p.nocheNombre} · ${p.especialidadNombre} · ${p.juradoNombre} · Planilla ${p.id} · SHA-256: ${p.hashContenido}`);
  return { titulo: "Custodia de planillas oficiales recibidas (uso restringido)", lineas };
}

function encabezado(edicion, numero) {
  return `${edicion.nombre} (${edicion.anio}) · Versión documental N° ${numero}`;
}

export function generarPdfClasificacion({ edicion, numero, snapshot }) {
  return renderizarSecciones({
    titulo: "Clasificación general oficial",
    subtitulo: encabezado(edicion, numero),
    secciones: [seccionClasificacion(snapshot)],
  });
}

export function generarPdfPremios({ edicion, numero, premiacion }) {
  return renderizarSecciones({
    titulo: "Premiación oficial en orden inverso",
    subtitulo: encabezado(edicion, numero),
    secciones: [
      {
        titulo: "Premios infantiles",
        lineas: (premiacion?.premiosInfantiles ?? []).map((p) => `${p.nombre}: ${p.ganador} (${p.comparsa})`),
      },
      {
        titulo: "Princesas derivadas de Reina del Carnaval",
        lineas: (premiacion?.princesas ?? []).map((p) => `${p.nombre}: ${p.ganador} (${p.comparsa})`),
      },
      seccionPremiacion(premiacion),
    ],
  });
}

export function generarPdfPenalizaciones({ edicion, numero, penalizaciones, resolucionesCoc }) {
  return renderizarSecciones({
    titulo: "Penalizaciones y resoluciones de la COC",
    subtitulo: encabezado(edicion, numero),
    secciones: [
      seccionPenalizaciones(penalizaciones),
      seccionResolucionesCoc(resolucionesCoc),
    ],
  });
}

export function generarPdfDesgloseComparsa({ edicion, numero, snapshot }) {
  return renderizarSecciones({
    titulo: "Desglose por rubro y comparsa",
    subtitulo: encabezado(edicion, numero),
    secciones: [seccionDesgloseComparsas(snapshot)],
  });
}

export function generarPdfPlanillasCustodia({ edicion, numero, planillasCustodia }) {
  return renderizarSecciones({
    titulo: "Constancia de custodia de planillas recibidas",
    subtitulo: `${encabezado(edicion, numero)} · Documento restringido a Escribano`,
    secciones: [seccionCustodia(planillasCustodia)],
  });
}

export function generarPdfExpedienteCompleto({
  edicion,
  numero,
  snapshot,
  premiacion,
  penalizaciones,
  resolucionesCoc,
}) {
  return renderizarSecciones({
    titulo: "Expediente completo de escrutinio",
    subtitulo: `${encabezado(edicion, numero)} · Documento público sin votos individuales`,
    secciones: [
      seccionClasificacion(snapshot),
      seccionPremiacion(premiacion),
      seccionPenalizaciones(penalizaciones),
      seccionResolucionesCoc(resolucionesCoc),
      seccionDesgloseComparsas(snapshot),
    ],
  });
}
