import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { App } from "./App.jsx";

function crearSwSimulado(inicial = {}) {
  let estado = {
    disponible: false,
    actualizando: false,
    activadaEnOtraPestana: false,
    error: "",
    ...inicial,
  };
  const listeners = new Set();
  return {
    obtenerEstado: () => estado,
    suscribir(listener) {
      listeners.add(listener);
      listener(estado);
      return () => listeners.delete(listener);
    },
    aplicarActualizacion: vi.fn(async () => {}),
    emitir(parcial) {
      estado = { ...estado, ...parcial };
      for (const listener of [...listeners]) listener(estado);
    },
  };
}

function apiJuradoBase({ contextos = [], planilla = null } = {}) {
  return {
    obtenerSesion: vi.fn(async () => ({
      ok: true,
      cuerpo: { user: { id: "jur-1", name: "Jurado Prueba", email: "jur@carnaval.test" } },
    })),
    obtenerMisRoles: vi.fn(async () => ({
      ok: true,
      cuerpo: { roles: ["JURADO"] },
    })),
    listarContextosJurado: vi.fn(async () => ({
      ok: true,
      cuerpo: { items: contextos },
    })),
    obtenerPlanillaJurado: vi.fn(async () => ({
      ok: true,
      cuerpo: planilla,
    })),
    cerrarSesion: vi.fn(async () => ({ ok: true })),
  };
}

function contextoAbierto() {
  return {
    asignacionId: "asig-1",
    noche: {
      id: "n-1",
      nombre: "Noche 1",
      fecha: "2027-02-01",
      estado: "OPEN",
      edicion: { id: "ed-1", nombre: "Carnaval 2027" },
    },
    especialidad: { id: "esp-1", nombre: "Batería" },
  };
}

function planillaAbierta() {
  return {
    versionId: "ver-1",
    noche: {
      id: "n-1",
      nombre: "Noche 1",
      fecha: "2027-02-01",
      estado: "OPEN",
      edicion: { id: "ed-1", nombre: "Carnaval 2027" },
    },
    especialidad: { id: "esp-1", nombre: "Batería" },
    filas: [],
    acuse: null,
  };
}

