import "../../test/bloqueos-comisario.js";
import { beforeEach, expect, test, vi } from "vitest";
import { abrirJornada, historial, recuperarAcceso, limpiarSnapshotsSincronizados, tienePendientesComisario } from "./jornada-local.js";

const acceso = { usuarioId: "ana", edicionId: "e", nocheId: "n" };
const ok = cuerpo => ({ ok: true, status: 200, cuerpo });
const incidente = () => ({ operationId: crypto.randomUUID(), version: 0, tipo: "INCIDENTE",
  observadaEn: new Date().toISOString(), datos: { descripcion: "Sonido" } });

function servidor() {
  return {
    obtenerSesion: vi.fn(async () => ok({ user: { id: "ana" } })),
    obtenerNocheComisario: async () => ok({ id: "n", estado: "OPEN", edicion: { id: "e" }, pasadas: [{ id: "p" }] }),
    consultarControles: async () => ok({ items: [] }),
    consultarMarcas: async () => ok({ marcas: [] }),
    registrarControl: vi.fn(async (_, __, r) => ok({ items: [{ ...r, version: 1 }] })),
  };
}

async function abrir(api, contexto = acceso) {
  let estado;
  const gestor = abrirJornada(api, contexto, valor => { estado = valor; });
  await vi.waitFor(() => expect(estado?.copia).toBeTruthy());
  return { ...gestor, leer: () => estado };
}

beforeEach(() => localStorage.clear());

test("sin Web Locks solo el titular de la reserva IndexedDB escribe y al salir libera la jornada", async () => {
  let version = 0;
  let titular = false;
  vi.stubGlobal("navigator", { onLine: true });
  vi.stubGlobal("indexedDB", {
    open(nombre, solicitada) {
      const req = {};
      queueMicrotask(() => {
        if (solicitada && titular) return req.onblocked();
        const exclusiva = solicitada > version;
        version = solicitada ?? (version || 1);
        req.result = { version, close() { if (exclusiva) titular = false; } };
        if (exclusiva) {
          titular = true;
          req.onupgradeneeded();
        }
        req.onsuccess();
      });
      return req;
    },
  });
  const api = servidor();
  const primera = await abrir(api);
  window.dispatchEvent(new Event("offline"));
  const registro = incidente();
  try {
    const aviso = vi.fn();
    const otra = abrirJornada(api, acceso, aviso, true);
    await vi.waitFor(() => expect(aviso).toHaveBeenCalledWith(expect.objectContaining({ status: "ocupada" })));
    expect(otra.registrar("items", null, incidente())).toBe(false);
    expect(primera.registrar("items", null, registro)).toBe(true);
  } finally { primera.cerrar(); }
  vi.stubGlobal("navigator", { onLine: false });
  const vuelta = await abrir(api);
  expect(vuelta.leer().copia.cola.map(p => p.registro)).toEqual([registro]);
  vuelta.cerrar();
});

test("explica el rechazo de la reserva sin modificar la copia", async () => {
  const api = servidor();
  const local = await abrir(api);
  local.cerrar();
  const anterior = JSON.stringify(localStorage);
  vi.stubGlobal("navigator", {
    onLine: true,
    locks: { request: async () => { throw new DOMException("Denied", "SecurityError"); } },
  });
  let estado;
  const gestor = abrirJornada(api, acceso, valor => { estado = valor; });
  try {
    await vi.waitFor(() => expect(estado?.status).toBe("sinBloqueo"));
    expect(gestor.registrar("items", null, incidente())).toBe(false);
    expect(JSON.stringify(localStorage)).toBe(anterior);
  } finally { gestor.cerrar(); }
});

test("conserva dos incidentes durante un GET con suspensión y conflicto", async () => {
  const api = servidor();
  const local = await abrir(api);
  try {
    const jornada = (await api.obtenerNocheComisario()).cuerpo;
    const espera = Promise.withResolvers();
    api.obtenerNocheComisario = vi.fn(() => espera.promise);
    api.registrarControl.mockResolvedValue({ ok: false, status: 409 });
    local.reintentar();
    await vi.waitFor(() => expect(api.obtenerNocheComisario).toHaveBeenCalledOnce());
    const registros = [incidente(), { ...incidente(), version: 1 }];
    for (const registro of registros) expect(local.registrar("items", null, registro)).toBe(true);
    espera.resolve(ok({ ...jornada, estado: "SUSPENDED" }));
    await vi.waitFor(() => expect(local.leer().enviando).toBe(false));
    const { copia } = local.leer();
    expect(copia.jornada.estado).toBe("SUSPENDED");
    expect(copia.conflicto).toBe(true);
    expect(copia.cola.map(p => p.registro)).toEqual(registros);
    expect(api.registrarControl).toHaveBeenCalledOnce();
  } finally { local.cerrar(); }
});

