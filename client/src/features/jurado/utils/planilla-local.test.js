import { afterEach, describe, expect, test } from "vitest";
import {
  bloquearBorradorParaTraspaso,
  borradorVacio,
  confirmar,
  guardarAccesoJurado,
  guardarAcuseTraspaso,
  guardarPlanillaLocal,
  guardarRespuestaRecepcion,
  limpiarCacheOfflineUsuario,
  olvidarAccesoJurado,
  puntuar,
  recuperarAccesoJurado,
  sePuedeVincularBorrador,
  planillaCompleta,
  tienePlanillasPendientes,
  vincularBorrador,
} from "./planilla-local.js";

function crearIndexedDBSimulado() {
  const bases = new Map();
  return {
    open(nombre) {
      const req = { result: null, error: null, onupgradeneeded: null, onsuccess: null, onerror: null };
      queueMicrotask(() => {
        const nueva = !bases.has(nombre);
        if (nueva) bases.set(nombre, new Map());
        const almacenes = bases.get(nombre);
        const db = {
          createObjectStore(storeName) {
            if (!almacenes.has(storeName)) almacenes.set(storeName, new Map());
            return {};
          },
          transaction(storeName) {
            if (!almacenes.has(storeName)) almacenes.set(storeName, new Map());
            const datos = almacenes.get(storeName);
            const tx = { error: null, oncomplete: null, onabort: null, onerror: null };
            let abortada = false;
            tx.abort = () => {
              abortada = true;
              queueMicrotask(() => tx.onabort?.());
            };
            tx.objectStore = () => ({
              get(clave) {
                const key = JSON.stringify(clave);
                const r = { result: datos.get(key)?.valor, error: null, onsuccess: null, onerror: null };
                queueMicrotask(() => {
                  r.onsuccess?.();
                  if (!abortada) queueMicrotask(() => tx.oncomplete?.());
                });
                return r;
              },
              put(valor, clave) {
                datos.set(JSON.stringify(clave), { clave, valor });
              },
              openCursor() {
                const entradas = [...datos.entries()];
                let idx = 0;
                const r = { result: null, error: null, onsuccess: null, onerror: null };
                const avanzar = () => {
                  if (idx >= entradas.length) {
                    r.result = null;
                    r.onsuccess?.();
                    if (!abortada) queueMicrotask(() => tx.oncomplete?.());
                    return;
                  }
                  const [serializedKey, entry] = entradas[idx++];
                  r.result = {
                    key: entry.clave,
                    value: entry.valor,
                    delete() { datos.delete(serializedKey); },
                    continue() { queueMicrotask(avanzar); },
                  };
                  r.onsuccess?.();
                };
                queueMicrotask(avanzar);
                return r;
              },
            });
            return tx;
          },
          close() {},
        };
        req.result = db;
        if (nueva) req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
    dump(nombre, storeName) {
      return bases.get(nombre)?.get(storeName) ?? new Map();
    },
  };
}

afterEach(() => {
  window.localStorage.clear();
  delete globalThis.indexedDB;
});

describe("planilla-local (reglas puras)", () => {
  const filas = [{ id: "f1" }, { id: "f2" }];
  const requeridas = new Set(["f1", "f2"]);

  test("puntuar solo admite valores válidos y no sobrescribe una nota ya confirmada", () => {
    const b1 = puntuar(borradorVacio, "v1", requeridas, "f1", 5);
    expect(b1).toEqual({ estado: "borrador", versionId: "v1", puntajes: { f1: 5 } });
    expect(puntuar(b1, "v1", requeridas, "f1", 2)).toBe(b1);
    expect(puntuar(b1, "v1", requeridas, "f2", 6)).toBe(b1);
    expect(puntuar(b1, "v1", requeridas, "otra", 3)).toBe(b1);
  });

  test("confirmar exige planilla completa y genera operationId estable", () => {
    const incompleto = puntuar(borradorVacio, "v1", requeridas, "f1", 4);
    expect(confirmar(incompleto, "v1", filas, requeridas, incompleto.puntajes)).toBe(incompleto);

    const completo = puntuar(incompleto, "v1", requeridas, "f2", 0);
    const pendiente = confirmar(completo, "v1", filas, requeridas, completo.puntajes);
    expect(pendiente.estado).toBe("pendiente");
    expect(pendiente.operationId).toMatch(/^[0-9a-f-]{36}$/);
    expect(pendiente.puntajes).toEqual({ f1: 4, f2: 0 });

    const conflicto = guardarRespuestaRecepcion(pendiente, pendiente.operationId, null);
    expect(conflicto.conflicto).toBe(true);
    const recibida = guardarRespuestaRecepcion(pendiente, pendiente.operationId, { recibidaEn: "2027-01-01T00:00:00Z" });
    expect(recibida).toEqual({
      estado: "recibida",
      versionId: "v1",
      operationId: pendiente.operationId,
      recibidaEn: "2027-01-01T00:00:00Z",
    });
  });

  test("vincularBorrador y traspaso respetan consistencia de filas revisadas", () => {
    const sinVersion = { estado: "borrador", puntajes: { f1: 3 } };
    expect(vincularBorrador(sinVersion, "v1", requeridas, { f1: 3 })).toEqual({ ...sinVersion, versionId: "v1" });
    expect(vincularBorrador(sinVersion, "v1", requeridas, { f1: 4 })).toBe(sinVersion);

    const vinculado = { estado: "borrador", versionId: "v1", puntajes: { f1: 3 } };
    const congelado = bloquearBorradorParaTraspaso(vinculado, "v1", requeridas, { f1: 3 });
    expect(congelado.estado).toBe("traspaso_pendiente");
    expect(guardarAcuseTraspaso(congelado, congelado.operationId)).toEqual({
      estado: "traspaso_guardado",
      versionId: "v1",
      operationId: congelado.operationId,
    });
  });

  test("respeta permiteNoPresentado=false en puntuar, completitud, confirmación, vinculación y traspaso", () => {
    const filasConRegla = [
      { id: "f1", rubro: { permiteNoPresentado: false } },
      { id: "f2", rubro: { permiteNoPresentado: true } },
    ];
    const req = new Set(["f1", "f2"]);

    expect(puntuar(borradorVacio, "v1", req, "f1", 0, { permiteNoPresentado: false })).toBe(borradorVacio);
    const conNota = puntuar(borradorVacio, "v1", req, "f1", 4, { permiteNoPresentado: false });
    expect(conNota.puntajes).toEqual({ f1: 4 });
    expect(puntuar(conNota, "v1", req, "f2", 0, { permiteNoPresentado: true }).puntajes).toEqual({ f1: 4, f2: 0 });

    const invalido = { estado: "borrador", versionId: "v1", puntajes: { f1: 0, f2: 5 } };
    expect(planillaCompleta(filasConRegla, req, invalido.puntajes)).toBe(false);
    expect(confirmar(invalido, "v1", filasConRegla, req, invalido.puntajes)).toBe(invalido);
    expect(bloquearBorradorParaTraspaso(invalido, "v1", req, invalido.puntajes, filasConRegla)).toBe(invalido);

    const sinVersionInvalido = { estado: "borrador", puntajes: { f1: 0 } };
    expect(sePuedeVincularBorrador(sinVersionInvalido, req, filasConRegla)).toBe(false);
    expect(vincularBorrador(sinVersionInvalido, "v1", req, sinVersionInvalido.puntajes, filasConRegla)).toBe(sinVersionInvalido);
  });

  test("puntero de acceso offline de Jurado se guarda, recupera y olvida", () => {
    expect(recuperarAccesoJurado()).toBeNull();
    guardarAccesoJurado({ usuarioId: "j1", nombre: "Jurado Uno" });
    expect(recuperarAccesoJurado()).toEqual({ usuarioId: "j1", nombre: "Jurado Uno" });
    olvidarAccesoJurado();
    expect(recuperarAccesoJurado()).toBeNull();
  });
});

describe("planilla-local (IndexedDB)", () => {
  test("persiste planillas, detecta pendientes y limpia solo caché de lectura por usuario", async () => {
    const idb = crearIndexedDBSimulado();
    globalThis.indexedDB = idb;

    await guardarPlanillaLocal(["j1", "a1"], () => ({
      estado: "pendiente",
      versionId: "v1",
      operationId: "op-1",
      puntajes: { f1: 5 },
    }));
    expect(await tienePlanillasPendientes("j1")).toBe("PENDIENTES");
    expect(await tienePlanillasPendientes("j2")).toBe("SIN_PENDIENTES");

    // Poblar caché de lectura para j1 y j2 directamente y limpiar solo j1.
    const cacheDb = await new Promise((resolve) => {
      const r = idb.open("carnavales-cache-offline", 1);
      r.onsuccess = () => resolve(r.result);
    });
    const tx = cacheDb.transaction("cache", "readwrite");
    tx.objectStore("cache").put({ items: [1] }, ["j1", "__cache_contextos__"]);
    tx.objectStore("cache").put({ items: [2] }, ["j2", "__cache_contextos__"]);

    await limpiarCacheOfflineUsuario("j1");
    const restantes = idb.dump("carnavales-cache-offline", "cache");
    expect(restantes.has(JSON.stringify(["j1", "__cache_contextos__"]))).toBe(false);
    expect(restantes.has(JSON.stringify(["j2", "__cache_contextos__"]))).toBe(true);
    // La planilla pendiente de j1 sigue intacta.
    expect(await tienePlanillasPendientes("j1")).toBe("PENDIENTES");
  });

  test("distingue la ausencia de pendientes de un almacenamiento que no puede verificarse", async () => {
    const original = globalThis.indexedDB;
    try {
      delete globalThis.indexedDB;
      expect(await tienePlanillasPendientes("j1")).toBe("NO_VERIFICABLE");
    } finally {
      globalThis.indexedDB = original;
    }
  });

  test("un error al abrir IndexedDB no se interpreta como ausencia de pendientes", async () => {
    const original = globalThis.indexedDB;
    try {
      globalThis.indexedDB = { open: () => { throw Error("denegado"); } };
      expect(await tienePlanillasPendientes("j1")).toBe("NO_VERIFICABLE");
    } finally {
      globalThis.indexedDB = original;
    }
  });
});
