import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { PasoParticipacion } from "./PasoParticipacion.jsx";
import { SujetosSinPersona } from "./SujetosSinPersona.jsx";

const edicionV23 = {
  id: "e-v23",
  nombre: "Carnaval Goya 2027",
  anio: 2027,
  estado: "CONFIGURING",
  versionMotor: "GOYA_2027_V2_3",
  versionPlantilla: "GOYA_2027_V2_3",
};
const versionActiva = { id: "v1", numero: 1, estado: "BORRADOR" };
const comparsa = { id: "c1", nombre: "Aramí", activa: true };
const rubrosV23 = [
  { id: "r-reina", codigo: "reina_del_carnaval", nombre: "Reina del Carnaval", tipoSujeto: "PERSONA", tipoRubro: "ALEATORIO", nominadosMaximosPorComparsa: 4, especialidadIds: ["esp1", "esp2", "esp3"] },
  { id: "r-bailarina", codigo: "mejor_bailarina", nombre: "Mejor Bailarina", tipoSujeto: "PERSONA", tipoRubro: "ALEATORIO", nominadosMaximosPorComparsa: 4, especialidadIds: ["esp1", "esp2"] },
  { id: "r-traje", codigo: "mejor_traje_femenino", nombre: "Mejor Traje Femenino", tipoSujeto: "PERSONA", tipoRubro: "ALEATORIO", nominadosMaximosPorComparsa: 4, especialidadIds: ["esp1", "esp2"] },
  { id: "r-simpatia", codigo: "simpatia", nombre: "Simpatía", tipoSujeto: "PERSONA", tipoRubro: "ALEATORIO", nominadosMaximosPorComparsa: 4, especialidadIds: ["esp1", "esp2"] },
  { id: "r-pareja", codigo: "pareja_de_baile", nombre: "Mejor Pareja de Baile", tipoSujeto: "PAREJA", tipoRubro: "ALEATORIO", nominadosMaximosPorComparsa: 4, especialidadIds: ["esp1", "esp2"] },
  { id: "r-comision", codigo: "comision_de_frente", nombre: "Comisión de Frente", tipoSujeto: "GRUPO", tipoRubro: "NOMINATIVO", especialidadIds: ["esp1", "esp2"] },
  { id: "r-grupo", codigo: "mejor_grupo", nombre: "Mejor Grupo de Pasistas", tipoSujeto: "GRUPO", tipoRubro: "ALEATORIO", nominadosMaximosPorComparsa: 4, especialidadIds: ["esp1", "esp2"] },
];

function montarParticipacion({ sujetos = [], filas = [], registrar } = {}) {
  const registrarCandidatura = vi.fn(async (_e, _v, comparsaId, cuerpo) => {
    if (registrar) return registrar(cuerpo);
    return {
      ok: true,
      status: 201,
      cuerpo: {
        sujeto: { id: "s-nuevo", comparsaId, ...cuerpo.sujeto },
        nominaciones: cuerpo.rubroIds,
        filasCreadas: cuerpo.rubroIds.length,
      },
    };
  });
  const api = {
    listarComparsas: vi.fn(async () => ({ ok: true, cuerpo: { items: [comparsa] } })),
    listarParticipantes: vi.fn(async () => ({ ok: true, cuerpo: { items: [] } })),
    listarRubros: vi.fn(async () => ({ ok: true, cuerpo: { items: rubrosV23 } })),
    listarPlanillaVersion: vi.fn(async () => ({ ok: true, cuerpo: { items: filas } })),
    listarSujetosComparsa: vi.fn(async () => ({ ok: true, cuerpo: { items: sujetos } })),
    registrarCandidatura,
    listarNochesEdicion: async () => ({ ok: true, cuerpo: { items: [
      { id: "n1", nombre: "Primera", estado: "DRAFT", tipo: "COMPETENCIA" },
      { id: "n2", nombre: "Segunda", estado: "OPEN", tipo: "COMPETENCIA" },
    ] } }),
    listarSustitucionesAdmin: async () => ({ ok: true, cuerpo: { items: [] } }),
    registrarSustitucion: vi.fn(async (_, datos) => ({ ok: true, cuerpo: {
      ...datos, id: "sust1", titularNombre: "Ana Díaz", rubroNombre: "Reina", nocheNombre: "Primera",
    } })),
  };
  render(
    <PasoParticipacion
      edicion={edicionV23}
      versionActiva={versionActiva}
      comparsa={comparsa}
      api={api}
      especialidades={[
        { id: "esp1", nombre: "Baile" },
        { id: "esp2", nombre: "Vestuario" },
        { id: "esp3", nombre: "Batería" },
      ]}
    />,
  );
  return { api, registrarCandidatura };
}

