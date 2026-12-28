import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { PanelAsignaciones } from "./PanelAsignaciones.jsx";

const ok = (items) => ({ ok: true, cuerpo: { items } });

test("counts only specialties with two substitutes per active juror, independently of search", async () => {
  const noche = { id: "n", nombre: "Noche 1", estado: "DRAFT", edicion: { nombre: "Carnaval" } };
  const especialidades = ["Baile", "Vestuario", "Batería"].map(nombre => ({
    id: nombre, nombre, codigo: nombre.toUpperCase(), activa: true,
  }));
  const jurados = ["Ana", "Bea", "Celia", "Diego", "Eva"].map(nombre => ({ id: nombre, nombre }));
  const asignacion = { estado: "ACTIVA", noche, suplencia: { suplenteIds: ["Bea", "Celia"] } };
  render(<PanelAsignaciones api={{
    listarNoches: async () => ok([noche]), listarJurados: async () => ok(jurados),
    listarEspecialidades: async () => ok(especialidades),
    listarAsignaciones: async () => ok([
      { ...asignacion, id: "a", especialidad: especialidades[0], jurado: jurados[0] },
      { ...asignacion, id: "b", especialidad: especialidades[1], jurado: jurados[3], suplencia: null },
      { ...asignacion, id: "c", especialidad: especialidades[1], jurado: jurados[4] },
    ]),
  }} />);
  expect(await screen.findByText(/1 de 3 especialidades completas/)).toBeVisible();
  expect(screen.getByText("Completo")).toBeVisible();
  expect(screen.getByText("Incompleto")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Buscar especialidad"), { target: { value: "bateria" } });
  expect(screen.queryByText("Baile")).toBeNull();
  expect(screen.getByText("33%")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /Asignar jurados/ }));
  expect(screen.getByText(/Todavía no hay jurados asignados/)).toBeVisible();
  expect(screen.getByRole("radio", { name: /Titular/ })).toBeChecked();
  expect(screen.getByRole("radio", { name: /Suplente/ })).toBeDisabled();
});

test("keeps a juror with an active assignment out of other specialties on that night only", async () => {
  const noche = { id: "n", nombre: "Primera noche", estado: "DRAFT", edicion: { nombre: "Carnaval" } };
  const otra = { ...noche, id: "m", nombre: "Segunda noche" };
  const jurados = [{ id: "a", nombre: "Ana" }, { id: "b", nombre: "Beatriz" }];
  const danza = { id: "d", nombre: "Danza", codigo: "D", activa: true };
  const vestuario = { id: "v", nombre: "Vestuario", codigo: "V", activa: true };
  const asignaciones = [{ id: "anterior", noche, especialidad: vestuario, jurado: jurados[1], estado: "REVOCADA" }];
  const crearAsignacion = vi.fn(async () => {
    const nueva = { id: "nueva", noche, especialidad: danza, jurado: jurados[0], estado: "ACTIVA" };
    asignaciones.push(nueva);
    return { ok: true, cuerpo: nueva };
  });
  render(<PanelAsignaciones api={{
    listarJurados: async () => ok(jurados), listarNoches: async () => ok([noche, otra]),
    listarEspecialidades: async () => ok([danza, vestuario]), listarAsignaciones: async () => ok([...asignaciones]),
    crearAsignacion,
  }} />);
  const abrir = async nombre => {
    fireEvent.click(await screen.findByRole("button", { name: new RegExp(`Asignar jurados — ${nombre}`) }));
    return screen.getByLabelText("Seleccionar jurado disponible");
  };
  let selectorJurado = await abrir("Danza");
  const selectorNoche = screen.getByLabelText("Noche en vista");
  expect(within(selectorJurado).getByRole("option", { name: "Ana" })).toBeInTheDocument();
  expect(within(selectorJurado).getByRole("option", { name: "Beatriz" })).toBeInTheDocument();
  fireEvent.change(selectorJurado, { target: { value: "a" } });
  fireEvent.click(screen.getByText("Agregar a esta especialidad"));
  expect(crearAsignacion).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Confirmar alta" }));
  await screen.findByText("Asignación creada.");
  expect(selectorNoche).toHaveValue("n");
  await screen.findByText("Incompleto");
  selectorJurado = await abrir("Vestuario");
  expect(within(selectorJurado).queryByRole("option", { name: "Ana" })).toBeNull();
  // El alta exitosa dispara una recarga: el selector muestra el placeholder
  // mientras llegan los jurados, así que la opción debe esperarse de forma asíncrona.
  expect(await within(selectorJurado).findByRole("option", { name: "Beatriz" }, { timeout: 5000 })).toBeInTheDocument();
  fireEvent.click(screen.getByText("Listo / Cerrar"));
  fireEvent.change(selectorNoche, { target: { value: "m" } });
  selectorJurado = await abrir("Vestuario");
  expect(within(selectorJurado).getByRole("option", { name: "Ana" })).toBeInTheDocument();
  fireEvent.change(selectorJurado, { target: { value: "a" } });
  fireEvent.click(screen.getByText("Listo / Cerrar"));
  fireEvent.change(selectorNoche, { target: { value: "n" } });
  selectorJurado = await abrir("Vestuario");
  expect(selectorJurado).toHaveValue("");
  expect(screen.getByText("Agregar a esta especialidad")).toBeDisabled();
});

