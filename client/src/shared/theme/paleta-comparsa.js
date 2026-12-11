const PATRON_HEX = /^#[0-9a-fA-F]{6}$/;

export function esColorHexValido(valor) {
  return typeof valor === "string" && PATRON_HEX.test(valor.trim());
}

export function normalizarColorHex(valor) {
  if (!esColorHexValido(valor)) return null;
  return valor.trim().toLowerCase();
}

export function hexARgb(hex) {
  const limpio = normalizarColorHex(hex);
  if (!limpio) return null;
  return {
    r: Number.parseInt(limpio.slice(1, 3), 16),
    g: Number.parseInt(limpio.slice(3, 5), 16),
    b: Number.parseInt(limpio.slice(5, 7), 16),
  };
}

function byteAHex(valor) {
  return Math.max(0, Math.min(255, Math.round(valor))).toString(16).padStart(2, "0");
}

export function rgbAHex({ r, g, b }) {
  return `#${byteAHex(r)}${byteAHex(g)}${byteAHex(b)}`;
}

export function rgbAHsl({ r, g, b }) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;

  if (delta === 0) {
    return { h: 0, s: 0, l };
  }

  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let h = 0;
  if (max === rn) {
    h = (gn - bn) / delta + (gn < bn ? 6 : 0);
  } else if (max === gn) {
    h = (bn - rn) / delta + 2;
  } else {
    h = (rn - gn) / delta + 4;
  }
  return { h: (h * 60) % 360, s, l };
}

function hueARgb(p, q, t) {
  let tn = t;
  if (tn < 0) tn += 1;
  if (tn > 1) tn -= 1;
  if (tn < 1 / 6) return p + (q - p) * 6 * tn;
  if (tn < 1 / 2) return q;
  if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
  return p;
}

export function hslARgb({ h, s, l }) {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = Math.max(0, Math.min(1, s));
  const ln = Math.max(0, Math.min(1, l));

  if (sn === 0) {
    const v = Math.round(ln * 255);
    return { r: v, g: v, b: v };
  }

  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  return {
    r: Math.round(hueARgb(p, q, hn + 1 / 3) * 255),
    g: Math.round(hueARgb(p, q, hn) * 255),
    b: Math.round(hueARgb(p, q, hn - 1 / 3) * 255),
  };
}

