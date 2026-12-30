import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { SimulacionResultados } from "./SimulacionResultados.jsx";

const resultado = {
  edicion: { nombre: "Ensayo" }, generadoEn: "2026-12-30T12:00:00Z", noches: [{ id: "n1", nombre: "Primera" }],
  escenarios: ["A", "B", "C", "D"].map((codigo, i) => ({
    codigo,
    formula: { seleccionNominado: i % 2 ? "MEJOR_PROMEDIO_FINAL" : "MEJOR_POR_NOCHE", acumulacionIndividuales: i < 2 ? "PROMEDIO_NOCHES" : "SUMA_NOCHES" },
    comparsas: [{ comparsaId: "c", nombre: "Comparsa", total: [5, 3.66, 15, 11][i], generalesBruto: 0, individuales: 5, descuentoGeneral: 0, descuentoRubros: 0,
      noches: [{ nocheId: "n1", generales: 0, individuales: 5 }],
      rubrosIndividuales: [{ rubroId: "r", nombre: "Bailarina", aporte: 5, noches: [{ nocheId: "n1", candidatos: [{ sujetoId: "s", nombre: "Persona de ensayo", promedio: 5, promedioFinal: 3.66 }] }] }],
    }],
  })),
};

test("compara las cuatro fórmulas y permite consultar el detalle sin publicación", async () => {
  const api = { simularResultados: vi.fn().mockResolvedValue({ ok: true, cuerpo: resultado }) };
  render(<SimulacionResultados api={api} edicionId="e" />);
  expect(screen.getByText("Simulación: resultados no oficiales")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Comparar las cuatro fórmulas" }));
  const tabla = await screen.findByRole("table", { name: "Totales simulados por comparsa" });
  expect(within(tabla).getByText("3,66")).toBeInTheDocument();
  expect(within(tabla).getByText("15,00")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Detalle del escenario"), { target: { value: "D" } });
  expect(screen.getByText("Comparsa — Total simulado: 11,00")).toBeInTheDocument();
  expect(api.simularResultados).toHaveBeenCalledWith("e");
  expect(screen.queryByRole("button", { name: /publicar|emitir|ganador/i })).not.toBeInTheDocument();
});

test("muestra errores de dominio y permite reintentar", async () => {
  const api = { simularResultados: vi.fn().mockResolvedValue({ ok: false, cuerpo: { mensaje: "Requiere tres noches cerradas." } }) };
  render(<SimulacionResultados api={api} edicionId="e" />);
  fireEvent.click(screen.getByRole("button"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Requiere tres noches cerradas.");
  expect(screen.getByRole("button")).toBeEnabled();
});
