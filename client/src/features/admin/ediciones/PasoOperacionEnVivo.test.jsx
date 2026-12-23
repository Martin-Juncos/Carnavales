import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { ConfiguracionEdicion } from "./components/ConfiguracionEdicion/ConfiguracionEdicion.jsx";

const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

test("Paso 7 (En vivo) opens the edition and opens a DRAFT night with idempotent UUID and modal confirmation", async () => {
  const abrirEdicion = vi.fn(async () => ({ ok: true, cuerpo: { edicionId: "e1", estado: "OPEN" } }));
  const abrirNoche = vi.fn()
    .mockResolvedValueOnce({
      ok: false,
      status: 409,
      cuerpo: {
        error: "apertura_con_bloqueantes",
        mensaje: "La noche tiene requisitos pendientes.",
        bloqueantes: [
          { codigo: "especialidades_sin_jurado", especialidades: [{ id: "e1", codigo: "J1", nombre: "Vestuario" }] },
          { codigo: "especialidades_sin_planilla", especialidades: [{ id: "e1", codigo: "J1", nombre: "Vestuario" }] },
        ],
      },
    })
    .mockResolvedValueOnce({ ok: true, cuerpo: { nocheId: "n1", estado: "OPEN" } });

  render(<ConfiguracionEdicion
    edicion={{
      id: "e1",
      nombre: "Carnaval",
      anio: 2027,
      estado: "CONFIGURING",
      version: { id: "v1", numero: 1, estado: "PUBLICADA" },
    }}
    alVolver={() => {}}
    api={{
      listarNochesEdicion: async () => ({
        ok: true,
        cuerpo: { items: [{ id: "n1", orden: 1, nombre: "Primera noche", tipo: "COMPETENCIA", estado: "DRAFT" }] },
      }),
      listarEspecialidadesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
      abrirEdicion,
      abrirNoche,
    }}
  />);

  await screen.findByText("Primera noche");
  fireEvent.click(screen.getByRole("button", { name: /Planilla y apertura/ }));

  const secVivo = within(await screen.findByRole("region", { name: "Operación en vivo" }));
  fireEvent.click(secVivo.getByRole("button", { name: "Abrir edición" }));
  const modalEd = within(screen.getByRole("dialog", { name: "Abrir edición" }));
  fireEvent.click(modalEd.getByRole("button", { name: "Confirmar apertura" }));
  await secVivo.findByText(/Edición abierta correctamente/);
  expect(abrirEdicion).toHaveBeenCalledWith("e1", expect.stringMatching(uuidRe));

  fireEvent.click(secVivo.getByRole("button", { name: "Abrir Primera noche" }));
  let modalNoche = within(screen.getByRole("dialog", { name: "Abrir jornada para votación" }));
  fireEvent.click(modalNoche.getByRole("button", { name: "Confirmar apertura de jornada" }));
  expect(await secVivo.findByText("Falta asignar un jurado activo en esta jornada: Vestuario.")).toBeVisible();
  expect(secVivo.getByText("Falta preparar o guardar la planilla en esta jornada: Vestuario.")).toBeVisible();

  fireEvent.click(secVivo.getByRole("button", { name: "Abrir Primera noche" }));
  modalNoche = within(screen.getByRole("dialog", { name: "Abrir jornada para votación" }));
  fireEvent.click(modalNoche.getByRole("button", { name: "Confirmar apertura de jornada" }));
  await secVivo.findByText(/Jornada «Primera noche» abierta para votación/);
  expect(abrirNoche).toHaveBeenLastCalledWith("e1", "n1", expect.stringMatching(uuidRe));
  expect(await screen.findByText(/quedan en solo lectura/)).toBeVisible();
});

