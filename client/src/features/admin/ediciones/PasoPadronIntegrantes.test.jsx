import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { ConfiguracionEdicion } from "./components/ConfiguracionEdicion/ConfiguracionEdicion.jsx";

const edicion = {
  id: "e1", nombre: "Carnaval", anio: 2027, estado: "CONFIGURING",
  version: { id: "v1", numero: 1, estado: "BORRADOR" },
};

test("el paso unificado gestiona comparsas y guarda participantes con varias competencias en una llamada", async () => {
  let comparsasActuales = [];
  const crearComparsa = vi.fn(async (_id, datos) => {
    const creada = { ...datos, id: "c1", activa: true };
    comparsasActuales = [creada];
    return { ok: true, cuerpo: creada };
  });
  const registrarCandidatura = vi.fn(async (_edicion, _version, _comparsa, cuerpo) => ({
    ok: true, cuerpo: {
      sujeto: { id: "s1", tipoSujeto: cuerpo.sujeto.tipoSujeto, participanteNombre: cuerpo.sujeto.nombreCompleto },
      nominaciones: cuerpo.rubroIds, filasCreadas: cuerpo.rubroIds.length,
    },
  }));
  render(<ConfiguracionEdicion edicion={edicion} alVolver={() => {}} api={{
    listarNochesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
    listarEspecialidadesEdicion: async () => ({ ok: true, cuerpo: { items: [{ id: "esp1", nombre: "Coreografía" }] } }),
    listarComparsas: async () => ({ ok: true, cuerpo: { items: comparsasActuales } }),
    listarRubros: async () => ({ ok: true, cuerpo: { items: [
      { id: "r1", nombre: "Reina", tipoSujeto: "PERSONA", tipoRubro: "ALEATORIO", especialidadIds: ["esp1"] },
      { id: "r2", nombre: "Anunciadora", tipoSujeto: "PERSONA", tipoRubro: "NOMINATIVO", especialidadIds: ["esp1"] },
    ] } }),
    listarPlanillaVersion: async () => ({ ok: true, cuerpo: { items: [] } }),
    listarParticipantes: async () => ({ ok: true, cuerpo: { items: [] } }),
    listarSujetosComparsa: async () => ({ ok: true, cuerpo: { items: [] } }),
    crearComparsa,
    registrarCandidatura,
  }} />);

  fireEvent.click(screen.getByRole("button", { name: /Comparsas y participantes/ }));
  const comparsas = within(await screen.findByRole("region", { name: "Comparsas" }));
  fireEvent.click(comparsas.getByRole("button", { name: "Nueva comparsa" }));
  fireEvent.change(comparsas.getByLabelText("Nombre de la comparsa"), { target: { value: "Poramba" } });
  fireEvent.click(comparsas.getByRole("button", { name: "Agregar comparsa" }));
  expect(await comparsas.findByText("Poramba")).toBeVisible();
  fireEvent.click(comparsas.getByRole("button", { name: "Participantes de Poramba" }));
  expect(screen.getByRole("dialog", { name: "Poramba — Cargar participante" })).toBeVisible();

  const carga = within(await screen.findByRole("region", { name: "Carga de participantes de Poramba" }));
  fireEvent.change(carga.getByLabelText("Tipo"), { target: { value: "PERSONA" } });
  fireEvent.change(carga.getByLabelText("Nombre completo"), { target: { value: "Ana Gómez" } });
  fireEvent.change(carga.getByLabelText(/Representa/), { target: { value: "La primavera" } });
  fireEvent.click(carga.getByRole("checkbox", { name: /Reina/ }));
  fireEvent.click(carga.getByRole("checkbox", { name: /Anunciadora/ }));
  fireEvent.click(carga.getByRole("button", { name: "Guardar participante" }));

  await waitFor(() => expect(registrarCandidatura).toHaveBeenCalledWith("e1", "v1", "c1", {
    sujeto: { tipoSujeto: "PERSONA", nombreCompleto: "Ana Gómez", esMenor: false, representacion: "La primavera" },
    rubroIds: ["r1", "r2"],
  }));
  expect(await screen.findByText(/Fila guardada/)).toBeVisible();
});
