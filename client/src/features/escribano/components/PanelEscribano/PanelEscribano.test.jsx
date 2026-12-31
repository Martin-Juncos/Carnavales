import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { App } from "../../../../App.jsx";
import { crearClienteApi } from "../../../../shared/api/cliente-api.js";
import { PanelEscribano } from "./PanelEscribano.jsx";

async function abrirMenu() {
  const candidatos = await screen.findAllByRole("button", {
    name: /Abrir menú de navegación|Expandir menú lateral|Cerrar menú/,
  });
  const toggles = candidatos.filter((boton) => boton.hasAttribute("aria-expanded"));
  if (toggles.length !== 1) {
    throw new Error(`Se esperaba un único control de menú lateral con aria-expanded; encontrados: ${toggles.length}`);
  }
  const toggle = toggles[0];
  const nombre = toggle.getAttribute("aria-label") ?? "";
  const expanded = toggle.getAttribute("aria-expanded");
  if (expanded === "false") {
    if (!/Abrir menú de navegación|Expandir menú lateral/.test(nombre)) {
      throw new Error(`Control de apertura inválido: nombre="${nombre}" aria-expanded="${expanded}"`);
    }
    fireEvent.click(toggle);
    return;
  }
  if (expanded === "true") return;
  throw new Error(`Estado inesperado de aria-expanded en menú lateral: "${String(expanded)}"`);
}

test("the closure client posts an explicit JSON confirmation", async () => {
  const fetch = vi.fn(async () => Response.json({ estado: "CLOSED" }));
  await crearClienteApi(fetch).cerrarNoche("e", "n");
  expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/escribano/ediciones/e/noches/n/cierre", expect.objectContaining({
    method: "POST", credentials: "same-origin", cache: "no-store",
    headers: { "content-type": "application/json" }, body: JSON.stringify({ confirmar: true }),
    signal: expect.any(AbortSignal),
  }));
});