test.each(["CLOSED", "SUSPENDED"])("sincroniza %s y bloquea nuevos registros", async estado => {
  const api = servidor();
  const local = await abrir(api);
  try {
    const jornada = (await api.obtenerNocheComisario()).cuerpo;
    api.obtenerNocheComisario = async () => ok({ ...jornada, estado });
    local.reintentar();
    await vi.waitFor(() => expect(local.leer().enviando).toBe(false));
    expect(local.leer().copia.jornada.estado).toBe(estado);
    expect(local.registrar("items", null, incidente())).toBe(false);
    expect(api.registrarControl).not.toHaveBeenCalled();
  } finally { local.cerrar(); }
  vi.stubGlobal("navigator", { locks: navigator.locks, onLine: false });
  const vuelta = await abrir(api);
  expect(vuelta.leer().copia.jornada.estado).toBe(estado);
  vuelta.cerrar();
});

test("un conflicto actualiza la jornada sin descartar el registro", async () => {
  const api = servidor();
  const local = await abrir(api);
  const original = incidente();
  try {
    const jornada = (await api.obtenerNocheComisario()).cuerpo;
    api.obtenerNocheComisario = async () => ok({ ...jornada, estado: "CLOSED" });
    api.registrarControl.mockResolvedValue({ ok: false, status: 409 });
    expect(local.registrar("items", null, original)).toBe(true);
    await vi.waitFor(() => expect(local.leer().enviando).toBe(false));
    expect(local.leer().copia).toMatchObject({
      conflicto: true, jornada: { estado: "CLOSED" }, cola: [{ registro: original }],
    });
    expect(api.registrarControl).toHaveBeenCalledOnce();
  } finally { local.cerrar(); }
});

test("sin exclusión dos pestañas no pueden sobrescribir una cola offline", async () => {
  const api = servidor();
  const local = await abrir(api);
  window.dispatchEvent(new Event("offline"));
  const original = incidente();
  expect(local.registrar("items", null, original)).toBe(true);
  local.cerrar();
  const { locks } = navigator;
  vi.stubGlobal("navigator", { onLine: false });
  const avisos = vi.fn();
  const ventanas = [1, 2].map(() => abrirJornada(api, acceso, avisos, true));
  try {
    await vi.waitFor(() => expect(avisos).toHaveBeenCalledTimes(2));
    expect(ventanas.map(v => v.registrar("items", "p", incidente()))).toEqual([false, false]);
    expect(avisos.mock.calls.map(([e]) => e.status)).toEqual(["sinBloqueo", "sinBloqueo"]);
  } finally { ventanas.forEach(v => v.cerrar()); }
  vi.stubGlobal("navigator", { onLine: false, locks });
  const vuelta = await abrir(api);
  expect(vuelta.leer().copia.cola.map(p => p.registro)).toEqual([original]);
  vuelta.cerrar();
});

test("la limpieza de otra pestaña respeta la reserva de la jornada", async () => {
  const local = await abrir(servidor());
  try {
    await limpiarSnapshotsSincronizados("ana");
    expect(recuperarAcceso()).toEqual(acceso);
  } finally { local.cerrar(); }
  await limpiarSnapshotsSincronizados("ana");
  expect(recuperarAcceso()).toBeNull();
});

test("un remontaje espera la liberación local sin ignorar otra pestaña", async () => {
  let ocupado = false;
  const locks = {
    async request(nombre, opciones, ejecutar) {
      if (ocupado && opciones.ifAvailable) return ejecutar(null);
      ocupado = true;
      await Promise.resolve();
      try { await ejecutar({ name: nombre }); }
      finally { ocupado = false; }
    },
  };
  vi.stubGlobal("navigator", { onLine: true, locks });
  const api = servidor();
  const obsoleto = vi.fn();
  let actual;
  try {
    abrirJornada(api, acceso, obsoleto).cerrar();
    actual = await abrir(api);
    expect(obsoleto).not.toHaveBeenCalled();
    expect(api.obtenerSesion).toHaveBeenCalledOnce();
    const otra = vi.fn();
    abrirJornada(api, acceso, otra);
    await vi.waitFor(() => expect(otra).toHaveBeenCalledWith(expect.objectContaining({ status: "ocupada" })));
    actual.cerrar();
    actual = await abrir(api);
    expect(actual.leer().copia.jornada.id).toBe("n");
  } finally {
    actual?.cerrar();
    vi.unstubAllGlobals();
  }
});

test("distingue pendientes de almacenamiento inaccesible", () => {
  localStorage.setItem(`comisario:v1:${JSON.stringify(["ana", "e", "n"])}`,
    JSON.stringify({ usuarioId: "ana", cola: [{ registro: incidente() }] }));
  expect(tienePendientesComisario("ana")).toBe("PENDIENTES");
  const longitud = vi.spyOn(Storage.prototype, "length", "get").mockImplementation(() => {
    throw Error("denegado");
  });
  try {
    expect(tienePendientesComisario("ana")).toBe("NO_VERIFICABLE");
  } finally { longitud.mockRestore(); }
});

