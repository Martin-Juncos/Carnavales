import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { App } from "../../../../App.jsx";
import { PanelJurado } from "./PanelJurado.jsx";
import { crearClienteApi } from "../../../../shared/api/cliente-api.js";
import { claveCacheContextos, claveCachePlanilla } from "../../utils/planilla-local.js";

const noche = { nombre: "Primera noche", estado: "OPEN", edicion: { nombre: "Carnaval 2027" } };
const especialidad = { nombre: "Vestuario" };
const contexto = { asignacionId: "asignacion-1", noche, especialidad };
const fila = (id, nombre, evaluable = true, comparsa = "Comparsa", sujetoNombre = "Persona") => ({
  id,
  evaluable,
  rubro: { id, nombre },
  sujeto: { nombre: sujetoNombre, comparsa: { nombre: comparsa } },
});
const planilla = {
  ...contexto,
  versionId: "version-1",
  recepcionHabilitada: true,
  filas: [fila("1", "Traje"), fila("2", "Tocado"), fila("3", "Informativa", false)],
};

afterEach(() => {
  window.localStorage.clear();
});

function entorno(planillaDevuelta = planilla, responderEnvio = () => Response.json({}, { status: 503 }), abrirEdicion, congelar, confirmarTraspaso, contextoDevuelto = contexto) {
  let conectado = true;
  let usuario = "jurado-1";
  const registros = new Map();
  const caches = new Map();
  const cacheOffline = {
    leer: vi.fn(async (clave) => caches.get(JSON.stringify(clave)) ?? null),
    escribir: vi.fn(async (clave, valor) => { caches.set(JSON.stringify(clave), valor); }),
  };
  const peticiones = [];
  const api = crearClienteApi(async (url, opciones) => {
    peticiones.push([url, opciones.method, opciones.cache]);
    if (!conectado) throw new TypeError("Offline");
    if (url === "/api/jurado/planillas" && opciones.method === "POST") {
      return responderEnvio(JSON.parse(opciones.body));
    }
    if (url === "/api/jurado/planillas/asignacion-1/abrir-edicion" && abrirEdicion) {
      return abrirEdicion(JSON.parse(opciones.body));
    }
    if (url === "/api/jurado/planillas/asignacion-1/borrador-traspaso" && congelar) {
      return congelar(JSON.parse(opciones.body));
    }
    if (url === "/api/jurado/planillas/asignacion-1/confirmar-traspaso" && confirmarTraspaso) {
      return confirmarTraspaso(JSON.parse(opciones.body));
    }
    const datos = {
      "/api/auth/get-session": { user: { id: usuario, name: "Jurado" } },
      "/api/mi-cuenta/roles": { roles: ["JURADO"] },
      "/api/jurado/contextos": { items: [contextoDevuelto] },
      "/api/jurado/planillas/asignacion-1": planillaDevuelta,
    };
    return Response.json(datos[url] ?? {}, { status: url in datos ? 200 : 404 });
  });
  const guardar = vi.fn(async (clave, actualizar) => {
    const id = JSON.stringify(clave);
    const actual = registros.get(id);
    const siguiente = actualizar(actual);
    if (siguiente !== actual) registros.set(id, siguiente);
    return siguiente;
  });
  return {
    montar: () => render(<App api={api} guardarPlanillaLocal={guardar} cacheOffline={cacheOffline} />),
    guardar,
    registros,
    peticiones,
    conectar: (valor) => { conectado = valor; },
    cambiarUsuario: (valor) => { usuario = valor; },
  };
}

async function abrir() {
  fireEvent.click(await screen.findByRole("button", { name: /Primera noche.*Vestuario/ }));
}

test("el resumen distingue sujetos con el mismo rubro y navega a la fila concreta sin exponer puntajes", async () => {
  const conDetalles = {
    ...planilla,
    filas: [
      fila("1", "Realización"), fila("2", "Realización"),
      fila("3", "Traje", true, "Comparsa", "Persona"),
    ],
  };
  conDetalles.filas[0].sujeto = { nombre: "Carro 1: Templo del Sol", comparsa: { nombre: "Comparsa" },
    integrantes: ["Ana", "Beto"], representacion: "Carro propio" };
  conDetalles.filas[1].sujeto = { nombre: "Carro 2: Barcaza Dorada", comparsa: { nombre: "Comparsa" },
    integrantes: [], representacion: null };
  entorno(conDetalles).montar();
  await abrir();

  const barraResumen = await screen.findByRole("complementary", { name: "Navegación de comparsas" });
  const botonCarro1 = within(barraResumen).getByRole("button", { name: /Realización \(Carro 1: Templo del Sol\)/ });
  const botonCarro2 = within(barraResumen).getByRole("button", { name: /Realización \(Carro 2: Barcaza Dorada\)/ });
  expect(botonCarro1).toBeVisible();
  expect(botonCarro2).toBeVisible();
  expect(screen.getByText("Representa: Carro propio")).toBeVisible();
  expect(screen.getByText("Integrantes: Ana, Beto")).toBeVisible();

  fireEvent.click(botonCarro2);
  expect(await buscarGrupo(/Realización/)).toHaveTextContent("Carro 2: Barcaza Dorada");
  fireEvent.click(botonCarro1);

  await puntuarEnGrupo(await buscarGrupo(/Realización/), 4);
  expect(screen.queryByRole("button", { name: "Revisar planilla" })).toBeNull();
  const grupoEvaluado = await buscarGrupo(/Realización/);
  expect(within(grupoEvaluado).getByText("Votado")).toBeVisible();
  expect(within(grupoEvaluado).getByText("Decisión registrada · No modificable")).toBeVisible();
  expect(within(grupoEvaluado).queryByText(/4 puntos|Votado · 4/)).toBeNull();
  expect(screen.getByText("Evaluación")).toBeVisible();
});

