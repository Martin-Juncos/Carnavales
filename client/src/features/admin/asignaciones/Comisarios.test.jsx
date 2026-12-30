import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { PanelAdministracion } from "../components/PanelAdministracion/PanelAdministracion.jsx";
import { Comisarios } from "./Comisarios.jsx";

vi.mock("../ediciones/components/PanelEdiciones/PanelEdiciones.jsx", () => ({ PanelEdiciones: () => null }));
vi.mock("./components/PanelAsignaciones/PanelAsignaciones.jsx", () => ({ PanelAsignaciones: () => null }));

test("Administración revisa el equipo de premiación antes de designar", async () => {
  const api = {
    contextoComisarios: async () => ({ ok: true, cuerpo: {
      noches: [{ id: "n", edicionId: "e", edicion: "Goya", nombre: "Premios", tipo: "PREMIACION" }],
      comisarios: [{ id: "c", nombre: "Ana", correo: "ana@example.test" }],
    } }),
    designarComisario: vi.fn().mockResolvedValue({ ok: true }),
  };
  sessionStorage.setItem("adminVistaActiva", "asignaciones");
  render(<PanelAdministracion api={api} />);
  sessionStorage.removeItem("adminVistaActiva");
  fireEvent.click(screen.getByRole("button", { name: "Comisarios" }));
  fireEvent.change(await screen.findByLabelText("Jornada"), { target: { value: "n" } });
  fireEvent.click(screen.getByText("Asignar comisario"));
  fireEvent.change(screen.getByLabelText("Comisario"), { target: { value: "c" } });
  fireEvent.change(screen.getByLabelText(/Ayudantes/), { target: { value: "Luz\nEva\nluz" } });
  expect(screen.getByText("Revisar designación")).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/Ayudantes/), { target: { value: "Luz\nEva\nLeo" } });
  fireEvent.click(screen.getByText("Revisar designación"));
  const modal = within(screen.getByRole("dialog"));
  expect(modal.getByText(/Premios/)).toBeVisible();
  expect(api.designarComisario).not.toHaveBeenCalled();
  fireEvent.click(modal.getByText("Confirmar designación"));
  expect(await screen.findByText(/Designación registrada/)).toBeVisible();
  expect(screen.getByText("100%")).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(api.designarComisario).toHaveBeenCalledWith("e", "n", expect.objectContaining({
    usuarioId: "c", ayudantes: ["Luz", "Eva", "Leo"], confirmar: true, operationId: expect.any(String),
  }));
});

test("filtra jornadas sin alterar la cobertura del evento y muestra el equipo sin reemplazarlo", async () => {
  const base = { edicionId: "e", edicion: "Goya", anio: 2027 };
  const noches = [
    { ...base, id: "1", nombre: "Sábado", designacion: { nombre: "Ana", ayudantes: ["Eva", "Leo", "Luz"] } },
    { ...base, id: "2", nombre: "Domingo" },
    { ...base, id: "3", nombre: "Viernes", edicionId: "otro", anio: 2026 },
  ];
  render(<Comisarios api={{ contextoComisarios: async () => ({ ok: true, cuerpo: { noches, comisarios: [] } }) }} />);
  expect(await screen.findByText("50%")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Buscar jornada o comisario"), { target: { value: "ana" } });
  expect(screen.getAllByRole("article")).toHaveLength(1);
  expect(screen.getByText("50%")).toBeVisible();
  fireEvent.click(screen.getByText("Ver equipo"));
  const modal = within(screen.getByRole("dialog"));
  expect(modal.getByText("Luz")).toBeVisible();
  expect(modal.queryByRole("combobox")).toBeNull();
  fireEvent.click(modal.getByText("Listo / Cerrar"));
  fireEvent.change(screen.getByLabelText("Evento"), { target: { value: "otro" } });
  expect(screen.getByText("0%")).toBeVisible();
  expect(screen.getByRole("heading", { name: "Viernes" })).toBeVisible();
});
