import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { crearClienteApi } from "../../../../shared/api/cliente-api.js";
import { PanelEscribano } from "../PanelEscribano/PanelEscribano.jsx";
import { PenalizacionesEscribano } from "./PenalizacionesEscribano.jsx";

async function abrirMenu() {
  const candidatos = await screen.findAllByRole("button", {
    name: /Abrir menú de navegación|Expandir menú lateral|Cerrar menú/,
  });
  const toggles = candidatos.filter((boton) => boton.hasAttribute("aria-expanded"));
  if (toggles.length !== 1) {
    throw new Error(`Se esperaba un único control de menú lateral con aria-expanded; encontrados: ${toggles.length}`);
  }
  const toggle = toggles[0];
  const nombre = toggle.getAttribute("aria-label") ?? "";
  const expanded = toggle.getAttribute("aria-expanded");
  if (expanded === "false") {
    if (!/Abrir menú de navegación|Expandir menú lateral/.test(nombre)) {
      throw new Error(`Control de apertura inválido: nombre="${nombre}" aria-expanded="${expanded}"`);
    }
    fireEvent.click(toggle);
    return;
  }
  if (expanded === "true") return;
  throw new Error(`Estado inesperado de aria-expanded en menú lateral: "${String(expanded)}"`);
}

async function abrirRegistro(estado = "OPEN") {
  const edicion = { id: "e", estado };
  const noche = { id: "n2", nombre: "Segunda noche" };
  const comparsa = { id: "c2", pasadaId: "pasada", nombre: "Estrella" };
  const incidente = { operacionId: "inc", version: 2, descripcion: "Exceso en show de batería: 4 minutos", campos: {}, ampliaciones: [] };
  const informe = {
    id: "d2", version: 2, nocheId: noche.id, nombre: noche.nombre, pendientes: [],
    incidentesGenerales: [{ ...incidente, operacionId: "general", descripcion: "Incidente general" }],
    pasadas: [{ pasada: { id: "pasada", comparsa: "Estrella" }, conteos: [], incidentes: [
      incidente, { ...incidente, operacionId: "otro", version: 3, descripcion: "Posible demora de 5 o 6 minutos" },
    ] }],
  };
  const anterior = {
    id: "p", noche, comparsa, estado: "ANULADA", referenciaActa: "Acta previa", tipo: "RETRASO_SALIDA",
    informeId: "d1", informeVersion: 1, incidenteId: "inc", minutos: 2, puntosDescuento: 1,
  };
  const contexto = {
    edicion, noches: [{ id: "n1", nombre: "Primera", comparsas: [{ id: "c1", nombre: "Sol" }] },
      { ...noche, comparsas: [comparsa] }],
    rubros: [{ id: "r1", codigo: "G1", nombre: "Diseño" }, { id: "r7", codigo: "G7", nombre: "Batería" }],
    informes: [informe, { ...informe, id: "d1", version: 1 }],
  };
  const registrarPenalizacion = vi.fn(async (_, datos) => ({ ok: true, cuerpo: {
    ...datos, id: "nueva", noche, comparsa, estado: "ACTIVA", puntosDescuento: 2, informeVersion: 2,
  } }));
  const api = {
    obtenerContextoPenalizaciones: async () => ({ ok: true, cuerpo: contexto }),
    listarPenalizaciones: async () => ({ ok: true, cuerpo: { items: [anterior] } }),
    registrarPenalizacion,
  };
  render(<PenalizacionesEscribano api={api} edicion={edicion} />);
  fireEvent.click(await screen.findByText(/Segunda noche · Versión 2/));
  return registrarPenalizacion;
}

const cambiar = (nombre, value) => fireEvent.change(screen.getByRole("combobox", { name: nombre }), { target: { value } });
const completarActa = () => {
  fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Exceso constatado" } });
  fireEvent.change(screen.getByLabelText("Referencia de acta"), { target: { value: "Acta nueva" } });
};

