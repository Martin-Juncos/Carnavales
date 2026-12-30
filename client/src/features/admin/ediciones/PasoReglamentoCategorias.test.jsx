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

test("explica cuándo elegir persona, pareja o grupo y dónde cargar sus nombres", async () => {
  renderPaso();
  fireEvent.click(await screen.findByRole("button", { name: "Agregar rubro sin categoría" }));
  const formulario = within(screen.getByRole("form", { name: "Nuevo rubro sin categoría" }));
  const tipo = formulario.getByLabelText("Qué se puntúa");

  fireEvent.change(tipo, { target: { value: "PERSONA" } });
  expect(formulario.getByText(/Para una figura individual/)).toBeVisible();

  fireEvent.change(tipo, { target: { value: "PAREJA" } });
  expect(formulario.getByText(/abrí «Participantes».*cargá los dos nombres/)).toBeVisible();

  fireEvent.change(tipo, { target: { value: "GRUPO" } });
  expect(formulario.getByText(/tres o más personas.*cargá sus integrantes/)).toBeVisible();
});

test("permite editar la configuración de un rubro desde su categoría", async () => {
  const actualizarRubro = vi.fn(async (_e, _v, _r, cambios) => ({ ok: true, cuerpo: cambios }));
  renderPaso({
    categoriasIniciales: [{ id: "c1", nombre: "Reina", orden: 1 }],
    rubrosIniciales: [{
      id: "r1", codigo: "REINA", nombre: "Reina de Comparsas", orden: 1, categoriaId: "c1",
      tipoSujeto: "PERSONA", tipoRubro: "NOMINATIVO", nominadosMaximosPorComparsa: null,
      evaluable: true, sumaAComparsa: true, nominadosMaximos: null, permiteNoPresentado: true,
      especialidadIds: ["esp-musica"],
    }],
    actualizarRubro,
  });

  const reina = within(await screen.findByRole("region", { name: "Reina" }));
  fireEvent.click(reina.getByRole("button", { name: "Editar rubro Reina de Comparsas" }));
  const dialogo = within(screen.getByRole("dialog", { name: "Editar rubro" }));
  expect(dialogo.getByRole("button", { name: "Cerrar" })).toBeVisible();
  const campoNombre = dialogo.getByLabelText("Nombre del rubro");
  expect(campoNombre).toHaveFocus();
  fireEvent.change(campoNombre, { target: { value: "Reina de Comparsa" } });
  fireEvent.change(dialogo.getByLabelText("Qué se puntúa"), { target: { value: "PAREJA" } });
  fireEvent.click(dialogo.getByRole("radio", { name: /Solo nominados/ }));
  fireEvent.change(dialogo.getByLabelText("Cupo colectivo por comparsa"), { target: { value: "2" } });
  fireEvent.click(dialogo.getByRole("button", { name: "Guardar cambios" }));

  await waitFor(() => expect(actualizarRubro).toHaveBeenCalledWith(
    "e1", "v1", "r1", expect.objectContaining({
      nombre: "Reina de Comparsa",
      tipoSujeto: "PAREJA",
      tipoRubro: "ALEATORIO",
      modalidadCalculo: "ALEATORIO",
      sumaAComparsa: false,
      cupoColectivoPorComparsa: 2,
    }),
  ));
  expect(await reina.findByText("1. Reina de Comparsa")).toBeVisible();
});

