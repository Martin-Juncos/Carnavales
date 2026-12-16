/*
 * Pruebas de la acción «Aplicar plantilla Goya (base 2026)»: confirmación, recarga, resumen,
 * aviso de los ítems «A revisar» y errores sin dejar la UI en un estado engañoso.
 * Depende de PasoReglamento, Testing Library y vitest.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { PasoReglamento } from "./PasoReglamento.jsx";

const edicion = { id: "e1", nombre: "Carnaval", anio: 2027, estado: "CONFIGURING" };
const versionBorrador = { id: "v1", numero: 1, estado: "BORRADOR" };
const resumen = { categorias: 2, rubrosGenerales: 8, subrubros: 3, premiaciones: 2, adicionales: 9, especialidades: 5 };

function renderPaso({ version = versionBorrador, soloLectura = false, respuesta, rubrosDespues = [] } = {}) {
  let rubros = [];
  const api = {
    listarRubros: vi.fn(async () => ({ ok: true, cuerpo: { items: rubros } })),
    listarCategoriasRubro: vi.fn(async () => ({ ok: true, cuerpo: { items: [] } })),
    aplicarPlantillaGoya: vi.fn(async () => {
      rubros = rubrosDespues;
      return respuesta ?? { ok: true, status: 200, cuerpo: { aplicada: true, resumen } };
    }),
  };
  render(<PasoReglamento
    edicion={edicion}
    versionActiva={version}
    especialidades={[]}
    api={api}
    soloLectura={soloLectura}
  />);
  return api;
}

test("el botón solo aparece en borrador sin rubros y pide confirmación", async () => {
  const api = renderPaso({ rubrosDespues: [{ id: "r1", nombre: "Presentación", orden: 1 }] });
  const boton = await screen.findByRole("button", { name: "Aplicar plantilla Goya (base 2026)" });

  fireEvent.click(boton);
  const dialogo = within(screen.getByRole("dialog", { name: "Aplicar plantilla Goya" }));
  expect(api.aplicarPlantillaGoya).not.toHaveBeenCalled();
  fireEvent.click(dialogo.getByRole("button", { name: "Cancelar" }));
  expect(api.aplicarPlantillaGoya).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Aplicar plantilla Goya (base 2026)" }));
  fireEvent.click(within(screen.getByRole("dialog", { name: "Aplicar plantilla Goya" })).getByRole("button", { name: "Aplicar plantilla" }));

  await waitFor(() => expect(api.aplicarPlantillaGoya).toHaveBeenCalledWith("e1", "v1"));
  expect(await screen.findByText("Plantilla Goya aplicada. Podés editar rubros y categorías hasta publicar.")).toBeVisible();
  expect(await screen.findByText(/Categorías: 2.*Rubros generales: 8.*Subrubros: 3/)).toBeVisible();
  expect(screen.getByText(/Hay 9 rubros «A revisar» pendientes de decisión antes de publicar/)).toBeVisible();
  expect(screen.getByText(/No adjudican premios ni definen ganadores/)).toBeVisible();
  await waitFor(() => expect(api.listarRubros).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(api.listarCategoriasRubro).toHaveBeenCalledTimes(2));
  expect(screen.queryByRole("button", { name: "Aplicar plantilla Goya (base 2026)" })).toBeNull();
});

test("un 409 de versión no borrador muestra el error y no simula éxito", async () => {
  const api = renderPaso({
    respuesta: { ok: false, status: 409, cuerpo: { error: "version_no_borrador" } },
  });
  fireEvent.click(await screen.findByRole("button", { name: "Aplicar plantilla Goya (base 2026)" }));
  fireEvent.click(within(screen.getByRole("dialog", { name: "Aplicar plantilla Goya" })).getByRole("button", { name: "Aplicar plantilla" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("La versión ya no está en borrador");
  expect(screen.queryByText("Resumen de la plantilla aplicada")).toBeNull();
  expect(api.listarRubros).toHaveBeenCalledTimes(1);
});

test("ya_aplicada permite reintentar y recarga los rubros existentes", async () => {
  const api = renderPaso({
    rubrosDespues: [{ id: "r1", nombre: "Presentación", orden: 1 }],
    respuesta: { ok: true, status: 200, cuerpo: { aplicada: false, razon: "ya_aplicada", resumen } },
  });
  fireEvent.click(await screen.findByRole("button", { name: "Aplicar plantilla Goya (base 2026)" }));
  fireEvent.click(within(screen.getByRole("dialog", { name: "Aplicar plantilla Goya" })).getByRole("button", { name: "Aplicar plantilla" }));

  expect(await screen.findByText(/La plantilla Goya ya estaba aplicada; se recargaron rubros/)).toBeVisible();
  expect(await screen.findByRole("button", { name: "Aplicar plantilla Goya (base 2026)" })).toBeVisible();
  expect(api.listarRubros).toHaveBeenCalledTimes(2);
});

test("sin borrador editable no se ofrece la plantilla", async () => {
  renderPaso({ version: { ...versionBorrador, estado: "CONGELADA" } });
  await screen.findByText(/rubro/);
  expect(screen.queryByRole("button", { name: "Aplicar plantilla Goya (base 2026)" })).toBeNull();
});
