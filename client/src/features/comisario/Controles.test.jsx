import "../../test/bloqueos-comisario.js";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import PanelComisario from "./PanelComisario.jsx";

async function abrir(seccion) {
  localStorage.clear();
  const noche = { id: "n", nombre: "Primera", edicion: { id: "e", nombre: "Goya" }, estado: "OPEN" };
  const ok = cuerpo => ({ ok: true, cuerpo });
  const contexto = { items: [], categoria: "PRIMERA", soloLectura: false };
  const api = {
    obtenerSesion: async () => ok({ user: { id: "c" } }),
    consultarMarcas: async () => ok({ marcas: [] }),
    listarNochesComisario: async () => ok({ items: [noche] }),
    obtenerNocheComisario: async () => ok({ ...noche, ayudantes: [], pasadas: [{ id: "p", orden: 1, comparsa: "Aramí" }] }),
    consultarControles: async () => ok({ ...contexto, items: contexto.items.slice() }),
    registrarControl: vi.fn(async (_n, _p, registro) => {
      contexto.items = [...contexto.items, { ...registro, version: registro.version + 1 }];
      return ok({ ...contexto, items: contexto.items.slice() });
    }),
  };
  render(<PanelComisario api={api} nombre="Ana" usuarioId="c" />);
  fireEvent.click(await screen.findByRole("button", { name: /Primera/ }));
  fireEvent.click(await screen.findByRole("button", { name: seccion }));
  if (seccion === "Comparsa en curso") {
    fireEvent.click(await screen.findByText("Conteo de integrantes y observaciones"));
  }
  return api;
}

test("la falla general queda en la jornada y permite documentar su resolución después", async () => {
  const api = await abrir("Incidentes");
  fireEvent.click(await screen.findByRole("button", { name: "Registrar incidente" }));
  fireEvent.change(await screen.findByLabelText("Descripción"), { target: { value: "Corte de sonido" } });
  fireEvent.click(screen.getByRole("button", { name: "Registrar incidente" }));
  expect(await screen.findByText("Corte de sonido")).toBeVisible();
  expect(screen.getByText("Agregar información")).toBeVisible();
  expect(api.registrarControl).toHaveBeenCalledWith("n", null, expect.objectContaining({ tipo: "INCIDENTE", version: 0 }));
  fireEvent.click(screen.getByText("Agregar información"));
  const formulario = within(screen.getByText("Guardar ampliación").closest("form"));
  fireEvent.change(formulario.getByLabelText("Resolución de la COC"), { target: { value: "Justificado" } });
  fireEvent.click(formulario.getByText("Guardar ampliación"));
  expect(await screen.findByText("Resolución de la COC: Justificado")).toBeVisible();
  expect(api.registrarControl).toHaveBeenLastCalledWith("n", null, expect.objectContaining({
    tipo: "AMPLIACION", version: 1, datos: { incidenteId: api.registrarControl.mock.calls[0][2].operationId, resolucion: "Justificado" },
  }));
});

test("el conteo compara ambos totales y conserva la consulta de la lista", async () => {
  const api = await abrir("Comparsa en curso");
  fireEvent.click(await screen.findByRole("button", { name: "Registrar conteo" }));
  await screen.findByLabelText("Total declarado");
  for (const [indice, campo] of screen.getAllByRole("spinbutton").entries()) {
    fireEvent.change(campo, { target: { value: String([120, 119, 90, 89, 30, 30, 30, 30, 25, 25][indice]) } });
  }
  expect(screen.getAllByText("−1").length).toBe(2);
  fireEvent.click(screen.getByLabelText(/Consulté la lista/));
  fireEvent.click(screen.getByRole("button", { name: "Registrar conteo" }));
  expect(await screen.findByText("Conteo registrado")).toBeVisible();
  expect(api.registrarControl).toHaveBeenCalledWith("n", "p", expect.objectContaining({
    datos: expect.objectContaining({ listaConsultada: true, observado: expect.objectContaining({ total: 119 }) }),
  }));
});

test("registrar un incidente no borra el conteo en curso de esa comparsa", async () => {
  const api = await abrir("Comparsa en curso");
  fireEvent.click(await screen.findByRole("button", { name: "Registrar conteo" }));
  fireEvent.change(await screen.findByLabelText("Total declarado"), { target: { value: "127" } });
  fireEvent.click(screen.getByRole("button", { name: "Otro" }));
  fireEvent.change(await screen.findByLabelText("Descripción"), { target: { value: "Falla en el sonido" } });
  fireEvent.click(screen.getByRole("button", { name: "Registrar incidente" }));
  await waitFor(() => expect(api.registrarControl).toHaveBeenCalledWith("n", "p", expect.objectContaining({
    tipo: "INCIDENTE", datos: expect.objectContaining({ descripcion: "Falla en el sonido" }),
  })));
  expect(screen.getByLabelText("Total declarado")).toHaveValue(127);
  expect(screen.getByLabelText("Descripción")).toHaveValue("");
});