test("sustitución de una persona nominada: solo borradores, confirmación e historial", async () => {
  const { api } = montarParticipacion({
    sujetos: [{ id: "s1", tipoSujeto: "PERSONA", nombre: "Ana Díaz", activo: true }],
    filas: [{ sujetoId: "s1", rubroId: "r-reina", comparsaId: "c1" }],
  });
  fireEvent.click(await screen.findByText("Sustituciones"));
  const panel = within(await screen.findByRole("region", { name: "Sustituciones de Aramí" }));
  await panel.findByRole("option", { name: "Primera" });
  expect(panel.queryByText("Segunda")).toBeNull();
  for (const [label, value] of [["Reemplazante", "Eva Pérez"], ["Motivo", "Lesión"], ["Respaldo", "Acta 12"]]) {
    fireEvent.change(panel.getByLabelText(label), { target: { value } });
  }
  fireEvent.click(panel.getByText("Registrar sustitución"));
  expect(api.registrarSustitucion).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Confirmar sustitución"));
  await panel.findByText(/Ana Díaz → Eva Pérez/);
  expect(api.registrarSustitucion).toHaveBeenCalledWith("e-v23", {
    nocheId: "n1", titularSujetoId: "s1", sustitutoNombre: "Eva Pérez", motivo: "Lesión",
    respaldo: "Acta 12", comparsaId: "c1", rubroVersionId: "r-reina",
  });
});

test("V2.3 muestra aviso de premios derivados y controles externos, sin DNI ni fecha de nacimiento, y limita 3 nominaciones por persona", async () => {
  const { registrarCandidatura } = montarParticipacion();
  const form = within(await screen.findByRole("region", { name: "Carga de participantes de Aramí" }));

  // No solicita DNI ni fecha de nacimiento
  expect(form.queryByLabelText(/DNI/i)).toBeNull();
  expect(form.queryByLabelText(/nacimiento/i)).toBeNull();

  // Separa premios derivados (Princesas) y controles externos
  expect(form.getByText(/Primera y Segunda Princesa/)).toBeVisible();
  expect(form.getByText(/lista de buena fe/i)).toBeVisible();

  // Los 4 trajes se cargan bajo PERSONA (no aparece tipo TRAJE si no hay rubros TRAJE)
  expect(form.getByRole("checkbox", { name: /Mejor Traje Femenino/ })).toBeVisible();

  // Limita a 3 rubros distintos por persona en el formulario
  fireEvent.change(form.getByLabelText("Nombre completo"), { target: { value: "Sofía Luna" } });
  fireEvent.click(form.getByRole("checkbox", { name: /Reina del Carnaval/ }));
  fireEvent.click(form.getByRole("checkbox", { name: /Mejor Bailarina/ }));
  fireEvent.click(form.getByRole("checkbox", { name: /Mejor Traje Femenino/ }));

  expect(form.getByText(/3\/3 nominaciones/i)).toBeVisible();
  expect(form.getByRole("checkbox", { name: /Simpatía/ })).toBeDisabled();

  fireEvent.click(form.getByRole("button", { name: "Guardar participante" }));
  await waitFor(() => expect(registrarCandidatura).toHaveBeenCalledTimes(1));
});

