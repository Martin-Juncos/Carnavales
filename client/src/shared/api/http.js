// Helper HTTP común de los clientes de la API. Cada llamada devuelve { ok, status, cuerpo }.
// Las cookies de sesión viajan solas porque el cliente y la API comparten origen.

// Lee el cuerpo como JSON; si la respuesta no es JSON (por ejemplo, una página de error), devuelve null.
export async function leerJson(respuesta) {
  try {
    return await respuesta.json();
  } catch {
    return null;
  }
}

// Indica si el código HTTP corresponde a un fallo transitorio que no invalida la sesión.
export function esErrorTransitorioHttp(status) {
  return status === 408 || status === 429 || (typeof status === "number" && status >= 500);
}

// Crea una señal abortada si el llamador la cancela o si vence el timeout HTTP.
export function crearSenalConTimeout(padre, ms) {
  const hijo = new AbortController();
  const abortar = () => hijo.abort();
  if (padre?.aborted) {
    hijo.abort();
    return { signal: hijo.signal, limpiar: () => {} };
  }
  padre?.addEventListener("abort", abortar, { once: true });
  const id = setTimeout(abortar, ms);
  return {
    signal: hijo.signal,
    limpiar: () => {
      clearTimeout(id);
      padre?.removeEventListener("abort", abortar);
    },
  };
}

// Crea la función que envía una petición JSON. `metodoPorDefecto`, `cachePorDefecto` y
// `timeoutMs` son los valores por defecto de cada cliente; cada llamada puede sobrescribirlos.
export function crearLlamador(fetchImpl, { metodoPorDefecto = "POST", cachePorDefecto, timeoutMs = 15_000 } = {}) {
  return async function llamar(
    ruta,
    { metodo = metodoPorDefecto, cuerpo, cache = cachePorDefecto, signal, timeoutMs: timeoutLlamada } = {},
  ) {
    const opciones = { method: metodo, credentials: "same-origin", headers: {} };
    if (cache) opciones.cache = cache;
    if (cuerpo !== undefined) {
      opciones.headers["content-type"] = "application/json";
      opciones.body = JSON.stringify(cuerpo);
    }
    const limite = timeoutLlamada ?? timeoutMs;
    const peticion = Number.isFinite(limite) && limite > 0 ? crearSenalConTimeout(signal, limite) : null;
    if (peticion) {
      opciones.signal = peticion.signal;
    } else if (signal) {
      opciones.signal = signal;
    }
    try {
      const respuesta = await fetchImpl(ruta, opciones);
      return { ok: respuesta.ok, status: respuesta.status, cuerpo: await leerJson(respuesta) };
    } finally {
      peticion?.limpiar();
    }
  };
}