test("una nota confirmada no se puede volver a puntuar", async () => {
  const filas = [fila("1", "Traje"), fila("2", "Tocado")];
  entorno({ ...planilla, filas }).montar();
  await abrir();
  const grupo = await buscarGrupo(/Traje/);
  await puntuarEnGrupo(grupo, 5);
  fireEvent.click(screen.getByRole("button", { name: /Siguiente/ }));
  await puntuarEnGrupo(await buscarGrupo(/Tocado/), 3);
  expect(screen.queryByRole("button", { name: "Revisar planilla" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /← Anterior/ }));
  expect(within(await buscarGrupo(/Traje/)).queryByRole("button", { name: /^3$/ })).toBeNull();
  expect(within(await buscarGrupo(/Traje/)).getByText("Votado")).toBeVisible();
  expect(within(await buscarGrupo(/Traje/)).queryByText(/5 puntos|Votado · 5/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar planilla" }));
  const modal = await screen.findByRole("dialog");
  expect(within(modal).getByRole("button", { name: "Seguir revisando" })).toBeVisible();
});

async function buscarGrupo(rubroRegex) {
  return screen.findByRole("group", { name: rubroRegex });
}

async function puntuarEnGrupo(grupo, valor) {
  const etiqueta = valor === 0 ? /No se presentó/ : new RegExp(`^${valor}$`);
  fireEvent.click(within(grupo).getByRole("button", { name: etiqueta }));
  const dialogo = await screen.findByRole("dialog", { name: /Confirmar votación/i });
  fireEvent.click(within(dialogo).getByRole("button", { name: "Confirmar voto" }));
  await vi.waitFor(() => expect(screen.queryByRole("dialog", { name: /Confirmar votación/i })).not.toBeInTheDocument());
}

function botonDeNota(grupo, valor) {
  const etiqueta = valor === 0 ? /No se presentó/ : new RegExp(`^${valor}$`);
  return within(grupo).getByRole("button", { name: etiqueta });
}

test("an activated substitute edits and sends only missing scores", async () => {
  const heredada = { ...planilla, requiereDispositivo: true, filasHeredadas: ["1"] };
  const enviar = vi.fn(() => Response.json({}, { status: 503 }));
  entorno({ ...heredada, recepcionHabilitada: false }, enviar, () => Response.json(heredada)).montar();
  await abrir();
  expect(await screen.findByText(/Puntaje heredado/)).toBeInTheDocument();
  expect(screen.queryByRole("group", { name: /Traje/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Siguiente/ }));
  const tocado = await buscarGrupo(/Tocado/);
  await puntuarEnGrupo(tocado, 3);
  await vi.waitFor(() => expect(screen.getByRole("button", { name: "Confirmar planilla" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Confirmar planilla" }));
  fireEvent.click(screen.getByRole("button", { name: "Guardar y bloquear" }));
  await vi.waitFor(() => expect(enviar).toHaveBeenCalledWith(expect.objectContaining({
    puntajes: [{ filaId: "2", valor: 3, noPresentado: false }],
  })));
});

test("a stale freeze review reports rejection without sending or changing the newer draft", async () => {
  const congelar = vi.fn();
  const prueba = entorno(
    { ...planilla, requiereDispositivo: true, recepcionHabilitada: false },
    undefined,
    () => Response.json({ ...planilla, requiereDispositivo: true }),
    congelar,
  );
  prueba.montar();
  await abrir();
  const traje = await buscarGrupo(/Traje/);
  await puntuarEnGrupo(traje, 1);
  await vi.waitFor(() => expect(within(traje).getByText("Votado")).toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: "Preparar traspaso" }));

  const key = JSON.stringify(["jurado-1", "asignacion-1"]);
  const newer = { ...prueba.registros.get(key), puntajes: { 1: 4 } };
  prueba.registros.set(key, newer);
  fireEvent.click(screen.getByRole("button", { name: "Bloquear y guardar borrador" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(/revisá los puntajes/i);
  expect(within(screen.getByRole("group", { name: /Traje/ })).getByText("Votado")).toBeInTheDocument();
  expect(within(screen.getByRole("group", { name: /Traje/ })).queryByText(/4 puntos|Votado · 4/)).toBeNull();
  expect(prueba.registros.get(key)).toEqual(newer);
  expect(congelar).not.toHaveBeenCalled();
});

test("freeze locks the local draft before sending and retries the same snapshot after reopening", async () => {
  const confirmacionId = "c0000000-0000-4000-8000-000000000001";
  const reclamo = vi.fn(() => Response.json({ ...planilla, requiereDispositivo: true }));
  const congelar = vi.fn()
    .mockImplementationOnce(() => Response.json({}, { status: 503 }))
    .mockImplementation(({ operationId }) => Response.json({
      estado: "BORRADOR_CONGELADO", asignacionId: contexto.asignacionId, operationId, confirmacionId,
    }));
  const confirmarTraspaso = vi.fn(({ operationId }) => Response.json({
    estado: "TRASPASO_CONFIRMADO", asignacionId: contexto.asignacionId, operationId,
  }));
  const prueba = entorno(
    { ...planilla, requiereDispositivo: true, recepcionHabilitada: false },
    undefined,
    reclamo,
    congelar,
    confirmarTraspaso,
  );
  const vista = prueba.montar();
  await abrir();
  const traje = await buscarGrupo(/Traje/);
  await puntuarEnGrupo(traje, 5);
  await vi.waitFor(() => expect(within(traje).getByText("Votado")).toBeInTheDocument());
  expect(within(traje).queryByText(/5 puntos|Votado · 5/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Preparar traspaso" }));
  expect(congelar).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Bloquear y guardar borrador" }));
  await screen.findByText("Borrador pendiente de guardar para el traspaso.");
  expect(screen.queryByRole("group", { name: /Traje/ })).not.toBeInTheDocument();
  expect(prueba.registros.get('["jurado-1","asignacion-1"]').estado).toBe("traspaso_pendiente");
  await vi.waitFor(() => expect(congelar).toHaveBeenCalledTimes(1));
  expect(confirmarTraspaso).not.toHaveBeenCalled();
  vista.unmount();
  prueba.montar();
  await abrir();
  fireEvent.click(await screen.findByRole("button", { name: "Reintentar guardar borrador" }));
  await screen.findByText("Borrador guardado en el servidor. La planilla quedó bloqueada.");
  expect(reclamo).toHaveBeenCalledTimes(1);
  expect(congelar.mock.calls[1][0]).toEqual(congelar.mock.calls[0][0]);
  expect(confirmarTraspaso).toHaveBeenCalledWith({
    operationId: congelar.mock.calls[0][0].operationId,
    dispositivoId: congelar.mock.calls[0][0].dispositivoId,
    confirmacionId,
  });
  expect(congelar.mock.calls[0][0].puntajes).toEqual([{ filaId: "1", valor: 5, noPresentado: false }]);
  expect(prueba.registros.get('["jurado-1","asignacion-1"]').estado).toBe("traspaso_guardado");
});

test("an editable roster ballot requires a durable device claim and sends it with the receipt", async () => {
  const reclamar = vi.fn(() => Response.json({ ...planilla, requiereDispositivo: true }));
  const enviar = vi.fn(() => Response.json({}, { status: 503 }));
  const prueba = entorno({ ...planilla, requiereDispositivo: true, recepcionHabilitada: false }, enviar, reclamar);
  const vista = prueba.montar();
  await abrir();
  const traje = await buscarGrupo(/Traje/);
  const { dispositivoId } = reclamar.mock.calls[0][0];
  expect(dispositivoId).toMatch(/^[0-9a-f-]{36}$/);
  await puntuarEnGrupo(traje, 5);
  fireEvent.click(screen.getByRole("button", { name: /Siguiente/ }));
  await puntuarEnGrupo(screen.getByRole("group", { name: /Tocado/ }), 3);
  await vi.waitFor(() => expect(screen.getByRole("button", { name: "Confirmar planilla" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Confirmar planilla" }));
  fireEvent.click(screen.getByRole("button", { name: "Guardar y bloquear" }));
  await vi.waitFor(() => expect(enviar).toHaveBeenCalledWith(expect.objectContaining({ dispositivoId })));
  vista.unmount();
  prueba.montar();
  await abrir();
  await vi.waitFor(() => expect(reclamar).toHaveBeenLastCalledWith({ dispositivoId }));
});

test("el jurado completa y confirma sin red; la confirmación persiste y no muestra puntajes", async () => {
  const entornoP3 = entorno();
  const vista = entornoP3.montar();
  await abrir();
  const traje = await buscarGrupo(/Traje/);
  expect(entornoP3.peticiones.slice(-2)).toEqual([
    ["/api/jurado/contextos", "GET", "no-store"],
    ["/api/jurado/planillas/asignacion-1", "GET", "no-store"],
  ]);
  expect(screen.queryByRole("group", { name: /Informativa/ })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Confirmar planilla" })).toBeDisabled();

  entornoP3.conectar(false);
  const peticionesAntes = entornoP3.peticiones.length;
  await puntuarEnGrupo(traje, 5);
  await vi.waitFor(() => expect(within(traje).getByText("Votado")).toBeInTheDocument());
  expect(within(traje).queryByText(/5 puntos|Votado · 5/)).toBeNull();
  const resumenLateral = screen.getByRole("complementary", { name: "Navegación de comparsas" });
  expect(within(resumenLateral).getByText("Votado")).toBeInTheDocument();
  expect(within(resumenLateral).queryByText("5")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Confirmar planilla" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: /Siguiente/ }));
  const tocado = screen.getByRole("group", { name: /Tocado/ });
  await puntuarEnGrupo(tocado, 0);
  await vi.waitFor(() => expect(within(tocado).getByText("Votado")).toBeInTheDocument());
  expect(within(tocado).queryByText(/No se presentó|Votado ·/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar planilla" }));
  fireEvent.click(screen.getByRole("button", { name: "Guardar y bloquear" }));
  expect(await screen.findByText("Pendiente de recepción")).toBeInTheDocument();
  expect(screen.queryByText(/ID de operación/i)).not.toBeInTheDocument();
  expect(screen.queryByRole("group", { name: /Traje/ })).not.toBeInTheDocument();
  expect(entornoP3.peticiones.slice(peticionesAntes).every(([ruta, metodo]) =>
    ruta === "/api/jurado/planillas" && metodo === "POST")).toBe(true);
  const pendiente = entornoP3.registros.get('["jurado-1","asignacion-1"]');
  expect(pendiente).toMatchObject({ estado: "pendiente", puntajes: { 1: 5, 2: 0 } });
  expect(pendiente.operationId).toMatch(/^[0-9a-f-]{36}$/);

  vista.unmount();
  const sinRed = entornoP3.montar();
  await abrir();
  expect(await screen.findByText("Pendiente de recepción")).toBeInTheDocument();
  sinRed.unmount();

  entornoP3.conectar(true);
  const reabierta = entornoP3.montar();
  await abrir();
  expect(await screen.findByText("Pendiente de recepción")).toBeInTheDocument();
  expect(entornoP3.registros.get('["jurado-1","asignacion-1"]').operationId).toBe(pendiente.operationId);
  reabierta.unmount();

  entornoP3.cambiarUsuario("jurado-2");
  entornoP3.montar();
  await abrir();
  const trajeNuevo = await buscarGrupo(/Traje/);
  expect(botonDeNota(trajeNuevo, 5)).toHaveAttribute("aria-pressed", "false");
});

test("una falla al guardar la confirmación no muestra la planilla como pendiente", async () => {
  const { montar, guardar, registros } = entorno();
  registros.set('["jurado-1","asignacion-1"]', { estado: "borrador", versionId: "version-1", puntajes: { 1: 1, 2: 0 } });
  montar();
  await abrir();
  const confirmar = await screen.findByRole("button", { name: "Confirmar planilla" });
  guardar.mockRejectedValueOnce(new Error("Quota exceeded"));
  fireEvent.click(confirmar);
  fireEvent.click(screen.getByRole("button", { name: "Guardar y bloquear" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/no se pudo guardar/i);
  expect(screen.queryByText("Pendiente de recepción")).not.toBeInTheDocument();
  expect(registros.get('["jurado-1","asignacion-1"]').estado).toBe("borrador");
});

test("si otra pestaña cambió un puntaje, el jurado debe revisarlo antes de bloquear", async () => {
  const { montar, registros } = entorno();
  const clave = '["jurado-1","asignacion-1"]';
  registros.set(clave, { estado: "borrador", versionId: "version-1", puntajes: { 1: 1, 2: 0 } });
  montar();
  await abrir();
  fireEvent.click(await screen.findByRole("button", { name: "Confirmar planilla" }));
  registros.set(clave, { estado: "borrador", versionId: "version-1", puntajes: { 1: 4, 2: 0 } });
  fireEvent.click(screen.getByRole("button", { name: "Guardar y bloquear" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/otra pestaña/i);
  expect(within(screen.getByRole("group", { name: /Traje/ })).getByText("Votado")).toBeInTheDocument();
  expect(within(screen.getByRole("group", { name: /Traje/ })).queryByText(/4 puntos|Votado · 4/)).toBeNull();
  expect(registros.get(clave).estado).toBe("borrador");
});

test("confirma una planilla abierta con solo filas informativas", async () => {
  const { montar, registros } = entorno({ ...planilla, filas: [fila("3", "Informativa", false)] });
  montar();
  await abrir();
  expect(await screen.findByText(/Fila informativa/)).toBeInTheDocument();
  expect(screen.queryByRole("group", { name: /Informativa/ })).not.toBeInTheDocument();
  const confirmar = screen.getByRole("button", { name: "Confirmar planilla" });
  expect(confirmar).toBeEnabled();
  fireEvent.click(confirmar);
  fireEvent.click(screen.getByRole("button", { name: "Guardar y bloquear" }));
  expect(await screen.findByText("Pendiente de recepción")).toBeInTheDocument();
  expect(registros.get('["jurado-1","asignacion-1"]')).toMatchObject({
    estado: "pendiente",
    versionId: "version-1",
    puntajes: {},
    operationId: expect.stringMatching(/^[0-9a-f-]{36}$/),
  });
});

test("una asignación sin filas no se puede confirmar", async () => {
  const { montar, registros } = entorno({ ...planilla, filas: [] });
  montar();
  await abrir();
  expect(await screen.findByRole("button", { name: "Confirmar planilla" })).toBeDisabled();
  expect(registros.size).toBe(0);
});

const claveLocal = '["jurado-1","asignacion-1"]';
const confirmada = { estado: "pendiente", versionId: "version-1", operationId: "op-1", puntajes: { 1: 5, 2: 0 } };

const acuse = { estado: "RECIBIDA", asignacionId: contexto.asignacionId, operationId: "op-1", recibidaEn: "2026-11-20T15:00:00.000Z" };
const recibida = { ...planilla, acuse, recepcionHabilitada: false };

test("un contexto recibido impide abrir edición aunque el detalle sea anterior y no haya borrador", async () => {
  const { montar, peticiones, registros } = entorno({ ...planilla, requiereDispositivo: true, acuse });
  montar();
  expect(await screen.findByRole("button", { name: /Primera noche.*Vestuario/ })).toBeVisible();
  await abrir();
  expect(await screen.findByRole("heading", { name: "Planilla recibida" })).toBeVisible();
  fireEvent(window, new Event("online"));
  fireEvent(document, new Event("visibilitychange"));
  expect(registros.size).toBe(0);
  expect(peticiones.every(([, metodo]) => metodo === "GET")).toBe(true);
});

test("el acuse del detalle bloquea un borrador antiguo y actualiza la tarjeta al volver", async () => {
  const { montar, registros, peticiones } = entorno(recibida);
  const borrador = { ...confirmada, estado: "borrador" };
  registros.set(claveLocal, borrador);
  montar();
  await abrir();
  expect(await screen.findByRole("heading", { name: "Planilla recibida" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Volver a las asignaciones" }));
  expect(await screen.findByText("¡Gracias por tu participación como jurado!")).toBeVisible();
  expect(screen.queryByRole("button", { name: /Primera noche.*Vestuario/ })).not.toBeInTheDocument();
  expect(registros.get(claveLocal)).toEqual(borrador);
  expect(peticiones.some(([url]) => url.endsWith("/avance"))).toBe(false);
});

test("el acuse remoto no reemplaza la verificación del contenido pendiente por POST", async () => {
  const responder = vi.fn(() => Response.json(acuse));
  const { montar, registros } = entorno(recibida, responder);
  registros.set(claveLocal, confirmada);
  montar();
  await abrir();
  expect(await screen.findByRole("heading", { name: "Planilla recibida" })).toBeVisible();
  expect(responder).toHaveBeenCalledWith(expect.objectContaining({ operationId: "op-1" }));
  expect(registros.get(claveLocal).estado).toBe("recibida");
});

test("conserva el acuse descubierto al volver durante la reconciliación", async () => {
  const responder = vi.fn(() => new Promise(() => {}));
  const { montar, registros, peticiones } = entorno(recibida, responder);
  registros.set(claveLocal, confirmada);
  montar();
  await abrir();
  await vi.waitFor(() => expect(responder).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole("button", { name: "Volver a las asignaciones" }));
  expect(await screen.findByRole("button", { name: /Primera noche.*Vestuario.*Verificar recepción/ })).toBeVisible();
  expect(screen.getByText("Pendiente de verificación")).toBeVisible();
  expect(screen.queryByText("¡Gracias por tu participación como jurado!")).not.toBeInTheDocument();
  expect(registros.get(claveLocal)).toEqual(confirmada);
  expect(peticiones.some(([url]) => /\/(abrir-edicion|avance)$/.test(url))).toBe(false);
});

test("A02: listado inicial con acuse y copia pendiente con mismo operationId permite verificar recepción", async () => {
  const responder = vi.fn(() => Response.json(acuse));
  const { montar, registros, peticiones } = entorno(recibida, responder, undefined, undefined, undefined, { ...contexto, acuse });
  registros.set(claveLocal, confirmada);
  montar();

  const tarjeta = await screen.findByRole("button", { name: /Primera noche.*Vestuario.*Verificar recepción/ });
  expect(tarjeta).toBeVisible();
  expect(screen.getByText("Pendiente de verificación")).toBeVisible();
  expect(screen.queryByText("¡Gracias por tu participación como jurado!")).not.toBeInTheDocument();

  fireEvent.click(tarjeta);
  expect(await screen.findByRole("heading", { name: "Planilla recibida" })).toBeVisible();
  expect(responder).toHaveBeenCalledTimes(1);
  expect(responder).toHaveBeenCalledWith(expect.objectContaining({ operationId: "op-1" }));
  expect(registros.get(claveLocal).estado).toBe("recibida");
  expect(peticiones.some(([url]) => /\/(abrir-edicion|avance)$/.test(url))).toBe(false);

  fireEvent.click(screen.getByRole("button", { name: "Volver a las asignaciones" }));
  expect(await screen.findByText("¡Gracias por tu participación como jurado!")).toBeVisible();
});

test("A02: listado inicial con acuse de otro operationId y copia pendiente muestra conflicto sin reenviar", async () => {
  const acuseAjeno = { ...acuse, operationId: "otra-operacion" };
  const { montar, registros, peticiones } = entorno(
    { ...recibida, acuse: acuseAjeno },
    vi.fn(),
    undefined,
    undefined,
    undefined,
    { ...contexto, acuse: acuseAjeno },
  );
  registros.set(claveLocal, confirmada);
  montar();

  const tarjeta = await screen.findByRole("button", { name: /Primera noche.*Vestuario.*Revisar conflicto/ });
  expect(tarjeta).toBeVisible();
  expect(screen.getByText("Conflicto de recepción")).toBeVisible();
  expect(screen.queryByText("¡Gracias por tu participación como jurado!")).not.toBeInTheDocument();

  fireEvent.click(tarjeta);
  expect(await screen.findByRole("alert")).toHaveTextContent(/otra operación/);
  expect(registros.get(claveLocal)).toEqual(confirmada);
  expect(peticiones.some(([, metodo]) => metodo === "POST")).toBe(false);
});

test("A02: si falla el guardado local tras acuse 200, no actualiza el listado como recibida ni oculta la tarjeta", async () => {
  const responder = vi.fn(() => Response.json(acuse));
  const { montar, guardar, registros } = entorno(recibida, responder, undefined, undefined, undefined, { ...contexto, acuse });
  registros.set(claveLocal, confirmada);
  const guardarBase = guardar.getMockImplementation();
  let fallarPersistenciaAcuse = true;
  guardar.mockImplementation(async (clave, actualizar) => {
    const actual = registros.get(JSON.stringify(clave));
    const siguiente = actualizar(actual);
    if (fallarPersistenciaAcuse && siguiente?.estado === "recibida") {
      throw new Error("QuotaExceededError");
    }
    return guardarBase(clave, actualizar);
  });

  montar();
  fireEvent.click(await screen.findByRole("button", { name: /Primera noche.*Vestuario.*Verificar recepción/ }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/No se pudo guardar el acuse en este dispositivo/);
  expect(registros.get(claveLocal)).toEqual(confirmada);

  fallarPersistenciaAcuse = false;
  fireEvent.click(screen.getByRole("button", { name: "Volver a las asignaciones" }));
  expect(await screen.findByRole("button", { name: /Primera noche.*Vestuario.*Verificar recepción/ })).toBeVisible();
  expect(screen.queryByText("¡Gracias por tu participación como jurado!")).not.toBeInTheDocument();
});

test("A02: con lectura local en curso no muestra agradecimiento prematuro y ante fallo no envía", async () => {
  let rechazarLectura;
  const api = crearClienteApi(async (url) => {
    if (url === "/api/jurado/contextos") return Response.json({ items: [{ ...contexto, acuse }] });
    if (url === "/api/jurado/planillas/asignacion-1") return Response.json(recibida);
    if (url === "/api/jurado/planillas") return Response.json(acuse);
    return Response.json({}, { status: 404 });
  });
  const postSpy = vi.fn(() => Response.json(acuse));
  api.recibirPlanillaJurado = postSpy;
  const guardar = vi.fn()
    .mockImplementationOnce(() => new Promise((_, reject) => { rechazarLectura = reject; }))
    .mockRejectedValue(new Error("IndexedDB no disponible"));

  render(<PanelJurado api={api} juradoId="j-verif" guardar={guardar} />);
  expect(await screen.findByText(/Comprobando estado local/)).toBeVisible();
  expect(screen.queryByText("¡Gracias por tu participación como jurado!")).not.toBeInTheDocument();

  await act(async () => {
    rechazarLectura(new Error("IndexedDB no disponible"));
  });

  const tarjeta = await screen.findByRole("button", { name: /Primera noche.*Vestuario.*Revisar estado/ });
  expect(screen.getByText("No se pudo verificar copia local")).toBeVisible();
  expect(screen.queryByText("¡Gracias por tu participación como jurado!")).not.toBeInTheDocument();
  fireEvent.click(tarjeta);
  expect(await screen.findByRole("alert")).toHaveTextContent(/No se pudo abrir la planilla/);
  expect(postSpy).not.toHaveBeenCalled();
});

test("A02: confirmar sin conexión y volver al listado refresca el badge de confirmación local pendiente", async () => {
  const caches = new Map();
  const cacheOffline = {
    leer: vi.fn(async (clave) => caches.get(JSON.stringify(clave)) ?? null),
    escribir: vi.fn(async (clave, valor) => { caches.set(JSON.stringify(clave), valor); }),
  };
  const { montar, conectar } = entorno(planilla, () => { throw new TypeError("Offline"); });
  montar();
  await abrir();
  await puntuarEnGrupo(await buscarGrupo(/Traje/), 4);
  fireEvent.click(screen.getByRole("button", { name: /Siguiente/ }));
  await puntuarEnGrupo(await buscarGrupo(/Tocado/), 3);
  const votoOk = screen.queryByRole("dialog", { name: /¡Voto registrado!/i });
  if (votoOk) fireEvent.click(within(votoOk).getByRole("button", { name: "Aceptar" }));

  conectar(false);
  fireEvent.click(screen.getByRole("button", { name: "Confirmar planilla" }));
  const modal = await screen.findByRole("dialog", { name: /Cierre definitivo de planilla/i });
  fireEvent.click(within(modal).getByRole("button", { name: "Guardar y bloquear" }));
  expect(await screen.findByText(/Planilla pendiente de envío/i)).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "Volver a las asignaciones" }));
  expect(await screen.findByText("Confirmación local pendiente")).toBeVisible();
  expect(screen.getByRole("button", { name: /Primera noche.*Vestuario.*Revisar estado y recuperar/ })).toBeVisible();
  expect(cacheOffline.leer).not.toHaveBeenCalled();
});

test("A02: al recibir acuse en RecepcionPlanilla actualiza inmediatamente Progreso y cacheContextos sin pulsar Volver", async () => {
  const usuario = userEvent.setup();
  const otroContexto = {
    asignacionId: "asignacion-2",
    noche: { id: "n-2", nombre: "Segunda noche", estado: "OPEN", edicion: { nombre: "Carnaval 2027" } },
    especialidad: { nombre: "Batería" },
  };
  const caches = new Map();
  const cacheOffline = {
    leer: vi.fn(async (clave) => caches.get(JSON.stringify(clave)) ?? null),
    escribir: vi.fn(async (clave, valor) => { caches.set(JSON.stringify(clave), valor); }),
  };
  const api = crearClienteApi(async (url, opciones) => {
    if (url === "/api/jurado/contextos") return Response.json({ items: [contexto, otroContexto] });
    if (url === "/api/jurado/planillas/asignacion-1") return Response.json(planilla);
    if (url === "/api/jurado/planillas" && opciones.method === "POST") {
      return Response.json(acuse);
    }
    return Response.json({}, { status: 404 });
  });
  const registros = new Map([[claveLocal, confirmada]]);
  const guardar = vi.fn(async (clave, actualizar) => {
    const id = JSON.stringify(clave);
    const actual = registros.get(id);
    const siguiente = actualizar(actual);
    if (siguiente !== actual) registros.set(id, siguiente);
    return siguiente;
  });

  render(<PanelJurado api={api} juradoId="jurado-1" guardar={guardar} cacheOffline={cacheOffline} />);
  await abrir();
  expect(await screen.findByRole("heading", { name: "Planilla recibida" })).toBeVisible();

  await usuario.click(screen.getByRole("button", { name: "Abrir menú de navegación" }));
  const nav = screen.getByRole("navigation", { name: "Secciones del jurado" });
  await usuario.click(within(nav).getByRole("button", { name: "Progreso de votación" }));
  expect(await screen.findByText(/Planillas recibidas:/)).toHaveTextContent(/1 de 2/);
  expect(screen.getByText("Recibida")).toBeVisible();
  const cacheGuardado = caches.get(JSON.stringify(claveCacheContextos("jurado-1")));
  expect(cacheGuardado?.items?.find((i) => i.asignacionId === "asignacion-1")?.acuse).toEqual(acuse);
});

test("una recepción distinta conserva el envío pendiente en conflicto sin reenviarlo", async () => {
  const { montar, registros, peticiones } = entorno({ ...recibida, acuse: { ...acuse, operationId: "otra" } });
  registros.set(claveLocal, confirmada);
  montar();
  await abrir();
  expect(await screen.findByRole("alert")).toHaveTextContent(/otra operación/);
  expect(registros.get(claveLocal)).toEqual(confirmada);
  expect(peticiones.some(([, metodo]) => metodo === "POST")).toBe(false);
});

test("tras un fallo transitorio, un acuse válido se guarda y el envío conserva el identificador", async () => {
  const recibidaEn = "2026-11-20T15:00:00.000Z";
  const responder = vi.fn()
    .mockImplementationOnce(() => Response.json({}, { status: 503 }))
    .mockImplementation(({ operationId, asignacionId }) =>
      Response.json({ estado: "RECIBIDA", operationId, asignacionId, recibidaEn }));
  const { montar, registros } = entorno(planilla, responder);
  registros.set(claveLocal, confirmada);
  const vista = montar();
  await abrir();
  expect(await screen.findByRole("heading", { name: "Planilla recibida" })).toBeInTheDocument();
  expect(responder.mock.calls).toEqual(Array.from({ length: 2 }, () => [{
    operationId: "op-1",
    asignacionId: "asignacion-1",
    versionId: "version-1",
    puntajes: [{ filaId: "1", valor: 5, noPresentado: false }, { filaId: "2", valor: 0, noPresentado: true }],
  }]));
  expect(registros.get(claveLocal)).toMatchObject({ estado: "recibida", operationId: "op-1", recibidaEn });
  expect(registros.get(claveLocal)).not.toHaveProperty("puntajes");
  vista.unmount();
  montar();
  await abrir();
  expect(await screen.findByRole("heading", { name: "Planilla recibida" })).toBeInTheDocument();
  expect(responder).toHaveBeenCalledTimes(2);
});

test("un conflicto queda guardado y no reintenta al recuperar la conexión", async () => {
  const responder = vi.fn(() => Response.json({ error: "operacion_conflictiva" }, { status: 409 }));
  const { montar, registros } = entorno(planilla, responder);
  registros.set(claveLocal, confirmada);
  const vista = montar();
  await abrir();
  expect(await screen.findByText(/rechazó el envío/)).toBeInTheDocument();
  expect(registros.get(claveLocal)).toMatchObject({ ...confirmada, conflicto: true });
  expect(screen.queryByRole("button", { name: "Reintentar ahora" })).not.toBeInTheDocument();
  vista.unmount();
  montar();
  await abrir();
  expect(await screen.findByText(/rechazó el envío/)).toBeInTheDocument();
  window.dispatchEvent(new Event("online"));
  expect(responder).toHaveBeenCalledTimes(1);
});

test("no se envían planillas sin versión histórica verificable", async () => {
  const responder = vi.fn();
  const { montar, registros } = entorno(planilla, responder);
  const sinVersion = { ...confirmada, versionId: undefined };
  registros.set(claveLocal, sinVersion);
  montar();
  await abrir();
  expect(await screen.findByText(/sin una versión verificable/)).toBeInTheDocument();
  expect(registros.get(claveLocal)).toEqual(sinVersion);
  expect(responder).not.toHaveBeenCalled();
});

test("una noche histórica conserva la lectura de filas pero no permite ingresar puntajes", async () => {
  const { montar, registros } = entorno({ ...planilla, recepcionHabilitada: false });
  montar();
  await abrir();
  expect(await screen.findByText(/Traje · Persona/)).toBeInTheDocument();
  expect(screen.queryByRole("group", { name: /Traje/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Confirmar planilla" })).not.toBeInTheDocument();
  expect(registros.size).toBe(0);
});

test("Reintentar ahora conserva el UUID y un acuse de otra operación no cambia el estado", async () => {
  const responder = vi.fn()
    .mockImplementationOnce(({ asignacionId }) => Response.json({
      estado: "RECIBIDA", asignacionId, operationId: "otra-op", recibidaEn: "2026-11-20T15:00:00.000Z",
    }))
    .mockImplementation(({ operationId, asignacionId }) => Response.json({
      estado: "RECIBIDA", asignacionId, operationId, recibidaEn: "2026-11-20T15:00:00.000Z",
    }));
  const { montar, registros } = entorno(planilla, responder);
  registros.set(claveLocal, confirmada);
  montar();
  await abrir();
  expect(await screen.findByText("No se pudo obtener el acuse del servidor.")).toBeInTheDocument();
  expect(registros.get(claveLocal)).toEqual(confirmada);
  fireEvent.click(screen.getByRole("button", { name: "Reintentar ahora" }));
  expect(await screen.findByRole("heading", { name: "Planilla recibida" })).toBeInTheDocument();
  expect(responder.mock.calls[0]).toEqual(responder.mock.calls[1]);
});

test("volver a la pestaña no reinicia el envío de la misma planilla", async () => {
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  let deliver;
  const held = new Promise((resolve) => { deliver = resolve; });
  const post = vi.fn(() => held);
  const fixture = entorno(planilla, post);
  let stored = confirmada;
  fixture.guardar.mockImplementation(async (_key, update) => {
    stored = update(structuredClone(stored));
    return stored;
  });
  const view = fixture.montar();
  try {
    await abrir();
    await vi.waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    const lecturasAntesDeVolver = fixture.guardar.mock.calls.length;
    await act(async () => { fireEvent(document, new Event("visibilitychange")); });
    await vi.waitFor(() => expect(fixture.guardar.mock.calls.length).toBeGreaterThan(lecturasAntesDeVolver));
    const [{ asignacionId, operationId }] = post.mock.calls[0];
    deliver(Response.json({
      estado: "RECIBIDA",
      asignacionId,
      operationId,
      recibidaEn: "2026-11-20T12:00:00.000Z",
    }));
    expect(await screen.findByRole("heading", { name: "Planilla recibida" })).toBeInTheDocument();
    expect(post).toHaveBeenCalledTimes(1);
  } finally {
    view.unmount();
    visibility.mockRestore();
  }
});

test("un borrador anterior solo se vincula al reglamento después de que el jurado lo revise", async () => {
  const { montar, registros } = entorno();
  const borrador = { estado: "borrador", puntajes: { 1: 5 } };
  registros.set(claveLocal, borrador);
  montar();
  await abrir();
  const traje = await buscarGrupo(/Traje/);
  expect(within(traje).getByText("Votado")).toBeInTheDocument();
  expect(within(traje).queryByText(/5 puntos|Votado · 5/)).toBeNull();
  expect(registros.get(claveLocal)).toEqual(borrador);
  fireEvent.click(screen.getByRole("button", { name: "Vincular borrador revisado" }));
  await vi.waitFor(() => expect(registros.get(claveLocal)).toEqual({ ...borrador, versionId: planilla.versionId }));
  fireEvent.click(screen.getByRole("button", { name: /Siguiente/ }));
  const tocado = screen.getByRole("group", { name: /Tocado/ });
  expect(botonDeNota(tocado, 1)).toBeEnabled();
  await puntuarEnGrupo(tocado, 0);
  await vi.waitFor(() => expect(screen.getByRole("button", { name: "Confirmar planilla" })).toBeEnabled());
});

test("muestra la comparsa arriba del rubro sin etiquetas redundantes y oculta subtotales al cerrar", async () => {
  const multiComparsa = {
    ...contexto,
    versionId: "version-1",
    recepcionHabilitada: true,
    filas: [
      fila("1", "Batería de Comparsa", true, "Aramí", null),
      fila("2", "Reina de la Comparsa", true, "Aramí", "Lucía Gómez"),
      fila("3", "Batería de Comparsa", true, "Aymará", null),
    ],
  };
  const { montar } = entorno(multiComparsa);
  montar();
  await abrir();

  await puntuarEnGrupo(await buscarGrupo(/Aramí.*Batería de Comparsa/), 4);
  fireEvent.click(screen.getByRole("button", { name: /Siguiente/ }));

  const tarjetaReina = await buscarGrupo(/Reina de la Comparsa/);
  const textosTarjeta = tarjetaReina.textContent ?? "";
  expect(textosTarjeta.indexOf("Aramí")).toBeGreaterThanOrEqual(0);
  expect(textosTarjeta.indexOf("Aramí")).toBeLessThan(textosTarjeta.indexOf("Reina de la Comparsa"));
  expect(within(tarjetaReina).getByText("Lucía Gómez")).toBeInTheDocument();
  expect(textosTarjeta).not.toMatch(/Sujeto esperado/i);
  expect(textosTarjeta).not.toMatch(/Rubro:/i);

  await puntuarEnGrupo(tarjetaReina, 5);
  // Al completar Aramí aparece el banner para continuar con Aymará
  fireEvent.click(await screen.findByRole("button", { name: /Continuar con Aymará/i }));
  await puntuarEnGrupo(await buscarGrupo(/Aymará.*Batería de Comparsa/), 5);

  await vi.waitFor(() => expect(screen.getByRole("button", { name: "Confirmar planilla" })).toBeEnabled());
  // En la vista lista tampoco se muestran subtotales acumulados
  expect(document.body.textContent).not.toMatch(/\b(9|14)\s*pts\b/i);

  fireEvent.click(screen.getByRole("button", { name: "Confirmar planilla" }));
  const dialogo = await screen.findByRole("dialog", { name: /Cierre definitivo de planilla/i });
  expect(within(dialogo).getByText("Aramí")).toBeInTheDocument();
  expect(within(dialogo).getByText("Aymará")).toBeInTheDocument();
  expect(within(dialogo).getAllByText("Completa")).toHaveLength(2);
  // Anti-filtración (D15): nunca mostrar subtotales ni sumas numéricas en el cierre
  expect(dialogo.textContent).not.toMatch(/subtotal|\bpts\b|\bpuntos\b/i);
});

test("mantiene el diseño limpio después de confirmar en estado recibida sin exponer IDs técnicos", async () => {
  const recibidaEn = "2026-11-20T15:00:00.000Z";
  const responder = vi.fn(({ operationId, asignacionId }) =>
    Response.json({ estado: "RECIBIDA", operationId, asignacionId, recibidaEn }));
  const { montar, registros } = entorno(planilla, responder);
  registros.set(claveLocal, confirmada);
  montar();
  await abrir();

  expect(await screen.findByRole("heading", { name: "Planilla recibida" })).toBeInTheDocument();
  expect(screen.queryByText(/op-1/)).not.toBeInTheDocument();
  expect(screen.queryByText(/\bID\b|ID:/i)).not.toBeInTheDocument();
  expect(screen.queryByText("Acuse oficial")).not.toBeInTheDocument();
  expect(registros.get(claveLocal)).toMatchObject({ estado: "recibida", operationId: "op-1", recibidaEn });
  // Mantiene la cabecera del flujo del jurado (contexto de noche y especialidad)
  expect(screen.getByRole("banner")).toHaveTextContent(/Primera noche/);
  expect(screen.getByRole("banner")).toHaveTextContent(/Vestuario/);
  expect(screen.getByRole("button", { name: /Volver a las asignaciones/ })).toBeInTheDocument();
});

test("confirma cada voto en modal irreversible, muestra decisión registrada y pasa al siguiente al pulsar Siguiente", async () => {
  const { montar, registros } = entorno();
  montar();
  await abrir();
  const traje = await buscarGrupo(/Traje/);

  // Cancelar en el modal no guarda ni bloquea el ítem
  fireEvent.click(botonDeNota(traje, 4));
  const dialogoCancelar = await screen.findByRole("dialog", { name: /Confirmar votación/i });
  expect(dialogoCancelar).toHaveTextContent(/no puede ser modificada/i);
  fireEvent.click(within(dialogoCancelar).getByRole("button", { name: "Cancelar" }));
  expect(screen.queryByRole("dialog", { name: /Confirmar votación/i })).not.toBeInTheDocument();
  expect(botonDeNota(traje, 4)).toBeEnabled();
  expect(registros.size).toBe(0);

  // Confirmar guarda el voto, muestra el bloque de decisión registrada y espera a que pulse Siguiente
  fireEvent.click(botonDeNota(traje, 5));
  const dialogo = await screen.findByRole("dialog", { name: /Confirmar votación/i });
  fireEvent.click(within(dialogo).getByRole("button", { name: "Confirmar voto" }));
  await vi.waitFor(() => expect(screen.queryByRole("dialog", { name: /Confirmar votación/i })).not.toBeInTheDocument());

  expect(within(traje).getByText("Votado")).toBeInTheDocument();
  expect(within(traje).getByText(/Decisión registrada · No modificable/i)).toBeInTheDocument();
  expect(within(traje).queryByText(/5 puntos|Votado · 5/i)).toBeNull();
  expect(within(traje).queryByRole("button", { name: /^5$/ })).not.toBeInTheDocument();

  // Al pulsar Siguiente pasa a Tocado
  fireEvent.click(screen.getByRole("button", { name: /Siguiente/ }));
  expect(screen.getByRole("group", { name: /Tocado/ })).toBeInTheDocument();
  expect(screen.getByText(/ÍTEM 2 DE 3/i)).toBeInTheDocument();
});

test("muestra el logo de la comparsa junto a su nombre al votar cuando está configurado", async () => {
  const logo = "data:image/png;base64,iVBORw0KGgo=";
  const conLogo = {
    ...planilla,
    filas: planilla.filas.map((f) => ({
      ...f,
      sujeto: { ...f.sujeto, comparsa: { ...f.sujeto.comparsa, logoDataUrl: logo } },
    })),
  };
  const { montar } = entorno(conLogo);
  montar();
  await abrir();
  const traje = await buscarGrupo(/Traje/);
  const imgs = traje.querySelectorAll("img");
  expect(imgs.length).toBeGreaterThanOrEqual(1);
  expect(imgs[0]).toHaveAttribute("src", logo);
});

test("reporta el avance parcial sin puntajes con debounce y no bloquea si falla la red", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const avances = [];
    const registros = new Map();
    const api = crearClienteApi(async (url, opciones) => {
      if (url === "/api/jurado/planillas/asignacion-1/avance" && opciones.method === "PUT") {
        avances.push(JSON.parse(opciones.body));
        if (avances.length === 1) throw new TypeError("Offline");
        return Response.json({ estado: "EN_CARGA", resueltas: 1, totalRequeridas: 2 });
      }
      const datos = {
        "/api/auth/get-session": { user: { id: "jurado-1", name: "Jurado" } },
        "/api/mi-cuenta/roles": { roles: ["JURADO"] },
        "/api/jurado/contextos": { items: [contexto] },
        "/api/jurado/planillas/asignacion-1": planilla,
      };
      return Response.json(datos[url] ?? {}, { status: url in datos ? 200 : 404 });
    });
    const guardar = vi.fn(async (clave, actualizar) => {
      const id = JSON.stringify(clave);
      const actual = registros.get(id);
      const siguiente = actualizar(actual);
      if (siguiente !== actual) registros.set(id, siguiente);
      return siguiente;
    });

    render(<App api={api} guardarPlanillaLocal={guardar} />);
    await abrir();
    const traje = await buscarGrupo(/Traje/);

    // Primer reporte tras abrir (sin filas resueltas), falla por red pero no muestra alerta
    await act(async () => { await vi.advanceTimersByTimeAsync(1_600); });
    expect(avances).toHaveLength(1);
    expect(avances[0]).toEqual({ versionId: "version-1", filaIdsResueltas: [] });
    expect(screen.queryByRole("alert")).toBeNull();

    // Puntuamos un ítem: debe enviar solo el ID de fila resuelta, jamás puntajes
    await puntuarEnGrupo(traje, 4);
    await act(async () => { await vi.advanceTimersByTimeAsync(1_600); });
    expect(avances).toHaveLength(2);
    expect(avances[1]).toEqual({ versionId: "version-1", filaIdsResueltas: ["1"] });
    expect("puntajes" in avances[1]).toBe(false);
    expect("valor" in avances[1]).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

test("aplica la paleta derivada de la comparsa cuando tiene colorPrimario y vuelve al predeterminado al cambiar a otra sin color", async () => {
  const conColores = {
    ...planilla,
    filas: [
      {
        id: "1",
        evaluable: true,
        rubro: { id: "1", nombre: "Traje" },
        sujeto: { nombre: "Persona Uno", comparsa: { nombre: "Poramba", colorPrimario: "#1a73e8" } },
      },
      {
        id: "2",
        evaluable: true,
        rubro: { id: "2", nombre: "Tocado" },
        sujeto: { nombre: "Persona Dos", comparsa: { nombre: "Aymara" } },
      },
    ],
  };

  const { montar } = entorno(conColores);
  montar();
  await abrir();

  const traje = await buscarGrupo(/Poramba · Traje/);
  const workspace = traje.closest("div[style]") ?? traje.parentElement.closest("[style]");
  expect(workspace).not.toBeNull();
  expect(workspace.style.getPropertyValue("--comparsa-header-bg")).not.toBe("");
  expect(workspace.style.getPropertyValue("--comparsa-header-fg")).not.toBe("");
  expect(workspace.style.getPropertyValue("--color-jurado-accent")).not.toBe("");

  const cabeceraPoramba = traje.firstElementChild;
  expect(cabeceraPoramba.className).toMatch(/scoreCardHeaderThemed/);
  expect(within(traje).getByRole("heading", { level: 3, name: "Traje" })).toBeVisible();
  expect(within(traje).getByText("Persona Uno")).toBeVisible();

  // Al cambiar a Aymara (sin colorPrimario) vuelve al estilo predeterminado
  fireEvent.click(screen.getByRole("button", { name: /2\. Aymara/ }));
  const tocado = await buscarGrupo(/Aymara · Tocado/);
  expect(workspace.style.getPropertyValue("--comparsa-header-bg")).toBe("");
  expect(workspace.style.getPropertyValue("--color-jurado-accent")).toBe("");
  expect(tocado.firstElementChild.className).not.toMatch(/scoreCardHeaderThemed/);
});

test("cuando no hay participante propio, la cabecera muestra solo el rubro sin separador", async () => {
  const sinParticipante = {
    ...planilla,
    filas: [
      {
        id: "1",
        evaluable: true,
        rubro: { id: "1", nombre: "Impacto visual" },
        sujeto: { nombre: "Aramí", comparsa: { nombre: "Aramí", colorPrimario: "#1a73e8" } },
      },
    ],
  };

  const { montar } = entorno(sinParticipante);
  montar();
  await abrir();

  const tarjeta = await buscarGrupo(/Aramí · Impacto visual/);
  expect(within(tarjeta).getByRole("heading", { level: 3, name: "Impacto visual" })).toBeVisible();
  expect(within(tarjeta).queryByText("·")).toBeNull();
});

test("lee logo normalizado desde planilla.comparsas y muestra el número de puntos al votar", async () => {
  const logo = "data:image/png;base64,iVBORw0KGgo=";
  const normalizada = {
    ...planilla,
    comparsas: [{ id: "c-1", nombre: "Aramí", logoDataUrl: logo, colorPrimario: "#1a73e8" }],
    filas: [
      {
        id: "1",
        evaluable: true,
        rubro: { id: "1", nombre: "Traje" },
        sujeto: { nombre: "Persona Uno", comparsa: { id: "c-1", nombre: "Aramí" } },
      },
    ],
  };

  const { montar } = entorno(normalizada);
  montar();
  await abrir();

  const traje = await buscarGrupo(/Aramí · Traje/);
  expect(traje.querySelector("img")).toHaveAttribute("src", logo);
  await puntuarEnGrupo(traje, 4);
  expect(await within(traje).findByText("Votado")).toBeVisible();
  expect(within(traje).getByText("Decisión registrada · No modificable")).toBeVisible();
  expect(within(traje).queryByText("4 puntos")).toBeNull();
});

test("RecepcionPlanilla funciona sin AbortSignal.any y reintenta al recuperar conexión", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const origAny = AbortSignal.any;
  Object.defineProperty(AbortSignal, "any", { value: undefined, configurable: true });
  try {
    let llamadas = 0;
    const responder = vi.fn(({ operationId, asignacionId }) => {
      llamadas += 1;
      if (llamadas <= 5) return Response.json({}, { status: 503 });
      return Response.json({
        estado: "RECIBIDA",
        operationId,
        asignacionId,
        recibidaEn: "2026-11-20T15:00:00.000Z",
      });
    });

    const { montar, registros } = entorno(planilla, responder);
    registros.set(claveLocal, confirmada);
    montar();
    await abrir();

    await vi.waitFor(() => expect(responder).toHaveBeenCalledTimes(1));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(45_000);
    });
    await vi.waitFor(() => expect(responder).toHaveBeenCalledTimes(5));
    expect(await screen.findByText("No se pudo obtener el acuse del servidor.")).toBeInTheDocument();

    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    expect(await screen.findByRole("heading", { name: "Planilla recibida" })).toBeInTheDocument();
    expect(responder).toHaveBeenCalledTimes(6);
    expect(responder.mock.calls[0][0].operationId).toBe(responder.mock.calls[5][0].operationId);
  } finally {
    Object.defineProperty(AbortSignal, "any", { value: origAny, configurable: true });
    vi.useRealTimers();
  }
});

test("RecepcionPlanilla informa sesión vencida ante 401, no reintenta al reconectar y permite reautenticar sin perder la planilla", async () => {
  const responder = vi.fn(() => Response.json({ error: "no_autenticado" }, { status: 401 }));
  const { montar, registros } = entorno(planilla, responder);
  registros.set(claveLocal, confirmada);
  montar();
  await abrir();

  expect(await screen.findByRole("alert")).toHaveTextContent(/Tu sesión venció/);
  expect(registros.get(claveLocal)).toEqual(confirmada);

  await act(async () => {
    window.dispatchEvent(new Event("online"));
  });
  expect(responder).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("alert")).toHaveTextContent(/Tu sesión venció/);

  fireEvent.click(screen.getByRole("button", { name: "Volver a iniciar sesión" }));
  expect(await screen.findByRole("region", { name: "Iniciar sesión" })).toBeInTheDocument();
  expect(registros.get(claveLocal)).toEqual(confirmada);
});

test("401 al listar contextos ofrece reautenticación y no muestra la caché como autorizada", async () => {
  const onReautenticar = vi.fn();
  const cacheOffline = {
    leer: vi.fn(async () => ({ items: [contexto] })),
    escribir: vi.fn(),
  };
  const api = { listarContextosJurado: async () => ({ ok: false, status: 401 }) };
  const guardar = vi.fn(async () => undefined);

  render(
    <PanelJurado
      api={api}
      juradoId="jurado-1"
      guardar={guardar}
      cacheOffline={cacheOffline}
      onReautenticar={onReautenticar}
    />,
  );

  expect(await screen.findByRole("alert")).toHaveTextContent(/Tu sesión venció/);
  expect(cacheOffline.leer).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Volver a iniciar sesión" }));
  expect(onReautenticar).toHaveBeenCalledTimes(1);
});

test("401 al abrir una planilla ofrece reautenticación y conserva la confirmación local pendiente", async () => {
  const onReautenticar = vi.fn();
  const local = { ...confirmada };
  const registros = new Map([[claveLocal, local]]);
  const guardar = vi.fn(async (clave, actualizar) => actualizar(registros.get(JSON.stringify(clave))));
  const api = {
    listarContextosJurado: async () => ({ ok: true, cuerpo: { items: [contexto] } }),
    obtenerPlanillaJurado: async () => ({ ok: false, status: 401 }),
  };

  render(
    <PanelJurado
      api={api}
      juradoId="jurado-1"
      guardar={guardar}
      onReautenticar={onReautenticar}
    />,
  );
  await abrir();

  expect(await screen.findByRole("alert")).toHaveTextContent(/Tu sesión venció/);
  fireEvent.click(screen.getByRole("button", { name: "Volver a iniciar sesión" }));
  expect(onReautenticar).toHaveBeenCalledTimes(1);
  expect(registros.get(claveLocal)).toEqual(local);
});

test("401 al abrir edición de una planilla ofrece reautenticación y conserva el borrador", async () => {
  const onReautenticar = vi.fn();
  const local = { estado: "borrador", versionId: "version-1", puntajes: { 1: 5 } };
  const registros = new Map([[claveLocal, local]]);
  const guardar = vi.fn(async (clave, actualizar) => {
    const id = JSON.stringify(clave);
    const siguiente = actualizar(registros.get(id));
    if (siguiente !== undefined) registros.set(id, siguiente);
    return siguiente;
  });
  const api = {
    listarContextosJurado: async () => ({ ok: true, cuerpo: { items: [contexto] } }),
    obtenerPlanillaJurado: async () => ({
      ok: true,
      cuerpo: { ...planilla, requiereDispositivo: true },
    }),
    abrirEdicionPlanillaJurado: async () => ({ ok: false, status: 401 }),
  };

  render(
    <PanelJurado
      api={api}
      juradoId="jurado-1"
      guardar={guardar}
      onReautenticar={onReautenticar}
    />,
  );
  await abrir();

  expect(await screen.findByRole("alert")).toHaveTextContent(/Tu sesión venció/);
  fireEvent.click(screen.getByRole("button", { name: "Volver a iniciar sesión" }));
  expect(onReautenticar).toHaveBeenCalledTimes(1);
  expect(registros.get(claveLocal)).toEqual(local);
});

test("al reconectar revalida la sesión antes de volver a consultar contextos", async () => {
  const eventos = [];
  const api = {
    obtenerSesion: vi.fn(async () => {
      eventos.push("sesion");
      return { ok: true, cuerpo: { user: { id: "jurado-1" } } };
    }),
    listarContextosJurado: vi.fn(async () => {
      eventos.push("contextos");
      return { ok: true, cuerpo: { items: [contexto] } };
    }),
  };
  const cacheOffline = { leer: vi.fn(async () => null), escribir: vi.fn(async () => {}) };

  render(
    <PanelJurado
      api={api}
      juradoId="jurado-1"
      guardar={vi.fn(async () => undefined)}
      cacheOffline={cacheOffline}
    />,
  );
  await screen.findByRole("button", { name: /Primera noche.*Vestuario/ });
  expect(api.listarContextosJurado).toHaveBeenCalledTimes(1);

  await act(async () => { window.dispatchEvent(new Event("offline")); });
  await act(async () => { window.dispatchEvent(new Event("online")); });

  await vi.waitFor(() => expect(api.listarContextosJurado).toHaveBeenCalledTimes(2));
  expect(api.obtenerSesion).toHaveBeenCalledTimes(1);
  expect(eventos.slice(-2)).toEqual(["sesion", "contextos"]);
});

test("al reconectar sin una sesión válida no vuelve a consultar ni mostrar contextos", async () => {
  const onReautenticar = vi.fn();
  const api = {
    obtenerSesion: vi.fn(async () => ({ ok: true, cuerpo: { user: null } })),
    listarContextosJurado: vi.fn(async () => ({ ok: true, cuerpo: { items: [contexto] } })),
  };
  const cacheOffline = { leer: vi.fn(async () => null), escribir: vi.fn(async () => {}) };

  render(
    <PanelJurado
      api={api}
      juradoId="jurado-1"
      guardar={vi.fn(async () => undefined)}
      cacheOffline={cacheOffline}
      onReautenticar={onReautenticar}
    />,
  );
  await screen.findByRole("button", { name: /Primera noche.*Vestuario/ });

  await act(async () => { window.dispatchEvent(new Event("offline")); });
  await act(async () => { window.dispatchEvent(new Event("online")); });

  expect(await screen.findByRole("alert")).toHaveTextContent(/Tu sesión venció/);
  expect(api.listarContextosJurado).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("button", { name: /Primera noche.*Vestuario/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Volver a iniciar sesión" }));
  expect(onReautenticar).toHaveBeenCalledTimes(1);
});

test("no permite consultar contextos tras reconectar con otra cuenta", async () => {
  const api = {
    obtenerSesion: vi.fn(async () => ({ ok: true, cuerpo: { user: { id: "otro-jurado" } } })),
    listarContextosJurado: vi.fn(async () => ({ ok: true, cuerpo: { items: [contexto] } })),
  };
  render(
    <PanelJurado
      api={api}
      juradoId="jurado-1"
      guardar={vi.fn(async () => undefined)}
      cacheOffline={{ leer: vi.fn(async () => null), escribir: vi.fn(async () => {}) }}
      onReautenticar={vi.fn()}
    />,
  );
  await screen.findByRole("button", { name: /Primera noche.*Vestuario/ });

  await act(async () => { window.dispatchEvent(new Event("offline")); });
  await act(async () => { window.dispatchEvent(new Event("online")); });

  expect(await screen.findByRole("alert")).toHaveTextContent(/Tu sesión venció/);
  expect(api.listarContextosJurado).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("button", { name: /Primera noche.*Vestuario/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Volver a consultar" })).not.toBeInTheDocument();
});

test("ante 503 del servidor carga contextos y planilla desde cacheOffline, sin usarlo ante 409", async () => {
  const caches = new Map();
  const cacheOffline = {
    leer: vi.fn(async (clave) => caches.get(JSON.stringify(clave)) ?? null),
    escribir: vi.fn(async (clave, valor) => { caches.set(JSON.stringify(clave), valor); }),
  };
  let estadoServidor = 200;
  const api = crearClienteApi(async (url) => {
    if (estadoServidor >= 500) return Response.json({ error: "error_interno" }, { status: estadoServidor });
    if (url === "/api/jurado/contextos") return Response.json({ items: [contexto] });
    if (url === "/api/jurado/planillas/asignacion-1") return Response.json({ ...planilla, requiereDispositivo: true });
    if (url === "/api/jurado/planillas/asignacion-1/abrir-edicion") return Response.json({ ...planilla, requiereDispositivo: true });
    return Response.json({}, { status: 404 });
  });
  const registros = new Map();
  const guardar = vi.fn(async (clave, actualizar) => {
    const id = JSON.stringify(clave);
    const siguiente = actualizar(registros.get(id));
    registros.set(id, siguiente);
    return siguiente;
  });

  const primera = render(<PanelJurado api={api} juradoId="j-503" guardar={guardar} cacheOffline={cacheOffline} />);
  await abrir();
  await buscarGrupo(/Comparsa · Traje/);
  primera.unmount();

  estadoServidor = 503;
  const segunda = render(<PanelJurado api={api} juradoId="j-503" guardar={guardar} cacheOffline={cacheOffline} />);
  expect(await screen.findByText(/Sin conexión: mostrando tus asignaciones guardadas/)).toBeVisible();
  await abrir();
  expect(await buscarGrupo(/Comparsa · Traje/)).toBeVisible();
  expect(screen.getByText(/Sin conexión: trabajando con la copia guardada en este dispositivo/)).toBeVisible();
  segunda.unmount();
});

test("si otra pestaña ya votó el ítem con otra nota, no confirma ¡Voto registrado! con el valor rechazado", async () => {
  const { montar, registros } = entorno();
  montar();
  await abrir();
  const traje = await buscarGrupo(/Traje/);

  fireEvent.click(botonDeNota(traje, 5));
  const dialogo = await screen.findByRole("dialog", { name: /Confirmar votación/i });

  // Simulamos que otra pestaña persistió primero el puntaje 2 para el ítem "1".
  registros.set(claveLocal, { estado: "borrador", versionId: "version-1", puntajes: { 1: 2 } });

  fireEvent.click(within(dialogo).getByRole("button", { name: "Confirmar voto" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/otra pestaña/i);
  expect(screen.queryByRole("dialog", { name: /¡Voto registrado!/i })).not.toBeInTheDocument();
  expect(within(screen.getByRole("group", { name: /Traje/ })).getByText("Votado")).toBeInTheDocument();
  expect(within(screen.getByRole("group", { name: /Traje/ })).queryByText(/2 puntos|Votado · 2/)).toBeNull();
});

test("sin red carga contextos y planilla desde copia local, pero 409 dispositivo_no_autorizado no usa caché", async () => {
  const caches = new Map();
  const cacheOffline = {
    leer: vi.fn(async (clave) => caches.get(JSON.stringify(clave)) ?? null),
    escribir: vi.fn(async (clave, valor) => { caches.set(JSON.stringify(clave), valor); }),
  };
  let desconectadoJurado = false;
  const api = crearClienteApi(async (url) => {
    if (url.startsWith("/api/jurado") && desconectadoJurado) throw new TypeError("Offline");
    if (url === "/api/jurado/contextos") return Response.json({ items: [contexto] });
    if (url === "/api/jurado/planillas/asignacion-1") {
      return Response.json({ ...planilla, requiereDispositivo: true });
    }
    if (url === "/api/jurado/planillas/asignacion-1/abrir-edicion") {
      return Response.json({ ...planilla, requiereDispositivo: true });
    }
    return Response.json({}, { status: 404 });
  });
  const registros = new Map();
  const guardar = vi.fn(async (clave, actualizar) => {
    const id = JSON.stringify(clave);
    const siguiente = actualizar(registros.get(id));
    registros.set(id, siguiente);
    return siguiente;
  });

  // Primera apertura en línea guarda contextos y planilla en cacheOffline sin contaminar registros de voto.
  const primera = render(<PanelJurado api={api} juradoId="j-off" guardar={guardar} cacheOffline={cacheOffline} />);
  await abrir();
  await buscarGrupo(/Comparsa · Traje/);
  primera.unmount();

  // Segunda apertura con fallo de red sobre /api/jurado/* recupera contextos y planilla desde cacheOffline.
  desconectadoJurado = true;
  const segunda = render(<PanelJurado api={api} juradoId="j-off" guardar={guardar} cacheOffline={cacheOffline} />);
  expect(await screen.findByText(/Sin conexión: mostrando tus asignaciones guardadas/)).toBeVisible();
  await abrir();
  expect(await buscarGrupo(/Comparsa · Traje/)).toBeVisible();
  expect(screen.getByText(/Sin conexión: trabajando con la copia guardada en este dispositivo/)).toBeVisible();
  segunda.unmount();

  // Respuesta autoritativa 409 dispositivo_no_autorizado en abrir-edicion jamás recurre al caché.
  const con409 = crearClienteApi(async (url) => {
    if (url === "/api/jurado/contextos") return Response.json({ items: [contexto] });
    if (url === "/api/jurado/planillas/asignacion-1") return Response.json({ ...planilla, requiereDispositivo: true });
    if (url === "/api/jurado/planillas/asignacion-1/abrir-edicion") {
      return Response.json({ error: "dispositivo_no_autorizado" }, { status: 409 });
    }
    return Response.json({}, { status: 404 });
  });
  render(<PanelJurado api={con409} juradoId="j-off" guardar={guardar} cacheOffline={cacheOffline} />);
  await abrir();
  expect(await screen.findByRole("alert")).toHaveTextContent(/otro dispositivo/);
  expect(screen.queryByRole("group", { name: /Comparsa · Traje/ })).toBeNull();
});

test("muestra contexto Padre › Sub-rubro y bloquea la puntuación cuando la noche está SUSPENDED", async () => {
  const planillaSubrubro = {
    ...planilla,
    filas: [
      {
        id: "f-sub",
        evaluable: true,
        rubro: { id: "r-sub", nombre: "Diseño de Escuadras", padreId: "r-pad", padreNombre: "Escuadras" },
        sujeto: { nombre: "Alfa", comparsa: { nombre: "Alfa" } },
      },
    ],
  };
  const { montar, guardar } = entorno(planillaSubrubro);
  const vista = montar();
  await abrir();
  expect(await buscarGrupo(/Alfa · Escuadras › Diseño de Escuadras/)).toBeVisible();
  vista.unmount();

  const contextoSuspendido = {
    asignacionId: "asignacion-susp",
    noche: { nombre: "Noche suspendida", estado: "SUSPENDED", edicion: { nombre: "Carnaval 2027" } },
    especialidad: { nombre: "Vestuario" },
  };
  const apiSusp = crearClienteApi(async (url) => {
    if (url === "/api/jurado/contextos") return Response.json({ items: [contextoSuspendido] });
    if (url === "/api/jurado/planillas/asignacion-susp") {
      return Response.json({ ...contextoSuspendido, versionId: "v1", recepcionHabilitada: false, filas: [] });
    }
    return Response.json({}, { status: 404 });
  });
  render(<PanelJurado api={apiSusp} juradoId="j-susp" guardar={guardar} />);
  fireEvent.click(await screen.findByRole("button", { name: /Noche suspendida.*Vestuario/ }));
  expect(await screen.findByText(/Jornada suspendida \(no computable\)/)).toBeVisible();
});

test("conserva detalles de sujeto en cacheOffline y tolera copias antiguas sin esos campos", async () => {
  const caches = new Map();
  const cacheOffline = {
    leer: vi.fn(async (clave) => caches.get(JSON.stringify(clave)) ?? null),
    escribir: vi.fn(async (clave, valor) => { caches.set(JSON.stringify(clave), valor); }),
  };
  const planillaConGrupo = {
    ...planilla,
    filas: [{
      id: "f-grupo",
      evaluable: true,
      rubro: { id: "r-grupo", nombre: "Comisión de Frente" },
      sujeto: {
        nombre: "Escuadra Solar",
        comparsa: { nombre: "Comparsa" },
        representacion: "Sol de Mayo",
        integrantes: ["Ana", "Beto"],
      },
    }],
  };
  let desconectado = false;
  const api = crearClienteApi(async (url) => {
    if (desconectado) throw new TypeError("Offline");
    if (url === "/api/jurado/contextos") return Response.json({ items: [contexto] });
    if (url === "/api/jurado/planillas/asignacion-1") return Response.json(planillaConGrupo);
    return Response.json({}, { status: 404 });
  });
  const registros = new Map();
  const guardar = vi.fn(async (clave, actualizar) => {
    const id = JSON.stringify(clave);
    const siguiente = actualizar(registros.get(id));
    registros.set(id, siguiente);
    return siguiente;
  });

  const primera = render(<PanelJurado api={api} juradoId="j-detalles" guardar={guardar} cacheOffline={cacheOffline} />);
  await abrir();
  expect(await screen.findByText("Representa: Sol de Mayo")).toBeVisible();
  expect(screen.getByText("Integrantes: Ana, Beto")).toBeVisible();
  primera.unmount();

  desconectado = true;
  const offline = render(<PanelJurado api={api} juradoId="j-detalles" guardar={guardar} cacheOffline={cacheOffline} />);
  await abrir();
  expect(await screen.findByText("Representa: Sol de Mayo")).toBeVisible();
  expect(screen.getByText("Integrantes: Ana, Beto")).toBeVisible();
  offline.unmount();

  caches.set(JSON.stringify(claveCacheContextos("j-legacy")), { items: [contexto] });
  caches.set(JSON.stringify(claveCachePlanilla("j-legacy", "asignacion-1")), {
    planilla: { ...planilla, filas: [fila("1", "Traje")] },
  });
  const legacy = render(<PanelJurado api={api} juradoId="j-legacy" guardar={guardar} cacheOffline={cacheOffline} />);
  await abrir();
  expect(await buscarGrupo(/Comparsa · Traje/)).toBeVisible();
  legacy.unmount();
});

test("oculta noches pasadas y ya votadas y muestra agradecimiento si no quedan pendientes", async () => {
  const usuario = userEvent.setup();
  const pasada = {
    ...contexto,
    asignacionId: "asignacion-pasada",
    noche: { ...noche, id: "n-pasada", estado: "CLOSED", fecha: "2000-01-01" },
  };
  const api = crearClienteApi(async (url) => {
    if (url === "/api/jurado/contextos") {
      return Response.json({ items: [{ ...contexto, acuse }, pasada] });
    }
    return Response.json({}, { status: 404 });
  });
  render(<PanelJurado api={api} juradoId="j-pasadas" guardar={vi.fn()} />);
  expect(await screen.findByText("¡Gracias por tu participación como jurado!")).toBeVisible();
  expect(screen.queryByRole("button", { name: /Primera noche.*Vestuario/ })).not.toBeInTheDocument();

  await usuario.click(screen.getByRole("button", { name: "Abrir menú de navegación" }));
  const nav = screen.getByRole("navigation", { name: "Secciones del jurado" });
  expect(within(nav).queryByRole("button", { name: "Progreso de votación" })).not.toBeInTheDocument();
  expect(within(nav).queryByRole("button", { name: "Orden de pasada" })).not.toBeInTheDocument();
  expect(within(nav).queryByRole("button", { name: "Reglamento" })).not.toBeInTheDocument();
  expect(within(nav).getByRole("button", { name: "Reportar un problema" })).toBeVisible();
  expect(within(nav).getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
});

test("mantiene visibles noches OPEN pasadas y planillas locales pendientes, sin mostrar cierres ya recibidos", async () => {
  const contexts = [
    {
      ...contexto,
      asignacionId: "open-pasada",
      noche: { ...noche, id: "n-open", nombre: "Noche abierta", fecha: "2000-01-01" },
    },
    {
      ...contexto,
      asignacionId: "closed-pendiente",
      noche: { ...noche, id: "n-pendiente", nombre: "Noche pendiente", estado: "CLOSED", fecha: "2000-01-01" },
    },
    {
      ...contexto,
      asignacionId: "closed-recibida",
      noche: { ...noche, id: "n-recibida", nombre: "Noche recibida", estado: "CLOSED", fecha: "2000-01-01" },
    },
    {
      ...contexto,
      asignacionId: "suspended",
      noche: { ...noche, id: "n-suspendida", nombre: "Noche suspendida", estado: "SUSPENDED", fecha: "2000-01-01" },
    },
    {
      ...contexto,
      asignacionId: "draft",
      noche: { ...noche, id: "n-borrador", nombre: "Noche en preparación", estado: "DRAFT", fecha: "2000-01-01" },
    },
  ];
  const api = crearClienteApi(async (url) => (
    url === "/api/jurado/contextos"
      ? Response.json({ items: contexts })
      : Response.json({}, { status: 404 })
  ));
  const registros = new Map([[
    JSON.stringify(["j-fechas", "closed-pendiente"]),
    { estado: "pendiente", operationId: "op-pendiente" },
  ]]);
  const guardar = vi.fn(async (clave, actualizar) => actualizar(registros.get(JSON.stringify(clave))));

  render(<PanelJurado api={api} juradoId="j-fechas" guardar={guardar} />);

  expect(await screen.findByRole("button", { name: /Noche abierta.*Vestuario/ })).toBeVisible();
  expect(await screen.findByRole("button", { name: /Noche pendiente.*Vestuario/ })).toBeVisible();
  expect(await screen.findByText("Confirmación local pendiente")).toBeVisible();
  expect(screen.queryByRole("button", { name: /Noche recibida.*Vestuario/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Noche suspendida.*Vestuario/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Noche en preparación.*Vestuario/ })).not.toBeInTheDocument();
});

test("el menú del jurado ofrece las secciones en orden, resalta la activa y permite orden, reglamento y reporte", async () => {
  const usuario = userEvent.setup();
  const contextoSemana = { ...contexto, noche: { ...noche, id: "n-orden", edicion: { id: "e-1", nombre: "Carnaval 2027" } } };
  const api = crearClienteApi(async (url, opciones) => {
    if (url === "/api/jurado/contextos") return Response.json({ items: [contextoSemana] });
    if (url === "/api/jurado/orden-pasada/n-orden") {
      return Response.json({
        nocheId: "n-orden",
        nocheNombre: "Primera noche",
        items: [
          { comparsaId: "c-1", nombre: "Aramí", categoria: "PRIMERA", orden: 1, ordenPorDefecto: true },
          { comparsaId: "c-2", nombre: "Aymará", categoria: "AGRUPACION", orden: 2, ordenPorDefecto: true },
        ],
      });
    }
    if (url === "/api/jurado/reglamento/e-1") {
      return Response.json({
        version: { id: "v1", numero: 1, estado: "PUBLICADA" },
        edicion: { id: "e-1", nombre: "Carnaval 2027", anio: 2027 },
        escala: { minimo: 1, maximo: 5 },
        rubros: [{ id: "r1", nombre: "Traje", evaluable: true }],
        requisitos: [],
        premios: [],
      });
    }
    if (url === "/api/jurado/reportes-problema" && opciones.method === "POST") {
      return Response.json({ id: "rep-1", recibidoEn: "2026-12-16T12:00:00.000Z" }, { status: 201 });
    }
    return Response.json({}, { status: 404 });
  });
  render(<PanelJurado api={api} juradoId="j-menu" guardar={vi.fn()} onCerrarSesion={vi.fn()} />);
  expect(await screen.findByRole("button", { name: /Primera noche.*Vestuario/ })).toBeVisible();

  await usuario.click(screen.getByRole("button", { name: "Abrir menú de navegación" }));
  const nav = screen.getByRole("navigation", { name: "Secciones del jurado" });
  const etiquetas = within(nav).getAllByRole("button").map((b) => b.textContent.trim());
  expect(etiquetas).toEqual([
    "Progreso de votación",
    "Orden de pasada",
    "Reglamento",
    "Reportar un problema",
    "Cerrar sesión",
  ]);

  await usuario.click(within(nav).getByRole("button", { name: "Orden de pasada" }));
  expect(await screen.findByText(/Aramí/)).toBeVisible();
  expect(screen.getByText(/Aymará/)).toBeVisible();

  await usuario.click(screen.getByRole("button", { name: "Abrir menú de navegación" }));
  const navOrden = screen.getByRole("navigation", { name: "Secciones del jurado" });
  await usuario.click(within(navOrden).getByRole("button", { name: "Reglamento" }));
  expect(await screen.findByText(/Escala de puntaje: 1 a 5/)).toBeVisible();
  expect(screen.getByText("Traje")).toBeVisible();

  await usuario.click(screen.getByRole("button", { name: "Abrir menú de navegación" }));
  const navReglamento = screen.getByRole("navigation", { name: "Secciones del jurado" });
  expect(within(navReglamento).getByRole("button", { name: "Reglamento" })).toHaveAttribute("aria-current", "page");
  await usuario.click(within(navReglamento).getByRole("button", { name: "Reportar un problema" }));
  await usuario.type(await screen.findByLabelText("Descripción del problema"), "No carga la planilla");
  await usuario.click(screen.getByRole("button", { name: "Enviar reporte" }));
  expect(await screen.findByText("Tu reporte fue enviado. Gracias por avisar.")).toBeVisible();
});

test("el modal de voto registrado no muestra el puntaje en el DOM", async () => {
  const { montar } = entorno();
  montar();
  await abrir();
  const traje = await buscarGrupo(/Traje/);
  fireEvent.click(botonDeNota(traje, 4));
  const confirmar = await screen.findByRole("dialog", { name: /Confirmar votación/i });
  fireEvent.click(within(confirmar).getByRole("button", { name: "Confirmar voto" }));
  const modal = await screen.findByRole("dialog", { name: /¡Voto registrado!/i });
  expect(within(modal).getByText(/Comparsa · Traje/)).toBeVisible();
  expect(modal.textContent).not.toMatch(/4 puntos|4 pts|nota/i);
  fireEvent.click(within(modal).getByRole("button", { name: "Aceptar" }));
});

test("normaliza prefijos redundantes de representación y muestra siempre Representa: ...", async () => {
  const conPrefijos = {
    ...planilla,
    filas: [
      {
        ...fila("1", "Anunciador/a de Comparsa"),
        sujeto: {
          nombre: "Macarena Perrotta",
          comparsa: { nombre: "Ita Vera" },
          representacion: "Anunciadora de Comparsa - Representa: La reina del Nilo.",
          integrantes: [],
        },
      },
      {
        ...fila("2", "Comisión de Frente"),
        sujeto: {
          nombre: "Comisión de Frente",
          comparsa: { nombre: "Ita Vera" },
          representacion: "Representan: Los gladiadores\nen el Imperio Romano.",
          integrantes: [],
        },
      },
    ],
  };
  entorno(conPrefijos).montar();
  await abrir();

  expect(await screen.findByText("Representa: La reina del Nilo.")).toBeVisible();
  expect(screen.queryByText(/Anunciadora de Comparsa - Representa/i)).toBeNull();
  expect(screen.queryByRole("button", { name: "Revisar planilla" })).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: /Siguiente/ }));
  expect(screen.getByText((_, node) => node?.tagName === "P" && node.textContent === "Representa: Los gladiadores\nen el Imperio Romano.")).toBeVisible();
});

test("con ordenDesfilePersonalizado agrupa rubros de la misma PERSONA y respeta el orden separado de otros sujetos", async () => {
  const conOrdenPersonalizado = {
    ...planilla,
    comparsas: [{ id: "c-ita", nombre: "Itá Verá", ordenDesfilePersonalizado: true }],
    filas: [
      {
        id: "f-t1",
        evaluable: true,
        rubro: { id: "r-t1", nombre: "Reina 1er Traje" },
        sujeto: { id: "s-reina", tipo: "PERSONA", nombre: "Aldana Centurión", comparsa: { id: "c-ita", nombre: "Itá Verá" } },
      },
      {
        id: "f-diseno",
        evaluable: true,
        rubro: { id: "r-dis", nombre: "Diseño e Interpretación" },
        sujeto: { id: "s-comp", tipo: "COMPARSA", nombre: "Itá Verá", comparsa: { id: "c-ita", nombre: "Itá Verá" } },
      },
      {
        id: "f-carro",
        evaluable: true,
        rubro: { id: "r-car", nombre: "Carro Alegórico" },
        sujeto: { id: "s-car", tipo: "CARRO", nombre: "Carro 1", comparsa: { id: "c-ita", nombre: "Itá Verá" } },
      },
      {
        id: "f-t2",
        evaluable: true,
        rubro: { id: "r-t2", nombre: "Reina 2do Traje" },
        sujeto: { id: "s-reina", tipo: "PERSONA", nombre: "Aldana Centurión", comparsa: { id: "c-ita", nombre: "Itá Verá" } },
      },
      {
        id: "f-coreo",
        evaluable: true,
        rubro: { id: "r-cor", nombre: "Coreografía" },
        sujeto: { id: "s-comp", tipo: "COMPARSA", nombre: "Itá Verá", comparsa: { id: "c-ita", nombre: "Itá Verá" } },
      },
    ],
  };
  entorno(conOrdenPersonalizado).montar();
  await abrir();

  expect(await screen.findByText("Reina 1er Traje")).toBeVisible();
  const botonesResumen = screen.getAllByRole("button", { name: /Reina|Diseño|Carro|Coreografía/ });
  const etiquetas = botonesResumen
    .map((b) => b.textContent)
    .filter((t) => /Reina 1er Traje|Reina 2do Traje|Diseño e Interpretación|Carro Alegórico|Coreografía/.test(t));
  const idx = (texto) => etiquetas.findIndex((t) => t.includes(texto));
  // PERSONA (Aldana) queda junta aunque haya venido separada en la planilla
  expect(idx("Reina 1er Traje")).toBeLessThan(idx("Reina 2do Traje"));
  expect(idx("Reina 2do Traje")).toBeLessThan(idx("Diseño e Interpretación"));
  // Sujetos no PERSONA (COMPARSA/CARRO) conservan su orden separado personalizado
  expect(idx("Diseño e Interpretación")).toBeLessThan(idx("Carro Alegórico"));
  expect(idx("Carro Alegórico")).toBeLessThan(idx("Coreografía"));
});

test("ensayo resumen del jurado: Reina primero con Puesta en escena, Animación, Letra y Vestuario de Batería intercalados", async () => {
  const conIntercalados = {
    ...planilla,
    comparsas: [{ id: "c-ita", nombre: "Itá Verá", ordenDesfilePersonalizado: true }],
    filas: [
      {
        id: "f-reina-1",
        evaluable: true,
        rubro: { id: "r-t1", nombre: "Reina 1er Traje" },
        sujeto: { id: "s-reina", tipo: "PERSONA", nombre: "Aldana Centurión", comparsa: { id: "c-ita", nombre: "Itá Verá" } },
      },
      {
        id: "f-reina-2",
        evaluable: true,
        rubro: { id: "r-t2", nombre: "Reina 2do Traje" },
        sujeto: { id: "s-reina", tipo: "PERSONA", nombre: "Aldana Centurión", comparsa: { id: "c-ita", nombre: "Itá Verá" } },
      },
      {
        id: "f-puesta",
        evaluable: true,
        rubro: { id: "r-puesta", nombre: "Puesta en escena" },
        sujeto: { id: "s-comp", tipo: "COMPARSA", nombre: "Itá Verá", comparsa: { id: "c-ita", nombre: "Itá Verá" } },
      },
      {
        id: "f-bast",
        evaluable: true,
        rubro: { id: "r-bast", nombre: "Bastonera" },
        sujeto: { id: "s-bast", tipo: "PERSONA", nombre: "Camila Ruiz", comparsa: { id: "c-ita", nombre: "Itá Verá" } },
      },
      {
        id: "f-anim",
        evaluable: true,
        rubro: { id: "r-anim", nombre: "Animación" },
        sujeto: { id: "s-comp", tipo: "COMPARSA", nombre: "Itá Verá", comparsa: { id: "c-ita", nombre: "Itá Verá" } },
      },
      {
        id: "f-letra",
        evaluable: true,
        rubro: { id: "r-letra", nombre: "Letra" },
        sujeto: { id: "s-tema", tipo: "TEMA_INEDITO", nombre: "Itá Verá", comparsa: { id: "c-ita", nombre: "Itá Verá" } },
      },
      {
        id: "f-vbat",
        evaluable: true,
        rubro: { id: "r-vbat", nombre: "Vestuario de Batería" },
        sujeto: { id: "s-bat", tipo: "BATERIA", nombre: "Itá Verá", comparsa: { id: "c-ita", nombre: "Itá Verá" } },
      },
    ],
  };
  entorno(conIntercalados).montar();
  await abrir();

  const ordenEsperado = [
    "Reina 1er Traje",
    "Reina 2do Traje",
    "Puesta en escena",
    "Bastonera",
    "Animación",
    "Letra",
    "Vestuario de Batería",
  ];
  const barraResumen = await screen.findByRole("complementary", { name: "Navegación de comparsas" });
  const botonesLateral = within(barraResumen).getAllByRole("button");
  const etiquetasLateral = ordenEsperado.map((nombre) =>
    botonesLateral.findIndex((b) => b.textContent.includes(nombre)));
  expect(etiquetasLateral.every((i) => i >= 0)).toBe(true);
  expect(etiquetasLateral).toEqual([...etiquetasLateral].sort((a, b) => a - b));
  expect(screen.queryByRole("button", { name: "Revisar planilla" })).toBeNull();
});

test("oculta «No se presentó» cuando permiteNoPresentado es false y lo permite cuando es true", async () => {
  const conPermisoAusencia = {
    ...planilla,
    filas: [
      {
        ...fila("f-sin-ausencia", "Puesta en escena"),
        rubro: { id: "r-pue", nombre: "Puesta en escena", permiteNoPresentado: false },
      },
      {
        ...fila("f-con-ausencia", "Reina 1er Traje"),
        rubro: { id: "r-reina", nombre: "Reina 1er Traje", permiteNoPresentado: true },
      },
    ],
  };
  entorno(conPermisoAusencia).montar();
  await abrir();

  const primera = await buscarGrupo(/Puesta en escena/);
  expect(within(primera).queryByRole("button", { name: /No se presentó/ })).not.toBeInTheDocument();
  await puntuarEnGrupo(primera, 4);
  await vi.waitFor(() => expect(within(primera).getByText("Votado")).toBeInTheDocument());
  expect(within(primera).queryByText(/4 puntos|Votado · 4/)).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: /Siguiente/ }));
  const segunda = await buscarGrupo(/Reina 1er Traje/);
  expect(within(segunda).getByRole("button", { name: /No se presentó/ })).toBeVisible();
  await puntuarEnGrupo(segunda, 0);
  await vi.waitFor(() => expect(within(segunda).getByText("Votado")).toBeInTheDocument());
  expect(within(segunda).queryByText(/No se presentó|Votado ·/)).toBeNull();
});

test("usa singular «Falta 1 puntuación» cuando resta un solo ítem y plural con dos o más", async () => {
  const conDos = {
    ...planilla,
    filas: [fila("f1", "Traje"), fila("f2", "Coreografía")],
  };
  entorno(conDos).montar();
  await abrir();

  expect(await screen.findByText("Faltan 2 puntuaciones")).toBeVisible();
  await puntuarEnGrupo(await buscarGrupo(/Traje/), 4);
  expect(await screen.findByText("Falta 1 puntuación")).toBeVisible();
});

test("el indicador de conexión del encabezado refleja iniciarSinConexion y respaldo de caché offline", async () => {
  const caches = new Map();
  const cacheOffline = {
    leer: vi.fn(async (clave) => caches.get(JSON.stringify(clave)) ?? null),
    escribir: vi.fn(async (clave, valor) => { caches.set(JSON.stringify(clave), valor); }),
  };

  let resolverContextos;
  const apiPendiente = {
    listarContextosJurado: () => new Promise((resolve) => { resolverContextos = resolve; }),
  };
  const vista = render(
    <PanelJurado api={apiPendiente} juradoId="j-ind" guardar={vi.fn()} cacheOffline={cacheOffline} iniciarSinConexion />,
  );
  expect(screen.getByText("Sin conexión")).toBeVisible();
  resolverContextos({ ok: true, cuerpo: { items: [contexto] } });
  expect(await screen.findByText("Con conexión")).toBeVisible();
  vista.unmount();

  await cacheOffline.escribir(["jurado-cache", "j-ind", "contextos"], { items: [contexto] });
  const apiOffline = {
    listarContextosJurado: async () => { throw new TypeError("Offline"); },
  };
  render(<PanelJurado api={apiOffline} juradoId="j-ind" guardar={vi.fn()} cacheOffline={cacheOffline} />);
  expect(await screen.findByText(/Sin conexión: mostrando tus asignaciones guardadas/)).toBeVisible();
  expect(screen.getByText("Sin conexión")).toBeVisible();
});

test("A01: al reconectar no envía POST ni PUT /avance mientras obtenerSesion está pendiente; autoriza A y bloquea B", async () => {
  const eventos = [];
  let resolverSesion;
  let postCount = 0;
  let avanceCount = 0;
  let faseOnline = true;
  const api = crearClienteApi(async (url, opciones) => {
    if (url === "/api/auth/get-session") {
      eventos.push("sesion");
      return new Promise((resolve) => { resolverSesion = resolve; });
    }
    if (url === "/api/jurado/contextos") return Response.json({ items: [contexto] });
    if (url === "/api/jurado/planillas/asignacion-1") return Response.json(planilla);
    if (url === "/api/jurado/planillas" && opciones.method === "POST") {
      postCount += 1;
      eventos.push("post");
      if (!faseOnline) throw new TypeError("Offline");
      return Response.json({ ...acuse, operationId: JSON.parse(opciones.body).operationId });
    }
    if (url.endsWith("/avance") && opciones.method === "PUT") {
      avanceCount += 1;
      eventos.push("avance");
      return Response.json({ estado: "EN_CARGA", asignacionId: "asignacion-1", resueltas: 1, totalRequeridas: 2 });
    }
    return Response.json({}, { status: 404 });
  });
  const registros = new Map([[claveLocal, confirmada]]);
  const guardar = vi.fn(async (clave, actualizar) => {
    const id = JSON.stringify(clave);
    const actual = registros.get(id);
    const siguiente = actualizar(actual);
    if (siguiente !== actual) registros.set(id, siguiente);
    return siguiente;
  });

  faseOnline = false;
  const vista = render(<PanelJurado api={api} juradoId="jurado-1" guardar={guardar} />);
  await abrir();
  await vi.waitFor(() => expect(postCount).toBe(1));

  // Desconectar y reconectar con consulta de sesión demorada.
  faseOnline = true;
  await act(async () => { window.dispatchEvent(new Event("offline")); });
  await act(async () => { window.dispatchEvent(new Event("online")); });

  // Mientras obtenerSesion está pendiente, no debe haber nuevo POST aunque se pulse reintentar.
  expect(postCount).toBe(1);
  expect(eventos.at(-1)).toBe("sesion");
  const botonReintentar = screen.queryByRole("button", { name: /Reintentar ahora/ });
  if (botonReintentar && !botonReintentar.disabled) {
    fireEvent.click(botonReintentar);
  }
  expect(postCount).toBe(1);

  // Resolver con la misma cuenta A -> habilita un único POST con el mismo operationId.
  await act(async () => {
    resolverSesion(Response.json({ user: { id: "jurado-1", name: "Jurado A" } }));
  });
  expect(await screen.findByRole("heading", { name: "Planilla recibida" })).toBeVisible();
  expect(postCount).toBe(2);
  expect(avanceCount).toBe(0);
  expect(eventos.slice(-2)).toEqual(["sesion", "post"]);
  vista.unmount();

  // Escenario B: otra cuenta al reconectar -> cero POST adicionales y oculta planilla/cabecera.
  postCount = 0;
  registros.set(claveLocal, confirmada);
  window.localStorage.setItem("jurado:activa:v1", JSON.stringify({ usuarioId: "jurado-1", nombre: "Jurado A" }));
  faseOnline = false;
  const onReautenticar = vi.fn();
  render(<PanelJurado api={api} juradoId="jurado-1" nombre="Jurado A" guardar={guardar} onReautenticar={onReautenticar} />);
  await abrir();
  await vi.waitFor(() => expect(postCount).toBe(1));
  faseOnline = true;
  await act(async () => { window.dispatchEvent(new Event("offline")); });
  await act(async () => { window.dispatchEvent(new Event("online")); });
  await act(async () => {
    resolverSesion(Response.json({ user: { id: "jurado-2", name: "Jurado B" } }));
  });

  expect(await screen.findByRole("alert")).toHaveTextContent(/Tu sesión venció/);
  expect(postCount).toBe(1);
  expect(screen.queryByText(/Jurado A/)).not.toBeInTheDocument();
  expect(screen.queryByText(/Planilla pendiente de envío/i)).not.toBeInTheDocument();
  expect(window.localStorage.getItem("jurado:activa:v1")).toBeNull();
  expect(registros.get(claveLocal)).toEqual(confirmada);
});

test("A01: error de red o 503 en obtenerSesion no marca sesión vencida ni borra la planilla", async () => {
  let modoSesion = "503";
  let postCount = 0;
  const api = crearClienteApi(async (url, opciones) => {
    if (url === "/api/auth/get-session") {
      if (modoSesion === "503") return Response.json({}, { status: 503 });
      if (modoSesion === "red") throw new TypeError("Offline");
      return Response.json({ user: { id: "jurado-1", name: "Jurado A" } });
    }
    if (url === "/api/jurado/contextos") return Response.json({ items: [contexto] });
    if (url === "/api/jurado/planillas/asignacion-1") return Response.json(planilla);
    if (url === "/api/jurado/planillas" && opciones.method === "POST") {
      postCount += 1;
      if (modoSesion !== "ok") throw new TypeError("Offline");
      return Response.json({ ...acuse, operationId: JSON.parse(opciones.body).operationId });
    }
    return Response.json({}, { status: 404 });
  });
  const registros = new Map([[claveLocal, confirmada]]);
  const guardar = vi.fn(async (clave, actualizar) => {
    const id = JSON.stringify(clave);
    const actual = registros.get(id);
    const siguiente = actualizar(actual);
    if (siguiente !== actual) registros.set(id, siguiente);
    return siguiente;
  });
  window.localStorage.setItem("jurado:activa:v1", JSON.stringify({ usuarioId: "jurado-1", nombre: "Jurado A" }));

  render(<PanelJurado api={api} juradoId="jurado-1" guardar={guardar} />);
  await abrir();
  await vi.waitFor(() => expect(postCount).toBe(1));

  await act(async () => { window.dispatchEvent(new Event("offline")); });
  await act(async () => { window.dispatchEvent(new Event("online")); });
  expect(await screen.findByText(/No se pudo verificar la sesión/i)).toBeVisible();
  expect(screen.queryByText(/Tu sesión venció/i)).not.toBeInTheDocument();
  expect(postCount).toBe(1);
  expect(window.localStorage.getItem("jurado:activa:v1")).not.toBeNull();

  modoSesion = "red";
  await act(async () => { window.dispatchEvent(new Event("online")); });
  expect(await screen.findByText(/No se pudo verificar la sesión/i)).toBeVisible();
  expect(screen.queryByText(/Tu sesión venció/i)).not.toBeInTheDocument();
  expect(postCount).toBe(1);

  modoSesion = "ok";
  fireEvent.click(screen.getByRole("button", { name: "Reintentar ahora" }));
  expect(await screen.findByRole("heading", { name: "Planilla recibida" })).toBeVisible();
  expect(postCount).toBe(2);
});

test("A01: dos reconexiones seguidas ignoran la respuesta obsoleta de A cuando ya ganó B", async () => {
  const resolvers = [];
  let postCount = 0;
  let conectado = false;
  const api = crearClienteApi(async (url, opciones) => {
    if (url === "/api/auth/get-session") {
      return new Promise((resolve) => { resolvers.push(resolve); });
    }
    if (url === "/api/jurado/contextos") return Response.json({ items: [contexto] });
    if (url === "/api/jurado/planillas/asignacion-1") return Response.json(planilla);
    if (url === "/api/jurado/planillas" && opciones.method === "POST") {
      postCount += 1;
      if (!conectado) throw new TypeError("Offline");
      return Response.json(acuse);
    }
    return Response.json({}, { status: 404 });
  });
  const registros = new Map([[claveLocal, confirmada]]);
  const guardar = vi.fn(async (clave, actualizar) => actualizar(registros.get(JSON.stringify(clave))));

  render(<PanelJurado api={api} juradoId="jurado-1" guardar={guardar} />);
  await abrir();
  await vi.waitFor(() => expect(postCount).toBe(1));

  conectado = true;
  await act(async () => { window.dispatchEvent(new Event("offline")); });
  await act(async () => { window.dispatchEvent(new Event("online")); });
  await act(async () => { window.dispatchEvent(new Event("offline")); });
  await act(async () => { window.dispatchEvent(new Event("online")); });
  expect(resolvers).toHaveLength(2);

  // Gana la consulta #2 con otra cuenta B.
  await act(async () => {
    resolvers[1](Response.json({ user: { id: "jurado-2" } }));
  });
  expect(await screen.findByRole("alert")).toHaveTextContent(/Tu sesión venció/);

  // Luego llega tarde la consulta #1 con A: no debe reactivar nada ni enviar POST.
  await act(async () => {
    resolvers[0](Response.json({ user: { id: "jurado-1" } }));
  });
  expect(screen.getByRole("alert")).toHaveTextContent(/Tu sesión venció/);
  expect(postCount).toBe(1);
});

test("A01: conflicto previo 409 no se reactiva al reconectar con sesión válida de A", async () => {
  let postCount = 0;
  const api = crearClienteApi(async (url, opciones) => {
    if (url === "/api/auth/get-session") return Response.json({ user: { id: "jurado-1" } });
    if (url === "/api/jurado/contextos") return Response.json({ items: [contexto] });
    if (url === "/api/jurado/planillas/asignacion-1") return Response.json(planilla);
    if (url === "/api/jurado/planillas" && opciones.method === "POST") {
      postCount += 1;
      return Response.json({ error: "operacion_conflictiva" }, { status: 409 });
    }
    return Response.json({}, { status: 404 });
  });
  const registros = new Map([[claveLocal, confirmada]]);
  const guardar = vi.fn(async (clave, actualizar) => {
    const id = JSON.stringify(clave);
    const actual = registros.get(id);
    const siguiente = actualizar(actual);
    if (siguiente !== actual) registros.set(id, siguiente);
    return siguiente;
  });

  render(<PanelJurado api={api} juradoId="jurado-1" guardar={guardar} />);
  await abrir();
  expect(await screen.findByText(/rechazó el envío/)).toBeVisible();
  expect(postCount).toBe(1);

  await act(async () => { window.dispatchEvent(new Event("offline")); });
  await act(async () => { window.dispatchEvent(new Event("online")); });
  await vi.waitFor(() => expect(screen.getByText(/rechazó el envío/)).toBeVisible());
  expect(postCount).toBe(1);
});

test("A01: borrador en edición no envía PUT /avance mientras obtenerSesion está pendiente al reconectar", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    let resolverSesion;
    let avanceCount = 0;
    const api = crearClienteApi(async (url, opciones) => {
      if (url === "/api/auth/get-session") {
        return new Promise((resolve) => { resolverSesion = resolve; });
      }
      if (url === "/api/jurado/contextos") return Response.json({ items: [contexto] });
      if (url === "/api/jurado/planillas/asignacion-1") return Response.json(planilla);
      if (url.endsWith("/avance") && opciones.method === "PUT") {
        avanceCount += 1;
        return Response.json({ estado: "EN_CARGA", asignacionId: "asignacion-1", resueltas: 1, totalRequeridas: 2 });
      }
      return Response.json({}, { status: 404 });
    });
    const registros = new Map([[claveLocal, { estado: "borrador", versionId: "version-1", puntajes: { 1: 4 } }]]);
    const guardar = vi.fn(async (clave, actualizar) => {
      const id = JSON.stringify(clave);
      const actual = registros.get(id);
      const siguiente = actualizar(actual);
      if (siguiente !== actual) registros.set(id, siguiente);
      return siguiente;
    });

    render(<PanelJurado api={api} juradoId="jurado-1" guardar={guardar} />);
    await abrir();
    await buscarGrupo(/Traje/);

    await act(async () => { window.dispatchEvent(new Event("offline")); });
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    expect(avanceCount).toBe(0);

    await act(async () => { resolverSesion(Response.json({ user: { id: "jurado-1" } })); });
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    expect(avanceCount).toBe(1);
  } finally {
    vi.useRealTimers();
  }
});

test("A03: traspaso pendiente sin conexión muestra aviso específico, no promete envío automático y reintenta manualmente con el mismo operationId", async () => {
  let congelarCount = 0;
  let confirmarCount = 0;
  const opIds = [];
  let offline = true;
  const api = crearClienteApi(async (url, opciones) => {
    if (url === "/api/auth/get-session") {
      if (offline) throw new TypeError("Offline");
      return Response.json({ user: { id: "jurado-1" } });
    }
    if (url === "/api/jurado/contextos") return Response.json({ items: [contexto] });
    if (url === "/api/jurado/planillas/asignacion-1") return Response.json({ ...planilla, requiereDispositivo: true });
    if (url.endsWith("/borrador-traspaso")) {
      congelarCount += 1;
      const body = JSON.parse(opciones.body);
      opIds.push(body.operationId);
      return Response.json({
        estado: "BORRADOR_CONGELADO",
        asignacionId: "asignacion-1",
        operationId: body.operationId,
        confirmacionId: "11111111-1111-1111-1111-111111111111",
      }, { status: 201 });
    }
    if (url.endsWith("/confirmar-traspaso")) {
      confirmarCount += 1;
      const body = JSON.parse(opciones.body);
      return Response.json({
        estado: "TRASPASO_CONFIRMADO",
        asignacionId: "asignacion-1",
        operationId: body.operationId,
      });
    }
    return Response.json({}, { status: 404 });
  });
  const registros = new Map([
    [claveLocal, { estado: "traspaso_pendiente", versionId: "version-1", operationId: "op-traspaso-1", puntajes: { 1: 4 } }],
    [JSON.stringify(["jurado-1", "asignacion-1", "dispositivo"]), "disp-1"],
  ]);
  const guardar = vi.fn(async (clave, actualizar) => {
    const id = JSON.stringify(clave);
    const actual = registros.get(id);
    const siguiente = actualizar(actual);
    if (siguiente !== actual) registros.set(id, siguiente);
    return siguiente;
  });

  render(<PanelJurado api={api} juradoId="jurado-1" guardar={guardar} />);
  await abrir();

  expect(await screen.findByText("Borrador pendiente de guardar para el traspaso.")).toBeVisible();
  await act(async () => { window.dispatchEvent(new Event("offline")); });
  expect(await screen.findByText(
    "El borrador está bloqueado para el traspaso. Cuando recuperes la conexión, selecciona “Reintentar guardar borrador”.",
  )).toBeVisible();
  expect(screen.queryByText(/Podés puntuar y confirmar localmente/i)).not.toBeInTheDocument();
  expect(screen.queryByRole("group", { name: /Traje/ })).not.toBeInTheDocument();

  // Recuperar red no envía automáticamente el borrador.
  offline = false;
  await act(async () => { window.dispatchEvent(new Event("online")); });
  await vi.waitFor(() => expect(congelarCount).toBe(0));
  expect(confirmarCount).toBe(0);

  fireEvent.click(screen.getByRole("button", { name: "Reintentar guardar borrador" }));
  expect(await screen.findByText("Borrador guardado en el servidor. La planilla quedó bloqueada.")).toBeVisible();
  expect(congelarCount).toBe(1);
  expect(confirmarCount).toBe(1);
  expect(opIds).toEqual(["op-traspaso-1"]);
  expect(screen.queryByRole("button", { name: "Reintentar guardar borrador" })).not.toBeInTheDocument();
});

test("A03: traspaso guardado sin conexión no muestra banner editable ni botón de reintento", async () => {
  const caches = new Map([[JSON.stringify(claveCachePlanilla("jurado-1", "asignacion-1")), { planilla, dispositivoId: "disp-1" }]]);
  const cacheOffline = {
    leer: vi.fn(async (clave) => caches.get(JSON.stringify(clave)) ?? null),
    escribir: vi.fn(async () => {}),
  };
  const api = crearClienteApi(async (url) => {
    if (url === "/api/jurado/contextos") return Response.json({ items: [contexto] });
    if (url === "/api/jurado/planillas/asignacion-1") throw new TypeError("Offline");
    return Response.json({}, { status: 404 });
  });
  const registros = new Map([
    [claveLocal, { estado: "traspaso_guardado", versionId: "version-1", operationId: "op-traspaso-1" }],
    [JSON.stringify(["jurado-1", "asignacion-1", "dispositivo"]), "disp-1"],
  ]);
  const guardar = vi.fn(async (clave, actualizar) => actualizar(registros.get(JSON.stringify(clave))));

  render(<PanelJurado api={api} juradoId="jurado-1" guardar={guardar} cacheOffline={cacheOffline} />);
  await abrir();

  expect(await screen.findByText("Borrador guardado en el servidor. La planilla quedó bloqueada.")).toBeVisible();
  expect(screen.queryByText(/Podés puntuar y confirmar localmente/i)).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Reintentar guardar borrador" })).not.toBeInTheDocument();
  expect(screen.queryByRole("group", { name: /Traje/ })).not.toBeInTheDocument();
});

test("A03: 401 al reintentar guardar traspaso conserva traspaso_pendiente, limpia acceso y ofrece reautenticación", async () => {
  const onReautenticar = vi.fn();
  const traspasoLocal = { estado: "traspaso_pendiente", versionId: "version-1", operationId: "op-traspaso-401", puntajes: { 1: 4 } };
  const api = crearClienteApi(async (url) => {
    if (url === "/api/jurado/contextos") return Response.json({ items: [contexto] });
    if (url === "/api/jurado/planillas/asignacion-1") return Response.json({ ...planilla, requiereDispositivo: true });
    if (url.endsWith("/borrador-traspaso")) return Response.json({ error: "no_autenticado" }, { status: 401 });
    return Response.json({}, { status: 404 });
  });
  const registros = new Map([
    [claveLocal, traspasoLocal],
    [JSON.stringify(["jurado-1", "asignacion-1", "dispositivo"]), "disp-1"],
  ]);
  const guardar = vi.fn(async (clave, actualizar) => actualizar(registros.get(JSON.stringify(clave))));
  window.localStorage.setItem("jurado:activa:v1", JSON.stringify({ usuarioId: "jurado-1", nombre: "Jurado A" }));

  render(<PanelJurado api={api} juradoId="jurado-1" guardar={guardar} onReautenticar={onReautenticar} />);
  await abrir();

  fireEvent.click(await screen.findByRole("button", { name: "Reintentar guardar borrador" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/Tu sesión venció/);
  expect(window.localStorage.getItem("jurado:activa:v1")).toBeNull();
  expect(registros.get(claveLocal)).toEqual(traspasoLocal);
  fireEvent.click(screen.getByRole("button", { name: "Volver a iniciar sesión" }));
  expect(onReautenticar).toHaveBeenCalledTimes(1);
});

test("A04: arranque con navigator.onLine=true y 503 con caché ofrece Reintentar conexión y recupera Con conexión", async () => {
  let servidorOk = false;
  const caches = new Map([[JSON.stringify(claveCacheContextos("j-503-retry")), { items: [contexto] }]]);
  const cacheOffline = {
    leer: vi.fn(async (clave) => caches.get(JSON.stringify(clave)) ?? null),
    escribir: vi.fn(async (clave, valor) => { caches.set(JSON.stringify(clave), valor); }),
  };
  const api = crearClienteApi(async (url) => {
    if (!servidorOk) return Response.json({ error: "error_interno" }, { status: 503 });
    if (url === "/api/auth/get-session") return Response.json({ user: { id: "j-503-retry" } });
    if (url === "/api/jurado/contextos") return Response.json({ items: [contexto] });
    return Response.json({}, { status: 404 });
  });

  render(<PanelJurado api={api} juradoId="j-503-retry" guardar={vi.fn(async () => undefined)} cacheOffline={cacheOffline} />);
  expect(await screen.findByText(/Sin conexión: mostrando tus asignaciones guardadas/)).toBeVisible();
  expect(screen.getByText("Sin conexión")).toBeVisible();

  servidorOk = true;
  fireEvent.click(screen.getByRole("button", { name: "Reintentar conexión" }));
  expect(await screen.findByText("Con conexión")).toBeVisible();
  expect(screen.queryByText(/Sin conexión: mostrando tus asignaciones guardadas/)).not.toBeInTheDocument();
});

test("A04: planilla abierta desde caché sale de modoOffline al reconectar conservando el borrador local", async () => {
  let offline = true;
  const caches = new Map([
    [JSON.stringify(claveCacheContextos("jurado-1")), { items: [contexto] }],
    [JSON.stringify(claveCachePlanilla("jurado-1", "asignacion-1")), { planilla }],
  ]);
  const cacheOffline = {
    leer: vi.fn(async (clave) => caches.get(JSON.stringify(clave)) ?? null),
    escribir: vi.fn(async (clave, valor) => { caches.set(JSON.stringify(clave), valor); }),
  };
  const api = crearClienteApi(async (url) => {
    if (offline) throw new TypeError("Offline");
    if (url === "/api/auth/get-session") return Response.json({ user: { id: "jurado-1" } });
    if (url === "/api/jurado/contextos") return Response.json({ items: [contexto] });
    if (url === "/api/jurado/planillas/asignacion-1") return Response.json(planilla);
    return Response.json({}, { status: 404 });
  });
  const borrador = { estado: "borrador", versionId: "version-1", puntajes: { 1: 4 } };
  const registros = new Map([[claveLocal, borrador]]);
  const guardar = vi.fn(async (clave, actualizar) => actualizar(registros.get(JSON.stringify(clave))));

  render(<PanelJurado api={api} juradoId="jurado-1" guardar={guardar} cacheOffline={cacheOffline} />);
  await abrir();
  expect(await screen.findByText(/Sin conexión: trabajando con la copia guardada/)).toBeVisible();
  expect(screen.getByText("Sin conexión")).toBeVisible();
  expect(within(await buscarGrupo(/Traje/)).getByText("Votado")).toBeVisible();
  expect(within(await buscarGrupo(/Traje/)).queryByText(/4 puntos|Votado · 4/)).toBeNull();

  offline = false;
  await act(async () => { window.dispatchEvent(new Event("offline")); });
  await act(async () => { window.dispatchEvent(new Event("online")); });

  await vi.waitFor(() => {
    expect(screen.queryByText(/Sin conexión: trabajando con la copia guardada/)).not.toBeInTheDocument();
  });
  expect(screen.getByText("Con conexión")).toBeVisible();
  expect(within(await buscarGrupo(/Traje/)).getByText("Votado")).toBeVisible();
  expect(registros.get(claveLocal)).toEqual(borrador);
});
