import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { RegistroDesfile } from "./RegistroDesfile.jsx";

function abrir() {
  const api = {
    consultarIncidencias: async () => ({ ok: true, cuerpo: {
      incidentesGenerales: [{ operacionId: "op", descripcion: "Lluvia" }],
      comparsas: [{ id: "c", nombre: "Aramí", nochesConIncumplimientoIntegrantes: 1, noches: [{
        nocheId: "n", nocheNombre: "Primera", alertasIntegrantes: ["menores"], dimensionesAlertas: ["altura"],
        incidentes: [], resumenTiempos: { retrasoIngresoSegundos: 1801, bateriaSegundos: 299, cedeTurno: true },
      }] }],
    } }),
    consultarSustituciones: async () => ({ ok: true, cuerpo: { items: [
      { id: "s", titularNombre: "Ana", sustitutoNombre: "Eva", respaldo: "Nota 1" },
    ] } }),
    consultarResoluciones: async () => ({ ok: true, cuerpo: { items: [] } }),
    supervisarSustitucion: vi.fn(async () => ({ ok: true, cuerpo: { id: "s", supervisadoEn: "2026-12-29" } })),
    registrarResolucion: vi.fn().mockResolvedValueOnce({ ok: false })
      .mockImplementation(async (_, cuerpo) => ({ ok: true, cuerpo: { ...cuerpo, id: "r" } })),
  };
  render(<RegistroDesfile api={api} id="e" />);
  fireEvent.click(screen.getByText("Incidencias, sustituciones y resoluciones"));
  return api;
}

test("consolida alertas y tiempos sin excluir automáticamente", async () => {
  abrir();
  await screen.findByText(/Lluvia/);
  screen.getByText(/30:01.*cede turno/i);
  screen.getByText(/Integrantes: menores/);
  screen.getByText(/Dimensiones: altura/);
  screen.getByText(/1 jornada.*sin exclusión automática/i);
});

test("supervisa solo al confirmar", async () => {
  const api = abrir();
  fireEvent.click(await screen.findByText("Supervisar"));
  expect(api.supervisarSustitucion).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Confirmar supervisión"));
  await screen.findByText("Supervisada");
  expect(api.supervisarSustitucion).toHaveBeenCalledWith("e", "s");
});

test("registra la decisión y el acta con la misma operación al reintentar", async () => {
  const api = abrir();
  for (const [campo, value] of [["Alcance", "Comparsas"], ["Decisión", "Suspender"], ["Referencia al acta", "Acta 21"]]) {
    fireEvent.change(await screen.findByLabelText(campo), { target: { value } });
  }
  fireEvent.click(screen.getByText("Registrar resolución"));
  expect(api.registrarResolucion).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Confirmar resolución"));
  await screen.findByRole("alert");
  fireEvent.click(screen.getByText("Confirmar resolución"));
  await waitFor(() => expect(api.registrarResolucion).toHaveBeenCalledTimes(2));
  expect(api.registrarResolucion.mock.calls[1]).toEqual(api.registrarResolucion.mock.calls[0]);
  expect(api.registrarResolucion.mock.calls[1][1]).toMatchObject({
    referenciaActa: "Acta 21", decision: "Suspender", operationId: expect.any(String),
  });
});