test("batería exige elegir rubro, limpia minutos y confirma el destino del descuento", async () => {
  const registrar = await abrirRegistro();
  const minutos = screen.getByLabelText("Minutos");
  fireEvent.change(minutos, { target: { value: "6" } });
  cambiar("Tipo", "EXCESO_SHOW_BATERIA");
  expect(minutos).toHaveValue(null);
  const rubro = screen.getByRole("combobox", { name: "Rubro afectado" });
  expect(rubro).toHaveValue("");
  expect(rubro.options[1]).toHaveTextContent("G7 · Batería");
  fireEvent.change(minutos, { target: { value: "4" } });
  completarActa();
  const guardar = screen.getByRole("button", { name: "Registrar penalización" });
  fireEvent.click(guardar);
  expect(screen.queryByRole("dialog")).toBeNull();
  cambiar("Rubro afectado", "r7");
  fireEvent.click(guardar);
  const modal = screen.getByRole("dialog");
  expect(modal).toHaveTextContent("G7 · Batería");
  expect(modal).toHaveTextContent("2,00 pts");
  expect(registrar).not.toHaveBeenCalled();
  fireEvent.click(within(modal).getByRole("button", { name: "Confirmar penalización" }));
  await screen.findByText("Acta nueva", { selector: "small" });
  expect(minutos).toHaveValue(null);
  expect(rubro).toHaveValue("");
});

test("la tabla conserva la versión histórica, número, descripción y UUID incluso tras el cierre", async () => {
  await abrirRegistro("CLOSED");
  const tabla = screen.getByRole("table");
  expect(within(tabla).getByTitle("inc")).toHaveTextContent("Informe v1 · #2 · Exceso en show de batería: 4 minutos");
  expect(screen.queryByRole("button", { name: /desde este incidente/ })).toBeNull();
});

test("cambiar de incidente descarta la sugerencia anterior", async () => {
  await abrirRegistro();
  fireEvent.click(screen.getAllByRole("button", { name: /desde este incidente/ })[0]);
  cambiar("Rubro afectado", "r7");
  cambiar(/Incidente del informe/, "d2:otro");
  expect(screen.getByRole("combobox", { name: "Tipo" })).toHaveValue("");
  expect(screen.getByLabelText("Minutos")).toHaveValue(null);
  cambiar("Tipo", "EXCESO_SHOW_BATERIA");
  expect(screen.getByRole("combobox", { name: "Rubro afectado" })).toHaveValue("");
});

test("el acceso por pasada sugiere datos editables, advierte vínculos y exige acta y confirmación", async () => {
  const registrar = await abrirRegistro();
  const informe = screen.getByText(/Segunda noche · Versión 2/).closest("details");
  const botones = within(informe).getAllByRole("button", { name: "Registrar penalización desde este incidente" });
  expect(botones).toHaveLength(2);
  fireEvent.click(botones[0]);
  expect(screen.getByRole("combobox", { name: "Noche" })).toHaveValue("n2");
  expect(screen.getByRole("combobox", { name: "Comparsa" })).toHaveValue("c2");
  expect(screen.getByRole("combobox", { name: /Incidente del informe/ })).toHaveValue("d2:inc");
  expect(screen.getByRole("combobox", { name: "Tipo" })).toHaveValue("EXCESO_SHOW_BATERIA");
  expect(screen.getByLabelText("Minutos")).toHaveValue(4);
  expect(screen.getByText(/ya tiene penalizaciones vinculadas/i)).toHaveTextContent("Acta previa");
  cambiar("Rubro afectado", "r7");
  fireEvent.click(screen.getByRole("button", { name: "Registrar penalización" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  completarActa();
  fireEvent.click(screen.getByRole("button", { name: "Registrar penalización" }));
  expect(registrar).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Confirmar penalización" }));
  await screen.findByText("Acta nueva", { selector: "small" });
  expect(registrar).toHaveBeenCalledExactlyOnceWith("e", expect.objectContaining({
    nocheId: "n2", comparsaId: "c2", informeId: "d2", incidenteId: "inc", rubroVersionId: "r7",
    tipo: "EXCESO_SHOW_BATERIA", minutos: 4, referenciaActa: "Acta nueva",
  }));
  fireEvent.click(within(informe).getAllByRole("button", { name: "Registrar penalización desde este incidente" })[1]);
  expect(screen.getByRole("combobox", { name: "Tipo" })).toHaveValue("");
  expect(screen.getByLabelText("Minutos")).toHaveValue(null);
});

test("the penalizaciones client posts explicit JSON confirmations", async () => {
  const fetch = vi.fn(async () => Response.json({ id: "p1" }));
  const api = crearClienteApi(fetch);
  await api.registrarPenalizacion("e1", { operationId: "op1", tipo: "MINIMO_INTEGRANTES" });
  expect(fetch).toHaveBeenCalledWith("/api/escribano/ediciones/e1/penalizaciones", expect.objectContaining({
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ operationId: "op1", tipo: "MINIMO_INTEGRANTES", confirmar: true }),
    signal: expect.any(AbortSignal),
  }));
  await api.anularPenalizacion("e1", "p1", { motivoAnulacion: "Error", referenciaActaAnulacion: "Acta 2" });
  expect(fetch).toHaveBeenLastCalledWith("/api/escribano/ediciones/e1/penalizaciones/p1/anular", expect.objectContaining({
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ motivoAnulacion: "Error", referenciaActaAnulacion: "Acta 2", confirmar: true }),
    signal: expect.any(AbortSignal),
  }));
});