test("the Escribano sees a blocker and closes a ready night only after confirmation", async () => {
  const noche = { id: "n", nombre: "Primera noche", estado: "OPEN", edicion: { id: "e", nombre: "Carnaval 2027" } };
  const respuesta = (cuerpo) => ({ ok: true, cuerpo });
  const api = {
    obtenerSesion: async () => respuesta({ user: { id: "escribano", name: "Escribano" } }),
    obtenerMisRoles: async () => respuesta({ roles: ["ESCRIBANO"] }),
    listarNochesEscribano: async () => respuesta({ items: [noche] }),
    consultarCierreNoche: vi.fn()
      .mockResolvedValueOnce(respuesta({ nocheId: "n", puedeCerrar: false, motivo: "planillas_pendientes" }))
      .mockResolvedValue(respuesta({ nocheId: "n", puedeCerrar: true, motivo: null })),
    cerrarNoche: vi.fn().mockResolvedValue(respuesta({ nocheId: "n", estado: "CLOSED", cerradaEn: "2026-11-20T10:00:00Z" })),
  };
  render(<App api={api} />);
  await abrirMenu();
  fireEvent.click(await screen.findByRole("button", { name: /^Cierre de noche/ }));
  fireEvent.click(await screen.findByRole("button", { name: /Primera noche/ }));
  await screen.findByText("Hay planillas esperadas que el servidor todavía no recibió.");
  expect(screen.getByRole("button", { name: "Cerrar noche" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Actualizar estado" }));
  await screen.findByText("La noche puede cerrarse.");
  fireEvent.click(screen.getByRole("button", { name: "Cerrar noche" }));
  expect(api.cerrarNoche).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Confirmar cierre" }));
  await screen.findByText("Noche cerrada.");
  expect(api.cerrarNoche).toHaveBeenCalledExactlyOnceWith("e", "n");
});

test("cancel never posts and failed closure requires refreshing readiness", async () => {
  const api = {
    listarNochesEscribano: async () => ({ ok: true, cuerpo: {
      items: [{ id: "n", nombre: "Ronda", estado: "OPEN", edicion: { id: "e", nombre: "Carnaval" } }],
    } }),
    consultarCierreNoche: vi.fn().mockResolvedValue({ ok: true, cuerpo: { nocheId: "n", puedeCerrar: true } }),
    cerrarNoche: vi.fn()
      .mockResolvedValueOnce({ ok: false, cuerpo: { error: "planillas_pendientes" } })
      .mockRejectedValueOnce(new TypeError("Connection dropped")),
  };
  render(<PanelEscribano api={api} />);
  await abrirMenu();
  fireEvent.click(await screen.findByRole("button", { name: /^Cierre de noche/ }));
  fireEvent.click(await screen.findByRole("button", { name: /Ronda/ }));
  await screen.findByText("La noche puede cerrarse.");
  const cerrar = screen.getByRole("button", { name: "Cerrar noche" });
  const abrir = () => fireEvent.click(cerrar);
  const confirmar = () => fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Confirmar cierre" }));
  abrir();
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancelar" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  abrir();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(api.cerrarNoche).not.toHaveBeenCalled();
  abrir();
  confirmar();
  expect(await screen.findByRole("alert")).toHaveTextContent(/planillas esperadas/);
  expect(cerrar).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Actualizar estado" }));
  await screen.findByText("La noche puede cerrarse.");
  abrir();
  confirmar();
  expect(await screen.findByRole("alert")).toHaveTextContent(/No se pudo confirmar/);
  expect(cerrar).toBeDisabled();
  expect(api.cerrarNoche.mock.calls).toEqual([["e", "n"], ["e", "n"]]);
});

test("a failed night list can be retried without offering closure", async () => {
  const api = {
    listarNochesEscribano: vi.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true, cuerpo: { items: [] } }),
    consultarCierreNoche: vi.fn(),
    cerrarNoche: vi.fn(),
  };
  render(<PanelEscribano api={api} />);
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  await screen.findByText("Todavía no hay eventos para supervisar.");
  expect(screen.queryByRole("button", { name: "Cerrar noche" })).toBeNull();
  expect(api.consultarCierreNoche).not.toHaveBeenCalled();
  expect(api.cerrarNoche).not.toHaveBeenCalled();
});

test("the total-closure client posts an explicit JSON confirmation", async () => {
  const fetch = vi.fn(async () => Response.json({ edicionId: "e", estado: "CLOSED", cerradaEn: "2026-11-24T12:00:00Z" }));
  await crearClienteApi(fetch).cerrarVotacionTotal("e");
  expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/escribano/ediciones/e/cierre", expect.objectContaining({
    method: "POST", credentials: "same-origin", cache: "no-store",
    headers: { "content-type": "application/json" }, body: JSON.stringify({ confirmar: true }),
    signal: expect.any(AbortSignal),
  }));
});

test("the Escribano sees total-closure blockers and closes voting only after explicit confirmation", async () => {
  const edicion = { id: "e", nombre: "Carnaval 2027", anio: 2027, estado: "OPEN", cerradaEn: null };
  const respuesta = (cuerpo) => ({ ok: true, cuerpo });
  const api = {
    listarNochesEscribano: async () => respuesta({ items: [] }),
    consultarCierreNoche: vi.fn(),
    cerrarNoche: vi.fn(),
    listarEdicionesEscribano: async () => respuesta({ items: [edicion] }),
    consultarCierreTotal: vi.fn()
      .mockResolvedValueOnce(respuesta({
        edicionId: "e", estado: "OPEN", puedeCerrar: false, motivo: "noches_puntuables_pendientes", cerradaEn: null,
      }))
      .mockResolvedValue(respuesta({
        edicionId: "e", estado: "OPEN", puedeCerrar: true, motivo: null, cerradaEn: null,
        avisosInformes: ["Primera noche: falta el informe."],
      })),
    cerrarVotacionTotal: vi.fn().mockResolvedValue(respuesta({
      edicionId: "e", estado: "CLOSED", cerradaEn: "2026-11-24T12:00:00Z",
    })),
  };

  render(<PanelEscribano api={api} />);
  await abrirMenu();
  fireEvent.click(await screen.findByRole("button", { name: /^Cierre total/ }));
  await screen.findByText("Todavía quedan noches competitivas puntuables sin cerrar.");
  const botonCerrar = screen.getByRole("button", { name: "Cerrar votación completa" });
  expect(botonCerrar).toBeDisabled();

  fireEvent.click(screen.getByRole("button", { name: "Actualizar estado de la edición" }));
  await screen.findByText("La votación completa puede cerrarse.");
  expect(botonCerrar).toBeEnabled();

  fireEvent.click(botonCerrar);
  expect(within(screen.getByRole("dialog")).getByText(/falta el informe/)).toBeVisible();
  expect(api.cerrarVotacionTotal).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancelar" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(api.cerrarVotacionTotal).not.toHaveBeenCalled();

  fireEvent.click(botonCerrar);
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Confirmar cierre total" }));
  await screen.findByText("Votación completa cerrada.");
  expect(api.cerrarVotacionTotal).toHaveBeenCalledExactlyOnceWith("e");
});

