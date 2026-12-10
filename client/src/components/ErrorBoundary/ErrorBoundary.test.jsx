import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { App } from "../../App.jsx";
import { ErrorBoundary } from "./ErrorBoundary.jsx";

test("ErrorBoundary captura errores de renderizado y muestra recuperación segura", () => {
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  function Explosivo() {
    throw new Error("fallo inesperado");
  }
  try {
    render(
      <ErrorBoundary>
        <Explosivo />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/Ocurrió un error inesperado/);
    expect(screen.getByRole("button", { name: "Recargar aplicación" })).toBeVisible();
  } finally {
    spy.mockRestore();
  }
});

test("App permite reintentar cuando falla la carga de roles tras iniciar sesión", async () => {
  const api = {
    obtenerSesion: vi.fn().mockResolvedValue({ ok: true, cuerpo: { user: { id: "u-1", name: "Ana" } } }),
    obtenerMisRoles: vi.fn()
      .mockRejectedValueOnce(new TypeError("Offline"))
      .mockResolvedValueOnce({ ok: true, cuerpo: { roles: ["ESCRIBANO"] } }),
    listarNochesEscribano: vi.fn().mockResolvedValue({ ok: true, cuerpo: { items: [] } }),
    cerrarSesion: vi.fn().mockResolvedValue({ ok: true }),
  };

  render(<App api={api} />);

  expect(await screen.findByRole("alert")).toHaveTextContent(/No se pudieron cargar tus roles/);
  expect(screen.queryByText(/Tu cuenta no tiene roles asignados/)).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(await screen.findByText(/Todavía no hay eventos para supervisar/)).toBeVisible();
  expect(api.obtenerMisRoles).toHaveBeenCalledTimes(2);
});