test("the Escribano previews D14 discount, registers after confirmation, and voids an active penalty", async () => {
  const edicion = { id: "e1", nombre: "Carnaval 2027", anio: 2027, estado: "OPEN", cerradaEn: null };
  const creada = {
    id: "p1",
    operationId: "op-1",
    edicionId: "e1",
    noche: { id: "n1", nombre: "Primera noche", orden: 1 },
    comparsa: { id: "c1", nombre: "Aymara" },
    rubro: null,
    tipo: "RETRASO_INGRESO",
    minutos: 35,
    puntosDescuento: 15,
    cedioTurno: true,
    impidePremiosComparsa: false,
    motivo: "Demora técnica",
    referenciaActa: "Acta 12",
    estado: "ACTIVA",
    registradaEn: "2026-11-24T12:00:00Z",
    anulacion: null,
  };
  const anulada = {
    ...creada,
    estado: "ANULADA",
    anulacion: { anuladaEn: "2026-11-24T12:10:00Z", motivo: "Rectificada", referenciaActa: "Acta 13" },
  };
  const api = {
    listarNochesEscribano: async () => ({ ok: true, cuerpo: { items: [] } }),
    consultarCierreNoche: vi.fn(),
    cerrarNoche: vi.fn(),
    listarEdicionesEscribano: async () => ({ ok: true, cuerpo: { items: [edicion] } }),
    consultarCierreTotal: vi.fn().mockResolvedValue({
      ok: true, cuerpo: { edicionId: "e1", estado: "OPEN", puedeCerrar: false, motivo: "noches_en_votacion", cerradaEn: null },
    }),
    cerrarVotacionTotal: vi.fn(),
    obtenerContextoPenalizaciones: async () => ({
      ok: true,
      cuerpo: {
        edicion,
        noches: [{ id: "n1", orden: 1, nombre: "Primera noche", estado: "OPEN", comparsas: [{ id: "c1", pasadaId: "p", nombre: "Aymara", categoria: "PRIMERA" }] }],
        informes: [{ id: "d1", version: 2, nocheId: "n1", nombre: "Primera noche", pendientes: ["Sin salida"],
          incidentesGenerales: [], pasadas: [{ pasada: { id: "p", comparsa: "Aymara" }, conteos: [],
            incidentes: [{ operacionId: "i1", descripcion: "Demora constatada", campos: { evidencia: "Video 3" }, ampliaciones: [] }] }] }],
        rubros: [{ id: "r1", codigo: "BAT", nombre: "Show de batería", tipoSujeto: "BATERIA" }],
      },
    }),
    listarPenalizaciones: vi.fn().mockResolvedValue({ ok: true, cuerpo: { items: [] } }),
    registrarPenalizacion: vi.fn().mockResolvedValue({ ok: true, status: 201, cuerpo: creada }),
    anularPenalizacion: vi.fn().mockResolvedValue({ ok: true, status: 200, cuerpo: anulada }),
  };

  render(<PanelEscribano api={api} />);
  await abrirMenu();
  fireEvent.click(await screen.findByRole("button", { name: /^Penalizaciones/ }));
  const seccionPenalizaciones = await screen.findByRole("region", { name: "Penalizaciones" });

  await within(seccionPenalizaciones).findByText("Todavía no hay penalizaciones registradas.");
  fireEvent.click(screen.getByText(/Primera noche · Versión 2/));
  expect(screen.getByText(/Video 3/)).toBeVisible();
  fireEvent.change(screen.getByLabelText(/Incidente del informe/), { target: { value: "d1:i1" } });
  fireEvent.change(within(seccionPenalizaciones).getByLabelText("Minutos"), { target: { value: "35" } });
  expect(within(seccionPenalizaciones).getByText(/15,00 pts.*cede turno/i)).toBeVisible();
  fireEvent.change(within(seccionPenalizaciones).getByLabelText("Motivo"), { target: { value: "Demora técnica" } });
  fireEvent.change(within(seccionPenalizaciones).getByLabelText("Referencia de acta"), { target: { value: "Acta 12" } });

  fireEvent.click(within(seccionPenalizaciones).getByRole("button", { name: "Registrar penalización" }));
  expect(api.registrarPenalizacion).not.toHaveBeenCalled();

  const modalRegistro = screen.getByRole("dialog");
  expect(within(modalRegistro).getByText(/Demora constatada/)).toBeVisible();
  fireEvent.click(within(modalRegistro).getByRole("button", { name: "Confirmar penalización" }));
  await within(seccionPenalizaciones).findByText("Demora técnica");
  expect(api.registrarPenalizacion).toHaveBeenCalledTimes(1);
  expect(api.registrarPenalizacion.mock.calls[0][0]).toBe("e1");
  expect(api.registrarPenalizacion.mock.calls[0][1]).toMatchObject({
    informeId: "d1", incidenteId: "i1",
    nocheId: "n1", comparsaId: "c1", tipo: "RETRASO_INGRESO", minutos: 35, motivo: "Demora técnica", referenciaActa: "Acta 12",
  });
  expect(typeof api.registrarPenalizacion.mock.calls[0][1].operationId).toBe("string");

  fireEvent.click(within(seccionPenalizaciones).getByRole("button", { name: /^Anular/ }));
  const modalAnular = screen.getByRole("dialog");
  fireEvent.change(within(modalAnular).getByLabelText("Motivo de anulación"), { target: { value: "Rectificada" } });
  fireEvent.change(within(modalAnular).getByLabelText("Referencia de acta de anulación"), { target: { value: "Acta 13" } });
  fireEvent.click(within(modalAnular).getByRole("button", { name: "Confirmar anulación" }));

  await within(seccionPenalizaciones).findByText("Anulada");
  expect(api.anularPenalizacion).toHaveBeenCalledExactlyOnceWith("e1", "p1", {
    motivoAnulacion: "Rectificada", referenciaActaAnulacion: "Acta 13",
  });
});