test("Opening an edition keeps the draft editable; publication happens when opening the first night", async () => {
  const publicarVersion = vi.fn(async () => ({
    ok: true,
    cuerpo: { id: "v1", numero: 1, estado: "PUBLICADA" },
  }));
  const abrirEdicion = vi.fn(async () => ({ ok: true, cuerpo: { edicionId: "e1", estado: "OPEN" } }));
  const abrirNoche = vi.fn(async () => ({ ok: true, cuerpo: { nocheId: "n1", estado: "OPEN" } }));
  const generarPlanillaVersion = vi.fn(async () => ({ ok: true }));

  render(<ConfiguracionEdicion
    planillas={{}}
    edicion={{
      id: "e1",
      nombre: "Carnaval",
      anio: 2027,
      estado: "CONFIGURING",
      version: { id: "v1", numero: 1, estado: "BORRADOR" },
    }}
    alVolver={() => {}}
    api={{
      listarNochesEdicion: async () => ({
        ok: true,
        cuerpo: { items: [{ id: "n1", orden: 1, nombre: "Primera noche", tipo: "COMPETENCIA", estado: "DRAFT" }] },
      }),
      listarEspecialidadesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
      publicarVersion,
      generarPlanillaVersion,
      abrirEdicion,
      abrirNoche,
    }}
  />);

  fireEvent.click(await screen.findByRole("button", { name: /Planilla y apertura/ }));
  const secVivo = within(await screen.findByRole("region", { name: "Operación en vivo" }));
  fireEvent.click(secVivo.getByRole("button", { name: "Abrir edición" }));
  const modalEd = within(screen.getByRole("dialog", { name: "Abrir edición" }));
  fireEvent.click(modalEd.getByRole("button", { name: "Confirmar apertura" }));

  await secVivo.findByText(/Edición abierta correctamente/);
  expect(abrirEdicion).toHaveBeenCalledWith("e1", expect.stringMatching(uuidRe));
  expect(publicarVersion).not.toHaveBeenCalled();

  fireEvent.click(secVivo.getByRole("button", { name: "Abrir Primera noche" }));
  const modalNoche = within(screen.getByRole("dialog", { name: "Abrir jornada para votación" }));
  fireEvent.click(modalNoche.getByRole("button", { name: "Confirmar apertura de jornada" }));

  await secVivo.findByText(/Jornada «Primera noche» abierta para votación/);
  expect(publicarVersion).not.toHaveBeenCalled();
  expect(abrirNoche).toHaveBeenCalledWith("e1", "n1", expect.stringMatching(uuidRe), { versionId: "v1" });
  expect(generarPlanillaVersion).not.toHaveBeenCalled();
});

test("Advierte y exige confirmación adicional al abrir una jornada competitiva mientras otra sigue abierta", async () => {
  const abrirNoche = vi.fn(async () => ({ ok: true, cuerpo: { nocheId: "n2", estado: "OPEN" } }));

  render(<ConfiguracionEdicion
    edicion={{
      id: "e1",
      nombre: "Carnaval",
      anio: 2027,
      estado: "OPEN",
      version: { id: "v1", numero: 1, estado: "CONGELADA" },
    }}
    alVolver={() => {}}
    api={{
      listarNochesEdicion: async () => ({
        ok: true,
        cuerpo: {
          items: [
            { id: "n1", orden: 1, nombre: "Primera noche", tipo: "COMPETENCIA", estado: "OPEN" },
            { id: "n2", orden: 2, nombre: "Segunda noche", tipo: "COMPETENCIA", estado: "DRAFT" },
          ],
        },
      }),
      listarEspecialidadesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
      abrirNoche,
    }}
  />);

  fireEvent.click(await screen.findByRole("button", { name: /Planilla y apertura/ }));
  const secVivo = within(await screen.findByRole("region", { name: "Operación en vivo" }));
  fireEvent.click(secVivo.getByRole("button", { name: "Abrir Segunda noche" }));

  const modalNoche = within(screen.getByRole("dialog", { name: "Abrir jornada para votación" }));
  expect(modalNoche.getByRole("alert")).toHaveTextContent(/Primera noche/);
  const btnConfirmar = modalNoche.getByRole("button", { name: "Confirmar apertura de jornada" });
  expect(btnConfirmar).toBeDisabled();

  fireEvent.click(modalNoche.getByRole("checkbox", { name: /Confirmo abrir esta jornada mientras otra sigue abierta/ }));
  expect(btnConfirmar).toBeEnabled();
  fireEvent.click(btnConfirmar);

  await secVivo.findByText(/Jornada «Segunda noche» abierta para votación/);
  expect(abrirNoche).toHaveBeenCalledWith("e1", "n2", expect.stringMatching(uuidRe));
});