test("failed total closure clears readiness and shows blocker message", async () => {
  const edicion = { id: "e", nombre: "Carnaval 2027", anio: 2027, estado: "OPEN", cerradaEn: null };
  const api = {
    listarNochesEscribano: async () => ({ ok: true, cuerpo: { items: [] } }),
    consultarCierreNoche: vi.fn(),
    cerrarNoche: vi.fn(),
    listarEdicionesEscribano: async () => ({ ok: true, cuerpo: { items: [edicion] } }),
    consultarCierreTotal: vi.fn().mockResolvedValue({
      ok: true, cuerpo: { edicionId: "e", estado: "OPEN", puedeCerrar: true, motivo: null, cerradaEn: null },
    }),
    cerrarVotacionTotal: vi.fn().mockResolvedValueOnce({ ok: false, cuerpo: { error: "noches_en_votacion" } }),
  };

  render(<PanelEscribano api={api} />);
  await abrirMenu();
  fireEvent.click(await screen.findByRole("button", { name: /^Cierre total/ }));
  await screen.findByText("La votación completa puede cerrarse.");
  const botonCerrar = screen.getByRole("button", { name: "Cerrar votación completa" });
  fireEvent.click(botonCerrar);
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Confirmar cierre total" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/noche competitiva en votación/i);
  expect(botonCerrar).toBeDisabled();
});