test("penalizaciones switches to read-only when the edition is CLOSED", async () => {
  const edicion = { id: "e1", nombre: "Carnaval 2027", anio: 2027, estado: "CLOSED", cerradaEn: "2026-11-24T13:00:00Z" };
  const api = {
    listarNochesEscribano: async () => ({ ok: true, cuerpo: { items: [] } }),
    consultarCierreNoche: vi.fn(),
    cerrarNoche: vi.fn(),
    listarEdicionesEscribano: async () => ({ ok: true, cuerpo: { items: [edicion] } }),
    consultarCierreTotal: vi.fn(),
    cerrarVotacionTotal: vi.fn(),
    obtenerContextoPenalizaciones: async () => ({ ok: true, cuerpo: { edicion, noches: [], rubros: [],
      informes: [{ id: "d", nombre: "Primera noche", version: 1, pasadas: [], pendientes: [],
        incidentesGenerales: [{ operacionId: "g", descripcion: "Falla general", campos: {},
          ampliaciones: [{ operacionId: "a", campos: { resolucion: "Justificada por la COC" } }] }] }],
    } }),
    listarPenalizaciones: async () => ({
      ok: true,
      cuerpo: {
        items: [{
          id: "p1", operationId: "op1", edicionId: "e1",
          noche: { id: "n1", nombre: "Primera noche", orden: 1 },
          comparsa: { id: "c1", nombre: "Aymara" }, rubro: null,
          tipo: "MINIMO_INTEGRANTES", minutos: null, puntosDescuento: 0,
          cedioTurno: false, impidePremiosComparsa: true,
          motivo: "Sin mínimo", referenciaActa: "Acta 5", estado: "ACTIVA",
          registradaEn: "2026-11-24T12:00:00Z", anulacion: null,
        }],
      },
    }),
    registrarPenalizacion: vi.fn(),
    anularPenalizacion: vi.fn(),
  };

  render(<PanelEscribano api={api} />);
  await abrirMenu();
  fireEvent.click(await screen.findByRole("button", { name: /^Penalizaciones/ }));
  const seccion = await screen.findByRole("region", { name: "Penalizaciones" });
  await within(seccion).findByText("Las penalizaciones quedaron congeladas por el cierre total.");
  fireEvent.click(screen.getByText(/Primera noche · Versión 1/));
  expect(screen.getByText(/Justificada por la COC/)).toBeVisible();
  expect(screen.queryByLabelText(/Incidente del informe/)).toBeNull();
  expect(within(seccion).queryByRole("button", { name: "Registrar penalización" })).toBeNull();
  expect(within(seccion).queryByRole("button", { name: /^Anular/ })).toBeNull();
});