test("al crear una categoría se abre el alta de su primer rubro y el rubro queda dentro de ella", async () => {
  const api = renderPaso();

  const alta = within(await screen.findByRole("region", { name: "Nueva categoría" }));
  fireEvent.change(alta.getByLabelText("Nombre de la categoría"), { target: { value: "Reina" } });
  fireEvent.click(alta.getByRole("button", { name: "Agregar categoría" }));

  const grupo = within(await screen.findByRole("region", { name: "Reina" }));
  expect(api.crearCategoriaRubro).toHaveBeenCalledWith("e1", "v1", { nombre: "Reina", orden: 1 });
  expect(grupo.getByText(/Categoría «Reina» creada/)).toBeVisible();

  const formulario = within(grupo.getByRole("form", { name: "Nuevo rubro en Reina" }));
  await waitFor(() => expect(formulario.getByLabelText("Nombre del rubro")).toHaveFocus());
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

test("la numeración de rubros se reinicia en cada categoría", async () => {
  renderPaso({
    categoriasIniciales: [
      { id: "c1", nombre: "Reina", orden: 1 },
      { id: "c2", nombre: "Batería", orden: 2 },
    ],
    rubrosIniciales: [
      { id: "r1", nombre: "Reina de Comparsas", codigo: "R1", orden: 1, tipoSujeto: "PERSONA", tipoRubro: "NOMINATIVO", categoriaId: "c1", especialidadIds: [] },
      { id: "r2", nombre: "Reina del Carnaval", codigo: "R2", orden: 2, tipoSujeto: "PERSONA", tipoRubro: "NOMINATIVO", categoriaId: "c1", especialidadIds: [] },
      { id: "r3", nombre: "Mejor Batería", codigo: "B1", orden: 3, tipoSujeto: "BATERIA", tipoRubro: "NOMINATIVO", categoriaId: "c2", especialidadIds: [] },
    ],
  });

  const reina = within(await screen.findByRole("region", { name: "Reina" }));
  expect(reina.getByText("1. Reina de Comparsas")).toBeVisible();
  expect(reina.getByText("2. Reina del Carnaval")).toBeVisible();

  const bateria = within(await screen.findByRole("region", { name: "Batería" }));
  expect(bateria.getByText("1. Mejor Batería")).toBeVisible();
  expect(bateria.queryByText("3. Mejor Batería")).toBeNull();
});

test.each([["GRUPO", 200], ["PAREJA", 1]])("P33: alta de %s con cupo colectivo independiente", async (tipoSujeto, cupo) => {
  const api = renderPaso();
  fireEvent.click(await screen.findByRole("button", { name: "Agregar rubro sin categoría" }));
  const formulario = within(screen.getByRole("form", { name: "Nuevo rubro sin categoría" }));
  fireEvent.change(formulario.getByLabelText("Nombre del rubro"), { target: { value: "Baile" } });
  fireEvent.change(formulario.getByLabelText("Qué se puntúa"), { target: { value: "PERSONA" } });
  fireEvent.click(formulario.getByRole("radio", { name: /Solo nominados/ }));
  fireEvent.change(formulario.getByLabelText("Máximo de nominados por comparsa"), { target: { value: "4" } });
  fireEvent.change(formulario.getByLabelText("Qué se puntúa"), { target: { value: tipoSujeto } });
  const campo = formulario.getByLabelText("Cupo colectivo por comparsa");
  const guardar = formulario.getByRole("button", { name: "Guardar rubro" });
  for (const value of ["", "0", "1.5", "201"]) {
    fireEvent.change(campo, { target: { value } });
    fireEvent.click(guardar);
    expect(api.crearRubro).not.toHaveBeenCalled();
  }
  fireEvent.change(campo, { target: { value: String(cupo) } });
  fireEvent.click(guardar);
  await screen.findByText(/Rubro «Baile» creado/);
  expect(api.crearRubro.mock.calls[0][2]).toMatchObject({ tipoSujeto, cupoColectivoPorComparsa: cupo });
  expect(api.crearRubro.mock.calls[0][2]).not.toHaveProperty("nominadosMaximosPorComparsa");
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
  expect(actualizarRubro).not.toHaveBeenCalled();

  // Cancelar no modifica ni llama a la API
  fireEvent.click(within(screen.getByRole("dialog", { name: "Cambiar sujeto del rubro" })).getByRole("button", { name: "Cancelar" }));
  expect(actualizarRubro).not.toHaveBeenCalled();
  expect(selector).toHaveValue("TRAJE");

  // Confirmar ejecuta la actualización
  fireEvent.change(selector, { target: { value: "CARROZA_REINA" } });
  fireEvent.click(within(screen.getByRole("dialog", { name: "Cambiar sujeto del rubro" })).getByRole("button", { name: "Confirmar cambio" }));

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

test("soporta jerarquía padre-hijo, tipoRubro Fijo (null), puestosPremiados y oculta especialidades en rubros padre", async () => {
  const api = renderPaso({
    rubrosIniciales: [
      { id: "r-padre", nombre: "Escuadras", codigo: "ESC", orden: 1, tipoSujeto: "COMPARSA", tipoRubro: null, padreId: null, puestosPremiados: 1, especialidadIds: [] },
      { id: "r-hijo", nombre: "Coreografía", codigo: "COR", orden: 2, tipoSujeto: "COMPARSA", tipoRubro: null, padreId: "r-padre", puestosPremiados: 1, especialidadIds: ["esp-vestuario"] },
    ],
  });

  await screen.findByText("Agrupa sub-rubros (suma hijos)");
  expect(screen.getByText(/Sub-rubro de.*Escuadras/)).toBeVisible();
  // Un rubro padre con sub-rubros no muestra alerta de "Ningún jurado lo puntúa" ni checkboxes de especialidad.
  expect(screen.queryByText("Ningún jurado lo puntúa")).toBeNull();
  const grupoPadreEsp = screen.getByRole("group", { name: "Especialidades que puntúan Escuadras" });
  expect(within(grupoPadreEsp).getByText("Se calcula sumando sus sub-rubros.")).toBeVisible();
  expect(within(grupoPadreEsp).queryByRole("checkbox")).toBeNull();
  expect(screen.getByRole("group", { name: "Especialidades que puntúan Coreografía" })).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "Agregar rubro sin categoría" }));
  const formulario = within(screen.getByRole("form", { name: "Nuevo rubro sin categoría" }));
  fireEvent.change(formulario.getByLabelText("Nombre del rubro"), { target: { value: "Reina del Carnaval" } });
  fireEvent.change(formulario.getByLabelText("Qué se puntúa"), { target: { value: "PERSONA" } });
  fireEvent.click(formulario.getByRole("radio", { name: /Rubro fijo/ }));
  fireEvent.change(formulario.getByLabelText("Modalidad de cálculo"), { target: { value: "FIJO_INDIVIDUAL" } });
  expect(formulario.getByText(/Promedio de noches válidas/)).toBeVisible();
  expect(formulario.getByLabelText(/Reina Infantil/)).not.toBeChecked();
  fireEvent.change(formulario.getByLabelText(/^Puestos premiados/), { target: { value: "3" } });
  fireEvent.click(formulario.getByRole("button", { name: "Guardar rubro" }));

  await screen.findByText(/Rubro «Reina del Carnaval» creado/);
  expect(api.crearRubro).toHaveBeenCalledWith("e1", "v1", expect.objectContaining({
    nombre: "Reina del Carnaval",
    tipoRubro: null,
    modalidadCalculo: "FIJO_INDIVIDUAL",
    puestosPremiados: 3,
  }));
});

test("permite crear una categoría infantil explícita y hereda sumaAComparsa false en subrubros", async () => {
  const api = renderPaso({
    categoriasIniciales: [{ id: "cat-men", nombre: "Semillero", orden: 1, esInfantil: true }],
    rubrosIniciales: [
      { id: "r-inf", nombre: "Reina Infantil", codigo: "RI", orden: 1, tipoSujeto: "PERSONA", tipoRubro: "NOMINATIVO", modalidadCalculo: "FIJO_INDIVIDUAL", sumaAComparsa: false, categoriaId: "cat-men", padreId: null, especialidadIds: [] },
    ],
  });

  const alta = within(await screen.findByRole("region", { name: "Nueva categoría" }));
  fireEvent.change(alta.getByLabelText("Nombre de la categoría"), { target: { value: "Menores" } });
  fireEvent.click(alta.getByLabelText(/Categoría infantil/i));
  fireEvent.click(alta.getByRole("button", { name: "Agregar categoría" }));

  await waitFor(() => expect(api.crearCategoriaRubro).toHaveBeenCalledWith(
    "e1", "v1", { nombre: "Menores", orden: 2, esInfantil: true },
  ));

  fireEvent.click(screen.getByRole("button", { name: "Agregar rubro en Semillero" }));
  const form = within(screen.getByRole("form", { name: "Nuevo rubro en Semillero" }));
  fireEvent.change(form.getByLabelText("Nombre del rubro"), { target: { value: "Traje 1" } });
  fireEvent.change(form.getByLabelText("Rubro padre (opcional)"), { target: { value: "r-inf" } });
  expect(form.getByText(/no suman al puntaje general de la comparsa/i)).toBeVisible();
  fireEvent.click(form.getByRole("button", { name: "Guardar rubro" }));

  await waitFor(() => expect(api.crearRubro).toHaveBeenCalledWith("e1", "v1", expect.objectContaining({
    nombre: "Traje 1",
    padreId: "r-inf",
    sumaAComparsa: false,
  })));
});