test("night options show only the night name and edition, without the state", async () => {
  const noche = { id: "n", nombre: "Primera Jornada", estado: "DRAFT", edicion: { nombre: "Goya Carnaval" } };
  render(<PanelAsignaciones api={{
    listarJurados: async () => ok([]), listarNoches: async () => ok([noche]),
    listarEspecialidades: async () => ok([]), listarAsignaciones: async () => ok([]),
  }} />);
  const selector = await screen.findByRole("combobox", { name: "Noche en vista" });
  expect(within(selector).getByRole("option", {
    name: "Primera Jornada · Goya Carnaval",
  })).toBeInTheDocument();
  expect(within(selector).queryByRole("option", { name: /DRAFT|Borrador|Abierta|Cerrada/ })).toBeNull();
});

test("scopes nights, specialties and coverage to the selected event, defaulting to the most recent edition", async () => {
  const ed2026 = { id: "e26", nombre: "Carnaval", anio: 2026 };
  const ed2027 = { id: "e27", nombre: "Carnaval", anio: 2027 };
  const noche2026 = { id: "n26", nombre: "Noche 01", estado: "DRAFT", edicion: ed2026 };
  const noche2027 = { id: "n27", nombre: "Noche 01", estado: "DRAFT", edicion: ed2027 };
  const esp2026 = { id: "s26", nombre: "Vestuario", codigo: "V", activa: true, edicion: ed2026 };
  const esp2027 = { id: "s27", nombre: "Vestuario", codigo: "V", activa: true, edicion: ed2027 };
  const jurados = [{ id: "a", nombre: "Ana" }, { id: "b", nombre: "Beatriz" }];
  const asignacion2026 = { id: "a26", estado: "ACTIVA", jurado: jurados[0], noche: noche2026, especialidad: esp2026 };
  const asignacion2027 = { id: "a27", estado: "ACTIVA", jurado: jurados[0], noche: noche2027, especialidad: esp2027 };
  const crearAsignacion = vi.fn(async () => ({ ok: true, cuerpo: asignacion2026 }));

  render(<PanelAsignaciones api={{
    listarJurados: async () => ok(jurados),
    listarNoches: async () => ok([noche2026, noche2027]),
    listarEspecialidades: async () => ok([esp2026, esp2027]),
    listarAsignaciones: async () => ok([asignacion2026, asignacion2027]),
    crearAsignacion,
  }} />);

  const evento = await screen.findByRole("combobox", { name: "Evento" });
  expect(within(evento).getByRole("option", { name: "Carnaval 2027" })).toBeInTheDocument();
  expect(within(evento).getByRole("option", { name: "Carnaval 2026" })).toBeInTheDocument();
  expect(evento).toHaveValue("e27");

  const selectorNoche = screen.getByLabelText("Noche en vista");
  expect(within(selectorNoche).getByRole("option", { name: "Noche 01 · Carnaval 2027" })).toBeInTheDocument();
  expect(within(selectorNoche).queryByRole("option", { name: /2026/ })).toBeNull();
  const cobertura = within(screen.getByRole("region", { name: "Cobertura de jurados" }));
  expect(cobertura.getAllByRole("article")).toHaveLength(1);
  expect(cobertura.getAllByText("Ana")).toHaveLength(1);

  fireEvent.change(evento, { target: { value: "e26" } });
  expect(within(selectorNoche).getByRole("option", { name: "Noche 01 · Carnaval 2026" })).toBeInTheDocument();
  expect(within(selectorNoche).queryByRole("option", { name: /2027/ })).toBeNull();
  fireEvent.click(screen.getByText("Gestionar"));
  expect(screen.getByText(/Carnaval 2026 · Noche 01/)).toBeVisible();
  fireEvent.click(screen.getByRole("radio", { name: /Titular/ }));
  fireEvent.change(screen.getByLabelText("Seleccionar jurado disponible"), { target: { value: "b" } });
  fireEvent.click(screen.getByText("Agregar a esta especialidad"));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Confirmar alta" }));
  await screen.findByText("Asignación creada.");
  expect(crearAsignacion).toHaveBeenCalledWith("b", "n26", "s26");
});

