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
  expect(await screen.findByText(/No se pudo completar la operación/)).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "Revocar invitación de invitado@ejemplo.com" }));
  dialogo = screen.getByRole("dialog");
  await act(async () => {
    fireEvent.click(within(dialogo).getByRole("button", { name: "Confirmar revocación" }));
  });
  expect(revocarInvitacion).toHaveBeenCalledWith("inv-1");
});
