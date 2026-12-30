/*
 * Plantilla Goya 2027: confirmación, recarga, resumen y modalidades pendientes.
 * Depende de PasoReglamento, Testing Library y vitest.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { PasoReglamento } from "./PasoReglamento.jsx";

const edicion = { id: "e1", nombre: "Carnaval", anio: 2027, estado: "CONFIGURING" };
const versionBorrador = { id: "v1", numero: 1, estado: "BORRADOR" };
const resumen = { categorias: 4, rubrosGenerales: 7, subrubros: 24, individuales: 13, aleatorios: 8, infantiles: 9, adicionales: 0, especialidades: 3 };
const aplicar = "Aplicar plantilla Goya (proyecto 2027)";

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
  const boton = await screen.findByRole("button", { name: aplicar });

  fireEvent.click(boton);
  const dialogo = within(screen.getByRole("dialog", { name: "Aplicar plantilla Goya" }));
  expect(api.aplicarPlantillaGoya).not.toHaveBeenCalled();
  fireEvent.click(dialogo.getByRole("button", { name: "Cancelar" }));
  expect(api.aplicarPlantillaGoya).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: aplicar }));
  fireEvent.click(within(screen.getByRole("dialog", { name: "Aplicar plantilla Goya" })).getByRole("button", { name: "Aplicar plantilla" }));

  await waitFor(() => expect(api.aplicarPlantillaGoya).toHaveBeenCalledWith("e1", "v1"));
  expect(await screen.findByText("Plantilla Goya aplicada. Podés editar rubros y categorías hasta publicar.")).toBeVisible();
  expect(await screen.findByText(/Categorías: 4.*Rubros generales: 7.*Subrubros: 24/)).toBeVisible();
  expect(screen.getByText(/9 rubros infantiles se cargaron como fijos individuales sin aporte/i)).toBeVisible();
  expect(screen.queryByText(/A revisar/)).toBeNull();
  await waitFor(() => expect(api.listarRubros).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(api.listarCategoriasRubro).toHaveBeenCalledTimes(2));
  expect(screen.queryByRole("button", { name: aplicar })).toBeNull();
});

test("un 409 de versión no borrador muestra el error y no simula éxito", async () => {
  const api = renderPaso({
    respuesta: { ok: false, status: 409, cuerpo: { error: "version_no_borrador" } },
  });
  fireEvent.click(await screen.findByRole("button", { name: aplicar }));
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
  fireEvent.click(await screen.findByRole("button", { name: aplicar }));
  fireEvent.click(within(screen.getByRole("dialog", { name: "Aplicar plantilla Goya" })).getByRole("button", { name: "Aplicar plantilla" }));

  expect(await screen.findByText(/La plantilla Goya ya estaba aplicada; se recargaron rubros/)).toBeVisible();
  expect(await screen.findByRole("button", { name: aplicar })).toBeVisible();
  expect(api.listarRubros).toHaveBeenCalledTimes(2);
});

test("sin borrador editable no se ofrece la plantilla", async () => {
  renderPaso({ version: { ...versionBorrador, estado: "CONGELADA" } });
  await screen.findByText(/rubro/);
  expect(screen.queryByRole("button", { name: aplicar })).toBeNull();
});

test("editar un rubro infantil 2027 mantiene sumaAComparsa en false y no permite FIJO_GENERAL", async () => {
  const actualizarRubro = vi.fn(async (_e, _v, _r, cambios) => ({
    ok: true,
    cuerpo: { id: "r-inf", ...cambios },
  }));
  const api = {
    listarRubros: vi.fn(async () => ({
      ok: true,
      cuerpo: {
        items: [{
          id: "r-inf",
          codigo: "bailarina_infantil",
          nombre: "Mejor Bailarina Infantil",
          tipoSujeto: "PERSONA",
          tipoRubro: "NOMINATIVO",
          modalidadCalculo: "FIJO_INDIVIDUAL",
          sumaAComparsa: false,
          reinaInfantil: false,
          orden: 1,
          categoriaId: "cat-inf",
          padreId: null,
          puestosPremiados: 1,
          especialidadIds: ["esp1"],
        }],
      },
    })),
    listarCategoriasRubro: vi.fn(async () => ({
      ok: true,
      cuerpo: { items: [{ id: "cat-inf", nombre: "Categoría infantil", orden: 1, esInfantil: true }] },
    })),
    actualizarRubro,
    asignarEspecialidadesRubro: vi.fn(async () => ({ ok: true, cuerpo: {} })),
  };
  render(<PasoReglamento
    edicion={edicion}
    versionActiva={versionBorrador}
    especialidades={[{ id: "esp1", nombre: "Baile", codigo: "GOYA_CORE" }]}
    api={api}
  />);

  fireEvent.click(await screen.findByRole("button", { name: /Editar rubro Mejor Bailarina Infantil/i }));
  const dialogo = within(await screen.findByRole("dialog", { name: "Editar rubro" }));
  const selector = dialogo.getByRole("combobox", { name: "Modalidad de cálculo" });
  expect(within(selector).queryByRole("option", { name: "Fijo general" })).toBeNull();
  expect(dialogo.getByText(/no suman al puntaje general de la comparsa/i)).toBeVisible();

  fireEvent.click(dialogo.getByRole("button", { name: "Guardar cambios" }));
  await waitFor(() => expect(actualizarRubro).toHaveBeenCalledTimes(1));
  expect(actualizarRubro.mock.calls[0][3].sumaAComparsa).toBe(false);
  expect(actualizarRubro.mock.calls[0][3].modalidadCalculo).toBe("FIJO_INDIVIDUAL");
});

test("identifica categorías infantiles por esInfantil aunque el nombre no diga infantil", async () => {
  const crearRubro = vi.fn(async (_e, _v, cuerpo) => ({
    ok: true,
    cuerpo: { id: "r-new", ...cuerpo, especialidadIds: [] },
  }));
  const actualizarRubro = vi.fn(async (_e, _v, _r, cambios) => ({
    ok: true,
    cuerpo: { id: "r-gen", ...cambios },
  }));
  const api = {
    listarRubros: vi.fn(async () => ({
      ok: true,
      cuerpo: {
        items: [{
          id: "r-gen",
          codigo: "GENERAL",
          nombre: "Coreografía",
          tipoSujeto: "COMPARSA",
          tipoRubro: "NOMINATIVO",
          modalidadCalculo: "FIJO_GENERAL",
          sumaAComparsa: true,
          reinaInfantil: false,
          orden: 1,
          categoriaId: "cat-may",
          padreId: null,
          puestosPremiados: 1,
          especialidadIds: ["esp1"],
        }],
      },
    })),
    listarCategoriasRubro: vi.fn(async () => ({
      ok: true,
      cuerpo: {
        items: [
          { id: "cat-may", nombre: "Mayores", orden: 1, esInfantil: false },
          { id: "cat-men", nombre: "Menores 2027", orden: 2, esInfantil: true },
        ],
      },
    })),
    crearRubro,
    actualizarRubro,
    asignarEspecialidadesRubro: vi.fn(async () => ({ ok: true, cuerpo: {} })),
  };
  render(<PasoReglamento
    edicion={edicion}
    versionActiva={versionBorrador}
    especialidades={[{ id: "esp1", nombre: "Baile", codigo: "GOYA_CORE" }]}
    api={api}
  />);

  const grupoMenores = within(await screen.findByRole("region", { name: "Menores 2027" }));
  expect(grupoMenores.getByText(/Infantil · no suma a comparsa/)).toBeVisible();

  // Alta con modalidad pendiente en categoría infantil envía sumaAComparsa: false.
  fireEvent.click(grupoMenores.getByRole("button", { name: "Agregar rubro en Menores 2027" }));
  const form = within(grupoMenores.getByRole("form", { name: "Nuevo rubro en Menores 2027" }));
  expect(within(form.getByRole("combobox", { name: "Modalidad de cálculo" })).queryByRole("option", { name: "Fijo general" })).toBeNull();
  fireEvent.change(form.getByLabelText("Nombre del rubro"), { target: { value: "Pasista menor" } });
  fireEvent.change(form.getByRole("combobox", { name: "Modalidad de cálculo" }), { target: { value: "" } });
  fireEvent.click(form.getByRole("button", { name: "Guardar rubro" }));
  await waitFor(() => expect(crearRubro).toHaveBeenCalledTimes(1));
  expect(crearRubro.mock.calls[0][2].sumaAComparsa).toBe(false);
  expect(crearRubro.mock.calls[0][2].modalidadCalculo).toBe(null);

  // Mover un FIJO_GENERAL a categoría infantil cambia modalidad y sumaAComparsa.
  const grupoMayores = within(screen.getByRole("region", { name: "Mayores" }));
  fireEvent.click(grupoMayores.getByRole("button", { name: /Editar rubro Coreografía/i }));
  const dialogo = within(await screen.findByRole("dialog", { name: "Editar rubro" }));
  fireEvent.change(dialogo.getByLabelText("Categoría"), { target: { value: "cat-men" } });
  fireEvent.click(dialogo.getByRole("button", { name: "Guardar cambios" }));
  await waitFor(() => expect(actualizarRubro).toHaveBeenCalledTimes(1));
  expect(actualizarRubro.mock.calls[0][3].modalidadCalculo).toBe("FIJO_INDIVIDUAL");
  expect(actualizarRubro.mock.calls[0][3].sumaAComparsa).toBe(false);
});

test("en una edición GOYA_2027_V2_3 ofrece aplicar Plantilla Goya 2027 V2.3 y resume 12/11/11", async () => {
  const edicionV23 = {
    ...edicion,
    versionMotor: "GOYA_2027_V2_3",
    versionPlantilla: "GOYA_2027_V2_3",
  };
  const resumenV23 = {
    categorias: 4,
    rubrosGenerales: 7,
    subrubros: 24,
    individuales: 12,
    aleatorios: 11,
    infantiles: 11,
    premiaciones: 36,
    adicionales: 0,
    especialidades: 3,
  };
  let rubros = [];
  const api = {
    listarRubros: vi.fn(async () => ({ ok: true, cuerpo: { items: rubros } })),
    listarCategoriasRubro: vi.fn(async () => ({ ok: true, cuerpo: { items: [] } })),
    aplicarPlantillaGoya: vi.fn(async () => {
      rubros = [{ id: "r1", nombre: "Coreografía", orden: 1 }];
      return { ok: true, status: 200, cuerpo: { aplicada: true, resumen: resumenV23 } };
    }),
  };
  render(<PasoReglamento
    edicion={edicionV23}
    versionActiva={versionBorrador}
    especialidades={[]}
    api={api}
    soloLectura={false}
  />);

  const boton = await screen.findByRole("button", { name: "Aplicar plantilla Goya 2027 V2.3" });
  fireEvent.click(boton);
  fireEvent.click(within(screen.getByRole("dialog", { name: "Aplicar plantilla Goya 2027 V2.3" })).getByRole("button", { name: "Aplicar plantilla" }));

  await waitFor(() => expect(api.aplicarPlantillaGoya).toHaveBeenCalledWith("e1", "v1"));
  expect(await screen.findByText(/Fijos individuales: 12 · Aleatorios: 11 · Infantiles: 11/)).toBeVisible();
  expect(screen.getByText(/11 rubros infantiles quedaron como fijos individuales sin aporte/i)).toBeVisible();
  expect(screen.getByText(/60\/60\/60/)).toBeVisible();
});