function canalLineal(canal8Bits) {
  const c = canal8Bits / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function luminanciaRelativa(hex) {
  const rgb = hexARgb(hex);
  if (!rgb) return 0;
  return (
    0.2126 * canalLineal(rgb.r)
    + 0.7152 * canalLineal(rgb.g)
    + 0.0722 * canalLineal(rgb.b)
  );
}

export function contrasteWcag(hexA, hexB) {
  const lumA = luminanciaRelativa(hexA);
  const lumB = luminanciaRelativa(hexB);
  const clara = Math.max(lumA, lumB);
  const oscura = Math.min(lumA, lumB);
  return (clara + 0.05) / (oscura + 0.05);
}

function ajustarLuminosidadParaContraste({ h, s, l }, objetivoHex, minContraste, direccion) {
  let actualL = Math.max(0, Math.min(1, l));
  let hex = rgbAHex(hslARgb({ h, s, l: actualL }));
  if (contrasteWcag(hex, objetivoHex) >= minContraste) {
    return { hex, l: actualL };
  }

  const paso = 0.015;
  for (let i = 0; i < 100; i += 1) {
    actualL = direccion === "oscurecer"
      ? Math.max(0, actualL - paso)
      : Math.min(1, actualL + paso);
    hex = rgbAHex(hslARgb({ h, s, l: actualL }));
    if (contrasteWcag(hex, objetivoHex) >= minContraste || actualL === 0 || actualL === 1) {
      return { hex, l: actualL };
    }
  }
  return { hex, l: actualL };
}

function elegirTextoContraste(bgA, bgB) {
  const blanco = "#ffffff";
  const negro = "#111111";
  const minBlanco = Math.min(contrasteWcag(bgA, blanco), contrasteWcag(bgB, blanco));
  const minNegro = Math.min(contrasteWcag(bgA, negro), contrasteWcag(bgB, negro));
  return minBlanco >= minNegro ? blanco : negro;
}

function elegirTextoSubHeader(headerFg, headerBg, headerBgEnd) {
  const candidatos = headerFg === "#ffffff"
    ? ["#f0f2f8", "#e2e5ef", "#ffffff"]
    : ["#262932", "#1b1d24", "#111111"];
  for (const candidato of candidatos) {
    if (Math.min(contrasteWcag(headerBg, candidato), contrasteWcag(headerBgEnd, candidato)) >= 4.5) {
      return candidato;
    }
  }
  return headerFg;
}

export function generarPaletaComparsa(colorHex, { oscuro = false } = {}) {
  const baseHex = normalizarColorHex(colorHex);
  if (!baseHex) return null;

  const baseRgb = hexARgb(baseHex);
  const baseHsl = rgbAHsl(baseRgb);

  const lHeaderInicial = oscuro
    ? Math.min(baseHsl.l, 0.42)
    : Math.max(0.14, Math.min(0.88, baseHsl.l));
  const sHeader = baseHsl.s < 0.08 ? baseHsl.s : Math.max(0.28, Math.min(0.9, baseHsl.s));

  let headerBgHsl = { h: baseHsl.h, s: sHeader, l: lHeaderInicial };
  let headerBg = rgbAHex(hslARgb(headerBgHsl));

  const lEndInicial = Math.max(0.08, Math.min(0.92, lHeaderInicial + (oscuro ? -0.06 : -0.07)));
  let headerBgEndHsl = { h: (baseHsl.h + 8) % 360, s: sHeader, l: lEndInicial };
  let headerBgEnd = rgbAHex(hslARgb(headerBgEndHsl));

  let headerFg = oscuro ? "#ffffff" : elegirTextoContraste(headerBg, headerBgEnd);
  const direccionHeader = headerFg === "#ffffff" ? "oscurecer" : "aclarar";

  const ajustadoInicio = ajustarLuminosidadParaContraste(headerBgHsl, headerFg, 4.5, direccionHeader);
  headerBg = ajustadoInicio.hex;
  headerBgHsl = { ...headerBgHsl, l: ajustadoInicio.l };

  const ajustadoFin = ajustarLuminosidadParaContraste(headerBgEndHsl, headerFg, 4.5, direccionHeader);
  headerBgEnd = ajustadoFin.hex;

  const headerSubFg = elegirTextoSubHeader(headerFg, headerBg, headerBgEnd);
  const headerRgb = hexARgb(headerBg);
  const headerBorder = headerFg === "#ffffff"
    ? "rgba(255, 255, 255, 0.24)"
    : `rgba(${headerRgb.r}, ${headerRgb.g}, ${headerRgb.b}, 0.45)`;

  const superficie = oscuro ? "#000000" : "#ffffff";
  const direccionAccent = oscuro ? "aclarar" : "oscurecer";
  let accentHsl = {
    h: baseHsl.h,
    s: baseHsl.s < 0.08 ? baseHsl.s : Math.max(0.45, Math.min(0.92, baseHsl.s)),
    l: oscuro ? Math.max(0.56, Math.min(0.8, baseHsl.l)) : Math.max(0.22, Math.min(0.5, baseHsl.l)),
  };

  let accent = ajustarLuminosidadParaContraste(accentHsl, superficie, 3.0, direccionAccent).hex;
  let accentHslAjustado = rgbAHsl(hexARgb(accent));
  let accentFg = elegirTextoContraste(accent, accent);
  if (contrasteWcag(accent, accentFg) < 4.5) {
    accentFg = oscuro ? "#111111" : "#ffffff";
    const reajuste = ajustarLuminosidadParaContraste(
      accentHslAjustado,
      accentFg,
      4.5,
      oscuro ? "aclarar" : "oscurecer",
    );
    accent = reajuste.hex;
    accentHslAjustado = { ...accentHslAjustado, l: reajuste.l };
  }

  const hoverDelta = oscuro ? 0.07 : -0.07;
  const hoverHsl = {
    h: accentHslAjustado.h,
    s: accentHslAjustado.s,
    l: Math.max(0.12, Math.min(0.9, accentHslAjustado.l + hoverDelta)),
  };
  const accentHover = ajustarLuminosidadParaContraste(hoverHsl, superficie, 3.0, direccionAccent).hex;

  const accentRgb = hexARgb(accent);
  const accentSoft = `rgba(${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}, ${oscuro ? 0.24 : 0.13})`;
  const accentBorder = `rgba(${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}, ${oscuro ? 0.72 : 0.48})`;

  return {
    seed: baseHex,
    headerBg,
    headerBgEnd,
    headerFg,
    headerSubFg,
    headerBorder,
    accent,
    accentFg,
    accentHover,
    accentSoft,
    accentBorder,
  };
}

export function variablesEstiloComparsa(colorHex, { oscuro = false } = {}) {
  const paleta = generarPaletaComparsa(colorHex, { oscuro });
  if (!paleta) return {};
  return {
    "--comparsa-header-bg": paleta.headerBg,
    "--comparsa-header-bg-end": paleta.headerBgEnd,
    "--comparsa-header-fg": paleta.headerFg,
    "--comparsa-header-sub-fg": paleta.headerSubFg,
    "--comparsa-header-border": paleta.headerBorder,
    "--comparsa-accent": paleta.accent,
    "--comparsa-accent-fg": paleta.accentFg,
    "--color-jurado-accent": paleta.accent,
    "--color-jurado-accent-hover": paleta.accentHover,
    "--color-jurado-accent-border": paleta.accentBorder,
    "--color-jurado-rose-soft": paleta.accentSoft,
  };
}
