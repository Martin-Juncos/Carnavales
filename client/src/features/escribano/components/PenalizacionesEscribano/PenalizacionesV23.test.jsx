import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { PenalizacionesEscribano } from "./PenalizacionesEscribano.jsx";

async function renderizar(versionMotor, { alertasShowBateria = [] } = {}) {
  const edicion = { id: "e", estado: "OPEN", versionMotor };
  const noche = { id: "n1", nombre: "Primera noche" };
  const comparsa = { id: "c1", pasadaId: "p1", nombre: "Aramí" };
  const contexto = {
    edicion,
    noches: [{ ...noche, comparsas: [comparsa] }],
    rubros: [
      { id: "r1", codigo: "diseno_e_interpretacion", nombre: "Diseño e Interpretación" },
      { id: "r7", codigo: "bateria", nombre: "Batería" },
    ],
    informes: [],
    alertasShowBateria,
  };
  const api = {
    obtenerContextoPenalizaciones: async () => ({ ok: true, cuerpo: contexto }),
    listarPenalizaciones: async () => ({ ok: true, cuerpo: { items: [] } }),
    registrarPenalizacion: vi.fn(),
  };
  render(<PenalizacionesEscribano api={api} edicion={edicion} />);
  await screen.findByRole("combobox", { name: "Tipo" });
}

test("en GOYA_2027_V2_3 muestra 20,00 pts sin tope, restringe exceso a Batería y alerta show menor a 5 min", async () => {
  await renderizar("GOYA_2027_V2_3", {
    alertasShowBateria: [{
      nocheId: "n1",
      nocheNombre: "Primera noche",
      comparsaId: "c1",
      comparsaNombre: "Aramí",
      duracionSegundos: 240,
      alerta: "SHOW_BATERIA_INFERIOR_5_MIN",
    }],
  });

  expect(screen.getByText(/inferior a 5 min/i)).toBeVisible();

  fireEvent.change(screen.getByRole("combobox", { name: "Tipo" }), { target: { value: "RETRASO_INGRESO" } });
  fireEvent.change(screen.getByLabelText("Minutos"), { target: { value: "40" } });
  expect(screen.getByText(/20,00 pts/)).toBeVisible();
  expect(screen.getByText(/sin tope/i)).toBeVisible();
  expect(screen.getByText(/cede turno/i)).toBeVisible();

  fireEvent.change(screen.getByRole("combobox", { name: "Tipo" }), { target: { value: "EXCESO_SHOW_BATERIA" } });
  const selectorRubro = screen.getByRole("combobox", { name: "Rubro afectado" });
  const opciones = [...selectorRubro.options].map((o) => o.textContent);
  expect(opciones).toEqual(["Seleccionar rubro afectado...", "bateria · Batería"]);
});

test("en GOYA_2027_V1 conserva tope de 30 min (15,00 pts)", async () => {
  await renderizar("GOYA_2027_V1");
  fireEvent.change(screen.getByRole("combobox", { name: "Tipo" }), { target: { value: "RETRASO_INGRESO" } });
  fireEvent.change(screen.getByLabelText("Minutos"), { target: { value: "40" } });
  expect(screen.getByText(/15,00 pts/)).toBeVisible();
  expect(screen.getByText(/tope 30 min/i)).toBeVisible();
});
