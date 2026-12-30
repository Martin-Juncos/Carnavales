export const notas = [1, 2, 3, 4, 5];

export function permiteNoPresentadoEnFila(fila) {
  return fila?.rubro?.permiteNoPresentado !== false;
}

function mapaPermiteNoPresentado(filas = []) {
  return new Map(filas.map((fila) => [fila.id, permiteNoPresentadoEnFila(fila)]));
}

function puntajeValido(valor, permiteNoPresentado = true) {
  return notas.includes(valor) || (permiteNoPresentado && valor === 0);
}

export function planillaCompleta(filas, requeridas, puntajes) {
  const permite = mapaPermiteNoPresentado(filas);
  return filas.length > 0 && [...requeridas].every((id) => puntajeValido(puntajes[id], permite.get(id) !== false));
}

export const borradorVacio = { estado: "borrador", puntajes: {} };

function borradorVerificable(actual, versionId) {
  return Boolean(versionId) && actual.estado === "borrador"
    && (actual.versionId === versionId || actual === borradorVacio);
}

export function sePuedeVincularBorrador(borrador, requeridas, filas = []) {
  const permite = mapaPermiteNoPresentado(filas);
  return borrador.estado === "borrador" && !borrador.versionId
    && Object.entries(borrador.puntajes).every(
      ([id, valor]) => requeridas.has(id) && puntajeValido(valor, permite.get(id) !== false),
    );
}

export function vincularBorrador(actual, versionId, requeridas, revisado, filas = []) {
  if (!actual || !versionId || !sePuedeVincularBorrador(actual, requeridas, filas)) return actual;
  const entradas = Object.entries(actual.puntajes);
  if (entradas.length !== Object.keys(revisado).length || entradas.some(([id, valor]) => revisado[id] !== valor)) {
    return actual;
  }
  return { ...actual, versionId };
}

export function puntuar(actual = borradorVacio, versionId, requeridas, id, valor, { permiteNoPresentado = true } = {}) {
  if (!borradorVerificable(actual, versionId) || !requeridas.has(id) || !puntajeValido(valor, permiteNoPresentado)) {
    return actual;
  }
  if (puntajeValido(actual.puntajes[id])) return actual;
  return { estado: "borrador", versionId, puntajes: { ...actual.puntajes, [id]: valor } };
}

export function confirmar(actual = borradorVacio, versionId, filas, requeridas, revisados) {
  if (!borradorVerificable(actual, versionId) || !planillaCompleta(filas, requeridas, actual.puntajes)) return actual;
  if ([...requeridas].some((id) => actual.puntajes[id] !== revisados[id])) return actual;
  const puntajes = Object.fromEntries([...requeridas].map((id) => [id, actual.puntajes[id]]));
  return { estado: "pendiente", versionId, puntajes, operationId: crypto.randomUUID() };
}

export function guardarRespuestaRecepcion(actual, operationId, respuesta) {
  if (actual?.estado !== "pendiente" || actual.operationId !== operationId) return actual;
  return respuesta ? { estado: "recibida", versionId: actual.versionId, operationId,
    recibidaEn: respuesta.recibidaEn } : { ...actual, conflicto: true };
}

export function esTraspaso(local) {
  return local?.estado === "traspaso_pendiente" || local?.estado === "traspaso_guardado";
}

export function bloquearBorradorParaTraspaso(actual = borradorVacio, versionId, requeridas, revisados, filas = []) {
  if (!borradorVerificable(actual, versionId)) return actual;
  const permite = mapaPermiteNoPresentado(filas);
  const entradas = Object.entries(actual.puntajes);
  if (entradas.length !== Object.keys(revisados).length
    || entradas.some(([id, valor]) => (
      !requeridas.has(id) || !puntajeValido(valor, permite.get(id) !== false) || revisados[id] !== valor
    ))) return actual;
  return { estado: "traspaso_pendiente", versionId, puntajes: actual.puntajes, operationId: crypto.randomUUID() };
}

