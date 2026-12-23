import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { PasoParticipacion } from "./PasoParticipacion.jsx";

const edicion = { id: "e1", nombre: "Carnaval", anio: 2027, estado: "CONFIGURING" };
const versionActiva = { id: "v1", numero: 1, estado: "BORRADOR" };
const comparsa = { id: "c1", nombre: "Comparsa Uno", activa: true };
const rubros = [
  { id: "r-reina", nombre: "Reina", tipoSujeto: "PERSONA", tipoRubro: "ALEATORIO", especialidadIds: ["esp1", "esp2"] },
  { id: "r-anun", nombre: "Anunciadora", tipoSujeto: "PERSONA", tipoRubro: "NOMINATIVO", especialidadIds: ["esp1"] },
  { id: "r-grupo", nombre: "Grupo coreográfico", tipoSujeto: "GRUPO", tipoRubro: "ALEATORIO", especialidadIds: ["esp1"] },
  { id: "r-bateria", nombre: "Batería", tipoSujeto: "BATERIA", tipoRubro: "NOMINATIVO", especialidadIds: ["esp2"] },
];

function montar({ sujetos = [], registrar, soloLectura = false } = {}) {
  let sujetosActuales = [...sujetos];
  const registrarCandidatura = vi.fn(async (_edicion, _version, comparsaId, cuerpo) => {
    if (registrar) return registrar(cuerpo);
    const sujeto = {
      id: `s${sujetosActuales.length + 1}`,
      comparsaId,
      tipoSujeto: cuerpo.sujeto.tipoSujeto ?? sujetosActuales.find(s => s.id === cuerpo.sujeto.sujetoId)?.tipoSujeto,
      participanteId: cuerpo.sujeto.participanteId ?? "p1",
      participanteNombre: cuerpo.sujeto.nombreCompleto ?? "Ana Pérez",
      nombre: cuerpo.sujeto.nombre ?? null,
      representacion: cuerpo.sujeto.representacion ?? null,
      activo: true,
    };
    if (!cuerpo.sujeto.sujetoId) sujetosActuales = [...sujetosActuales, sujeto];
    return { ok: true, status: 201, cuerpo: { sujeto, nominaciones: cuerpo.rubroIds, filasCreadas: cuerpo.rubroIds.length } };
  });
  const api = {
    listarComparsas: vi.fn(async () => ({ ok: true, cuerpo: { items: [comparsa] } })),
    listarParticipantes: vi.fn(async () => ({ ok: true, cuerpo: { items: [{ id: "p1", nombreCompleto: "Ana Pérez", activo: true }] } })),
    listarRubros: vi.fn(async () => ({ ok: true, cuerpo: { items: rubros } })),
    listarPlanillaVersion: vi.fn(async () => ({ ok: true, cuerpo: { items: [] } })),
    listarSujetosComparsa: vi.fn(async () => ({ ok: true, cuerpo: { items: sujetosActuales } })),
    registrarCandidatura,
    guardarParticipacion: vi.fn(),
    generarPlanillaVersion: vi.fn(),
    crearParticipante: vi.fn(),
    crearSujetoComparsa: vi.fn(),
    nominarEnRubro: vi.fn(),
  };
  render(<PasoParticipacion comparsa={comparsa} edicion={edicion} versionActiva={versionActiva} api={api} soloLectura={soloLectura}
    especialidades={[{ id: "esp1", nombre: "Coreografía" }, { id: "esp2", nombre: "Batería" }]} />);
  return api;
}