test("failed penalty confirmation renders a single alert inside the modal and clears on cancel", async () => {
  const edicion = { id: "e1", nombre: "Carnaval 2027", anio: 2027, estado: "OPEN", cerradaEn: null };
  const api = {
    listarNochesEscribano: async () => ({ ok: true, cuerpo: { items: [] } }),
    consultarCierreNoche: vi.fn(),
    cerrarNoche: vi.fn(),
    listarEdicionesEscribano: async () => ({ ok: true, cuerpo: { items: [edicion] } }),
    consultarCierreTotal: vi.fn().mockResolvedValue({
      ok: true, cuerpo: { edicionId: "e1", estado: "OPEN", puedeCerrar: false, motivo: "noches_en_votacion", cerradaEn: null },
    }),
    cerrarVotacionTotal: vi.fn(),
    obtenerContextoPenalizaciones: async () => ({
      ok: true,
      cuerpo: {
        edicion,
        noches: [{ id: "n1", orden: 1, nombre: "Primera noche", estado: "OPEN", comparsas: [{ id: "c1", nombre: "Aymara", categoria: "PRIMERA" }] }],
        rubros: [],
      },
    }),
    listarPenalizaciones: async () => ({ ok: true, cuerpo: { items: [] } }),
    registrarPenalizacion: vi.fn().mockResolvedValue({ ok: false, cuerpo: { mensaje: "Fallo de prueba." } }),
    anularPenalizacion: vi.fn(),
  };

  render(<PanelEscribano api={api} />);
  await abrirMenu();
  fireEvent.click(await screen.findByRole("button", { name: /^Penalizaciones/ }));
  const seccion = await screen.findByRole("region", { name: "Penalizaciones" });
  await within(seccion).findByText("Todavía no hay penalizaciones registradas.");
  fireEvent.change(within(seccion).getByLabelText("Motivo"), { target: { value: "Demora" } });
  fireEvent.change(within(seccion).getByLabelText("Referencia de acta"), { target: { value: "Acta 99" } });
  fireEvent.click(within(seccion).getByRole("button", { name: "Registrar penalización" }));

  const modal = screen.getByRole("dialog");
  fireEvent.click(within(modal).getByRole("button", { name: "Confirmar penalización" }));
  expect(await within(modal).findByRole("alert")).toHaveTextContent("Fallo de prueba.");
  expect(screen.getAllByRole("alert")).toHaveLength(1);

  fireEvent.click(within(modal).getByRole("button", { name: "Cancelar" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
});
