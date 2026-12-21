import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { App } from "./App.jsx";

afterEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, "", "/");
});

test("limpia el token de la URL al montar sin recargar la página", async () => {
  window.history.replaceState(null, "", "/aceptar-invitacion?token=secreto-123");

  render(
    <App
      api={{
        obtenerSesion: async () => ({ ok: true, cuerpo: { user: null } }),
        consultarInvitacion: async () => ({ ok: true, cuerpo: { correo: "a@ejemplo.com", venceEn: "2027-01-01T00:00:00Z" } }),
      }}
    />,
  );

  await screen.findByRole("heading", { name: "Aceptar invitación" });
  expect(window.location.search).toBe("");
});

test("cierre de sesión de jurado con planillas pendientes exige confirmación en modal", async () => {
  const cerrarSesion = vi.fn().mockResolvedValue({ ok: true, cuerpo: {} });
  const api = {
    obtenerSesion: async () => ({ ok: true, cuerpo: { user: { id: "j1", name: "Jurado Uno" } } }),
    obtenerMisRoles: async () => ({ ok: true, cuerpo: { roles: ["JURADO"] } }),
    listarContextosJurado: async () => ({ ok: true, cuerpo: { items: [] } }),
    cerrarSesion,
  };

  render(<App api={api} verificarPlanillasPendientes={async () => true} />);
  await screen.findByText(/No tenés asignaciones activas/);

  fireEvent.click(screen.getByRole("button", { name: "Abrir menú de navegación" }));
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
  });

  const dialogo = await screen.findByRole("dialog", { name: /Planilla pendiente de recepción/i });
  expect(cerrarSesion).not.toHaveBeenCalled();

  await act(async () => {
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cerrar sesión igualmente" }));
  });
  expect(cerrarSesion).toHaveBeenCalledTimes(1);
});

test("no cierra silenciosamente sesión de Jurado si no puede verificar pendientes locales", async () => {
  const cerrarSesion = vi.fn().mockResolvedValue({ ok: true });
  const api = {
    obtenerSesion: async () => ({ ok: true, cuerpo: { user: { id: "j1", name: "Jurado Uno" } } }),
    obtenerMisRoles: async () => ({ ok: true, cuerpo: { roles: ["JURADO"] } }),
    listarContextosJurado: async () => ({ ok: true, cuerpo: { items: [] } }),
    cerrarSesion,
  };
  render(<App api={api} verificarPlanillasPendientes={async () => "NO_VERIFICABLE"} />);
  await screen.findByText(/No tenés asignaciones activas/);
  fireEvent.click(screen.getByRole("button", { name: "Abrir menú de navegación" }));
  fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
  const dialogo = await screen.findByRole("dialog", { name: /No se pudo verificar el almacenamiento/i });
  expect(within(dialogo).getByText(/No se pudo comprobar si hay planillas o registros pendientes/i)).toBeVisible();
  expect(cerrarSesion).not.toHaveBeenCalled();
  fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
  expect(cerrarSesion).not.toHaveBeenCalled();
});

test("si obtenerSesion falla por red mantiene la pantalla de acceso sin autologuin offline", async () => {
  const apiOffline = {
    obtenerSesion: async () => { throw new TypeError("Offline"); },
    obtenerMisRoles: async () => { throw new TypeError("Offline"); },
  };

  render(<App api={apiOffline} verificarPlanillasPendientes={async () => false} />);
  expect(await screen.findByRole("region", { name: "Iniciar sesión" })).toBeVisible();
});

test("si obtenerSesion falla por red con acceso local de Jurado recupera PanelJurado offline", async () => {
  window.localStorage.setItem("jurado:activa:v1", JSON.stringify({ usuarioId: "j1", nombre: "Jurado Offline" }));
  const cacheOffline = {
    leer: vi.fn(async () => ({ items: [] })),
    escribir: vi.fn(async () => {}),
  };
  const apiOffline = {
    obtenerSesion: async () => { throw new TypeError("Offline"); },
    listarContextosJurado: async () => { throw new TypeError("Offline"); },
  };

  render(<App api={apiOffline} cacheOffline={cacheOffline} verificarPlanillasPendientes={async () => false} />);
  expect(await screen.findByText(/No tenés asignaciones activas/)).toBeVisible();
});

test("cierre de sesión desde SelectorRol con planillas pendientes abre el modal de confirmación", async () => {
  const cerrarSesion = vi.fn().mockResolvedValue({ ok: true, cuerpo: {} });
  const api = {
    obtenerSesion: async () => ({ ok: true, cuerpo: { user: { id: "u-multi", name: "Multi Rol" } } }),
    obtenerMisRoles: async () => ({ ok: true, cuerpo: { roles: ["ADMINISTRADOR", "JURADO"] } }),
    cerrarSesion,
  };

  render(<App api={api} verificarPlanillasPendientes={async () => true} />);
  await screen.findByText(/Elegí con qué rol ingresar/i);

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
  });

  const dialogo = await screen.findByRole("dialog", { name: /Planilla pendiente de recepción/i });
  expect(cerrarSesion).not.toHaveBeenCalled();

  await act(async () => {
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
  });
  expect(cerrarSesion).not.toHaveBeenCalled();
});

test("cierre de sesión de Comisario con cola offline pendiente exige confirmación en modal", async () => {
  window.localStorage.setItem(
    `comisario:v1:${JSON.stringify(["c1", "e1", "n1"])}`,
    JSON.stringify({
      formato: 1,
      usuarioId: "c1",
      jornada: { id: "n1", edicion: { id: "e1", nombre: "Edición", anio: 2027 }, pasadas: [] },
      series: { "items:general": { items: [] } },
      cola: [{ serie: "items", pasadaId: null, registro: { version: 0, operationId: "op1", observadaEn: "2027-01-01T00:00:00Z" } }],
    }),
  );
  window.localStorage.setItem("comisario:activa:v1", JSON.stringify({ usuarioId: "c1", edicionId: "e1", nocheId: "n1" }));
  const cerrarSesion = vi.fn().mockResolvedValue({ ok: true, cuerpo: {} });
  const apiOffline = {
    obtenerSesion: async () => { throw new TypeError("Offline"); },
    obtenerJornadaComisario: async () => { throw new TypeError("Offline"); },
    cerrarSesion,
  };

  render(<App api={apiOffline} />);
  const botonSalir = await screen.findByRole("button", { name: /Cerrar sesión/i });
  await act(async () => {
    fireEvent.click(botonSalir);
  });

  const dialogo = await screen.findByRole("dialog", { name: /Registros pendientes de envío/i });
  expect(cerrarSesion).not.toHaveBeenCalled();

  await act(async () => {
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cerrar sesión igualmente" }));
  });
  expect(cerrarSesion).toHaveBeenCalledTimes(1);
});