test("V2.3 registra pareja por nombre colectivo y cantidad 2, y grupo por nombre y cantidad >= 5 sin nómina ficticia", async () => {
  const { registrarCandidatura } = montarParticipacion();
  const form = within(await screen.findByRole("region", { name: "Carga de participantes de Aramí" }));

  // PAREJA: nombre colectivo + cantidad 2 (sin exigir dos campos separados)
  fireEvent.change(form.getByLabelText("Tipo"), { target: { value: "PAREJA" } });
  expect(form.queryByLabelText("Segundo integrante")).toBeNull();
  expect(form.getByLabelText("Cantidad de integrantes")).toHaveValue(2);
  fireEvent.change(form.getByLabelText("Nombre de la pareja"), { target: { value: "Pareja Estelar" } });
  fireEvent.click(form.getByRole("checkbox", { name: /Mejor Pareja de Baile/ }));
  fireEvent.click(form.getByRole("button", { name: "Guardar participante" }));

  await waitFor(() => expect(registrarCandidatura).toHaveBeenLastCalledWith("e-v23", "v1", "c1", {
    sujeto: { tipoSujeto: "PAREJA", nombre: "Pareja Estelar", cantidadIntegrantes: 2, representacion: null },
    rubroIds: ["r-pareja"],
  }));

  await waitFor(() => expect(form.getByLabelText("Tipo")).toBeEnabled());

  // GRUPO: sin textarea de nómina individual, pide cantidad (>= 5 para Comisión / Grupos)
  fireEvent.change(form.getByLabelText("Tipo"), { target: { value: "GRUPO" } });
  expect(form.queryByLabelText(/Integrantes \(opcional/i)).toBeNull();
  const inputCantidad = form.getByLabelText("Cantidad de integrantes");
  expect(inputCantidad).toHaveValue(5);

  fireEvent.change(form.getByLabelText("Nombre del grupo"), { target: { value: "Comisión Norte" } });
  fireEvent.change(inputCantidad, { target: { value: "4" } });
  fireEvent.click(form.getByRole("checkbox", { name: /Comisión de Frente/ }));
  fireEvent.click(form.getByRole("button", { name: "Guardar participante" }));
  expect(await form.findByRole("alert")).toHaveTextContent(/al menos 5 integrantes/i);
  expect(registrarCandidatura).toHaveBeenCalledTimes(1);

  fireEvent.change(inputCantidad, { target: { value: "5" } });
  fireEvent.click(form.getByRole("button", { name: "Guardar participante" }));
  await waitFor(() => expect(registrarCandidatura).toHaveBeenLastCalledWith("e-v23", "v1", "c1", {
    sujeto: { tipoSujeto: "GRUPO", nombre: "Comisión Norte", cantidadIntegrantes: 5, representacion: null },
    rubroIds: ["r-comision"],
  }));
});

test("SujetosSinPersona en V2.3 permite leer/editar TRAJE histórico pero no ofrece crear TRAJE nuevo", async () => {
  const api = {
    listarSujetosComparsa: vi.fn(async () => ({
      ok: true,
      cuerpo: {
        items: [
          { id: "s-traje", tipoSujeto: "TRAJE", nombre: "Traje Histórico", representacion: "Fantasía", activo: true },
          { id: "s-grupo", tipoSujeto: "GRUPO", nombre: "Comisión Sur", cantidadIntegrantes: 6, activo: true },
        ],
      },
    })),
  };
  render(<SujetosSinPersona edicion={edicionV23} comparsa={comparsa} api={api} />);
  const sec = within(await screen.findByRole("region", { name: "Carros, batería, banda y tema" }));

  // Sigue leyendo el sujeto TRAJE histórico y muestra la cantidad del grupo
  expect(sec.getByText("Traje Histórico")).toBeVisible();
  expect(sec.getByText(/Grupo · 6 integrantes/)).toBeVisible();

  // El selector de alta no ofrece crear TRAJE nuevo en V2.3
  const selector = sec.getByLabelText("Tipo");
  expect(within(selector).queryByRole("option", { name: "Traje" })).toBeNull();
});
