import { rgbAHex, rgbAHsl } from "./paleta-comparsa.js";

function distanciaMatiz(h1, h2) {
  const diff = Math.abs(h1 - h2);
  return Math.min(diff, 360 - diff);
}

function esDistinto(candidato, seleccionados) {
  for (const actual of seleccionados) {
    const ambosCromaticos = candidato.hsl.s >= 0.14 && actual.hsl.s >= 0.14;
    if (ambosCromaticos) {
      const distHue = distanciaMatiz(candidato.hsl.h, actual.hsl.h);
      const distLum = Math.abs(candidato.hsl.l - actual.hsl.l);
      const distSat = Math.abs(candidato.hsl.s - actual.hsl.s);
      if (distHue < 28 && distLum < 0.22 && distSat < 0.3) return false;
    } else {
      const dr = candidato.rgb.r - actual.rgb.r;
      const dg = candidato.rgb.g - actual.rgb.g;
      const db = candidato.rgb.b - actual.rgb.b;
      if (Math.hypot(dr, dg, db) < 42) return false;
    }
  }
  return true;
}

/**
 * Extrae colores dominantes estilo Matugen desde un buffer RGBA.
 * Prioriza colores con saturación y luminosidad equilibrada sobre fondos blancos, negros o transparentes.
 */
export function extraerColoresDesdePixeles(rgbaData, { maxColores = 4 } = {}) {
  if (!rgbaData || rgbaData.length < 4 || maxColores <= 0) return [];

  const cubetas = new Map();
  for (let i = 0; i + 3 < rgbaData.length; i += 4) {
    const a = rgbaData[i + 3];
    if (a < 128) continue;

    const r = rgbaData[i];
    const g = rgbaData[i + 1];
    const b = rgbaData[i + 2];
    const clave = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);

    let entrada = cubetas.get(clave);
    if (!entrada) {
      entrada = { sumR: 0, sumG: 0, sumB: 0, count: 0 };
      cubetas.set(clave, entrada);
    }
    entrada.sumR += r;
    entrada.sumG += g;
    entrada.sumB += b;
    entrada.count += 1;
  }

  if (cubetas.size === 0) return [];

  const candidatos = [];
  for (const entrada of cubetas.values()) {
    const rgb = {
      r: Math.round(entrada.sumR / entrada.count),
      g: Math.round(entrada.sumG / entrada.count),
      b: Math.round(entrada.sumB / entrada.count),
    };
    const hsl = rgbAHsl(rgb);
    const hex = rgbAHex(rgb);

    // Penalizar extremos casi blancos/negros y neutros para favorecer identidad cromática
    let factorLuminosidad = 1;
    if (hsl.l > 0.9 || hsl.l < 0.1) factorLuminosidad = 0.08;
    else if (hsl.l < 0.18 || hsl.l > 0.82) factorLuminosidad = 0.45;

    const esNeutro = hsl.s < 0.14;
    const factorSaturacion = esNeutro ? 0.12 : 0.45 + hsl.s * 1.4;
    const puntaje = (entrada.count ** 0.65) * factorSaturacion * factorLuminosidad;

    candidatos.push({ rgb, hsl, hex, puntaje, esNeutro, count: entrada.count });
  }

  const cromaticos = candidatos
    .filter((c) => !c.esNeutro && c.hsl.l >= 0.1 && c.hsl.l <= 0.9)
    .sort((a, b) => b.puntaje - a.puntaje);

  const neutros = candidatos
    .filter((c) => !cromaticos.includes(c))
    .sort((a, b) => b.count - a.count);

  const seleccionados = [];
  for (const candidato of [...cromaticos, ...neutros]) {
    if (seleccionados.length >= maxColores) break;
    if (esDistinto(candidato, seleccionados)) {
      seleccionados.push(candidato);
    }
  }

  return seleccionados.map((c) => c.hex);
}

/**
 * Extrae una paleta sugerida desde un data URL de imagen usando un canvas offscreen.
 * Nunca rechaza la promesa: devuelve [] si el entorno o la imagen no soportan rasterización.
 */
export function extraerColoresDeLogoDataUrl(dataUrl, { maxColores = 4, timeoutMs = 2000 } = {}) {
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/")) {
    return Promise.resolve([]);
  }
  if (typeof document === "undefined" || typeof Image === "undefined") {
    return Promise.resolve([]);
  }

  return new Promise((resolve) => {
    let resuelto = false;
    const terminar = (colores) => {
      if (resuelto) return;
      resuelto = true;
      clearTimeout(temporizador);
      resolve(colores);
    };

    const temporizador = setTimeout(() => terminar([]), timeoutMs);
    const img = new Image();

    img.onload = () => {
      try {
        const anchoOrig = img.naturalWidth || img.width || 64;
        const altoOrig = img.naturalHeight || img.height || 64;
        const maxDim = 64;
        const escala = Math.min(1, maxDim / Math.max(anchoOrig, altoOrig));
        const ancho = Math.max(1, Math.round(anchoOrig * escala));
        const alto = Math.max(1, Math.round(altoOrig * escala));

        const canvas = document.createElement("canvas");
        canvas.width = ancho;
        canvas.height = alto;
        const ctx = canvas.getContext?.("2d");
        if (!ctx) {
          terminar([]);
          return;
        }
        ctx.drawImage(img, 0, 0, ancho, alto);
        const { data } = ctx.getImageData(0, 0, ancho, alto);
        terminar(extraerColoresDesdePixeles(data, { maxColores }));
      } catch {
        terminar([]);
      }
    };

    img.onerror = () => terminar([]);
    img.src = dataUrl;
  });
}
