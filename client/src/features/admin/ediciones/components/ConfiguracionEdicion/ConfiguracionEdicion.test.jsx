import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { crearClienteApi } from "../../../../../shared/api/cliente-api.js";
import { ConfiguracionEdicion } from "./ConfiguracionEdicion.jsx";
import { PanelEdiciones } from "../PanelEdiciones/PanelEdiciones.jsx";

const ediciones = [
  { id: "e1", nombre: "Carnaval", anio: 2027, estado: "CONFIGURING" },
  { id: "e2", nombre: "Carnaval", anio: 2026, estado: "CONFIGURING" },
];

test("deleting an edition requires confirmation and leaves the row visible on conflict", async () => {
  const edicion = { ...ediciones[0], estado: "OPEN", version: { numero: 2, estado: "PUBLICADA" } };
  const borrar = vi.fn()
    .mockResolvedValueOnce(Response.json({ mensaje: "La edición tiene configuración." }, { status: 409 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  render(<PanelEdiciones api={crearClienteApi((url, opciones) => opciones.method === "DELETE"
    ? borrar(url, opciones) : Promise.resolve(Response.json({ items: [edicion] })))} />);
  const abrir = () => {
    fireEvent.click(screen.getByRole("button", { name: "Más opciones de Carnaval 2027" }));
    fireEvent.click(screen.getByRole("button", { name: "Eliminar definitivamente Carnaval 2027" }));
  };
  await screen.findByRole("button", { name: "Más opciones de Carnaval 2027" });
  abrir();
  const modal = () => within(screen.getByRole("dialog", { name: "Eliminar edición" }));
  expect(modal().getByText(/Carnaval 2027/)).toBeVisible();
  fireEvent.click(modal().getByRole("button", { name: "Cancelar" }));
  expect(borrar).not.toHaveBeenCalled();
  abrir();
  fireEvent.click(modal().getByRole("button", { name: "Confirmar eliminación" }));
  expect(borrar).not.toHaveBeenCalled();
  const definitiva = () => within(screen.getByRole("dialog", { name: "Eliminar definitivamente la edición" }));
  expect(definitiva().getByText(/no se puede deshacer/i)).toBeVisible();
  fireEvent.click(definitiva().getByRole("button", { name: "Eliminar edición" }));
  expect(await definitiva().findByRole("alert")).toHaveTextContent("La edición tiene configuración.");
  fireEvent.click(definitiva().getByRole("button", { name: "Volver" }));
  expect(screen.queryByRole("dialog", { name: "Eliminar definitivamente la edición" })).toBeNull();
  fireEvent.click(modal().getByRole("button", { name: "Cancelar" }));
  abrir();
  fireEvent.click(modal().getByRole("button", { name: "Confirmar eliminación" }));
  fireEvent.click(definitiva().getByRole("button", { name: "Eliminar edición" }));
  await screen.findByText("Edición eliminada.");
  expect(screen.queryByRole("button", { name: "Administrar evento Carnaval 2027" })).toBeNull();
  expect(borrar).toHaveBeenLastCalledWith("/api/admin/ediciones/e1", expect.objectContaining({
    method: "DELETE", credentials: "same-origin",
    body: JSON.stringify({ confirmar: true }),
  }));
});

function preparar() {
  const colecciones = new Map();
  const fetch = vi.fn(async (url, opciones) => {
    if (url === "/api/admin/ediciones") return Response.json({ items: ediciones });
    const items = colecciones.get(url) ?? [];
    if (opciones.method === "GET") return Response.json({ items });
    const item = { ...JSON.parse(opciones.body), id: `nuevo-${items.length}`, estado: "DRAFT", activa: true };
    colecciones.set(url, [...items, item]);
    return Response.json(item, { status: 201 });
  });
  return { fetch, api: crearClienteApi(fetch) };
}

async function configurar(anio) {
  fireEvent.click(await screen.findByRole("button", { name: `Administrar evento Carnaval ${anio}` }));
  return within(await screen.findByRole("region", { name: `Carnaval ${anio}` }));
}

function escribir(seccion, etiqueta, value) {
  fireEvent.change(seccion.getByLabelText(etiqueta), { target: { value } });
}

test("creates a night under the selected edition and reloads it without leaking to another edition", async () => {
  const { api, fetch } = preparar();
  const vista = () => render(<PanelEdiciones api={api} />);
  const primera = vista();
  const noches = within((await configurar(2027)).getByRole("region", { name: "Noches" }));
  await noches.findByText("Todavía no hay noches en esta edición.");
  escribir(noches, "Nombre", "Primera noche");
  expect(noches.queryByRole("spinbutton", { name: "Orden" })).toBeNull();
  expect(noches.queryByLabelText("Cuenta para puntaje")).toBeNull();
  fireEvent.click(noches.getByRole("button", { name: "Agregar noche" }));
  expect(await noches.findByRole("cell", { name: "Primera noche" })).toBeVisible();
  expect(fetch).toHaveBeenCalledWith("/api/admin/ediciones/e1/noches", expect.objectContaining({
    method: "POST", credentials: "same-origin",
    body: JSON.stringify({ nombre: "Primera noche", orden: 1, tipo: "COMPETENCIA", cuentaParaPuntaje: true }),
  }));
  primera.unmount();
  vista();
  const recargada = within((await configurar(2027)).getByRole("region", { name: "Noches" }));
  expect(await recargada.findByRole("cell", { name: "Primera noche" })).toBeVisible();
  escribir(recargada, "Nombre", "Noche inaugural");
  fireEvent.click(recargada.getByRole("button", { name: "Agregar noche" }));
  expect(await recargada.findByRole("cell", { name: "Noche inaugural" })).toBeVisible();
  expect(within(recargada.getByRole("row", { name: /Noche inaugural/ })).getByRole("cell", { name: "2" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /Volver a mis eventos/ }));
  const otra = await configurar(2026);
  await otra.findByText("Todavía no hay noches en esta edición.");
  expect(otra.queryByText("Primera noche")).toBeNull();
});

test("creates specialties with automatic order using the edition-scoped endpoint", async () => {
  const { api, fetch } = preparar();
  render(<PanelEdiciones api={api} />);
  const especialidades = within((await configurar(2026)).getByRole("region", { name: "Especialidades" }));
  await especialidades.findByText("Todavía no hay especialidades en esta edición.");
  escribir(especialidades, "Nombre", "Baíle escénico");
  expect(especialidades.queryByRole("textbox", { name: "Código" })).toBeNull();
  expect(especialidades.queryByRole("spinbutton", { name: "Orden" })).toBeNull();
  fireEvent.click(especialidades.getByRole("button", { name: "Agregar especialidad" }));
  expect(await especialidades.findByRole("cell", { name: "BAILE-ESCENICO" })).toBeVisible();
  expect(fetch).toHaveBeenCalledWith("/api/admin/ediciones/e2/especialidades", expect.objectContaining({
    method: "POST", body: JSON.stringify({ nombre: "Baíle escénico", orden: 1, codigo: "BAILE-ESCENICO" }),
  }));
  escribir(especialidades, "Nombre", "Baile escénico");
  fireEvent.click(especialidades.getByRole("button", { name: "Agregar especialidad" }));
  expect(await especialidades.findByRole("cell", { name: "BAILE-ESCENICO-2" })).toBeVisible();
  expect(fetch).toHaveBeenLastCalledWith("/api/admin/ediciones/e2/especialidades", expect.objectContaining({
    method: "POST", body: JSON.stringify({ nombre: "Baile escénico", orden: 2, codigo: "BAILE-ESCENICO-2" }),
  }));
});

test("shows and retries a failed regulation-version lookup instead of claiming there is no version", async () => {
  let llamadasVersiones = 0;
  render(<PanelEdiciones api={{
    listarEdiciones: async () => ({ ok: true, cuerpo: { items: [ediciones[0]] } }),
    listarVersionesEdicion: async () => {
      llamadasVersiones += 1;
      return { ok: false, cuerpo: { mensaje: "No se pudo consultar el borrador." } };
    },
    listarNochesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
    listarEspecialidadesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
    listarComparsas: async () => ({ ok: true, cuerpo: { items: [] } }),
  }} />);

  const seccion = await configurar(2027);
  expect(await seccion.findByRole("alert")).toHaveTextContent("No se pudo consultar el borrador.");
  expect(seccion.getByRole("button", { name: "Reintentar carga del reglamento" })).toBeEnabled();

  fireEvent.click(seccion.getByRole("button", { name: "Reintentar carga del reglamento" }));
  await waitFor(() => expect(llamadasVersiones).toBeGreaterThanOrEqual(2));
});

test("replaces summary-only regulation metadata with the version id returned by the versions endpoint", async () => {
  const edicionConVersionSinId = {
    ...ediciones[0],
    version: { numero: 1, estado: "BORRADOR" },
  };
  render(<PanelEdiciones api={{
    listarEdiciones: async () => ({ ok: true, cuerpo: { items: [edicionConVersionSinId] } }),
    listarVersionesEdicion: async () => ({
      ok: true, cuerpo: { items: [{ id: "v1", numero: 1, estado: "BORRADOR" }] },
    }),
    listarNochesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
    listarEspecialidadesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
    listarComparsas: async () => ({ ok: true, cuerpo: { items: [] } }),
    listarRubros: async () => ({ ok: true, cuerpo: { items: [] } }),
    listarCategoriasRubro: async () => ({ ok: true, cuerpo: { items: [] } }),
    obtenerEscala: async () => ({ ok: true, cuerpo: { minimo: 1, maximo: 5 } }),
    obtenerChecklistPublicacion: async () => ({ ok: true, cuerpo: { publicable: true, bloqueantes: [], advertencias: [] } }),
    obtenerVistaPreviaVersion: async () => ({ ok: true, cuerpo: { grupos: [] } }),
    publicarVersion: async () => ({ ok: true, cuerpo: { id: "v1", numero: 1, estado: "PUBLICADA" } }),
  }} />);

  const seccion = await configurar(2027);
  fireEvent.click(seccion.getByRole("button", { name: /Categorías y rubros/ }));
  expect(await seccion.findByRole("region", { name: "Rubros por categoría" })).toBeVisible();
  expect(seccion.queryByText("Esta edición todavía no tiene una versión de reglamento disponible.")).toBeNull();

  fireEvent.click(seccion.getByRole("button", { name: /Planilla y apertura/ }));
  expect(await seccion.findByText("Lista para abrir")).toBeVisible();
});

test("retries a failed list and preserves the form when the API rejects a write", async () => {
  // Falla en todas las llamadas hasta que el administrador pulsa Reintentar.
  let fallar = true;
  const listarNochesEdicion = vi.fn(async () => (fallar
    ? { ok: false, cuerpo: { mensaje: "No se pudo consultar la edición." } }
    : { ok: true, cuerpo: { items: [] } }));
  render(<PanelEdiciones api={{
    listarEdiciones: async () => ({ ok: true, cuerpo: { items: ediciones } }),
    listarNochesEdicion,
    listarEspecialidadesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
    crearNocheEdicion: async () => ({ ok: false, cuerpo: { mensaje: "Ese orden ya existe." } }),
  }} />);
  const noches = within((await configurar(2027)).getByRole("region", { name: "Noches" }));
  expect(await noches.findByRole("alert")).toHaveTextContent("No se pudo consultar la edición.");
  fallar = false;
  fireEvent.click(noches.getByRole("button", { name: "Reintentar" }));
  await noches.findByText("Todavía no hay noches en esta edición.");
  escribir(noches, "Nombre", "Primera noche");
  fireEvent.click(noches.getByRole("button", { name: "Agregar noche" }));
  expect(await noches.findByRole("alert")).toHaveTextContent("Ese orden ya existe.");
  expect(noches.getByLabelText("Nombre")).toHaveValue("Primera noche");
});

test("a CLOSED edition renders Cerrada, hides operational add forms, and keeps deletion available", async () => {
  const cerrada = { id: "e-closed", nombre: "Carnaval", anio: 2027, estado: "CLOSED", cerradaEn: "2026-11-24T12:00:00Z" };
  render(<PanelEdiciones api={{
    listarEdiciones: async () => ({ ok: true, cuerpo: { items: [cerrada] } }),
    listarNochesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
    listarEspecialidadesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
    eliminarEdicion: vi.fn(),
  }} />);
  expect(await screen.findByText("Cerrada")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Más opciones de Carnaval 2027" }));
  expect(screen.getByRole("button", { name: "Eliminar definitivamente Carnaval 2027" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Más opciones de Carnaval 2027" }));
  const seccion = await configurar(2027);
  await seccion.findByText("Cerrada.");
  expect(seccion.queryByRole("button", { name: "Agregar noche" })).toBeNull();
  expect(seccion.queryByRole("button", { name: "Agregar especialidad" })).toBeNull();
});

test("stepper opens Categorías y rubros, applies fixed scale 1-5, creates a rubro, and assigns a specialty", async () => {
  const edicionConVersion = {
    id: "e1", nombre: "Carnaval", anio: 2027, estado: "CONFIGURING",
    version: { id: "v1", numero: 1, estado: "BORRADOR" },
  };
  let rubros = [];
  let escala = null;
  const crearRubro = vi.fn(async (_e, _v, cuerpo) => {
    const nuevo = { ...cuerpo, id: "r1", especialidadIds: [] };
    rubros = [...rubros, nuevo];
    return { ok: true, cuerpo: nuevo };
  });
  const asignarEspecialidadesRubro = vi.fn(async (_e, _v, _r, ids) => {
    rubros = rubros.map((r) => ({ ...r, especialidadIds: ids }));
    return { ok: true, cuerpo: { especialidadIds: ids } };
  });
  const guardarEscala = vi.fn(async (_e, _v, minimo, maximo) => {
    escala = { minimo, maximo };
    return { ok: true, cuerpo: escala };
  });

  render(<PanelEdiciones api={{
    listarEdiciones: async () => ({ ok: true, cuerpo: { items: [edicionConVersion] } }),
    listarNochesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
    listarEspecialidadesEdicion: async () => ({ ok: true, cuerpo: { items: [{ id: "esp1", nombre: "Batería", codigo: "BATERIA", orden: 1, activa: true }] } }),
    listarVersionesEdicion: async () => ({ ok: true, cuerpo: { items: [edicionConVersion.version] } }),
    listarRubros: async () => ({ ok: true, cuerpo: { items: rubros } }),
    obtenerEscala: async () => ({ ok: true, cuerpo: escala }),
    crearRubro,
    asignarEspecialidadesRubro,
    guardarEscala,
  }} />);

  const seccion = await configurar(2027);
  fireEvent.click(seccion.getByRole("button", { name: /Categorías y rubros/ }));

  const regionRubros = within(await seccion.findByRole("region", { name: "Rubros por categoría" }));
  expect(regionRubros.getByText("Escala fija: 1 a 5")).toBeVisible();
  expect(regionRubros.queryByLabelText(/escala/i)).toBeNull();
  expect(guardarEscala).toHaveBeenCalledWith("e1", "v1", 1, 5);

  fireEvent.click(await regionRubros.findByRole("button", { name: "Agregar rubro sin categoría" }));
  fireEvent.change(regionRubros.getByLabelText("Nombre del rubro"), { target: { value: "Batería de comparsa" } });
  fireEvent.change(regionRubros.getByLabelText("Qué se puntúa"), { target: { value: "BATERIA" } });
  fireEvent.click(regionRubros.getByRole("button", { name: "Guardar rubro" }));
  expect(await regionRubros.findByText(/Rubro «Batería de comparsa» creado/)).toBeVisible();
  expect(regionRubros.getByText("1. Batería de comparsa")).toBeVisible();
  expect(crearRubro).toHaveBeenCalledWith("e1", "v1", expect.objectContaining({
    nombre: "Batería de comparsa",
    tipoSujeto: "BATERIA",
    tipoRubro: "NOMINATIVO",
  }));

  const especialidadesRubro = within(regionRubros.getByRole("group", { name: "Especialidades que puntúan Batería de comparsa" }));
  fireEvent.click(especialidadesRubro.getByRole("checkbox", { name: "Batería" }));
  expect(asignarEspecialidadesRubro).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole("dialog", { name: "Cambiar especialidades del rubro" })).getByRole("button", { name: "Cancelar" }));
  expect(asignarEspecialidadesRubro).not.toHaveBeenCalled();

  fireEvent.click(especialidadesRubro.getByRole("checkbox", { name: "Batería" }));
  const modalEspecialidad = within(screen.getByRole("dialog", { name: "Cambiar especialidades del rubro" }));
  fireEvent.click(modalEspecialidad.getByRole("button", { name: "Confirmar cambio" }));
  await seccion.findByText(/Especialidades actualizadas/);
  expect(asignarEspecialidadesRubro).toHaveBeenCalledWith("e1", "v1", "r1", ["esp1"]);
});

test("edita noches y especialidades desde un modal", async () => {
  const actualizarNocheEdicion = vi.fn(async (_id, nocheId, cuerpo) => ({
    ok: true,
    cuerpo: {
      id: nocheId, orden: 1, nombre: cuerpo.nombre, fecha: cuerpo.fecha,
      tipo: cuerpo.tipo, cuentaParaPuntaje: cuerpo.cuentaParaPuntaje, estado: "DRAFT",
    },
  }));
  const actualizarEspecialidadEdicion = vi.fn(async (_id, especialidadId, cuerpo) => ({
    ok: true, cuerpo: { id: especialidadId, orden: 1, ...cuerpo },
  }));

  render(<ConfiguracionEdicion
    edicion={{ id: "e1", nombre: "Carnaval", anio: 2027, estado: "CONFIGURING" }}
    alVolver={() => {}}
    api={{
      listarNochesEdicion: async () => ({
        ok: true,
        cuerpo: {
          items: [{
            id: "n1", orden: 1, nombre: "Noche 01", fecha: "2027-02-06",
            tipo: "COMPETENCIA", cuentaParaPuntaje: true, estado: "DRAFT",
          }],
        },
      }),
      listarEspecialidadesEdicion: async () => ({
        ok: true,
        cuerpo: { items: [{ id: "esp1", orden: 1, nombre: "Batería", codigo: "BATERIA", activa: true }] },
      }),
      actualizarNocheEdicion,
      actualizarEspecialidadEdicion,
      listarComparsas: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarRubros: async () => ({ ok: true, cuerpo: { items: [] } }),
    }}
  />);

  const noches = within(await screen.findByRole("region", { name: "Listado de noches" }));
  expect(noches.getByRole("cell", { name: "06/02/2027" })).toBeVisible();
  fireEvent.click(noches.getByRole("button", { name: "Editar" }));
  let dialogo = within(screen.getByRole("dialog", { name: "Editar noche" }));
  expect(dialogo.queryByLabelText("Cuenta para puntaje")).toBeNull();
  fireEvent.change(dialogo.getByLabelText("Nombre"), { target: { value: "Noche inaugural" } });
  fireEvent.change(dialogo.getByLabelText("Fecha (opcional)"), { target: { value: "2027-02-07" } });
  fireEvent.change(dialogo.getByLabelText("Tipo"), { target: { value: "PREMIACION" } });
  fireEvent.click(dialogo.getByRole("button", { name: "Guardar cambios" }));

  expect(await screen.findByText(/Se actualizó «Noche inaugural»/)).toBeVisible();
  expect(actualizarNocheEdicion).toHaveBeenCalledWith("e1", "n1", {
    nombre: "Noche inaugural", tipo: "PREMIACION", cuentaParaPuntaje: true, fecha: "2027-02-07",
  });

  const especialidades = within(screen.getByRole("region", { name: "Listado de especialidades" }));
  fireEvent.click(especialidades.getByRole("button", { name: "Editar" }));
  dialogo = within(screen.getByRole("dialog", { name: "Editar especialidad" }));
  fireEvent.change(dialogo.getByLabelText("Código"), { target: { value: "J3" } });
  fireEvent.click(dialogo.getByLabelText("Activa"));
  fireEvent.click(dialogo.getByRole("button", { name: "Guardar cambios" }));

  expect(await screen.findByText(/Se actualizó «Batería»/)).toBeVisible();
  expect(actualizarEspecialidadEdicion).toHaveBeenCalledWith("e1", "esp1", {
    nombre: "Batería", codigo: "J3", activa: false,
  });
});

test("crea una versión nueva desde la publicada sin tocar la anterior", async () => {
  let versiones = [{ id: "v1", numero: 1, estado: "PUBLICADA" }];
  const crearVersionDesdePublicada = vi.fn(async () => {
    versiones = [...versiones, { id: "v2", numero: 2, estado: "BORRADOR" }];
    return { ok: true, cuerpo: { id: "v2", numero: 2, estado: "BORRADOR", copiadaDe: "v1" } };
  });
  render(<ConfiguracionEdicion
    edicion={{
      id: "e1", nombre: "Carnaval", anio: 2027, estado: "OPEN",
      version: { id: "v1", numero: 1, estado: "PUBLICADA" },
    }}
    alVolver={() => {}}
    api={{
      listarNochesEdicion: async () => ({
        ok: true,
        cuerpo: { items: [{ id: "n1", orden: 1, nombre: "Noche 01", tipo: "COMPETENCIA", estado: "DRAFT" }] },
      }),
      listarEspecialidadesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarVersionesEdicion: async () => ({ ok: true, cuerpo: { items: versiones } }),
      crearVersionDesdePublicada,
    }}
  />);

  const boton = await screen.findByRole("button", { name: "Crear versión nueva para corregir" });
  fireEvent.click(boton);
  const modal = within(screen.getByRole("dialog", { name: "Crear versión nueva del reglamento" }));
  expect(modal.getByText(/La publicada queda intacta/)).toBeVisible();
  fireEvent.click(modal.getByRole("button", { name: "Confirmar creación" }));

  expect(await screen.findByText(/Versión 2 creada en borrador/)).toBeVisible();
  expect(crearVersionDesdePublicada).toHaveBeenCalledWith("e1", "v1");
  expect(screen.queryByRole("button", { name: "Crear versión nueva para corregir" })).toBeNull();
});

test("shows a freeze banner when at least one night is already OPEN", async () => {
  const edicionAbierta = {
    id: "e1", nombre: "Carnaval", anio: 2027, estado: "OPEN",
    version: { id: "v1", numero: 1, estado: "CONGELADA" },
  };
  render(<PanelEdiciones api={{
    listarEdiciones: async () => ({ ok: true, cuerpo: { items: [edicionAbierta] } }),
    listarNochesEdicion: async () => ({ ok: true, cuerpo: { items: [{ id: "n1", orden: 1, nombre: "Noche 1", tipo: "COMPETENCIA", estado: "OPEN" }] } }),
    listarEspecialidadesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
  }} />);
  const seccion = await configurar(2027);
  expect(await seccion.findByText(/quedan en solo lectura/)).toBeVisible();
});

test("keeps planilha configuration available for a DRAFT night after another night freezes the regulation", async () => {
  render(<ConfiguracionEdicion
    edicion={{
      id: "e1", nombre: "Carnaval", anio: 2027, estado: "OPEN",
      version: { id: "v1", numero: 1, estado: "CONGELADA" },
    }}
    api={{
      listarNochesEdicion: async () => ({
        ok: true,
        cuerpo: { items: [
          { id: "n1", orden: 1, nombre: "Noche 01", tipo: "COMPETENCIA", estado: "OPEN" },
          { id: "n2", orden: 2, nombre: "Noche 02", tipo: "COMPETENCIA", estado: "DRAFT" },
        ] },
      }),
      listarEspecialidadesEdicion: async () => ({
        ok: true, cuerpo: { items: [{ id: "esp1", nombre: "Música", activa: true }] },
      }),
      listarComparsas: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarRubros: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarCategoriasRubro: async () => ({ ok: true, cuerpo: { items: [] } }),
      obtenerEscala: async () => ({ ok: true, cuerpo: { minimo: 1, maximo: 5 } }),
      obtenerChecklistPublicacion: async () => ({
        ok: true, cuerpo: { publicable: false, bloqueantes: [], advertencias: [] },
      }),
      obtenerVistaPreviaVersion: async () => ({ ok: true, cuerpo: { grupos: [] } }),
    }}
    planillas={{
      listarVersiones: async () => ({
        ok: true, cuerpo: { items: [{ id: "v1", numero: 1, estado: "CONGELADA" }] },
      }),
      obtenerSeleccion: async () => ({
        ok: true, cuerpo: { configurada: false, filaIds: [] },
      }),
      listarCandidatas: async () => ({
        ok: true, cuerpo: { items: [{ id: "f1", rubroNombre: "Vestuario", comparsaNombre: "Aramí" }] },
      }),
      guardarSeleccion: vi.fn(async () => ({
        ok: true, cuerpo: { configurada: true, filaIds: ["f1"] },
      })),
    }}
  />);

  fireEvent.click(await screen.findByRole("button", { name: /Planilla y apertura/ }));
  fireEvent.click(screen.getByRole("button", { name: /Ajustar excepciones por noche/ }));
  const planillas = within(await screen.findByRole("region", { name: "Planillas por noche" }));
  await userEvent.selectOptions(planillas.getByLabelText("Noche competitiva"), "n2");

  expect(await planillas.findByRole("checkbox", { name: "Vestuario · Aramí" })).toBeEnabled();
  expect(planillas.getByRole("button", { name: "Guardar selección" })).toBeEnabled();
});

test("en GOYA_2027_V2_3 muestra versión de reglas, progreso de 3 jornadas y oculta Premiación", async () => {
  const tresNoches = [
    { id: "n1", orden: 1, nombre: "Noche 1", tipo: "COMPETENCIA", estado: "DRAFT" },
    { id: "n2", orden: 2, nombre: "Noche 2", tipo: "COMPETENCIA", estado: "DRAFT" },
    { id: "n3", orden: 3, nombre: "Noche 3", tipo: "COMPETENCIA", estado: "DRAFT" },
  ];
  render(<ConfiguracionEdicion
    edicion={{
      id: "e-v23",
      nombre: "Carnaval V2.3",
      anio: 2027,
      estado: "CONFIGURING",
      versionMotor: "GOYA_2027_V2_3",
      versionPlantilla: "GOYA_2027_V2_3",
    }}
    alVolver={() => {}}
    api={{
      listarNochesEdicion: async () => ({ ok: true, cuerpo: { items: tresNoches } }),
      listarEspecialidadesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarComparsas: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarRubros: async () => ({ ok: true, cuerpo: { items: [] } }),
      actualizarEdicion: vi.fn(),
    }}
  />);

  const seccionVersion = within(await screen.findByRole("region", { name: "Versión de reglas y motor" }));
  expect(seccionVersion.getByText("Goya 2027 V2.3")).toBeVisible();
  expect(seccionVersion.queryByLabelText("Versión de motor y reglas")).toBeNull();
  expect(seccionVersion.queryByRole("button", { name: "Guardar versión de reglas" })).toBeNull();
  expect(seccionVersion.queryByRole("button", { name: "Actualizar a Goya 2027 V2.3" })).toBeNull();
  expect(await screen.findByText(/3 de 3 jornadas competitivas/i)).toBeVisible();
  expect(screen.getByText(/No se requiere jornada de premiación/i)).toBeVisible();
  expect(screen.queryByRole("option", { name: "Premiación" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Agregar noche" })).toBeNull();
  expect(screen.getByText(/Ya están programadas las 3 jornadas competitivas/i)).toBeVisible();
});

test("permite cambiar la versión de reglas en CONFIGURING con confirmación y la congela en OPEN", async () => {
  const actualizarEdicion = vi.fn(async (_id, cuerpo) => ({
    ok: true,
    cuerpo: {
      id: "e-cfg",
      nombre: "Carnaval",
      anio: 2027,
      estado: "CONFIGURING",
      versionMotor: cuerpo.versionMotor,
      versionPlantilla: "GOYA_2027_V2_3",
    },
  }));
  const { rerender } = render(<ConfiguracionEdicion
    edicion={{
      id: "e-cfg",
      nombre: "Carnaval",
      anio: 2027,
      estado: "CONFIGURING",
      versionMotor: "GOYA_2027_V1",
      versionPlantilla: "GOYA_PROYECTO_2027_V1",
    }}
    alVolver={() => {}}
    api={{
      listarNochesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarEspecialidadesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarComparsas: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarRubros: async () => ({ ok: true, cuerpo: { items: [] } }),
      actualizarEdicion,
    }}
  />);

  expect(screen.queryByLabelText("Versión de motor y reglas")).toBeNull();
  const botonActualizar = await screen.findByRole("button", { name: "Actualizar a Goya 2027 V2.3" });
  expect(botonActualizar).toBeEnabled();
  fireEvent.click(botonActualizar);

  const modal = within(screen.getByRole("dialog", { name: "Cambiar versión de reglas" }));
  expect(actualizarEdicion).not.toHaveBeenCalled();
  fireEvent.click(modal.getByRole("button", { name: "Confirmar cambio" }));

  await waitFor(() => expect(actualizarEdicion).toHaveBeenCalledWith("e-cfg", {
    versionMotor: "GOYA_2027_V2_3",
  }));
  await screen.findByText("Versión de reglas actualizada.");
  expect(screen.queryByRole("button", { name: "Actualizar a Goya 2027 V2.3" })).toBeNull();

  rerender(<ConfiguracionEdicion
    edicion={{
      id: "e-open",
      nombre: "Carnaval Abierto",
      anio: 2027,
      estado: "OPEN",
      versionMotor: "GOYA_2027_V1",
      versionPlantilla: "GOYA_PROYECTO_2027_V1",
    }}
    alVolver={() => {}}
    api={{
      listarNochesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarEspecialidadesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarComparsas: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarRubros: async () => ({ ok: true, cuerpo: { items: [] } }),
      actualizarEdicion,
    }}
  />);
  expect(await screen.findByText(/Versión congelada/i)).toBeVisible();
  expect(screen.queryByLabelText("Versión de motor y reglas")).toBeNull();
  expect(screen.queryByRole("button", { name: "Actualizar a Goya 2027 V2.3" })).toBeNull();
});

test("una edición 2027 con motor GOYA_2026_V1 no exige modalidad de cálculo", async () => {
  render(<ConfiguracionEdicion
    edicion={{
      id: "e-2026",
      nombre: "Legado",
      anio: 2027,
      estado: "CONFIGURING",
      versionMotor: "GOYA_2026_V1",
      versionPlantilla: "GOYA_BASE_V1",
      version: { id: "v1", numero: 1, estado: "BORRADOR" },
    }}
    alVolver={() => {}}
    api={{
      listarNochesEdicion: async () => ({ ok: true, cuerpo: { items: [{ id: "n1", orden: 1, nombre: "N1", tipo: "COMPETENCIA", estado: "DRAFT" }] } }),
      listarEspecialidadesEdicion: async () => ({ ok: true, cuerpo: { items: [{ id: "esp1", nombre: "Vestuario", codigo: "V", orden: 1, activa: true }] } }),
      listarComparsas: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarRubros: async () => ({ ok: true, cuerpo: { items: [{ id: "r1", nombre: "Rubro", especialidadIds: ["esp1"], modalidadCalculo: null }] } }),
    }}
  />);

  const paso2 = await screen.findByRole("button", { name: /Categorías y rubros/ });
  expect(within(paso2).getByText("Completo")).toBeVisible();
});