export function guardarAcuseTraspaso(actual, operationId) {
  if (actual?.estado !== "traspaso_pendiente" || actual.operationId !== operationId) return actual;
  return { estado: "traspaso_guardado", versionId: actual.versionId, operationId };
}

function abrirBase() {
  return new Promise((resolve, reject) => {
    const solicitud = indexedDB.open("carnavales-planillas", 1);
    solicitud.onupgradeneeded = () => solicitud.result.createObjectStore("planillas");
    solicitud.onsuccess = () => resolve(solicitud.result);
    solicitud.onerror = () => reject(solicitud.error);
  });
}

// La lectura y la escritura comparten una transacción: una pestaña atrasada
// no puede sobrescribir la confirmación de otra. La UI espera el commit.
export async function guardarPlanillaLocal(clave, actualizar) {
  const base = await abrirBase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = base.transaction("planillas", "readwrite", { durability: "strict" });
      const almacen = tx.objectStore("planillas");
      const lectura = almacen.get(clave);
      let siguiente;
      let fallo;
      tx.oncomplete = () => resolve(siguiente);
      tx.onerror = () => reject(fallo ?? tx.error ?? new Error("Error al guardar en el dispositivo"));
      tx.onabort = () => reject(fallo ?? tx.error ?? new Error("Transacción cancelada"));
      lectura.onerror = () => {
        fallo = lectura.error ?? new Error("No se pudo leer la planilla local");
      };
      lectura.onsuccess = () => {
        try {
          siguiente = actualizar(lectura.result);
          if (siguiente !== lectura.result) almacen.put(siguiente, clave);
        } catch (error) {
          fallo = error;
          tx.abort();
        }
      };
    });
  } finally {
    base.close();
  }
}

export function claveCacheContextos(juradoId) {
  return [juradoId, "__cache_contextos__"];
}

export function claveCachePlanilla(juradoId, asignacionId) {
  return [juradoId, asignacionId, "__cache_planilla__"];
}

export function claveCacheReglamento(juradoId, edicionId) {
  return [juradoId, edicionId, "__cache_reglamento__"];
}

export function claveCacheOrdenPasada(juradoId, nocheId) {
  return [juradoId, nocheId, "__cache_orden_pasada__"];
}

export function clavePosicionPlanilla(juradoId, asignacionId) {
  return [juradoId, asignacionId, "__posicion_planilla__"];
}

export async function guardarPosicionPlanilla(cacheOffline, juradoId, asignacionId, posicion) {
  if (!juradoId || !asignacionId || typeof cacheOffline?.escribir !== "function") return;
  try {
    await cacheOffline.escribir(clavePosicionPlanilla(juradoId, asignacionId), {
      comparsaActiva: posicion?.comparsaActiva ?? null,
      pasadaActivaId: posicion?.pasadaActivaId ?? null,
      vistaModo: posicion?.vistaModo ?? null,
    });
  } catch {
    // No bloquear la interacción ante errores de almacenamiento opcional.
  }
}

export async function leerPosicionPlanilla(cacheOffline, juradoId, asignacionId) {
  if (!juradoId || !asignacionId || typeof cacheOffline?.leer !== "function") return null;
  try {
    const dato = await cacheOffline.leer(clavePosicionPlanilla(juradoId, asignacionId));
    return dato && typeof dato === "object" ? dato : null;
  } catch {
    return null;
  }
}

export async function solicitarPersistenciaAlmacenamiento() {
  try {
    if (typeof navigator === "undefined" || typeof navigator.storage?.persist !== "function") {
      return false;
    }
    return Boolean(await navigator.storage.persist());
  } catch {
    return false;
  }
}

function abrirBaseCacheOffline() {
  return new Promise((resolve, reject) => {
    const solicitud = indexedDB.open("carnavales-cache-offline", 1);
    solicitud.onupgradeneeded = () => solicitud.result.createObjectStore("cache");
    solicitud.onsuccess = () => resolve(solicitud.result);
    solicitud.onerror = () => reject(solicitud.error);
  });
}

