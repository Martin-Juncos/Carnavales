import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { ConsolidadoIncidencias, formatearMmSs } from "./ConsolidadoIncidencias.jsx";

test("formatearMmSs formatea segundos en mm:ss", () => {
  expect(formatearMmSs(0)).toBe("0:00");
  expect(formatearMmSs(299)).toBe("4:59");
  expect(formatearMmSs(1800)).toBe("30:00");
  expect(formatearMmSs(1801)).toBe("30:01");
  expect(formatearMmSs(2700)).toBe("45:00");
});

test("muestra incidentes generales, alertas de tres jornadas, tiempos y textos sin exclusión automática", () => {
  const datos = {
    incidentesGenerales: [{ operacionId: "op-g1", descripcion: "Lluvia intensa" }],
    comparsas: [
      {
        id: "c1",
        nombre: "Aramí",
        nochesConIncumplimientoIntegrantes: 1,
        incumplimientosDistintosEntreNoches: false,
        noches: [
          {
            nocheId: "n1",
            nocheNombre: "Primera noche",
            alertasIntegrantes: ["menores"],
            dimensionesAlertas: ["altura"],
            incidentes: [{ operacionId: "op-1", descripcion: "Demora en manga" }],
            resumenTiempos: {
              retrasoIngresoSegundos: 1801,
              excesoSalidaSegundos: 60,
              bateriaSegundos: 299,
              cedeTurno: true,
            },
          },
        ],
      },
      {
        id: "c2",
        nombre: "Porambá",
        nochesConIncumplimientoIntegrantes: 3,
        incumplimientosDistintosEntreNoches: true,
        noches: [
          {
            nocheId: "n1",
            nocheNombre: "Primera noche",
            alertasIntegrantes: ["total"],
            dimensionesAlertas: [],
            incidentes: [],
            resumenTiempos: {
              retrasoIngresoSegundos: 0,
              excesoSalidaSegundos: 0,
              bateriaSegundos: 540,
              cedeTurno: false,
            },
          },
        ],
      },
    ],
  };

  render(<ConsolidadoIncidencias datos={datos} />);

  expect(screen.getByText(/Lluvia intensa/)).toBeVisible();
  expect(screen.getByText(/1 jornada con incumplimiento.*sin exclusión automática/i)).toBeVisible();
  expect(screen.getByText(/30:01.*cede turno/i)).toBeVisible();
  expect(screen.getByText(/4:59.*inferior a 5 min/i)).toBeVisible();
  expect(screen.getByText(/Integrantes: menores/)).toBeVisible();
  expect(screen.getByText(/Dimensiones: altura/)).toBeVisible();
  expect(screen.getByText(/Demora en manga/)).toBeVisible();

  expect(screen.getByText(/3 jornadas con incumplimiento.*requiere resolución con acta.*sin exclusión automática/i)).toBeVisible();
  expect(screen.getByText(/pendiente C3/i)).toBeVisible();
  expect(screen.getByText(/9:00.*supera 8 min/i)).toBeVisible();
});