test("the Escribano shell opens on the event summary and moves between stages", async () => {
  const respuesta = (cuerpo) => ({ ok: true, cuerpo });
  const edicion = { id: "e", nombre: "Carnaval 2027", anio: 2027, estado: "OPEN", cerradaEn: null };
  const api = {
    obtenerSesion: async () => respuesta({ user: { id: "esc", name: "Marta Escribana" } }),
    obtenerMisRoles: async () => respuesta({ roles: ["ESCRIBANO", "JURADO"] }),
    cerrarSesion: vi.fn().mockResolvedValue(respuesta({})),
    listarNochesEscribano: async () => respuesta({ items: [
      { id: "n1", nombre: "Primera noche", estado: "CLOSED", edicion: { id: "e", nombre: "Carnaval 2027" } },
      { id: "n2", nombre: "Segunda noche", estado: "OPEN", edicion: { id: "e", nombre: "Carnaval 2027" } },
    ] }),
    consultarCierreNoche: async () => respuesta({ nocheId: "n2", puedeCerrar: false, motivo: "planillas_pendientes" }),
    listarEdicionesEscribano: async () => respuesta({ items: [edicion] }),
    consultarCierreTotal: vi.fn(),
    obtenerContextoPenalizaciones: async () => respuesta({ edicion, noches: [], rubros: [] }),
    listarPenalizaciones: async () => respuesta({ items: [] }),
    obtenerResultadosEdicion: async () => respuesta({}),
  };

  render(<App api={api} />);
  fireEvent.click(await screen.findByRole("radio", { name: "Escribano" }));
  fireEvent.click(screen.getByRole("button", { name: "Ingresar al portal" }));
  await abrirMenu();
  const nav = within(await screen.findByRole("navigation", { name: "Etapas del escribano" }));
  expect(nav.getByRole("button", { name: /^Resumen/ })).toHaveAttribute("aria-current", "page");
  expect(nav.getByRole("button", { name: /^Cierre de noche/ })).toHaveTextContent("1 de 2 cerradas");
  expect(screen.getByRole("button", { name: "Cambiar rol" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();

  const resumen = await screen.findByRole("region", { name: "Resumen del evento" });
  expect(screen.getByText("Carnaval 2027")).toBeVisible();
  expect(screen.getByText("Votación abierta")).toBeVisible();
  const actual = within(resumen).getAllByRole("listitem").find((paso) => paso.getAttribute("aria-current") === "step");
  expect(actual).toHaveTextContent("Cerrar cada noche");
  expect(actual).toHaveTextContent("Segunda noche está en votación.");
  expect(screen.queryByRole("region", { name: "Cierre de noche" })).toBeNull();

  fireEvent.click(within(actual).getByRole("button", { name: "Ir a cierre de noche" }));
  const noches = await screen.findByRole("region", { name: "Cierre de noche" });
  expect(within(noches).getByRole("button", { name: /Segunda noche/ })).toHaveAttribute("aria-pressed", "true");
  expect(await within(noches).findByText("Hay planillas esperadas que el servidor todavía no recibió.")).toBeVisible();
  expect(screen.queryByRole("region", { name: "Resumen del evento" })).toBeNull();

  await abrirMenu();
  fireEvent.click(screen.getByRole("button", { name: /^Penalizaciones/ }));
  expect(await screen.findByRole("region", { name: "Penalizaciones" })).toBeVisible();
  expect(screen.queryByRole("region", { name: "Cierre de noche" })).toBeNull();
});

test("the Escribano chooses the event once and every stage follows it", async () => {
  const respuesta = (cuerpo) => ({ ok: true, cuerpo });
  const abierta = { id: "e27", nombre: "Carnaval", anio: 2027, estado: "OPEN", cerradaEn: null };
  const anterior = { id: "e26", nombre: "Carnaval", anio: 2026, estado: "CLOSED", cerradaEn: "2026-02-20T03:00:00Z" };
  const api = {
    listarNochesEscribano: async () => respuesta({ items: [
      { id: "a1", nombre: "Primera noche", estado: "CLOSED", edicion: { id: "e26", nombre: "Carnaval" } },
      { id: "b1", nombre: "Primera noche", estado: "OPEN", edicion: { id: "e27", nombre: "Carnaval" } },
      { id: "b2", nombre: "Segunda noche", estado: "DRAFT", edicion: { id: "e27", nombre: "Carnaval" } },
    ] }),
    consultarCierreNoche: vi.fn(async (_e, id) => respuesta({ nocheId: id, puedeCerrar: false, motivo: "planillas_pendientes" })),
    listarEdicionesEscribano: async () => respuesta({ items: [anterior, abierta] }),
    consultarCierreTotal: vi.fn(async (id) => respuesta({
      edicionId: id, estado: "OPEN", puedeCerrar: false, motivo: "noches_en_votacion", cerradaEn: null,
    })),
  };

  render(<PanelEscribano api={api} />);
  const selector = await screen.findByRole("combobox", { name: "Evento" });
  expect(selector).toHaveDisplayValue("Carnaval 2027");

  await abrirMenu();
  fireEvent.click(screen.getByRole("button", { name: /^Cierre de noche/ }));
  const noches = within(screen.getByRole("list", { name: "Noches del evento" }));
  expect(noches.getAllByRole("button").map((boton) => boton.textContent))
    .toEqual(["Primera nocheEn votación", "Segunda nocheSin abrir"]);
  await screen.findByText("Hay planillas esperadas que el servidor todavía no recibió.");
  expect(api.consultarCierreNoche).toHaveBeenCalledWith("e27", "b1");

  fireEvent.change(selector, { target: { value: "e26" } });
  expect(within(screen.getByRole("list", { name: "Noches del evento" })).getAllByRole("button").map((b) => b.textContent))
    .toEqual(["Primera nocheCerrada"]);
  expect(screen.getByText("Ninguna noche está en votación. Elegí una noche para ver su estado.")).toBeVisible();
  expect(screen.getByText("Votación cerrada")).toBeVisible();

  await abrirMenu();
  fireEvent.click(screen.getByRole("button", { name: /^Cierre total/ }));
  expect(await screen.findByText("Votación completa cerrada.")).toBeVisible();
  expect(api.consultarCierreTotal).not.toHaveBeenCalled();
});

test("the night closure status updates by itself as juror sheets arrive, without pressing Actualizar", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const consultarCierreNoche = vi.fn()
      .mockResolvedValueOnce({ ok: true, cuerpo: { nocheId: "n", puedeCerrar: false, motivo: "planillas_pendientes" } })
      .mockResolvedValue({ ok: true, cuerpo: { nocheId: "n", puedeCerrar: true, motivo: null } });
    const api = {
      listarNochesEscribano: async () => ({ ok: true, cuerpo: {
        items: [{ id: "n", nombre: "Ronda", estado: "OPEN", edicion: { id: "e", nombre: "Carnaval" } }],
      } }),
      consultarCierreNoche,
    };
    render(<PanelEscribano api={api} />);
    await abrirMenu();
  fireEvent.click(await screen.findByRole("button", { name: /^Cierre de noche/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Ronda/ }));
    await screen.findByText("Hay planillas esperadas que el servidor todavía no recibió.");

    await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });

    expect(await screen.findByText("La noche puede cerrarse.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Cerrar noche" })).toBeEnabled();
  } finally {
    vi.useRealTimers();
  }
});