test("buscar y filtrar conserva las competencias marcadas hasta limpiar", async () => {
  montar();
  const buscar = await screen.findByRole("searchbox");
  fireEvent.click(screen.getByRole("checkbox", { name: /Reina/ }));
  fireEvent.change(buscar, { target: { value: "anun" } });
  expect(screen.queryByRole("checkbox", { name: /Reina/ })).toBeNull();
  fireEvent.click(screen.getByRole("checkbox", { name: /Anunciadora/ }));
  fireEvent.click(screen.getByRole("button", { name: "Infantiles" }));
  expect(screen.getByText("2 seleccionadas")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Limpiar" }));
  expect(screen.getByRole("checkbox", { name: /Reina/ })).not.toBeChecked();
  expect(buscar).toHaveValue("");
});

test("guarda una persona y varias competencias en una única operación transaccional", async () => {
  const api = montar();
  const formulario = within(await screen.findByRole("region", { name: "Carga de participantes de Comparsa Uno" }));
  fireEvent.change(formulario.getByLabelText("Tipo"), { target: { value: "PERSONA" } });
  fireEvent.change(formulario.getByLabelText("Nombre completo"), { target: { value: "Ana Pérez" } });
  fireEvent.click(formulario.getByRole("checkbox", { name: /Reina/ }));
  fireEvent.click(formulario.getByRole("checkbox", { name: /Anunciadora/ }));
  fireEvent.change(formulario.getByRole("searchbox"), { target: { value: "reina" } });
  fireEvent.click(formulario.getByRole("button", { name: "Guardar participante" }));

  await waitFor(() => expect(api.registrarCandidatura).toHaveBeenCalledTimes(1));
  expect(api.registrarCandidatura).toHaveBeenCalledWith("e1", "v1", "c1", {
    sujeto: { tipoSujeto: "PERSONA", nombreCompleto: "Ana Pérez", esMenor: false },
    rubroIds: ["r-reina", "r-anun"],
  });
  expect(api.crearParticipante).not.toHaveBeenCalled();
  expect(api.crearSujetoComparsa).not.toHaveBeenCalled();
  expect(api.nominarEnRubro).not.toHaveBeenCalled();
  expect(await screen.findByRole("status")).toHaveTextContent(/Fila guardada/);
});

test("permite cargar grupos con sus integrantes en la misma fila", async () => {
  const api = montar();
  const formulario = within(await screen.findByRole("region", { name: "Carga de participantes de Comparsa Uno" }));
  fireEvent.change(formulario.getByLabelText("Tipo"), { target: { value: "GRUPO" } });
  fireEvent.change(formulario.getByLabelText("Nombre"), { target: { value: "Cuerpo de baile" } });
  fireEvent.change(formulario.getByLabelText("Integrantes (opcional, uno por línea)"), { target: { value: "Ana Pérez\nBeto Ruiz" } });
  fireEvent.click(formulario.getByRole("checkbox", { name: /Grupo coreográfico/ }));
  fireEvent.click(formulario.getByRole("button", { name: "Guardar participante" }));

  await waitFor(() => expect(api.registrarCandidatura).toHaveBeenCalledWith("e1", "v1", "c1", {
    sujeto: { tipoSujeto: "GRUPO", nombre: "Cuerpo de baile", representacion: null, integrantes: ["Ana Pérez", "Beto Ruiz"] },
    rubroIds: ["r-grupo"],
  }));
});

test("un sujeto existente puede recibir una competencia adicional sin volver a crearse", async () => {
  const api = montar({ sujetos: [{
    id: "s1", comparsaId: "c1", tipoSujeto: "PERSONA", participanteId: "p1",
    participanteNombre: "Ana Pérez", activo: true,
  }] });
  const formulario = within(await screen.findByRole("region", { name: "Carga de participantes de Comparsa Uno" }));
  fireEvent.change(formulario.getByLabelText("Tipo"), { target: { value: "PERSONA" } });
  fireEvent.change(formulario.getByLabelText("Fila"), { target: { value: "existente" } });
  fireEvent.change(formulario.getByLabelText("Sujeto"), { target: { value: "s1" } });
  fireEvent.click(formulario.getByRole("checkbox", { name: /Anunciadora/ }));
  fireEvent.click(formulario.getByRole("button", { name: "Guardar participante" }));
  expect(api.registrarCandidatura).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));

  await waitFor(() => expect(api.registrarCandidatura).toHaveBeenCalledWith("e1", "v1", "c1", {
    sujeto: { sujetoId: "s1" }, rubroIds: ["r-anun"],
  }));
});

