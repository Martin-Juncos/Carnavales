import { render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { ReglamentoJurado } from "./SeccionesJurado.jsx";
import { Planilla } from "../Planilla/Planilla.jsx";
import { claveCacheReglamento } from "../../utils/planilla-local.js";

test("ReglamentoJurado muestra escala, especialidades asignadas y criteria, y funciona offline desde caché", async () => {
  const almacen = new Map();
  const cacheOffline = {
    leer: vi.fn(async (clave) => almacen.get(JSON.stringify(clave)) ?? null),
    escribir: vi.fn(async (clave, valor) => { almacen.set(JSON.stringify(clave), valor); }),
  };
  const datosReglamento = {
    version: { id: "v1", numero: 1, estado: "CONGELADA", fuente: "GOYA_2027_V2_3" },
    edicion: { id: "e1", nombre: "Carnaval 2027", anio: 2027 },
    escala: { minimo: 1, maximo: 5 },
    especialidadesAsignadas: [{ id: "esp-bat", codigo: "GOYA_MUSI", nombre: "Batería" }],
    rubros: [
      {
        id: "r1",
        codigo: "reina_del_carnaval",
        nombre: "Reina del Carnaval",
        evaluable: true,
        especialidades: [
          { id: "esp-baile", codigo: "GOYA_CORE", nombre: "Baile" },
          { id: "esp-vest", codigo: "GOYA_VEST", nombre: "Vestuario" },
          { id: "esp-bat", codigo: "GOYA_MUSI", nombre: "Batería" },
        ],
      },
      {
        id: "r2",
        codigo: "bailarina_infantil",
        nombre: "Mejor Bailarina Infantil",
        evaluable: true,
        especialidades: [
          { id: "esp-baile", codigo: "GOYA_CORE", nombre: "Baile" },
          { id: "esp-vest", codigo: "GOYA_VEST", nombre: "Vestuario" },
        ],
      },
    ],
    requisitos: [],
    premios: [],
  };
  const contextos = [{
    asignacionId: "a1",
    noche: { id: "n1", nombre: "Noche 1", edicion: { id: "e1", nombre: "Carnaval 2027" } },
    especialidad: { id: "esp-bat", nombre: "Batería" },
  }];

  const apiOnline = {
    obtenerReglamentoJurado: vi.fn(async () => ({ ok: true, cuerpo: datosReglamento })),
  };
  const { unmount } = render(
    <ReglamentoJurado api={apiOnline} contextos={contextos} juradoId="j1" cacheOffline={cacheOffline} />,
  );

  expect(await screen.findByText(/Escala de puntaje: 1 a 5.*0 = No se presentó/i)).toBeVisible();
  expect(screen.getByText(/Especialidades asignadas: Batería/i)).toBeVisible();
  expect(screen.getByText("Reina del Carnaval")).toBeVisible();
  await waitFor(() => expect(cacheOffline.escribir).toHaveBeenCalledWith(
    claveCacheReglamento("j1", "e1"),
    datosReglamento,
  ));
  unmount();

  const apiOffline = {
    obtenerReglamentoJurado: vi.fn(async () => { throw new TypeError("Sin red"); }),
  };
  render(<ReglamentoJurado api={apiOffline} contextos={contextos} juradoId="j1" cacheOffline={cacheOffline} />);
  expect(await screen.findByText(/Sin conexión: mostrando la última copia guardada del reglamento/i)).toBeVisible();
  expect(screen.getByText(/Escala de puntaje: 1 a 5.*0 = No se presentó/i)).toBeVisible();
  expect(screen.getByText(/Especialidades asignadas: Batería/i)).toBeVisible();
});

test("Planilla muestra la escala vigente y cantidad de criterios asignados incluso sin conexión", async () => {
  const planilla = {
    asignacionId: "a1",
    versionId: "v1",
    recepcionHabilitada: true,
    escala: { minimo: 1, maximo: 5 },
    noche: { id: "n1", nombre: "Noche 1", orden: 1, estado: "OPEN" },
    especialidad: { id: "esp-bat", nombre: "Batería", codigo: "GOYA_MUSI" },
    comparsas: [{ id: "c1", nombre: "Aramí" }],
    filas: [
      {
        id: "f1",
        orden: 1,
        evaluable: true,
        rubro: { id: "r1", codigo: "tema_inedito_melodia", nombre: "Melodía", permiteNoPresentado: true },
        sujeto: { id: "s1", tipo: "TEMA_INEDITO", nombre: "Tema Aramí", comparsa: { id: "c1", nombre: "Aramí" } },
      },
      {
        id: "f2",
        orden: 2,
        evaluable: true,
        rubro: { id: "r2", codigo: "presentador", nombre: "Mejor Presentador/a", permiteNoPresentado: true },
        sujeto: { id: "s2", tipo: "PERSONA", nombre: "Luis", comparsa: { id: "c1", nombre: "Aramí" } },
      },
    ],
  };
  const cacheOffline = {
    leer: vi.fn(async () => ({ planilla })),
    escribir: vi.fn(async () => {}),
  };
  const api = {
    obtenerPlanillaJurado: vi.fn(async () => { throw new TypeError("Offline"); }),
  };
  render(
    <Planilla
      api={api}
      juradoId="j1"
      contexto={{ asignacionId: "a1", noche: planilla.noche, especialidad: planilla.especialidad }}
      guardar={vi.fn(async (_c, fn) => fn(undefined))}
      cacheOffline={cacheOffline}
      onCambioEstado={() => {}}
      onVolver={() => {}}
    />,
  );

  expect(await screen.findByText(/Escala 1 a 5 · 0 = No se presentó/i)).toBeVisible();
  expect(screen.getByText(/2 criterios asignados/i)).toBeVisible();
});