test("the night shows which expected sheets arrived, pending first, and updates by itself", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const planilla = (id, jurado, especialidad, recibidaEn, relevo = false) =>
      ({ id, jurado, especialidad, relevo, recibida: recibidaEn !== null, recibidaEn });
    const consultarCierreNoche = vi.fn()
      .mockResolvedValueOnce({ ok: true, cuerpo: {
        nocheId: "n", puedeCerrar: false, motivo: "planillas_pendientes",
        avance: { esperadas: 2, recibidas: 1, planillas: [
          planilla("d1", "Ana Gómez", "Batería", "2027-02-10T23:40:00Z"),
          planilla("d2", "Luis Paz", "Coreografía", null, true),
        ] },
      } })
      .mockResolvedValue({ ok: true, cuerpo: {
        nocheId: "n", puedeCerrar: true, motivo: null,
        avance: { esperadas: 2, recibidas: 2, planillas: [
          planilla("d1", "Ana Gómez", "Batería", "2027-02-10T23:40:00Z"),
          planilla("d2", "Luis Paz", "Coreografía", "2027-02-10T23:52:00Z", true),
        ] },
      } });
    const api = {
      listarNochesEscribano: async () => ({ ok: true, cuerpo: {
        items: [{ id: "n", nombre: "Ronda", estado: "OPEN", edicion: { id: "e", nombre: "Carnaval" } }],
      } }),
      consultarCierreNoche,
    };
    render(<PanelEscribano api={api} />);
    await abrirMenu();
  fireEvent.click(await screen.findByRole("button", { name: /^Cierre de noche/ }));

    const barra = await screen.findByRole("progressbar", { name: "Planillas recibidas" });
    expect(barra).toHaveAttribute("aria-valuenow", "1");
    expect(barra).toHaveAttribute("aria-valuemax", "2");
    expect(screen.getByText(/faltan 1/)).toBeVisible();
    const filas = within(screen.getByRole("list", { name: "Planillas esperadas" })).getAllByRole("listitem");
    expect(filas[0]).toHaveTextContent("Luis Paz · suplente");
    expect(filas[0]).toHaveTextContent("Pendiente");
    expect(filas[1]).toHaveTextContent("Ana Gómez");
    expect(filas[1]).toHaveTextContent(/Recibida/);

    await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });

    expect(await screen.findByText("La noche puede cerrarse.")).toBeVisible();
    expect(screen.getByRole("progressbar", { name: "Planillas recibidas" })).toHaveAttribute("aria-valuenow", "2");
    expect(screen.queryByText("Pendiente")).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