describe("App — actualización manual de la PWA", () => {
  afterEach(() => {
    localStorage.clear();
  });

  test("muestra el aviso con botón Actualizar y nunca aplica ni recarga automáticamente", async () => {
    const sw = crearSwSimulado({ disponible: true });
    const api = apiJuradoBase();

    render(
      <App
        api={api}
        actualizacionSw={sw}
        verificarPlanillasPendientes={vi.fn(async () => "SIN_PENDIENTES")}
      />,
    );

    const aviso = await screen.findByText(/nueva versión disponible/i);
    expect(aviso).toHaveAttribute("role", "status");
    expect(screen.getByRole("button", { name: "Actualizar" })).toBeVisible();
    expect(sw.aplicarActualizacion).not.toHaveBeenCalled();
  });

  test("sin votación en curso ni pendientes, Actualizar aplica la actualización directamente", async () => {
    const sw = crearSwSimulado({ disponible: true });
    const api = apiJuradoBase();

    render(
      <App
        api={api}
        actualizacionSw={sw}
        verificarPlanillasPendientes={vi.fn(async () => "SIN_PENDIENTES")}
      />,
    );

    await screen.findByRole("button", { name: "Abrir menú de navegación" });
    fireEvent.click(await screen.findByRole("button", { name: "Actualizar" }));
    await waitFor(() => expect(sw.aplicarActualizacion).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("con planilla abierta advierte, permite seguir trabajando y solo actualiza si se confirma", async () => {
    const sw = crearSwSimulado({ disponible: true });
    const api = apiJuradoBase({
      contextos: [contextoAbierto()],
      planilla: planillaAbierta(),
    });
    const guardar = vi.fn(async (_clave, actualizar) => actualizar({ estado: "borrador", puntajes: {} }));

    render(
      <App
        api={api}
        guardarPlanillaLocal={guardar}
        actualizacionSw={sw}
        verificarPlanillasPendientes={vi.fn(async () => "SIN_PENDIENTES")}
      />,
    );

    fireEvent.click(await screen.findByRole("button", { name: /Noche 1/ }));
    expect(await screen.findByText(/planilla en curso/i)).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Actualizar" }));
    const dialogo = await screen.findByRole("dialog");
    expect(dialogo).toHaveTextContent(/planilla abierta en edición/i);

    fireEvent.click(screen.getByRole("button", { name: "Seguir trabajando" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(sw.aplicarActualizacion).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Actualizar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Actualizar igualmente" }));
    await waitFor(() => expect(sw.aplicarActualizacion).toHaveBeenCalledTimes(1));
  });

  test("con confirmaciones pendientes del Jurado pide confirmación y preserva datos locales", async () => {
    const sw = crearSwSimulado({ disponible: true });
    const api = apiJuradoBase();

    render(
      <App
        api={api}
        actualizacionSw={sw}
        verificarPlanillasPendientes={vi.fn(async () => "PENDIENTES")}
      />,
    );

    await screen.findByRole("button", { name: "Abrir menú de navegación" });
    fireEvent.click(await screen.findByRole("button", { name: "Actualizar" }));
    const dialogo = await screen.findByRole("dialog");
    expect(dialogo).toHaveTextContent(/pendientes de recepción oficial/i);
    expect(dialogo).toHaveTextContent(/no se borrarán/i);
    expect(sw.aplicarActualizacion).not.toHaveBeenCalled();
  });

  test("con registros pendientes del Comisario pide confirmación y no borra localStorage", async () => {
    const clave = `comisario:v1:${JSON.stringify(["com-1", "ed-1", "n-1"])}`;
    localStorage.setItem(clave, JSON.stringify({
      formato: 1,
      usuarioId: "com-1",
      jornada: { id: "n-1", edicion: { id: "ed-1" }, pasadas: [] },
      series: { "items:general": { items: [] } },
      cola: [{ serie: "items", pasadaId: null, registro: { version: 0, operationId: "op-1", observadaEn: "2027-02-01T00:00:00Z" } }],
    }));

    const sw = crearSwSimulado({ disponible: true });
    const api = {
      obtenerSesion: vi.fn(async () => ({
        ok: true,
        cuerpo: { user: { id: "com-1", name: "Comisario Prueba" } },
      })),
      obtenerMisRoles: vi.fn(async () => ({ ok: true, cuerpo: { roles: ["COMISARIO"] } })),
      listarNochesComisario: vi.fn(async () => ({ ok: true, cuerpo: { items: [] } })),
      cerrarSesion: vi.fn(async () => ({ ok: true })),
    };

    render(<App api={api} actualizacionSw={sw} />);

    await screen.findByRole("button", { name: "Abrir menú de navegación" });
    fireEvent.click(await screen.findByRole("button", { name: "Actualizar" }));
    const dialogo = await screen.findByRole("dialog");
    expect(dialogo).toHaveTextContent(/Comisario pendientes de sincronizar/i);
    expect(localStorage.getItem(clave)).not.toBeNull();
    expect(sw.aplicarActualizacion).not.toHaveBeenCalled();
  });

  test("cuando el almacenamiento es NO_VERIFICABLE pide confirmación antes de actualizar", async () => {
    const sw = crearSwSimulado({ disponible: true });
    const api = apiJuradoBase();

    render(
      <App
        api={api}
        actualizacionSw={sw}
        verificarPlanillasPendientes={vi.fn(async () => "NO_VERIFICABLE")}
      />,
    );

    await screen.findByRole("button", { name: "Abrir menú de navegación" });
    fireEvent.click(await screen.findByRole("button", { name: "Actualizar" }));
    const dialogo = await screen.findByRole("dialog");
    expect(dialogo).toHaveTextContent(/No se pudo verificar si hay planillas o registros pendientes/i);
    expect(sw.aplicarActualizacion).not.toHaveBeenCalled();
  });

  test("muestra alerta de error de activación sin recargar", async () => {
    const sw = crearSwSimulado({
      disponible: true,
      error: "No se pudo aplicar la actualización. Revisá la conexión e intentá nuevamente.",
    });
    const api = apiJuradoBase();

    render(
      <App
        api={api}
        actualizacionSw={sw}
        verificarPlanillasPendientes={vi.fn(async () => "SIN_PENDIENTES")}
      />,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(/No se pudo aplicar la actualización/i);
    expect(sw.aplicarActualizacion).not.toHaveBeenCalled();
  });
});
