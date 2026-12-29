import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { PenalizacionesEscribano } from "./PenalizacionesEscribano.jsx";

async function renderizar(versionMotor, { alertasShowBateria = [] } = {}) {
  const edicion = { id: "e", estado: "OPEN", versionMotor };
  const noche = { id: "n1", nombre: "Primera noche" };
  const comparsa = { id: "c1", pasadaId: "p1", nombre: "Aramí" };
  const contexto = {
    edicion,
    noches: [{ ...noche, comparsas: [comparsa] }],
    rubros: [
      { id: "r1", codigo: "diseno_e_interpretacion", nombre: "Diseño e Interpretación" },
      { id: "r7", codigo: "bateria", nombre: "Batería" },
    ],
    informes: [],
    alertasShowBateria,
  };
  const api = {
    obtenerContextoPenalizaciones: async () => ({ ok: true, cuerpo: contexto }),
    listarPenalizaciones: async () => ({ ok: true, cuerpo: { items: [] } }),
    registrarPenalizacion: vi.fn(async () => ({ ok: false, cuerpo: {} })),
  };
  render(<PenalizacionesEscribano api={api} edicion={edicion} />);
  await screen.findByRole("combobox", { name: "Tipo" });
  return api;
}

const cambiar = (nombre, value) => fireEvent.change(screen.getByLabelText(nombre), { target: { value } });

