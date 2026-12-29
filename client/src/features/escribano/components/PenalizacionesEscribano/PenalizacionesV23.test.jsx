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
    registrarPenalizacion: vi.fn(async () => ({ ok: false, cuerpo: {} })),
  };
  render(<PenalizacionesEscribano api={api} edicion={edicion} />);
  await screen.findByRole("combobox", { name: "Tipo" });
  return api;
}

const cambiar = (nombre, value) => fireEvent.change(screen.getByLabelText(nombre), { target: { value } });

test("V2.3: 30:00 y 30:01 descuentan lo mismo, pero solo el segundo cede turno", async () => {
  const api = await renderizar("GOYA_2027_V2_3");
  cambiar("Minutos", "30");
  expect(screen.getByText(/15,00 pts/)).toBeVisible();
  expect(screen.queryByText(/cede turno/i)).toBeNull();
  cambiar("Segundos", "1");
  expect(screen.getByText(/15,00 pts/)).toBeVisible();
  expect(screen.getByText(/cede turno/i)).toBeVisible();
  cambiar("Motivo", "Demora");
  cambiar("Referencia de acta", "Acta 3");
  fireEvent.click(screen.getByRole("button", { name: "Registrar penalización" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("30:01");
  expect(screen.getByRole("dialog")).toHaveTextContent(/cede turno/i);
  fireEvent.click(screen.getByRole("button", { name: "Confirmar penalización" }));
  expect(api.registrarPenalizacion).toHaveBeenCalledWith("e", expect.objectContaining({
    minutos: 30, duracionRealSegundos: 1801,
  }));
  await screen.findByText("No se pudo registrar la penalización.");
});

test("V2.3: el show se carga completo, solo se descuenta el exceso de 8 minutos", async () => {
  const api = await renderizar("GOYA_2027_V2_3");
  cambiar("Tipo", "EXCESO_SHOW_BATERIA");
  cambiar("Rubro afectado", "r7");
  cambiar("Motivo", "Show");
  cambiar("Referencia de acta", "Acta 4");
  const registrar = screen.getByRole("button", { name: "Registrar penalización" });
  cambiar("Minutos", "4");
  cambiar("Segundos", "59");
  expect(screen.getByText(/inferior a 5 min/i)).toBeVisible();
  expect(registrar).toBeDisabled();
  cambiar("Minutos", "8");
  cambiar("Segundos", "0");
  expect(registrar).toBeDisabled();
  cambiar("Minutos", "9");
  expect(screen.getByText(/0,50 pts/)).toBeVisible();
  fireEvent.click(registrar);
  expect(screen.getByRole("dialog")).toHaveTextContent("9:00");
  fireEvent.click(screen.getByRole("button", { name: "Confirmar penalización" }));
  expect(api.registrarPenalizacion).toHaveBeenCalledWith("e", expect.objectContaining({
    minutos: 1, duracionRealSegundos: 540, rubroVersionId: "r7",
  }));
  await screen.findByText("No se pudo registrar la penalización.");
});

test("V2.3: 45:00 descuenta 22,50 pts sin tope y cede turno", async () => {
  const api = await renderizar("GOYA_2027_V2_3");
  cambiar("Minutos", "45");
  cambiar("Segundos", "0");
  expect(screen.getByText(/22,50 pts/)).toBeVisible();
  expect(screen.getByText(/cede turno/i)).toBeVisible();
  cambiar("Motivo", "Demora prolongada");
  cambiar("Referencia de acta", "Acta 5");
  fireEvent.click(screen.getByRole("button", { name: "Registrar penalización" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("45:00");
  expect(screen.getByRole("dialog")).toHaveTextContent(/cede turno/i);
  fireEvent.click(screen.getByRole("button", { name: "Confirmar penalización" }));
  expect(api.registrarPenalizacion).toHaveBeenCalledWith("e", expect.objectContaining({
    minutos: 45, duracionRealSegundos: 2700,
  }));
  await screen.findByText("No se pudo registrar la penalización.");
});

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
  expect(screen.queryByLabelText("Segundos")).toBeNull();
  fireEvent.change(screen.getByRole("combobox", { name: "Tipo" }), { target: { value: "RETRASO_INGRESO" } });
  fireEvent.change(screen.getByLabelText("Minutos"), { target: { value: "40" } });
  expect(screen.getByText(/15,00 pts/)).toBeVisible();
  expect(screen.getByText(/tope 30 min/i)).toBeVisible();
});