test("keeps draft in BORRADOR when opening a night fails with 409, and warns when saving order leaves a specialty without rows", async () => {
  const alPublicar = vi.fn();
  const abrirNoche = vi.fn(async () => ({
    ok: false,
    status: 409,
    cuerpo: {
      error: "apertura_con_bloqueantes",
      mensaje: "La noche tiene requisitos pendientes.",
      bloqueantes: [{ codigo: "especialidades_sin_planilla", especialidades: [{ id: "esp2", nombre: "Batería" }] }],
    },
  }));
  const guardarSeleccion = vi.fn(async (_ed, _v, _n, _e, ids) => ({ ok: true, cuerpo: { configurada: true, filaIds: ids } }));

  render(<ConfiguracionEdicion
    edicion={{
      id: "e1",
      nombre: "Carnaval",
      anio: 2027,
      estado: "OPEN",
      version: { id: "v1", numero: 1, estado: "BORRADOR" },
    }}
    alVolver={() => {}}
    alAgregar={alPublicar}
    planillas={{
      listarVersiones: async () => ({ ok: true, cuerpo: { items: [{ id: "v1", numero: 1, estado: "BORRADOR" }] } }),
      obtenerSeleccion: async () => ({ ok: true, cuerpo: { configurada: false, filaIds: [] } }),
      listarCandidatas: async (_ed, _v, _n, espId) => ({
        ok: true,
        cuerpo: { items: espId === "esp1" ? [{ id: "f1" }] : [] },
      }),
      guardarSeleccion,
    }}
    api={{
      listarNochesEdicion: async () => ({
        ok: true,
        cuerpo: { items: [{ id: "n1", orden: 1, nombre: "Noche 01", tipo: "COMPETENCIA", estado: "DRAFT" }] },
      }),
      listarEspecialidadesEdicion: async () => ({
        ok: true,
        cuerpo: {
          items: [
            { id: "esp1", nombre: "Baile", codigo: "BAILE", orden: 1, activa: true },
            { id: "esp2", nombre: "Batería", codigo: "BATERIA", orden: 2, activa: true },
          ],
        },
      }),
      listarComparsas: async () => ({ ok: true, cuerpo: { items: [{ id: "c1", nombre: "Sol", activa: true }] } }),
      obtenerOrdenNoche: async () => ({ ok: true, cuerpo: { items: [{ comparsaId: "c1", orden: 1 }] } }),
      guardarOrdenNoche: async () => ({ ok: true, cuerpo: { items: [{ comparsaId: "c1", orden: 1 }] } }),
      obtenerChecklistPublicacion: async () => ({
        ok: true,
        cuerpo: {
          publicable: true,
          bloqueantes: [],
          advertencias: [],
          resumen: {
            filasPorEspecialidad: [
              { especialidadId: "esp1", nombre: "Baile", filas: 1 },
              { especialidadId: "esp2", nombre: "Batería", filas: 0 },
            ],
          },
        },
      }),
      obtenerVistaPreviaVersion: async () => ({ ok: true, cuerpo: { grupos: [] } }),
      abrirNoche,
    }}
  />);

  fireEvent.click(await screen.findByRole("button", { name: /Planilla y apertura/ }));
  const secHab = within(await screen.findByRole("region", { name: "Planilla y habilitación" }));
  expect(await secHab.findByText("Falta sincronizar planillas")).toBeVisible();
  expect(secHab.queryByText("Lista para abrir")).toBeNull();
  expect(secHab.getByText(/Falta preparar filas base para: Batería/)).toBeVisible();

  fireEvent.click(secHab.getByRole("button", { name: "Orden de pasada de Noche 01" }));
  fireEvent.click(await secHab.findByRole("button", { name: "Guardar orden" }));
  fireEvent.click(within(screen.getByRole("dialog", { name: "Guardar orden de salida" })).getByRole("button", { name: "Confirmar orden" }));
  await secHab.findByText(/Todavía faltan filas elegibles en: Noche 01 · Batería/);
  expect(secHab.queryByText(/planillas actualizadas/)).toBeNull();

  fireEvent.click(secHab.getByRole("button", { name: "Abrir Noche 01" }));
  fireEvent.click(within(screen.getByRole("dialog", { name: "Abrir jornada para votación" })).getByRole("button", { name: "Confirmar apertura de jornada" }));
  expect(await secHab.findByText("Falta preparar o guardar la planilla en esta jornada: Batería.")).toBeVisible();
  // La versión sigue en BORRADOR: el botón sigue siendo "Preparar y sincronizar planillas"
  expect(secHab.getByRole("button", { name: "Preparar y sincronizar planillas" })).toBeVisible();
  expect(alPublicar).not.toHaveBeenCalled();
});
