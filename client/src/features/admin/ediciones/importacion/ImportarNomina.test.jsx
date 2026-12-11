import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { vi, test, expect } from "vitest";
import { ImportarNomina } from "./ImportarNomina.jsx";

vi.mock("./leer-archivo.js", () => ({
  leerArchivo: async () => ({ huellaArchivo: "a".repeat(64), fuente: "Página 1: Persona de prueba", filas: [{
    nombre: "Persona de prueba", tipoSujeto: "PERSONA", cargo: "Solista", representacion: "",
    integrantes: [], rubrosDeclarados: ["Baile"], rubroIds: [], revisado: false, origen: "Página 1",
  }] }),
}));

test("exige revisión y modal antes de guardar; reintenta el mismo operationId tras timeout", async () => {
  vi.stubGlobal("URL", { createObjectURL: () => "blob:prueba", revokeObjectURL: () => {} });
  const confirmar = vi.fn().mockRejectedValueOnce(new Error("Timeout"))
    .mockResolvedValue({ ok: true, cuerpo: { nuevos: 1, filasCreadas: 1 } });
  const api = {
    previsualizarImportacionNomina: vi.fn().mockResolvedValue({ ok: true, cuerpo: {
      revision: "revision", nuevos: 1, existentes: 0, sinRubros: 0,
      distribucion: [{ nombre: "Persona de prueba", asignaciones: [{ rubroId: "r", nombre: "Baile", especialidades: [{ nombre: "Danza" }] }] }],
    } }),
    confirmarImportacionNomina: confirmar,
  };
  render(<ImportarNomina edicion={{ id: "e", nombre: "Prueba" }} comparsa={{ id: "c", nombre: "Comparsa" }}
    versionId="v" rubros={[{ id: "r", nombre: "Baile", tipoSujeto: "PERSONA" }]} api={api} />);
  fireEvent.click(screen.getByRole("button", { name: "Importar nómina" }));
  fireEvent.change(screen.getByLabelText("Archivo de la comparsa"), { target: { files: [new File(["csv"], "prueba.csv")] } });
  fireEvent.click(screen.getByRole("button", { name: "Leer archivo" }));
  await screen.findByText("Registro 1 de 1");
  expect(screen.getByRole("button", { name: "Previsualizar distribución" })).toBeDisabled();
  fireEvent.click(screen.getByLabelText("Revisé identidad, tipo, rubros y fuente de este registro"));
  fireEvent.click(screen.getByRole("button", { name: "Previsualizar distribución" }));
  await screen.findByText("Distribución validada por el servidor");
  expect(confirmar).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar importación…" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirmar y guardar" }));
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Confirmar importación…" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirmar y guardar" }));
  await waitFor(() => expect(confirmar).toHaveBeenCalledTimes(2));
  expect(confirmar.mock.calls[0][2]).toEqual(confirmar.mock.calls[1][2]);
  await screen.findByText("Nómina importada");
  vi.unstubAllGlobals();
});