test("V2.3: 30:00 y 30:01 descuentan lo mismo, pero solo el segundo cede turno", async () => {
  const api = await renderizar("GOYA_2027_V2_3");
  cambiar("Minutos", "30");
  expect(screen.getByText(/15,00 pts/)).toBeVisible();
  expect(screen.queryByText(/cede turno/i)).toBeNull();
  cambiar("Segundos", "1");
  expect(screen.getByText(/15,00 pts/)).toBeVisible();
  expect(screen.getByText(/cede turno/i)).toBeVisible();
  cambiar("Motivo", "Demora");
  cambiar("Referencia de acta", "Acta 3");
  fireEvent.click(screen.getByRole("button", { name: "Registrar penalización" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("30:01");
  expect(screen.getByRole("dialog")).toHaveTextContent(/cede turno/i);
  fireEvent.click(screen.getByRole("button", { name: "Confirmar penalización" }));
  expect(api.registrarPenalizacion).toHaveBeenCalledWith("e", expect.objectContaining({
    minutos: 30, duracionRealSegundos: 1801,
  }));
  await screen.findByText("No se pudo registrar la penalización.");
});

test("V2.3: el show se carga completo, solo se descuenta el exceso de 8 minutos", async () => {
  const api = await renderizar("GOYA_2027_V2_3");
  cambiar("Tipo", "EXCESO_SHOW_BATERIA");
  cambiar("Rubro afectado", "r7");
  cambiar("Motivo", "Show");
  cambiar("Referencia de acta", "Acta 4");
  const registrar = screen.getByRole("button", { name: "Registrar penalización" });
  cambiar("Minutos", "4");
  cambiar("Segundos", "59");
  expect(screen.getByText(/inferior a 5 min/i)).toBeVisible();
  expect(registrar).toBeDisabled();
  cambiar("Minutos", "8");
  cambiar("Segundos", "0");
  expect(registrar).toBeDisabled();
  cambiar("Minutos", "9");
  expect(screen.getByText(/0,50 pts/)).toBeVisible();
  fireEvent.click(registrar);
  expect(screen.getByRole("dialog")).toHaveTextContent("9:00");
  fireEvent.click(screen.getByRole("button", { name: "Confirmar penalización" }));
  expect(api.registrarPenalizacion).toHaveBeenCalledWith("e", expect.objectContaining({
    minutos: 1, duracionRealSegundos: 540, rubroVersionId: "r7",
  }));
  await screen.findByText("No se pudo registrar la penalización.");
});

test("V2.3: 45:00 descuenta 22,50 pts sin tope y cede turno", async () => {
  const api = await renderizar("GOYA_2027_V2_3");
  cambiar("Minutos", "45");
  cambiar("Segundos", "0");
  expect(screen.getByText(/22,50 pts/)).toBeVisible();
  expect(screen.getByText(/cede turno/i)).toBeVisible();
  cambiar("Motivo", "Demora prolongada");
  cambiar("Referencia de acta", "Acta 5");
  fireEvent.click(screen.getByRole("button", { name: "Registrar penalización" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("45:00");
  expect(screen.getByRole("dialog")).toHaveTextContent(/cede turno/i);
  fireEvent.click(screen.getByRole("button", { name: "Confirmar penalización" }));
  expect(api.registrarPenalizacion).toHaveBeenCalledWith("e", expect.objectContaining({
    minutos: 45, duracionRealSegundos: 2700,
  }));
  await screen.findByText("No se pudo registrar la penalización.");
});

test("en GOYA_2027_V2_3 muestra 20,00 pts sin tope, restringe exceso a Batería y alerta show menor a 5 min", async () => {
  await renderizar("GOYA_2027_V2_3", {
    alertasShowBateria: [{
      nocheId: "n1",
      nocheNombre: "Primera noche",
      comparsaId: "c1",
      comparsaNombre: "Aramí",
      duracionSegundos: 240,
      alerta: "SHOW_BATERIA_INFERIOR_5_MIN",
    }],
  });

  expect(screen.getByText(/inferior a 5 min/i)).toBeVisible();

  fireEvent.change(screen.getByRole("combobox", { name: "Tipo" }), { target: { value: "RETRASO_INGRESO" } });
  fireEvent.change(screen.getByLabelText("Minutos"), { target: { value: "40" } });
  expect(screen.getByText(/20,00 pts/)).toBeVisible();
  expect(screen.getByText(/sin tope/i)).toBeVisible();
  expect(screen.getByText(/cede turno/i)).toBeVisible();

  fireEvent.change(screen.getByRole("combobox", { name: "Tipo" }), { target: { value: "EXCESO_SHOW_BATERIA" } });
  const selectorRubro = screen.getByRole("combobox", { name: "Rubro afectado" });
  const opciones = [...selectorRubro.options].map((o) => o.textContent);
  expect(opciones).toEqual(["Seleccionar rubro afectado...", "bateria · Batería"]);
});

test("en GOYA_2027_V1 conserva tope de 30 min (15,00 pts)", async () => {
  await renderizar("GOYA_2027_V1");
  expect(screen.queryByLabelText("Segundos")).toBeNull();
  fireEvent.change(screen.getByRole("combobox", { name: "Tipo" }), { target: { value: "RETRASO_INGRESO" } });
  fireEvent.change(screen.getByLabelText("Minutos"), { target: { value: "40" } });
  expect(screen.getByText(/15,00 pts/)).toBeVisible();
  expect(screen.getByText(/tope 30 min/i)).toBeVisible();
});

test("P13: integra consolidado multinoche, dimensiones en informes y trazabilidad incidente → penalización", async () => {
  const edicion = { id: "e", estado: "OPEN", versionMotor: "GOYA_2027_V2_3" };
  const informe = {
    id: "inf-1",
    nocheId: "n1",
    nombre: "Primera noche",
    version: 2,
    generadoEn: "2027-01-10T03:00:00Z",
    autor: "Comisario Ana",
    pendientes: [],
    referencias: ["COMISARIO", "REPRESENTANTE_LEGAL"],
    incidentesGenerales: [],
    sha256: "abc123",
    pasadas: [{
      pasada: { id: "p1", comparsa: "Aramí" },
      desarrollo: { ingreso: "2027-01-10T01:00:00Z", salida: "2027-01-10T02:00:00Z" },
      conteos: [],
      dimensiones: [{
        operacionId: "dim-1",
        version: 1,
        referenciaActaInicial: "Acta Inicial 1/2027",
        cronometrosSincronizados: true,
        estructuras: [{ tipo: "CARRO", nombre: "Carro Sol", anchoM: 2.5, largoM: 3.5, alertas: ["ancho"] }],
        alertas: ["Carro Sol: ancho"],
      }],
      incidentes: [{
        operacionId: "inc-1",
        version: 1,
        observadaEn: "2027-01-10T01:30:00Z",
        descripcion: "Retraso de ingreso: 31 minutos",
        campos: { evidencia: "Cronómetro oficial" },
        ampliaciones: [],
      }],
    }],
  };
  const consolidado = {
    incidentesGenerales: [],
    comparsas: [{
      id: "c1",
      nombre: "Aramí",
      nochesConIncumplimientoIntegrantes: 2,
      incumplimientosDistintosEntreNoches: false,
      noches: [{
        nocheId: "n1",
        nocheNombre: "Primera noche",
        alertasIntegrantes: ["menores"],
        dimensionesAlertas: ["Carro Sol: ancho"],
        incidentes: [{ operacionId: "inc-1", descripcion: "Retraso de ingreso: 31 minutos" }],
        resumenTiempos: { retrasoIngresoSegundos: 1860, excesoSalidaSegundos: 0, bateriaSegundos: 360, cedeTurno: true },
      }],
    }],
  };
  const api = {
    obtenerContextoPenalizaciones: async () => ({
      ok: true,
      cuerpo: {
        edicion,
        noches: [{ id: "n1", nombre: "Primera noche", comparsas: [{ id: "c1", pasadaId: "p1", nombre: "Aramí" }] }],
        rubros: [{ id: "r7", codigo: "bateria", nombre: "Batería" }],
        informes: [informe],
        alertasShowBateria: [],
      },
    }),
    listarPenalizaciones: async () => ({ ok: true, cuerpo: { items: [] } }),
    consultarIncidenciasDesfile: vi.fn(async () => ({ ok: true, cuerpo: consolidado })),
    registrarPenalizacion: vi.fn(async (_id, payload) => ({
      ok: true,
      cuerpo: {
        id: "pen-1",
        ...payload,
        estado: "ACTIVA",
        puntosDescuento: 15.5,
        cedioTurno: true,
        impidePremiosComparsa: false,
        noche: { id: "n1", nombre: "Primera noche" },
        comparsa: { id: "c1", nombre: "Aramí" },
        informeVersion: 2,
      },
    })),
  };

  render(<PenalizacionesEscribano api={api} edicion={edicion} />);
  expect(await screen.findByText(/2 jornadas con incumplimiento.*sin exclusión automática/i)).toBeVisible();
  expect(screen.getByText(/31:00.*cede turno/i)).toBeVisible();
  fireEvent.click(screen.getByText(/Primera noche · Versión 2/));
  expect(screen.getByText(/Acta Inicial 1\/2027/)).toBeVisible();
  expect(screen.getByText(/Carro Sol.*2\.5.*3\.5/)).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "Registrar penalización desde este incidente" }));
  cambiar("Motivo", "Demora documentada");
  cambiar("Referencia de acta", "Acta COC 12/2027");
  fireEvent.click(screen.getByRole("button", { name: "Registrar penalización" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirmar penalización" }));

  await screen.findByText(/Acta COC 12\/2027/);
  expect(api.registrarPenalizacion).toHaveBeenCalledWith("e", expect.objectContaining({
    informeId: "inf-1",
    incidenteId: "inc-1",
    referenciaActa: "Acta COC 12/2027",
    tipo: "RETRASO_INGRESO",
    minutos: 31,
    duracionRealSegundos: 1860,
  }));
});