test.each([["sesión expirada", null], ["cambio de cuenta", { user: { id: "bea" } }]])(
  "%s: no se envía ni se vuelve a mostrar el pendiente a otro usuario", async (_, sesion) => {
    const api = servidor();
    const local = await abrir(api);
    api.obtenerSesion.mockResolvedValue(ok(sesion));
    local.registrar("items", null, incidente());
    await vi.waitFor(() => expect(local.leer().status).toBe(401));
    expect(recuperarAcceso()).toBeNull();
    expect(api.registrarControl).not.toHaveBeenCalled();
    api.obtenerSesion.mockResolvedValue(ok({ user: { id: "bea" } }));
    const otra = await abrir(api, { ...acceso, usuarioId: "bea" });
    expect(otra.leer().copia.cola).toEqual([]);
    otra.cerrar();
    api.obtenerSesion.mockResolvedValue(ok({ user: { id: "ana" } }));
    const propia = await abrir(api);
    expect(api.registrarControl).toHaveBeenCalledOnce();
    propia.cerrar();
  },
);

test("sin espacio no informa guardado ni intenta enviar", async () => {
  const api = servidor();
  const local = await abrir(api);
  const fallo = vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => { throw Error("quota"); });
  try {
    expect(local.registrar("items", "p", incidente())).toBe(false);
    expect(local.leer().status).toBe("almacenamiento");
    expect(api.registrarControl).not.toHaveBeenCalled();
  } finally { fallo.mockRestore(); }
});

test("una designación revocada oculta la copia y conserva la cola sin reintentar", async () => {
  const api = servidor();
  const local = await abrir(api);
  api.registrarControl.mockResolvedValue({ ok: false, status: 404 });
  const original = incidente();
  local.registrar("items", null, original);
  await vi.waitFor(() => expect(local.leer().status).toBe(404));
  expect(local.leer().copia).toBeNull();
  expect(recuperarAcceso()).toBeNull();
  local.reintentar();
  expect(api.registrarControl).toHaveBeenCalledOnce();
  const autorizado = servidor();
  const otra = await abrir(autorizado);
  expect(autorizado.registrarControl).toHaveBeenCalledWith("n", null, original);
  otra.cerrar();
});

test("el conteo y la ampliación se recuperan con la versión y el incidente de origen", async () => {
  const api = servidor();
  const local = await abrir(api);
  window.dispatchEvent(new Event("offline"));
  const original = incidente();
  const grupo = { total: 120, bailarines: 90, menores: 30, ritmistas: 30, mayores11: 25 };
  const conteo = { ...incidente(), tipo: "CONTEO", version: 1,
    datos: { declarado: grupo, observado: grupo, listaConsultada: true } };
  const ampliacion = { ...incidente(), tipo: "AMPLIACION", version: 2,
    datos: { incidenteId: original.operationId, descargo: "Falla general" } };
  for (const r of [original, conteo, ampliacion]) local.registrar("items", "p", r);
  local.cerrar();
  expect(api.registrarControl).not.toHaveBeenCalled();
  const items = [];
  api.registrarControl.mockImplementation(async (_, __, r) => {
    items.push({ ...r, version: r.version + 1 });
    return ok({ items: [...items] });
  });
  const vuelta = await abrir(api);
  expect(api.registrarControl.mock.calls.map(c => c[2])).toEqual([original, conteo, ampliacion]);
  expect(historial(vuelta.leer().copia, "items", "p").items).toEqual(items);
  vuelta.cerrar();
});

test("409 persiste al reabrir y detiene las operaciones siguientes de la jornada", async () => {
  const api = servidor();
  api.registrarControl.mockResolvedValue({ ok: false, status: 409 });
  const local = await abrir(api);
  const original = incidente();
  local.registrar("items", null, original);
  local.registrar("items", "p", incidente());
  await vi.waitFor(() => expect(local.leer().copia.conflicto).toBe(true));
  local.cerrar();
  const siguiente = await abrir(api);
  siguiente.reintentar();
  const { copia } = siguiente.leer();
  expect(copia.cola).toHaveLength(2);
  expect(historial(copia, "items", null).items[0].operationId).toBe(original.operationId);
  expect(api.registrarControl).toHaveBeenCalledOnce();
  siguiente.cerrar();
});

test("acota reintentos, conserva versiones independientes y permite reintentar manualmente", async () => {
  const api = servidor();
  const local = await abrir(api);
  const general = incidente();
  const pasada = incidente();
  vi.useFakeTimers();
  try {
    for (let i = 0; i < 6; i += 1) api.registrarControl.mockRejectedValueOnce(Error());
    local.registrar("items", null, general);
    local.registrar("items", "p", pasada);
    await vi.advanceTimersByTimeAsync(120000);
    expect(api.registrarControl).toHaveBeenCalledTimes(6);
    local.reintentar();
    await vi.advanceTimersByTimeAsync(1);
    expect(api.registrarControl.mock.calls.slice(6)).toEqual([["n", null, general], ["n", "p", pasada]]);
    expect(local.leer().copia.cola).toHaveLength(0);
  } finally { local.cerrar(); vi.useRealTimers(); }
});