export const cacheOfflinePorDefecto = {
  async leer(clave) {
    if (typeof indexedDB === "undefined") return null;
    let base;
    try {
      base = await abrirBaseCacheOffline();
      return await new Promise((resolve) => {
        const tx = base.transaction("cache", "readonly");
        const lectura = tx.objectStore("cache").get(clave);
        lectura.onsuccess = () => resolve(lectura.result ?? null);
        lectura.onerror = () => resolve(null);
        tx.onabort = () => resolve(null);
      });
    } catch {
      return null;
    } finally {
      base?.close();
    }
  },
  async escribir(clave, valor) {
    if (typeof indexedDB === "undefined") return;
    let base;
    try {
      base = await abrirBaseCacheOffline();
      await new Promise((resolve) => {
        const tx = base.transaction("cache", "readwrite");
        tx.objectStore("cache").put(valor, clave);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      });
    } catch {
      // Ignora fallos de almacenamiento del caché de solo lectura.
    } finally {
      base?.close();
    }
  },
};

// Elimina únicamente las copias de lectura en caché del usuario que cierra sesión;
// nunca toca `carnavales-planillas` (borradores o confirmaciones pendientes).
export async function limpiarCacheOfflineUsuario(juradoId) {
  if (!juradoId || typeof indexedDB === "undefined") return;
  let base;
  try {
    base = await abrirBaseCacheOffline();
    await new Promise((resolve) => {
      const tx = base.transaction("cache", "readwrite");
      const almacen = tx.objectStore("cache");
      const cursorReq = almacen.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) return;
        if (Array.isArray(cursor.key) && cursor.key[0] === juradoId) {
          cursor.delete();
        }
        cursor.continue();
      };
      cursorReq.onerror = () => resolve();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Ignora fallos al limpiar el caché de solo lectura.
  } finally {
    base?.close();
  }
}

const CLAVE_ACCESO_JURADO = "jurado:activa:v1";

export function guardarAccesoJurado({ usuarioId, nombre = "" } = {}) {
  if (typeof usuarioId !== "string" || !usuarioId || typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(CLAVE_ACCESO_JURADO, JSON.stringify({ usuarioId, nombre: typeof nombre === "string" ? nombre : "" }));
  } catch {
    // Almacenamiento deshabilitado o lleno.
  }
}

export function recuperarAccesoJurado() {
  if (typeof localStorage === "undefined") return null;
  try {
    const bruto = localStorage.getItem(CLAVE_ACCESO_JURADO);
    if (!bruto) return null;
    const acceso = JSON.parse(bruto);
    if (typeof acceso?.usuarioId !== "string" || !acceso.usuarioId) return null;
    return { usuarioId: acceso.usuarioId, nombre: typeof acceso.nombre === "string" ? acceso.nombre : "" };
  } catch {
    return null;
  }
}

export function olvidarAccesoJurado() {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(CLAVE_ACCESO_JURADO);
  } catch {
    // Almacenamiento deshabilitado.
  }
}

export async function tienePlanillasPendientes(juradoId) {
  if (!juradoId || typeof indexedDB === "undefined") return "NO_VERIFICABLE";
  let base;
  try {
    base = await abrirBase();
    return await new Promise((resolve) => {
      const tx = base.transaction("planillas", "readonly");
      const solicitud = tx.objectStore("planillas").openCursor();
      solicitud.onsuccess = () => {
        const cursor = solicitud.result;
        if (!cursor) {
              resolve("SIN_PENDIENTES");
          return;
        }
        const { key, value } = cursor;
        if (
          Array.isArray(key)
          && key.length === 2
          && key[0] === juradoId
          && typeof key[1] === "string"
          && !key[1].startsWith("__")
          && (value?.estado === "pendiente" || value?.estado === "traspaso_pendiente")
        ) {
          resolve("PENDIENTES");
          return;
        }
        cursor.continue();
      };
      solicitud.onerror = () => resolve("NO_VERIFICABLE");
      tx.onabort = () => resolve("NO_VERIFICABLE");
    });
  } catch {
    return "NO_VERIFICABLE";
  } finally {
    base?.close();
  }
}