test("a failed assignment list can be retried without leaving the panel", async () => {
  const listarAsignaciones = vi.fn()
    .mockResolvedValueOnce({ ok: false, cuerpo: { mensaje: "No se pudo cargar la cobertura." } })
    .mockResolvedValue(ok([]));
  render(<PanelAsignaciones api={{
    listarAsignaciones, listarJurados: async () => ok([]),
    listarNoches: async () => ok([]), listarEspecialidades: async () => ok([]),
  }} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo cargar la cobertura.");
  fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(await screen.findByText("Todavía no hay noches para asignar jurados.")).toBeVisible();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("filters coverage by specialty within the selected night", async () => {
  const noche = { id: "n", nombre: "Primera noche", estado: "DRAFT", edicion: { nombre: "Carnaval" } };
  const otra = { ...noche, id: "m", nombre: "Segunda noche" };
  const vestuario = { id: "v", nombre: "Vestuario", codigo: "V", activa: true };
  const danza = { id: "d", nombre: "Danza", codigo: "D", activa: true };
  const asignacion = (nombre, contexto, especialidad) => ({
    id: nombre, jurado: { id: nombre, nombre }, noche: contexto, especialidad, estado: "REVOCADA",
  });
  render(<PanelAsignaciones api={{
    listarJurados: async () => ok([]), listarNoches: async () => ok([noche, otra]),
    listarEspecialidades: async () => ok([vestuario, danza]),
    listarAsignaciones: async () => ok([
      asignacion("Ana", noche, danza), asignacion("Beatriz", noche, vestuario), asignacion("Clara", otra, danza),
    ]),
  }} />);
  fireEvent.click(await screen.findByText(/Historial de asignaciones/));
  expect(screen.getByText("Ana")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Buscar especialidad"), { target: { value: "dan" } });
  expect(screen.getByText("Ana")).toBeVisible();
  expect(screen.queryByText("Beatriz")).toBeNull();
  expect(screen.queryByText("Clara")).toBeNull();
});

test("registers two substitutes and activates one only after confirmation", async () => {
  const noche = { id: "n", nombre: "Primera noche", estado: "DRAFT", edicion: { nombre: "Edición" } };
  const especialidad = { id: "e", nombre: "Vestuario", codigo: "J1", activa: true };
  const jurados = [{ id: "a", nombre: "Titular" }, { id: "b", nombre: "Suplente B" }, { id: "c", nombre: "Suplente C" }];
  let asignacion = { id: "a1", estado: "ACTIVA", jurado: jurados[0], noche, especialidad };
  const listar = (items) => ({ ok: true, cuerpo: { items } });
  const api = {
    listarJurados: async () => listar(jurados),
    listarNoches: async () => listar([noche]),
    listarEspecialidades: async () => listar([especialidad]),
    listarAsignaciones: async () => listar([asignacion]),
    registrarSuplentes: vi.fn(async () => {
      asignacion = { ...asignacion, suplencia: { suplenteIds: ["b", "c"], abiertaParaEditar: false } };
      return { ok: true };
    }),
    activarSuplente: vi.fn(async () => ({ ok: true })),
  };
  render(<PanelAsignaciones api={api} />);
  fireEvent.click(await screen.findByText("Gestionar"));
  let dialogo = within(screen.getByRole("dialog"));
  fireEvent.change(dialogo.getByLabelText("Primer suplente"), { target: { value: "b" } });
  fireEvent.change(dialogo.getByLabelText("Segundo suplente"), { target: { value: "c" } });
  expect(api.registrarSuplentes).not.toHaveBeenCalled();
  fireEvent.click(dialogo.getByRole("button", { name: "Registrar suplentes" }));
  expect(api.registrarSuplentes).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Registrar suplentes" }));
  await screen.findByText("Completo");
  fireEvent.click(screen.getByText("Gestionar"));
  fireEvent.click(await screen.findByRole("button", { name: /^Activar suplente/ }));
  expect(api.registrarSuplentes).toHaveBeenCalledWith("a1", ["b", "c"]);
  expect(screen.queryByRole("button", { name: /^Revocar/ })).not.toBeInTheDocument();
  dialogo = within(screen.getByRole("dialog"));
  fireEvent.change(dialogo.getByLabelText("Suplente"), { target: { value: "c" } });
  expect(api.activarSuplente).not.toHaveBeenCalled();
  fireEvent.click(dialogo.getByRole("button", { name: "Activar suplente" }));
  await screen.findByText("Suplente activado.");
  expect(api.activarSuplente).toHaveBeenCalledWith("a1", "c");
});

test("no ofrece Revocar ni Reemplazar cuando la noche ya está OPEN o CLOSED", async () => {
  const nocheAbierta = { id: "n-open", nombre: "Noche Abierta", estado: "OPEN", edicion: { id: "e1", nombre: "Carnaval", anio: 2027 } };
  const nocheCerrada = { id: "n-closed", nombre: "Noche Cerrada", estado: "CLOSED", edicion: { id: "e1", nombre: "Carnaval", anio: 2027 } };
  const esp = { id: "esp1", nombre: "Vestuario", codigo: "V", activa: true, edicion: { id: "e1", nombre: "Carnaval", anio: 2027 } };
  const jur = { id: "j1", nombre: "Ana" };
  render(<PanelAsignaciones api={{
    listarJurados: async () => ok([jur]),
    listarNoches: async () => ok([nocheAbierta, nocheCerrada]),
    listarEspecialidades: async () => ok([esp]),
    listarAsignaciones: async () => ok([
      { id: "a-open", estado: "ACTIVA", jurado: jur, noche: nocheAbierta, especialidad: esp },
      { id: "a-closed", estado: "ACTIVA", jurado: jur, noche: nocheCerrada, especialidad: esp },
    ]),
  }} />);

  expect(await screen.findByRole("region", { name: "Cobertura de jurados" })).toBeVisible();
  fireEvent.click(screen.getByText("Gestionar"));
  expect(screen.queryByText("Agregar nuevo jurado")).toBeNull();
  expect(screen.queryByRole("button", { name: /^Revocar/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^Reemplazar/ })).not.toBeInTheDocument();
});

test("excluye al titular promovido de la lista visible de Suplentes sin perder el estado Completo", async () => {
  const noche = { id: "n1", nombre: "Noche 1", estado: "OPEN", edicion: { id: "e1", nombre: "Carnaval", anio: 2027 } };
  const esp = { id: "esp1", nombre: "Baile", codigo: "J1", activa: true, edicion: { id: "e1", nombre: "Carnaval", anio: 2027 } };
  const jurados = [
    { id: "a", nombre: "Jurado A" },
    { id: "b", nombre: "Jurado B" },
    { id: "c", nombre: "Jurado C" },
  ];
  render(<PanelAsignaciones api={{
    listarJurados: async () => ok(jurados),
    listarNoches: async () => ok([noche]),
    listarEspecialidades: async () => ok([esp]),
    listarAsignaciones: async () => ok([{
      id: "a2",
      estado: "ACTIVA",
      jurado: jurados[1],
      noche,
      especialidad: esp,
      suplencia: { suplenteIds: ["b", "c"], abiertaParaEditar: false },
    }]),
  }} />);

  expect(await screen.findByText("Completo")).toBeVisible();
  expect(screen.getByText("100%")).toBeVisible();
  const tarjeta = screen.getByRole("heading", { name: "Baile" }).closest("article");
  expect(within(tarjeta).getAllByText("Jurado B")).toHaveLength(1);
  expect(within(tarjeta).getByText("Jurado C")).toBeVisible();

  fireEvent.click(screen.getByText("Gestionar"));
  const dialogo = within(screen.getByRole("dialog"));
  expect(dialogo.getAllByText("Jurado B")).toHaveLength(1);
  expect(dialogo.getByText("Jurado C")).toBeVisible();
});
