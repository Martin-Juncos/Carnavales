/*
 * Pruebas del paso «Participación por comparsa»: marcar participación, cargar nominados,
 * validar el cupo en cliente, quitar solo filas manuales y generar la planilla con confirmación.
 * Depende de PasoParticipacion, Testing Library y vitest.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { PasoParticipacion } from "./PasoParticipacion.jsx";

const edicion = { id: "e1", nombre: "Carnaval", anio: 2027, estado: "CONFIGURING" };
const versionActiva = { id: "v1", numero: 1, estado: "BORRADOR" };
const comparsas = [{ id: "c1", nombre: "Comparsa Uno" }, { id: "c2", nombre: "Comparsa Dos" }];
const participantes = [
  { id: "p1", nombreCompleto: "Ana Pérez" },
  { id: "p2", nombreCompleto: "Beto Ruiz" },
];
const rubros = [
  {
    id: "r-aleat", nombre: "Bastonera", orden: 1, tipoSujeto: "PERSONA", tipoRubro: "ALEATORIO",
    nominadosMaximosPorComparsa: 1, especialidadIds: ["e1"],
  },
  { id: "r-padre", nombre: "Reina Infantil", orden: 2, tipoSujeto: "PERSONA", tipoRubro: null, especialidadIds: [] },
  {
    id: "r-hijo", nombre: "Traje 1", orden: 1, tipoSujeto: "TRAJE", tipoRubro: null,
    padreId: "r-padre", especialidadIds: ["e1"],
  },
];
const sujetoAna = {
  id: "s1", comparsaId: "c1", tipoSujeto: "PERSONA", participanteId: "p1",
  participanteNombre: "Ana Pérez", activo: true,
};
const sujetoBeto = {
  id: "s2", comparsaId: "c1", tipoSujeto: "PERSONA", participanteId: "p2",
  participanteNombre: "Beto Ruiz", activo: true,
};

function filaManual(sujetoId = "s1", origen = "MANUAL") {
  return {
    id: `f-${sujetoId}-${origen}`, rubroId: "r-aleat", rubroNombre: "Bastonera",
    sujetoId, sujetoNombre: sujetoId === "s1" ? "Ana Pérez" : "Beto Ruiz",
    comparsaId: "c1", comparsaNombre: "Comparsa Uno", especialidadId: "e1",
    especialidadCodigo: "BAILE", origen, excluida: false,
  };
}

function crearApi({ sujetos = { c1: [sujetoAna, sujetoBeto], c2: [] }, filas = [], respuestaNominar } = {}) {
  const sujetosActuales = structuredClone(sujetos);
  let filasActuales = [...filas];
  const todosLosSujetos = Object.values(sujetosActuales).flat();
  const api = {
    listarComparsas: vi.fn(async () => ({ ok: true, cuerpo: { items: comparsas } })),
    listarParticipantes: vi.fn(async () => ({ ok: true, cuerpo: { items: participantes } })),
    listarRubros: vi.fn(async () => ({ ok: true, cuerpo: { items: rubros } })),
    listarPlanillaVersion: vi.fn(async () => ({ ok: true, cuerpo: { items: filasActuales } })),
    listarSujetosComparsa: vi.fn(async (_e, comparsaId) => ({
      ok: true, cuerpo: { items: sujetosActuales[comparsaId] ?? [] },
    })),
    crearSujetoComparsa: vi.fn(async (_e, comparsaId, cuerpo) => {
      const creado = { id: "s-nuevo", comparsaId, ...cuerpo };
      sujetosActuales[comparsaId] = [...(sujetosActuales[comparsaId] ?? []), creado];
      todosLosSujetos.push(creado);
      return { ok: true, cuerpo: creado };
    }),
    nominarEnRubro: vi.fn(async (_e, _v, rubroId, cuerpo) => {
      if (respuestaNominar) return respuestaNominar;
      const sujeto = todosLosSujetos.find((s) => s.id === cuerpo.sujetoId) ?? {};
      const creada = {
        ...filaManual(cuerpo.sujetoId),
        id: `f-nueva-${filasActuales.length}`,
        rubroId,
        sujetoNombre: sujeto.participanteNombre ?? sujeto.nombre ?? cuerpo.sujetoId,
      };
      filasActuales = [...filasActuales, creada];
      return { ok: true, status: 201, cuerpo: creada };
    }),
    eliminarFilaPlanilla: vi.fn(async (_e, _v, filaId) => {
      filasActuales = filasActuales.filter((fila) => fila.id !== filaId);
      return { ok: true, status: 204, cuerpo: null };
    }),
    guardarParticipacion: vi.fn(async (_e, _v, cuerpo) => {
      filasActuales = filasActuales.map((fila) => (
        cuerpo.filaIds.includes(fila.id) ? { ...fila, excluida: cuerpo.excluida } : fila
      ));
      return { ok: true };
    }),
    crearParticipante: vi.fn(async () => ({ ok: true, cuerpo: { id: "p3" } })),
    generarPlanillaVersion: vi.fn(async () => {
      filasActuales = [...filasActuales, filaManual("s-generada", "GENERADA")];
      return { ok: true, cuerpo: { insertadas: 3 } };
    }),
  };
  return api;
}

function renderPaso(opciones = {}) {
  const api = crearApi(opciones);
  const props = { edicion, versionActiva, api, soloLectura: false, ...opciones.props };
  render(<PasoParticipacion {...props} />);
  return api;
}

async function rubroDe(comparsa, rubro) {
  return within(await screen.findByRole("region", { name: `${rubro} en ${comparsa}` }));
}

test("los subrubros aparecen agrupados y se puede marcar participación sin filas", async () => {
  renderPaso();

  const bastonera = await rubroDe("Comparsa Uno", "Bastonera");
  const casilla = bastonera.getByRole("checkbox", { name: "Participa / No compite" });
  expect(casilla).not.toBeChecked();
  expect(bastonera.getByText(/0\/1 nominados/)).toBeVisible();

  const reina = await rubroDe("Comparsa Uno", "Reina Infantil");
  expect(reina.getByText(/Subrubros \(se suman al padre\): Traje 1/)).toBeVisible();

  fireEvent.click(casilla);
  expect(casilla).toBeChecked();
  expect(bastonera.getByRole("form", { name: "Cargar nominado en Bastonera" })).toBeVisible();
  // El subrubro no es una competencia independiente.
  expect(screen.queryByRole("region", { name: "Traje 1 en Comparsa Uno" })).toBeNull();
});

test("marcar 'No compite' excluye las filas ya generadas del rubro", async () => {
  const api = renderPaso({ filas: [filaManual("s1")] });
  const bastonera = await rubroDe("Comparsa Uno", "Bastonera");
  const casilla = bastonera.getByRole("checkbox", { name: "Participa / No compite" });
  expect(casilla).toBeChecked();

  fireEvent.click(casilla);

  expect(api.guardarParticipacion).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Confirmar" }));
  await waitFor(() => expect(api.guardarParticipacion).toHaveBeenCalledWith(
    "e1", "v1", { filaIds: ["f-s1-MANUAL"], excluida: true },
  ));
  await waitFor(() => expect(casilla).not.toBeChecked());
});

test("carga un nominado existente con la forma exacta de la API", async () => {
  const api = renderPaso();
  const bastonera = await rubroDe("Comparsa Uno", "Bastonera");

  fireEvent.click(bastonera.getByRole("checkbox", { name: "Participa / No compite" }));
  const formulario = within(bastonera.getByRole("form", { name: "Cargar nominado en Bastonera" }));
  fireEvent.change(formulario.getByRole("combobox", { name: "Nominado" }), { target: { value: "s1" } });
  fireEvent.click(formulario.getByRole("button", { name: "Cargar nominado" }));

  await waitFor(() => expect(api.nominarEnRubro).toHaveBeenCalledWith(
    "e1", "v1", "r-aleat", { sujetoId: "s1", especialidadId: "e1" },
  ));
  expect(await screen.findByText("Nominado agregado al rubro «Bastonera».")).toBeVisible();
  expect(await bastonera.findByRole("listitem")).toHaveTextContent("Ana Pérez");
});

test("permite escribir el nombre sin salir de la comparsa", async () => {
  const api = renderPaso();
  const r = await rubroDe("Comparsa Uno", "Bastonera");
  fireEvent.click(r.getByRole("checkbox"));
  fireEvent.change(r.getByLabelText("Origen del nominado"), { target: { value: "persona" } });
  fireEvent.change(r.getByLabelText("Nombre completo"), { target: { value: "Eva Ruiz" } });
  fireEvent.click(r.getByText("Cargar nominado"));
  await waitFor(() => expect(api.crearParticipante).toHaveBeenCalledWith("e1", { nombreCompleto: "Eva Ruiz", esMenor: false }));
  expect(api.nominarEnRubro).toHaveBeenCalledTimes(1);
});

test("una casilla incluye las filas de todas las especialidades del hijo", async () => {
  const filas = ["a", "b"].map(id => ({ ...filaManual(), id, rubroId: "r-hijo", rubroPadreId: "r-padre" }));
  const api = renderPaso({ filas });
  const r = await rubroDe("Comparsa Uno", "Reina Infantil");
  expect(r.getByRole("checkbox")).toBeChecked();
  fireEvent.click(r.getByRole("checkbox"));
  fireEvent.click(within(screen.getByRole("dialog")).getByText("Confirmar"));
  expect(api.guardarParticipacion).toHaveBeenCalledWith("e1", "v1", { filaIds: ["a", "b"], excluida: true });
});

test("crea un sujeto PERSONA con el participante elegido antes de nominarlo", async () => {
  const api = renderPaso({ sujetos: { c1: [], c2: [] } });
  const bastonera = await rubroDe("Comparsa Uno", "Bastonera");

  fireEvent.click(bastonera.getByRole("checkbox", { name: "Participa / No compite" }));
  const formulario = within(bastonera.getByRole("form", { name: "Cargar nominado en Bastonera" }));
  fireEvent.change(formulario.getByRole("combobox", { name: "Origen del nominado" }), { target: { value: "nuevo" } });
  fireEvent.change(formulario.getByRole("combobox", { name: "Participante" }), { target: { value: "p1" } });
  fireEvent.click(formulario.getByRole("button", { name: "Cargar nominado" }));

  await waitFor(() => expect(api.crearSujetoComparsa).toHaveBeenCalledWith(
    "e1", "c1", { tipoSujeto: "PERSONA", participanteId: "p1" },
  ));
  await waitFor(() => expect(api.nominarEnRubro).toHaveBeenCalledWith(
    "e1", "v1", "r-aleat", { sujetoId: "s-nuevo", especialidadId: "e1" },
  ));
});

test("exige participante para un nominado PERSONA nuevo", async () => {
  const api = renderPaso({ sujetos: { c1: [], c2: [] } });
  const bastonera = await rubroDe("Comparsa Uno", "Bastonera");

  fireEvent.click(bastonera.getByRole("checkbox", { name: "Participa / No compite" }));
  const formulario = within(bastonera.getByRole("form", { name: "Cargar nominado en Bastonera" }));
  fireEvent.change(formulario.getByRole("combobox", { name: "Origen del nominado" }), { target: { value: "nuevo" } });
  fireEvent.click(formulario.getByRole("button", { name: "Cargar nominado" }));

  expect(formulario.getByRole("alert")).toHaveTextContent("Seleccioná un participante.");
  expect(api.crearSujetoComparsa).not.toHaveBeenCalled();
  expect(api.nominarEnRubro).not.toHaveBeenCalled();
});

test("el cupo se valida en cliente y se muestra el error de la API", async () => {
  const api = renderPaso({
    filas: [filaManual("s1")],
    respuestaNominar: { ok: false, status: 409, cuerpo: { error: "nominados_comparsa_excedidos", mensaje: "Cupo excedido" } },
  });
  const bastonera = await rubroDe("Comparsa Uno", "Bastonera");
  const formulario = within(bastonera.getByRole("form", { name: "Cargar nominado en Bastonera" }));
  fireEvent.change(formulario.getByRole("combobox", { name: "Nominado" }), { target: { value: "s2" } });
  fireEvent.click(formulario.getByRole("button", { name: "Cargar nominado" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("ya tiene 1 nominados y el cupo es 1");
  expect(api.nominarEnRubro).not.toHaveBeenCalled();
});

test("muestra el error de la API cuando el rechazo viene del servidor", async () => {
  const api = renderPaso({
    respuestaNominar: { ok: false, status: 409, cuerpo: { error: "nominados_comparsa_excedidos" } },
  });
  const bastonera = await rubroDe("Comparsa Uno", "Bastonera");
  fireEvent.click(bastonera.getByRole("checkbox", { name: "Participa / No compite" }));
  const formulario = within(bastonera.getByRole("form", { name: "Cargar nominado en Bastonera" }));
  fireEvent.change(formulario.getByRole("combobox", { name: "Nominado" }), { target: { value: "s2" } });
  fireEvent.click(formulario.getByRole("button", { name: "Cargar nominado" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("La comparsa alcanzó el máximo de nominados del rubro.");
  expect(api.nominarEnRubro).toHaveBeenCalledTimes(1);
});

test("generar planilla pide confirmación antes de llamar a la API", async () => {
  const api = renderPaso();
  await rubroDe("Comparsa Uno", "Bastonera");

  fireEvent.click(screen.getByRole("button", { name: "Generar planilla" }));
  const dialogo = within(screen.getByRole("dialog", { name: "Generar planilla" }));
  expect(api.generarPlanillaVersion).not.toHaveBeenCalled();
  fireEvent.click(dialogo.getByRole("button", { name: "Cancelar" }));
  expect(api.generarPlanillaVersion).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Generar planilla" }));
  fireEvent.click(within(screen.getByRole("dialog", { name: "Generar planilla" })).getByRole("button", { name: "Generar planilla" }));
  await waitFor(() => expect(api.generarPlanillaVersion).toHaveBeenCalledWith("e1", "v1"));
  expect(await screen.findByText(/Planilla generada: 3 filas nuevas/)).toBeVisible();
});

test("solo se puede quitar una fila MANUAL y con confirmación", async () => {
  const api = renderPaso({ filas: [filaManual("s1"), filaManual("s-generada", "GENERADA")] });
  const bastonera = await rubroDe("Comparsa Uno", "Bastonera");

  expect(bastonera.getAllByRole("button", { name: /Quitar a/ })).toHaveLength(1);
  fireEvent.click(bastonera.getByRole("button", { name: "Quitar a Ana Pérez de Bastonera" }));
  const dialogo = within(screen.getByRole("dialog", { name: "Quitar nominado" }));
  expect(api.eliminarFilaPlanilla).not.toHaveBeenCalled();
  fireEvent.click(dialogo.getByRole("button", { name: "Confirmar" }));

  await waitFor(() => expect(api.eliminarFilaPlanilla).toHaveBeenCalledWith("e1", "v1", "f-s1-MANUAL"));
  expect(await screen.findByText("Nominado quitado.")).toBeVisible();
  expect(api.eliminarFilaPlanilla).toHaveBeenCalledTimes(1);
});

test("en solo lectura no se marcan participaciones ni se generan planillas", async () => {
  renderPaso({ props: { soloLectura: true } });
  const bastonera = await rubroDe("Comparsa Uno", "Bastonera");

  expect(bastonera.getByRole("checkbox", { name: "Participa / No compite" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Generar planilla" })).toBeDisabled();
  expect(bastonera.queryByRole("form", { name: "Cargar nominado en Bastonera" })).toBeNull();
});
