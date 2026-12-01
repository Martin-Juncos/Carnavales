/*
 * Fuente única del tema visual claro/oscuro del cliente.
 * El tema se guarda en el navegador, se aplica al elemento raíz mediante
 * data-theme y se deriva de la preferencia del sistema solo la primera vez.
 * No conoce componentes: es lógica pura reutilizable y comprobable.
 */

export const TEMA_CLARO = "claro";
export const TEMA_OSCURO = "oscuro";
export const TEMAS = [TEMA_CLARO, TEMA_OSCURO];
export const CLAVE_TEMA = "carnavales:tema";
export const ATRIBUTO_TEMA = "data-theme";

export function esTemaValido(valor) {
  return TEMAS.includes(valor);
}

export function normalizarTema(valor) {
  return esTemaValido(valor) ? valor : TEMA_CLARO;
}

export function temaAlterno(tema) {
  if (!esTemaValido(tema)) return TEMA_CLARO;
  return tema === TEMA_OSCURO ? TEMA_CLARO : TEMA_OSCURO;
}

export function temaInicial({ almacenado, prefiereOscuro = false } = {}) {
  if (esTemaValido(almacenado)) return almacenado;
  return prefiereOscuro ? TEMA_OSCURO : TEMA_CLARO;
}

export function prefiereModoOscuro(ventana = globalThis.window) {
  try {
    return ventana?.matchMedia?.("(prefers-color-scheme: dark)")?.matches === true;
  } catch {
    return false;
  }
}

export function leerTemaAlmacenado(almacenamiento = globalThis.localStorage) {
  try {
    return almacenamiento?.getItem?.(CLAVE_TEMA) ?? null;
  } catch {
    return null;
  }
}

export function guardarTema(tema, almacenamiento = globalThis.localStorage) {
  try {
    almacenamiento?.setItem?.(CLAVE_TEMA, normalizarTema(tema));
  } catch {
    // El almacenamiento puede estar bloqueado; el tema sigue funcionando en memoria.
  }
}

export function temaInicialDelEntorno({
  almacenamiento = globalThis.localStorage,
  ventana = globalThis.window,
} = {}) {
  return temaInicial({
    almacenado: leerTemaAlmacenado(almacenamiento),
    prefiereOscuro: prefiereModoOscuro(ventana),
  });
}

export function aplicarTema(tema, raiz = globalThis.document?.documentElement) {
  if (!raiz) return;
  const normalizado = normalizarTema(tema);
  raiz.setAttribute?.(ATRIBUTO_TEMA, normalizado);
  if (raiz.style) raiz.style.colorScheme = normalizado === TEMA_OSCURO ? "dark" : "light";
}
