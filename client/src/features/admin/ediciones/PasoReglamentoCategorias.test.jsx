/*
 * Pruebas del flujo «Categorías y rubros»: los rubros se muestran agrupados por categoría y se
 * crean desde su grupo. Depende de PasoReglamento, Testing Library y vitest.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { PasoReglamento } from "./PasoReglamento.jsx";

const edicion = { id: "e1", nombre: "Carnaval", anio: 2027, estado: "CONFIGURING" };
const versionActiva = { id: "v1", numero: 1, estado: "BORRADOR" };
const especialidades = [
  { id: "esp-musica", nombre: "Música" },
  { id: "esp-vestuario", nombre: "Vestuario" },
];

function renderPaso({ rubrosIniciales = [], categoriasIniciales = [], ...apiExtra } = {}) {
  let categorias = categoriasIniciales;
  let rubros = rubrosIniciales;
  const api = {
    listarRubros: async () => ({ ok: true, cuerpo: { items: rubros } }),
    listarCategoriasRubro: async () => ({ ok: true, cuerpo: { items: categorias } }),
    crearCategoriaRubro: vi.fn(async (_e, _v, cuerpo) => {
      const nueva = { ...cuerpo, id: "cat-reina" };
      categorias = [...categorias, nueva];
      return { ok: true, cuerpo: nueva };
    }),
    crearRubro: vi.fn(async (_e, _v, cuerpo) => {
      const nuevo = { ...cuerpo, id: "r-nuevo", especialidadIds: [] };
      rubros = [...rubros, nuevo];
      return { ok: true, cuerpo: nuevo };
    }),
    asignarEspecialidadesRubro: vi.fn(async (_e, _v, _r, ids) => ({ ok: true, cuerpo: { especialidadIds: ids } })),
    ...apiExtra,
  };
  render(<PasoReglamento
    edicion={edicion}
    versionActiva={versionActiva}
    especialidades={especialidades}
    soloLectura={false}
    api={api}
  />);
  return api;
}

test("al crear una categoría se abre el alta de su primer rubro y el rubro queda dentro de ella", async () => {
  const api = renderPaso();

  const alta = within(await screen.findByRole("region", { name: "Nueva categoría" }));
  fireEvent.change(alta.getByLabelText("Nombre de la categoría"), { target: { value: "Reina" } });
  fireEvent.click(alta.getByRole("button", { name: "Agregar categoría" }));

  const grupo = within(await screen.findByRole("region", { name: "Reina" }));
  expect(api.crearCategoriaRubro).toHaveBeenCalledWith("e1", "v1", { nombre: "Reina", orden: 1 });
  expect(grupo.getByText(/Categoría «Reina» creada/)).toBeVisible();

  const formulario = within(grupo.getByRole("form", { name: "Nuevo rubro en Reina" }));
  expect(formulario.getByLabelText("Nombre del rubro")).toHaveFocus();
  fireEvent.change(formulario.getByLabelText("Nombre del rubro"), { target: { value: "Reina de Comparsas" } });
  fireEvent.click(formulario.getByRole("button", { name: "Guardar rubro" }));

  expect(await grupo.findByText(/Rubro «Reina de Comparsas» creado/)).toBeVisible();
  expect(api.crearRubro).toHaveBeenCalledWith("e1", "v1", expect.objectContaining({
    nombre: "Reina de Comparsas", categoriaId: "cat-reina", tipoRubro: "NOMINATIVO",
  }));
  expect(grupo.getByText("1. Reina de Comparsas")).toBeVisible();
  // El formulario sigue abierto y vacío para cargar el siguiente rubro de la categoría.
  expect(formulario.getByLabelText("Nombre del rubro")).toHaveValue("");
});

test("las especialidades elegidas en el alta se asignan al rubro recién creado", async () => {
  const api = renderPaso();

  fireEvent.click(await screen.findByRole("button", { name: "Agregar rubro sin categoría" }));
  const formulario = within(screen.getByRole("form", { name: "Nuevo rubro sin categoría" }));
  fireEvent.change(formulario.getByLabelText("Nombre del rubro"), { target: { value: "Bastonera" } });
  fireEvent.change(formulario.getByLabelText("Qué se puntúa"), { target: { value: "PERSONA" } });
  fireEvent.click(formulario.getByRole("radio", { name: /Solo nominados/ }));
  fireEvent.change(formulario.getByLabelText("Máximo de nominados por comparsa"), { target: { value: "2" } });
  fireEvent.click(formulario.getByRole("checkbox", { name: "Vestuario" }));
  fireEvent.click(formulario.getByRole("button", { name: "Guardar rubro" }));

  await screen.findByText(/Rubro «Bastonera» creado/);
  expect(api.crearRubro).toHaveBeenCalledWith("e1", "v1", expect.objectContaining({
    nombre: "Bastonera", tipoSujeto: "PERSONA", tipoRubro: "ALEATORIO", nominadosMaximosPorComparsa: 2, categoriaId: null,
  }));
  expect(api.asignarEspecialidadesRubro).toHaveBeenCalledWith("e1", "v1", "r-nuevo", ["esp-vestuario"]);
  const especialidadesFila = within(screen.getByRole("group", { name: "Especialidades que puntúan Bastonera" }));
  expect(especialidadesFila.getByRole("checkbox", { name: "Vestuario" })).toBeChecked();
});

test("cambiar qué se puntúa en un rubro guarda el tipo elegido sin forzarlo a Comparsa o Persona", async () => {
  const actualizarRubro = vi.fn(async (_e, _v, _r, cambios) => ({ ok: true, cuerpo: cambios }));
  renderPaso({
    rubrosIniciales: [
      { id: "r1", nombre: "Traje de reina", codigo: "TRAJE", orden: 1, tipoSujeto: "TRAJE", tipoRubro: "NOMINATIVO", especialidadIds: [] },
    ],
    actualizarRubro,
  });

  const selector = await screen.findByRole("combobox", { name: "Puntúa Traje de reina" });
  expect(selector).toHaveValue("TRAJE");
  fireEvent.change(selector, { target: { value: "CARROZA_REINA" } });

  await waitFor(() => expect(actualizarRubro).toHaveBeenCalledWith("e1", "v1", "r1", { tipoSujeto: "CARROZA_REINA" }));
  expect(await screen.findByText(/ahora puntúa: Carroza de reina/)).toBeVisible();
  expect(selector).toHaveValue("CARROZA_REINA");
});

test("un rubro sin especialidad se marca porque ningún jurado lo puntúa", async () => {
  renderPaso({
    rubrosIniciales: [
      { id: "r1", nombre: "Presentación", codigo: "P", orden: 1, tipoSujeto: "COMPARSA", tipoRubro: "NOMINATIVO", especialidadIds: [] },
      { id: "r2", nombre: "Música", codigo: "M", orden: 2, tipoSujeto: "COMPARSA", tipoRubro: "NOMINATIVO", especialidadIds: ["esp-musica"] },
    ],
  });

  expect(await screen.findByText("Ningún jurado lo puntúa")).toBeVisible();
  expect(screen.getAllByText("Ningún jurado lo puntúa")).toHaveLength(1);
  expect(screen.getByText(/1 sin especialidad/)).toBeVisible();
});

test("solo se ofrece eliminar una categoría vacía", async () => {
  renderPaso({
    categoriasIniciales: [
      { id: "c1", nombre: "Reina", orden: 1 },
      { id: "c2", nombre: "Batería", orden: 2 },
    ],
    rubrosIniciales: [
      { id: "r1", nombre: "Reina de comparsa", codigo: "R", orden: 1, tipoSujeto: "PERSONA", tipoRubro: "NOMINATIVO", categoriaId: "c1", especialidadIds: [] },
    ],
    eliminarCategoriaRubro: vi.fn(),
  });

  await screen.findByRole("region", { name: "Reina" });
  expect(screen.queryByRole("button", { name: "Eliminar categoría Reina" })).toBeNull();
  expect(screen.getByRole("button", { name: "Eliminar categoría Batería" })).toBeVisible();
});
