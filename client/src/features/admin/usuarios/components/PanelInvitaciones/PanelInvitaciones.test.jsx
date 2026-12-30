import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { PanelInvitaciones } from "./PanelInvitaciones.jsx";

test("reenviar y revocar invitaciones exigen confirmación en modal y toleran fallos de red", async () => {
  const reenviarInvitacion = vi.fn().mockRejectedValueOnce(new TypeError("Offline"));
  const revocarInvitacion = vi.fn().mockResolvedValue({ ok: true, cuerpo: {} });
  const listarInvitaciones = vi.fn().mockResolvedValue({
    ok: true,
    cuerpo: {
      items: [
        {
          id: "inv-1",
          correo: "invitado@ejemplo.com",
          rol: "JURADO",
          estado: "pendiente",
          creadaEn: "2026-11-15T12:00:00Z",
          venceEn: "2026-11-18T12:00:00Z",
        },
      ],
      total: 1,
    },
  });

  render(<PanelInvitaciones api={{ listarInvitaciones, reenviarInvitacion, revocarInvitacion }} />);
  await screen.findByText("invitado@ejemplo.com");

  fireEvent.click(screen.getByRole("button", { name: "Reenviar invitación a invitado@ejemplo.com" }));
  let dialogo = screen.getByRole("dialog");
  fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
  expect(reenviarInvitacion).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Reenviar invitación a invitado@ejemplo.com" }));
  dialogo = screen.getByRole("dialog");
  await act(async () => {
    fireEvent.click(within(dialogo).getByRole("button", { name: "Confirmar reenvío" }));
  });
  expect(reenviarInvitacion).toHaveBeenCalledWith("inv-1");
  expect(await screen.findByRole("alert")).toHaveTextContent(/No se pudo completar la operación/);

  fireEvent.click(screen.getByRole("button", { name: "Revocar invitación de invitado@ejemplo.com" }));
  dialogo = screen.getByRole("dialog");
  await act(async () => {
    fireEvent.click(within(dialogo).getByRole("button", { name: "Confirmar revocación" }));
  });
  expect(revocarInvitacion).toHaveBeenCalledWith("inv-1");
  expect(await screen.findByText("Invitación revocada.")).toHaveAttribute("role", "status");
});

test("enviar una nueva invitación exige confirmación en modal con correo y rol", async () => {
  const crearInvitacion = vi.fn().mockResolvedValue({ ok: true, cuerpo: { id: "inv-2", entrega: "enviada" } });
  const listarInvitaciones = vi.fn().mockResolvedValue({ ok: true, cuerpo: { items: [], total: 0 } });

  render(<PanelInvitaciones api={{ listarInvitaciones, crearInvitacion }} />);
  await screen.findByText(/No hay invitaciones para mostrar/);

  fireEvent.change(screen.getByPlaceholderText("nombre@ejemplo.com"), { target: { value: "nuevo@ejemplo.com" } });
  fireEvent.change(screen.getByLabelText("Rol inicial"), { target: { value: "ESCRIBANO" } });
  fireEvent.click(screen.getByRole("button", { name: "Invitar" }));

  const dialogo = await screen.findByRole("dialog", { name: "Enviar invitación" });
  expect(within(dialogo).getByText("nuevo@ejemplo.com")).toBeVisible();
  expect(within(dialogo).getByText("Escribano")).toBeVisible();
  expect(crearInvitacion).not.toHaveBeenCalled();

  fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
  expect(crearInvitacion).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Invitar" }));
  await act(async () => {
    fireEvent.click(within(screen.getByRole("dialog", { name: "Enviar invitación" })).getByRole("button", { name: "Confirmar envío" }));
  });
  expect(crearInvitacion).toHaveBeenCalledWith("nuevo@ejemplo.com", "ESCRIBANO");
});
