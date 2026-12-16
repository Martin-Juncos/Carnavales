import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { PanelAdministracion } from "../components/PanelAdministracion/PanelAdministracion.jsx";

vi.mock("../ediciones/components/PanelEdiciones/PanelEdiciones.jsx", () => ({ PanelEdiciones: () => null }));
vi.mock("./components/PanelAsignaciones/PanelAsignaciones.jsx", () => ({ PanelAsignaciones: () => null }));

test("Administración revisa el equipo de premiación antes de designar", async () => {
  const api = {
    contextoComisarios: async () => ({ ok: true, cuerpo: {
      noches: [{ id: "n", edicionId: "e", edicion: "Goya", nombre: "Premios" }],
      comisarios: [{ id: "c", nombre: "Ana", correo: "ana@example.test" }],
    } }),
    designarComisario: vi.fn().mockResolvedValue({ ok: true }),
  };
  sessionStorage.setItem("adminVistaActiva", "asignaciones");
  render(<PanelAdministracion api={api} />);
  sessionStorage.removeItem("adminVistaActiva");
  fireEvent.click(screen.getByRole("button", { name: "Comisarios" }));
  fireEvent.change(await screen.findByLabelText("Jornada"), { target: { value: "n" } });
  fireEvent.change(screen.getByLabelText("Comisario"), { target: { value: "c" } });
  fireEvent.change(screen.getByLabelText(/Ayudantes/), { target: { value: "Luz\nEva\nLeo" } });
  fireEvent.click(screen.getByText("Revisar designación"));
  const modal = within(screen.getByRole("dialog"));
  expect(modal.getByText(/Premios/)).toBeVisible();
  expect(api.designarComisario).not.toHaveBeenCalled();
  fireEvent.click(modal.getByText("Confirmar designación"));
  expect(await screen.findByText(/Designación registrada/)).toBeVisible();
  expect(api.designarComisario).toHaveBeenCalledWith("e", "n", expect.objectContaining({
    usuarioId: "c", ayudantes: ["Luz", "Eva", "Leo"], confirmar: true, operationId: expect.any(String),
  }));
});
