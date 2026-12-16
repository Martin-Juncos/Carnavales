import { beforeEach, expect, test, vi } from "vitest";
import { abrirJornada, historial, recuperarAcceso } from "./jornada-local.js";

const acceso = { usuarioId: "ana", edicionId: "e", nocheId: "n" };
const ok = cuerpo => ({ ok: true, status: 200, cuerpo });
const incidente = () => ({ operationId: crypto.randomUUID(), version: 0, tipo: "INCIDENTE",
  observadaEn: new Date().toISOString(), datos: { descripcion: "Sonido" } });

function servidor() {
  return {
    obtenerSesion: vi.fn(async () => ok({ user: { id: "ana" } })),
    obtenerNocheComisario: async () => ok({ id: "n", edicion: { id: "e" }, pasadas: [{ id: "p" }] }),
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
    api.registrarControl.mockRejectedValueOnce(Error()).mockRejectedValueOnce(Error()).mockRejectedValueOnce(Error());
    local.registrar("items", null, general);
    local.registrar("items", "p", pasada);
    await vi.advanceTimersByTimeAsync(60000);
    expect(api.registrarControl).toHaveBeenCalledTimes(3);
    local.reintentar();
    await vi.advanceTimersByTimeAsync(1);
    expect(api.registrarControl.mock.calls.slice(3)).toEqual([["n", null, general], ["n", "p", pasada]]);
    expect(local.leer().copia.cola).toHaveLength(0);
  } finally { local.cerrar(); vi.useRealTimers(); }
});