test("the Escribano can open Supervisión de jornada and jump to night closure when ready", async () => {
  const api = {
    listarNochesEscribano: async () => ({
      ok: true,
      cuerpo: { items: [{ id: "n1", nombre: "Noche 1", estado: "OPEN", edicion: { id: "e1", nombre: "Carnaval 2027" } }] },
    }),
    consultarCierreNoche: vi.fn().mockResolvedValue({
      ok: true,
      cuerpo: { nocheId: "n1", puedeCerrar: true, motivo: null },
    }),
    consultarSupervisionNoche: vi.fn().mockResolvedValue({
      ok: true,
      cuerpo: {
        edicion: { id: "e1", nombre: "Carnaval 2027", anio: 2027, estado: "OPEN" },
        noche: { id: "n1", nombre: "Noche 1", orden: 1, estado: "OPEN", cerradaEn: null, puedeCerrar: true, motivoBloqueo: null },
        instantaneaDisponible: true,
        actualizadoEn: "2027-02-10T23:55:00.000Z",
        resumen: { enCarga: 0, confirmadas: 1, reemplazadas: 0, totalVotante: 1, porcentajeConfirmacion: 100 },
        planillas: [],
      },
    }),
    cerrarNoche: vi.fn(),
  };

  render(<PanelEscribano api={api} />);
  await abrirMenu();
  fireEvent.click(await screen.findByRole("button", { name: /^Supervisión de jornada/ }));

  expect(await screen.findByRole("heading", { name: "Supervisión de la jornada" })).toBeVisible();
  expect(api.consultarSupervisionNoche).toHaveBeenCalledWith("e1", "n1", expect.any(AbortSignal));

  fireEvent.click(await screen.findByRole("button", { name: "Ir a cerrar noche" }));
  expect(await screen.findByText("La noche puede cerrarse.")).toBeVisible();
});

test("the Escribano can switch stages directly from the collapsed icon rail", async () => {
  const api = {
    listarNochesEscribano: async () => ({
      ok: true,
      cuerpo: { items: [{ id: "n1", nombre: "Noche 1", estado: "OPEN", edicion: { id: "e1", nombre: "Carnaval 2027" } }] },
    }),
    consultarCierreNoche: vi.fn().mockResolvedValue({
      ok: true,
      cuerpo: { nocheId: "n1", puedeCerrar: true, motivo: null },
    }),
    cerrarNoche: vi.fn(),
  };

  render(<PanelEscribano api={api} nombre="Marta" />);
  await screen.findByRole("region", { name: "Resumen del evento" });
  const aside = screen.getByLabelText("Escribanía");
  expect(screen.queryByRole("dialog", { name: "Escribanía" })).toBeNull();
  expect(aside).toHaveAttribute("data-colapsado", "true");

  fireEvent.click(screen.getByRole("button", { name: /^Cierre de noche/ }));
  expect(await screen.findByRole("region", { name: "Cierre de noche" })).toBeVisible();

  await abrirMenu();
  expect(aside).toHaveAttribute("data-expandido", "true");
  expect(document.body.style.overflow).toBe("");
  expect(within(aside).getByText("Marta · Escribano")).toBeVisible();
});

test("transient polling failures keep the active Escribano workspace mounted", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const api = {
      listarNochesEscribano: vi.fn()
        .mockResolvedValueOnce({
          ok: true,
          cuerpo: { items: [{ id: "n1", nombre: "Noche 1", estado: "OPEN", edicion: { id: "e1", nombre: "Carnaval 2027" } }] },
        })
        .mockRejectedValueOnce(new TypeError("Offline")),
      consultarCierreNoche: vi.fn().mockResolvedValue({
        ok: true,
        cuerpo: { nocheId: "n1", puedeCerrar: true, motivo: null },
      }),
      cerrarNoche: vi.fn(),
    };

    render(<PanelEscribano api={api} />);
    fireEvent.click(await screen.findByRole("button", { name: /^Cierre de noche/ }));
    expect(await screen.findByText("La noche puede cerrarse.")).toBeVisible();

    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });

    expect(screen.getByText("La noche puede cerrarse.")).toBeVisible();
    expect(screen.getByText(/Se conservan los últimos datos recibidos/)).toBeVisible();
  } finally {
    vi.useRealTimers();
  }
});

