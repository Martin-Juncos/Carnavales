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

test("si obtenerSesion falla por red mantiene la pantalla de acceso sin autologuin offline", async () => {
  const apiOffline = {
    obtenerSesion: async () => { throw new TypeError("Offline"); },
    obtenerMisRoles: async () => { throw new TypeError("Offline"); },
  };

  render(<App api={apiOffline} verificarPlanillasPendientes={async () => false} />);
  expect(await screen.findByRole("region", { name: "Iniciar sesión" })).toBeVisible();
});