test("informa el rechazo del servidor y no presenta la fila como guardada", async () => {
  montar({ registrar: async () => ({
    ok: false, status: 409, cuerpo: { error: "nominados_comparsa_excedidos", mensaje: "cupo excedido" },
  }) });
  const formulario = within(await screen.findByRole("region", { name: "Carga de participantes de Comparsa Uno" }));
  fireEvent.change(formulario.getByLabelText("Tipo"), { target: { value: "PERSONA" } });
  fireEvent.change(formulario.getByLabelText("Nombre completo"), { target: { value: "Ana Pérez" } });
  fireEvent.click(formulario.getByRole("checkbox", { name: /Reina/ }));
  fireEvent.click(formulario.getByRole("button", { name: "Guardar participante" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(/alcanzó el cupo/);
  expect(screen.queryByRole("status")).toBeNull();
});

test("solo lectura oculta el guardado de candidaturas", async () => {
  const api = montar({ soloLectura: true });
  await screen.findByRole("region", { name: "Carga de participantes de Comparsa Uno" });
  expect(screen.queryByRole("button", { name: "Guardar participante" })).toBeNull();
  expect(api.registrarCandidatura).not.toHaveBeenCalled();
});

test("permite nominar TRAJE en rubros infantiles por separado, precargar desde persona cargada y conservar filtro al guardar", async () => {
  let sujetosActuales = [
    { id: "s-persona", comparsaId: "c1", tipoSujeto: "PERSONA", participanteId: "p1", participanteNombre: "Macarena Perrotta", representacion: "Reina del Nilo", activo: true },
  ];
  const rubrosConTraje = [
    { id: "r-inf", nombre: "Reina Infantil de Comparsa", tipoSujeto: "PERSONA", tipoRubro: "NOMINATIVO", especialidadIds: ["esp1"] },
    { id: "r-tfem", nombre: "Traje Femenino Infantil", tipoSujeto: "TRAJE", tipoRubro: "NOMINATIVO", especialidadIds: ["esp2"] },
    { id: "r-tmasc", nombre: "Traje Masculino Infantil", tipoSujeto: "TRAJE", tipoRubro: "NOMINATIVO", especialidadIds: ["esp2"] },
  ];
  const registrarCandidatura = vi.fn(async (_e, _v, comparsaId, cuerpo) => ({
    ok: true,
    status: 201,
    cuerpo: {
      sujeto: { id: "s-nuevo", comparsaId, ...cuerpo.sujeto, activo: true },
      nominaciones: cuerpo.rubroIds,
      filasCreadas: cuerpo.rubroIds.length,
    },
  }));
  const api = {
    listarComparsas: vi.fn(async () => ({ ok: true, cuerpo: { items: [comparsa] } })),
    listarParticipantes: vi.fn(async () => ({ ok: true, cuerpo: { items: [] } })),
    listarRubros: vi.fn(async () => ({ ok: true, cuerpo: { items: rubrosConTraje } })),
    listarPlanillaVersion: vi.fn(async () => ({ ok: true, cuerpo: { items: [] } })),
    listarSujetosComparsa: vi.fn(async () => ({ ok: true, cuerpo: { items: sujetosActuales } })),
    registrarCandidatura,
  };
  render(<PasoParticipacion comparsa={comparsa} edicion={edicion} versionActiva={versionActiva} api={api}
    especialidades={[{ id: "esp1", nombre: "Baile" }, { id: "esp2", nombre: "Vestuario" }]} />);

  const formulario = within(await screen.findByRole("region", { name: "Carga de participantes de Comparsa Uno" }));
  expect(api.listarParticipantes).toHaveBeenCalledWith("e1", expect.objectContaining({ comparsaId: "c1" }));

  // Conserva filtro Infantiles tras guardar una persona y usa textarea para Representa.
  expect(formulario.getByLabelText("Representa / observaciones").tagName).toBe("TEXTAREA");
  fireEvent.click(formulario.getByRole("button", { name: "Infantiles" }));
  fireEvent.change(formulario.getByLabelText("Nombre completo"), { target: { value: "Ana Morales" } });
  fireEvent.click(formulario.getByRole("checkbox", { name: /Reina Infantil/ }));
  fireEvent.click(formulario.getByRole("button", { name: "Guardar participante" }));
  await screen.findByRole("status");
  await waitFor(() => expect(formulario.getByLabelText("Tipo")).toBeEnabled());
  expect(formulario.getByRole("button", { name: "Infantiles" })).toHaveAttribute("aria-pressed", "true");

  // En TRAJE aparecen los rubros infantiles como checkboxes independientes y se puede precargar desde una persona cargada.
  fireEvent.change(formulario.getByLabelText("Tipo"), { target: { value: "TRAJE" } });
  expect(formulario.getByRole("checkbox", { name: /Traje Femenino Infantil/ })).toBeEnabled();
  expect(formulario.getByRole("checkbox", { name: /Traje Masculino Infantil/ })).toBeEnabled();
  expect(screen.queryByText(/Se incluirá automáticamente en/)).toBeNull();

  fireEvent.change(formulario.getByLabelText("Tomar datos de una persona cargada (opcional)"), { target: { value: "s-persona" } });
  expect(formulario.getByLabelText("Nombre")).toHaveValue("Macarena Perrotta");
  expect(formulario.getByLabelText("Representa / observaciones")).toHaveValue("Reina del Nilo");
  fireEvent.click(formulario.getByRole("checkbox", { name: /Traje Femenino Infantil/ }));
  fireEvent.click(formulario.getByRole("button", { name: "Guardar participante" }));

  await waitFor(() => expect(registrarCandidatura).toHaveBeenLastCalledWith("e1", "v1", "c1", {
    sujeto: { tipoSujeto: "TRAJE", nombre: "Macarena Perrotta", representacion: "Reina del Nilo" },
    rubroIds: ["r-tfem"],
  }));
});

test("bloquea segundo sujeto 1:1, bloquea FIJO_INDIVIDUAL ya cubierto, admite grupo sin integrantes y aclara mensaje en automáticos", async () => {
  const rubrosMixtos = [
    { id: "r-fg", nombre: "Mejor Grupo de Pasistas", tipoSujeto: "GRUPO", tipoRubro: "NOMINATIVO", modalidadCalculo: "FIJO_INDIVIDUAL", sumaAComparsa: true, especialidadIds: ["esp1"] },
    { id: "r-com", nombre: "Comisión de Frente", tipoSujeto: "GRUPO", tipoRubro: "NOMINATIVO", modalidadCalculo: "FIJO_INDIVIDUAL", sumaAComparsa: true, especialidadIds: ["esp1"] },
    { id: "r-bat", nombre: "Batería", tipoSujeto: "BATERIA", tipoRubro: "NOMINATIVO", modalidadCalculo: "FIJO_GENERAL", sumaAComparsa: true, especialidadIds: ["esp2"] },
    { id: "r-car", nombre: "Carro", tipoSujeto: "CARRO", tipoRubro: "NOMINATIVO", modalidadCalculo: "FIJO_GENERAL", sumaAComparsa: true, especialidadIds: ["esp1"] },
  ];
  const sujetos = [
    { id: "s-bat1", comparsaId: "c1", tipoSujeto: "BATERIA", nombre: "Samba Vera", activo: true },
    { id: "s-g1", comparsaId: "c1", tipoSujeto: "GRUPO", nombre: "Gladiadores", activo: true },
  ];
  const filas = [
    { id: "f-1", comparsaId: "c1", rubroId: "r-fg", sujetoId: "s-g1", sujetoNombre: "Gladiadores", excluida: false },
  ];
  const registrarCandidatura = vi.fn(async (_e, _v, comparsaId, cuerpo) => ({
    ok: true,
    status: 201,
    cuerpo: { sujeto: { id: "s-new", comparsaId, ...cuerpo.sujeto }, nominaciones: cuerpo.rubroIds, filasCreadas: cuerpo.rubroIds.length },
  }));
  const api = {
    listarComparsas: vi.fn(async () => ({ ok: true, cuerpo: { items: [comparsa] } })),
    listarParticipantes: vi.fn(async () => ({ ok: true, cuerpo: { items: [] } })),
    listarRubros: vi.fn(async () => ({ ok: true, cuerpo: { items: rubrosMixtos } })),
    listarPlanillaVersion: vi.fn(async () => ({ ok: true, cuerpo: { items: filas } })),
    listarSujetosComparsa: vi.fn(async () => ({ ok: true, cuerpo: { items: sujetos } })),
    registrarCandidatura,
  };
  render(<PasoParticipacion comparsa={comparsa} edicion={edicion} versionActiva={versionActiva} api={api}
    especialidades={[{ id: "esp1", nombre: "Baile" }, { id: "esp2", nombre: "Batería" }]} />);

  const formulario = within(await screen.findByRole("region", { name: "Carga de participantes de Comparsa Uno" }));

  // Batería ya cargada: avisa y deshabilita alta de otra batería en la misma comparsa.
  fireEvent.change(formulario.getByLabelText("Tipo"), { target: { value: "BATERIA" } });
  expect(await screen.findByText(/Esta comparsa ya tiene batería cargado/)).toBeVisible();
  expect(formulario.getByRole("button", { name: "Guardar participante" })).toBeDisabled();

  // Carro (elemento automático sin rubros nominativos): muestra mensaje descriptivo.
  fireEvent.change(formulario.getByLabelText("Tipo"), { target: { value: "CARRO" } });
  fireEvent.change(formulario.getByLabelText("Nombre"), { target: { value: "Templo Egipcio" } });
  fireEvent.click(formulario.getByRole("button", { name: "Guardar participante" }));
  expect(await screen.findByRole("status")).toHaveTextContent("Elemento guardado. Se incluirá automáticamente al sincronizar las planillas.");
  await waitFor(() => expect(formulario.getByLabelText("Tipo")).toBeEnabled());

  // Grupo sin integrantes se permite; Mejor Grupo de Pasistas queda bloqueado por estar cubierto por Gladiadores.
  fireEvent.change(formulario.getByLabelText("Tipo"), { target: { value: "GRUPO" } });
  const cbMejorGrupo = formulario.getByRole("checkbox", { name: /Mejor Grupo de Pasistas/ });
  expect(cbMejorGrupo).toBeDisabled();
  expect(formulario.getByText(/cubierto por Gladiadores/)).toBeVisible();

  fireEvent.change(formulario.getByLabelText("Nombre"), { target: { value: "Comisión sin lista" } });
  fireEvent.click(formulario.getByRole("checkbox", { name: /Comisión de Frente/ }));
  fireEvent.click(formulario.getByRole("button", { name: "Guardar participante" }));
  await waitFor(() => expect(registrarCandidatura).toHaveBeenLastCalledWith("e1", "v1", "c1", {
    sujeto: { tipoSujeto: "GRUPO", nombre: "Comisión sin lista", representacion: null, integrantes: [] },
    rubroIds: ["r-com"],
  }));
});