test("mantiene separados los errores de noches y eventos en PanelEscribano (F3)", async () => {
  const api = {
    listarNochesEscribano: vi.fn().mockResolvedValue({ ok: false }),
    listarEdicionesEscribano: vi.fn().mockResolvedValue({
      ok: true,
      cuerpo: { items: [{ id: "e1", nombre: "Carnaval 2027", anio: 2027, estado: "OPEN" }] },
    }),
    consultarCierreNoche: vi.fn(),
    cerrarNoche: vi.fn(),
  };

  render(<PanelEscribano api={api} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("No se pudieron consultar las noches.");
});

test("P14: muestra impedimentos de cierre por jornada, detalle de planillas pendientes y acceso a RegistroDesfile", async () => {
  const edicion = { id: "e1", nombre: "Carnaval 2027", anio: 2027, estado: "OPEN", versionMotor: "GOYA_2027_V2_3" };
  const api = {
    listarNochesEscribano: async () => ({
      ok: true,
      cuerpo: {
        items: [
          { id: "n1", nombre: "Noche 1", estado: "OPEN", edicion: { id: "e1", nombre: "Carnaval 2027" } },
          { id: "n2", nombre: "Noche 2", estado: "SUSPENDED", edicion: { id: "e1", nombre: "Carnaval 2027" } },
          { id: "n3", nombre: "Noche 3", estado: "DRAFT", edicion: { id: "e1", nombre: "Carnaval 2027" } },
        ],
      },
    }),
    listarEdicionesEscribano: async () => ({ ok: true, cuerpo: { items: [edicion] } }),
    consultarCierreNoche: vi.fn(async (_e, nocheId) => {
      if (nocheId === "n1") {
        return {
          ok: true,
          cuerpo: {
            nocheId: "n1",
            puedeCerrar: false,
            motivo: "planillas_pendientes",
            avance: {
              esperadas: 2,
              recibidas: 1,
              planillas: [
                { id: "p1", jurado: "Ana Baile", especialidad: "Baile", recibida: true, recibidaEn: "2027-01-10T02:00:00Z" },
                { id: "p2", jurado: "Luis Vestuario", especialidad: "Vestuario", recibida: false },
              ],
            },
          },
        };
      }
      return { ok: true, cuerpo: { nocheId: "n3", puedeCerrar: false, motivo: "noche_no_abierta" } };
    }),
    consultarIncidenciasDesfile: vi.fn(async () => ({
      ok: true,
      cuerpo: { incidentesGenerales: [{ operacionId: "op1", descripcion: "Corte breve de audio" }], comparsas: [] },
    })),
    cerrarNoche: vi.fn(),
  };

  render(<PanelEscribano api={api} />);
  fireEvent.click(await screen.findByRole("button", { name: "Incidencias, sustituciones y resoluciones" }));
  expect(await screen.findByText(/Corte breve de audio/)).toBeVisible();

  await abrirMenu();
  fireEvent.click(screen.getByRole("button", { name: /^Cierre de noche/ }));
  fireEvent.click(await screen.findByRole("button", { name: /Noche 1/ }));
  expect(await screen.findByText("Hay planillas esperadas que el servidor todavía no recibió.")).toBeVisible();
  expect(screen.getByText("Luis Vestuario")).toBeVisible();
  expect(screen.getByText("Pendiente")).toBeVisible();
  expect(screen.getByRole("button", { name: "Cerrar noche" })).toBeDisabled();

  fireEvent.click(screen.getByRole("button", { name: /Noche 2/ }));
  expect(await screen.findByText("Jornada suspendida (no computable). No admite cierre.")).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: /Noche 3/ }));
  expect(await screen.findByText("La noche no está abierta.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Cerrar noche" })).toBeDisabled();
});
