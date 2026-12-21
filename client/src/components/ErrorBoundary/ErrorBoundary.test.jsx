import { Suspense, lazy } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { App } from "../../App.jsx";
import { ErrorBoundary, esErrorCargaRecurso } from "./ErrorBoundary.jsx";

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

test("esErrorCargaRecurso detecta fallos de importación dinámica y chunks faltantes", () => {
  expect(esErrorCargaRecurso(new TypeError("Failed to fetch dynamically imported module: https://carnavales.test/assets/PanelJurado.js"))).toBe(true);
  const chunkErr = new Error("Loading chunk 42 failed");
  chunkErr.name = "ChunkLoadError";
  expect(esErrorCargaRecurso(chunkErr)).toBe(true);
  expect(esErrorCargaRecurso(new Error("Importing a module script failed."))).toBe(true);
  expect(esErrorCargaRecurso(new Error("error loading dynamically imported module"))).toBe(true);
  expect(esErrorCargaRecurso(new Error("Recurso no disponible sin conexión."))).toBe(true);
  expect(esErrorCargaRecurso(new Error("fallo inesperado"))).toBe(false);
});

test("ErrorBoundary muestra recuperación específica cuando falla la carga de una sección diferida", async () => {
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  const LazyRoto = lazy(() => Promise.reject(
    new TypeError("Failed to fetch dynamically imported module: https://carnavales.test/assets/PanelJurado.js"),
  ));
  try {
    render(
      <ErrorBoundary>
        <Suspense fallback={<p>Cargando…</p>}>
          <LazyRoto />
        </Suspense>
      </ErrorBoundary>,
    );
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent(/No se pudo cargar esta sección/);
    expect(alerta).toHaveTextContent(/siguen guardados en este dispositivo/i);
    expect(screen.getByRole("button", { name: "Recargar aplicación" })).toBeVisible();
  } finally {
    spy.mockRestore();
  }
});
