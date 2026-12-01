/*
 * Pruebas de la actualización en vivo del listado de usuarios: lo que cambia en otro dispositivo
 * (una cuenta nueva, una sesión que se abre) aparece sin recargar la página.
 */
import { act, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { PanelUsuarios } from "./PanelUsuarios.jsx";

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
});

function usuario(id, nombre, sesionActiva) {
  return { id, nombre, correo: `${id}@ejemplo.com`, roles: ["JURADO"], sesionActiva };
}

test("una sesión abierta y una cuenta nueva de otro dispositivo aparecen sin recargar", async () => {
  const listarUsuarios = vi.fn()
    .mockResolvedValueOnce({ ok: true, cuerpo: { items: [usuario("ana", "Ana Gómez", false)], total: 1 } })
    .mockResolvedValue({
      ok: true,
      cuerpo: { items: [usuario("ana", "Ana Gómez", true), usuario("luis", "Luis Paz", false)], total: 2 },
    });

  render(<PanelUsuarios api={{ listarUsuarios }} />);

  const filaAna = (await screen.findByText("Ana Gómez")).closest("tr");
  expect(within(filaAna).getByText("No")).toBeVisible();
  expect(screen.getByText("En vivo")).toBeVisible();

  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });

  expect(await screen.findByText("Luis Paz")).toBeVisible();
  expect(within(screen.getByText("Ana Gómez").closest("tr")).getByText("Sí")).toBeVisible();
  expect(screen.getByText("2 registrados")).toBeVisible();
  expect(listarUsuarios).toHaveBeenCalledTimes(2);
});
