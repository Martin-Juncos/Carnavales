/*
 * Pruebas de la actualización en vivo del listado de usuarios: lo que cambia en otro dispositivo
 * (una cuenta nueva, una sesión que se abre) aparece sin recargar la página.
 */
import { act, fireEvent, render, screen, within } from "@testing-library/react";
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

test("asignar rol, quitar rol y eliminar usuario exigen confirmación en modal y manejan fallos de red", async () => {
  const asignarRol = vi.fn().mockRejectedValueOnce(new TypeError("Offline")).mockResolvedValue({ ok: true, cuerpo: {} });
  const retirarRol = vi.fn().mockResolvedValue({ ok: true, cuerpo: {} });
  const eliminarUsuario = vi.fn().mockResolvedValue({ ok: true, cuerpo: {} });
  const listarUsuarios = vi.fn().mockResolvedValue({
    ok: true,
    cuerpo: {
      items: [{ id: "u2", nombre: "Sofía Ruiz", correo: "sofia@ejemplo.com", roles: ["JURADO"], sesionActiva: false }],
      total: 1,
    },
  });

  render(<PanelUsuarios api={{ listarUsuarios, asignarRol, retirarRol, eliminarUsuario }} />);
  await screen.findByText("Sofía Ruiz");

  // Cancelar asignación no llama a la API.
  fireEvent.click(screen.getByRole("button", { name: "Asignar rol a Sofía Ruiz" }));
  let dialogo = screen.getByRole("dialog");
  fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
  expect(asignarRol).not.toHaveBeenCalled();

  // Confirmar asignación con error de red muestra alerta sin romper el panel.
  fireEvent.click(screen.getByRole("button", { name: "Asignar rol a Sofía Ruiz" }));
  dialogo = screen.getByRole("dialog");
  await act(async () => {
    fireEvent.click(within(dialogo).getByRole("button", { name: "Confirmar asignación" }));
  });
  expect(asignarRol).toHaveBeenCalledTimes(1);
  expect(await screen.findByRole("alert")).toHaveTextContent(/No se pudo completar la operación/);

  // Quitar rol exige confirmación en modal.
  fireEvent.click(screen.getByRole("button", { name: "Quitar rol Jurado a Sofía Ruiz" }));
  dialogo = screen.getByRole("dialog");
  await act(async () => {
    fireEvent.click(within(dialogo).getByRole("button", { name: "Confirmar retiro" }));
  });
  expect(retirarRol).toHaveBeenCalledWith("u2", "JURADO");

  // Eliminar cuenta exige confirmación en modal.
  fireEvent.click(screen.getByRole("button", { name: "Eliminar cuenta de Sofía Ruiz" }));
  dialogo = screen.getByRole("dialog");
  await act(async () => {
    fireEvent.click(within(dialogo).getByRole("button", { name: "Confirmar eliminación" }));
  });
  expect(eliminarUsuario).toHaveBeenCalledWith("u2");
});
