import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { ConfiguracionEdicion } from "./components/ConfiguracionEdicion/ConfiguracionEdicion.jsx";
import { sincronizarPlanillaEdicion, sincronizarPlanillaNoche } from "./sincronizar-planilla.js";

test("sincronizarPlanillaEdicion automates scale 1-5, missing non-person subjects, base sheet generation, and per-night selection", async () => {
  const guardarEscala = vi.fn(async () => ({ ok: true, cuerpo: { minimo: 1, maximo: 5 } }));
  const crearSujetoComparsa = vi.fn(async () => ({ ok: true, cuerpo: { id: "s-auto" } }));
  const generarPlanillaVersion = vi.fn(async () => ({ ok: true, cuerpo: { creadas: 2 } }));
  const guardarSeleccion = vi.fn(async () => ({ ok: true, cuerpo: { configurada: true, filaIds: ["f1", "f2"] } }));

  const resultado = await sincronizarPlanillaEdicion({
    edicionId: "e1",
    versionActiva: { id: "v1", numero: 1, estado: "BORRADOR" },
    noches: [{ id: "n1", orden: 1, nombre: "Noche 1", tipo: "COMPETENCIA", estado: "DRAFT" }],
    especialidades: [{ id: "esp1", nombre: "Música", activa: true }],
    api: {
      obtenerEscala: async () => ({ ok: true, cuerpo: null }),
      guardarEscala,
      listarRubros: async () => ({
        ok: true,
        cuerpo: { items: [{ id: "r1", nombre: "Batería", tipoSujeto: "BATERIA", tipoRubro: "NOMINATIVO" }] },
      }),
      listarComparsas: async () => ({
        ok: true,
        cuerpo: { items: [{ id: "c1", nombre: "Aramí", categoria: "PRIMERA", activa: true }] },
      }),
      listarSujetosComparsa: async () => ({ ok: true, cuerpo: { items: [] } }),
      crearSujetoComparsa,
      generarPlanillaVersion,
    },
    planillas: {
      obtenerSeleccion: async () => ({ ok: true, cuerpo: { configurada: false, filaIds: [] } }),
      listarCandidatas: async () => ({
        ok: true,
        cuerpo: { items: [{ id: "f1", rubroNombre: "Batería", comparsaNombre: "Aramí" }, { id: "f2", rubroNombre: "Batería", comparsaNombre: "Aymará" }] },
      }),
      guardarSeleccion,
    },
  });

  expect(resultado.ok).toBe(true);
  expect(guardarEscala).toHaveBeenCalledWith("e1", "v1", 1, 5);
  expect(crearSujetoComparsa).toHaveBeenCalledWith("e1", "c1", { tipoSujeto: "BATERIA", nombre: "Aramí" });
  expect(generarPlanillaVersion).toHaveBeenCalledWith("e1", "v1");
  expect(guardarSeleccion).toHaveBeenCalledWith("e1", "v1", "n1", "esp1", ["f1", "f2"]);
});

test("ConfiguracionEdicion renders 5 clear stages and lets the admin prepare sheets, publish, and open in one unified final stage", async () => {
  const guardarEscala = vi.fn(async () => ({ ok: true, cuerpo: { minimo: 1, maximo: 5 } }));
  const generarPlanillaVersion = vi.fn(async () => ({ ok: true, cuerpo: { creadas: 1 } }));
  const guardarSeleccion = vi.fn(async () => ({ ok: true, cuerpo: { configurada: true, filaIds: ["f1"] } }));
  const publicarVersion = vi.fn(async () => ({ ok: true, cuerpo: { id: "v1", numero: 1, estado: "PUBLICADA" } }));

  render(<ConfiguracionEdicion
    edicion={{
      id: "e1",
      nombre: "Carnaval",
      anio: 2027,
      estado: "CONFIGURING",
      version: { id: "v1", numero: 1, estado: "BORRADOR" },
    }}
    alVolver={() => {}}
    planillas={{
      listarVersiones: async () => ({ ok: true, cuerpo: { items: [{ id: "v1", numero: 1, estado: "BORRADOR" }] } }),
      obtenerSeleccion: async () => ({ ok: true, cuerpo: { configurada: false, filaIds: [] } }),
      listarCandidatas: async () => ({ ok: true, cuerpo: { items: [{ id: "f1", rubroNombre: "Batería", comparsaNombre: "Aramí" }] } }),
      guardarSeleccion,
    }}
    api={{
      listarNochesEdicion: async () => ({
        ok: true,
        cuerpo: { items: [{ id: "n1", orden: 1, nombre: "Noche 1", tipo: "COMPETENCIA", estado: "DRAFT" }] },
      }),
      listarEspecialidadesEdicion: async () => ({
        ok: true,
        cuerpo: { items: [{ id: "esp1", nombre: "Música", codigo: "MUSICA", orden: 1, activa: true }] },
      }),
      obtenerEscala: async () => ({ ok: true, cuerpo: null }),
      guardarEscala,
      listarRubros: async () => ({
        ok: true,
        cuerpo: { items: [{ id: "r1", nombre: "Batería", tipoSujeto: "BATERIA", tipoRubro: "NOMINATIVO", especialidadIds: ["esp1"] }] },
      }),
      listarComparsas: async () => ({
        ok: true,
        cuerpo: { items: [{ id: "c1", nombre: "Aramí", categoria: "PRIMERA", activa: true }] },
      }),
      listarSujetosComparsa: async () => ({ ok: true, cuerpo: { items: [] } }),
      crearSujetoComparsa: async () => ({ ok: true, cuerpo: { id: "s1" } }),
      generarPlanillaVersion,
      obtenerChecklistPublicacion: async () => ({
        ok: true,
        cuerpo: { publicable: true, bloqueantes: [], advertencias: [] },
      }),
      obtenerVistaPreviaVersion: async () => ({
        ok: true,
        cuerpo: {
          grupos: [
            {
              especialidad: { id: "esp1", codigo: "MUS", nombre: "Música" },
              comparsa: { id: "c1", nombre: "Aramí" },
              filas: [{ id: "f1", rubro: "Batería", rubroPadre: null, sujeto: "Aramí", evaluable: true, orden: 1 }],
            },
          ],
        },
      }),
      publicarVersion,
    }}
  />);

  // La carga de participantes se integra con la configuración de comparsas.
  const stepper = within(screen.getByRole("navigation", { name: "Etapas de la edición" }));
  expect(stepper.getAllByRole("button")).toHaveLength(4);
  expect(stepper.getByRole("button", { name: /Noches y especialidades/ })).toBeVisible();
  expect(stepper.getByRole("button", { name: /Categorías y rubros/ })).toBeVisible();
  expect(stepper.getByRole("button", { name: /Comparsas y participantes/ })).toBeVisible();
  expect(stepper.getByRole("button", { name: /Planilla y apertura/ })).toBeVisible();

  fireEvent.click(stepper.getByRole("button", { name: /Categorías y rubros/ }));
  expect(await screen.findByText(/Aplicá la plantilla Goya o cargá los rubros/)).toBeVisible();

  // Paso 4: preparar tras confirmación explícita y abrir sin botón separado de publicar
  fireEvent.click(stepper.getByRole("button", { name: /Planilla y apertura/ }));
  const secFinal = within(await screen.findByRole("region", { name: "Planilla y habilitación" }));
  expect(secFinal.getByText("Prepará las planillas, revisá qué falta y abrí la votación cuando esté todo listo.")).toBeVisible();
  fireEvent.click(secFinal.getByRole("button", { name: "Preparar y sincronizar planillas" }));
  expect(generarPlanillaVersion).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole("dialog", { name: "Preparar y sincronizar planillas" })).getByRole("button", { name: "Cancelar" }));
  expect(generarPlanillaVersion).not.toHaveBeenCalled();

  fireEvent.click(secFinal.getByRole("button", { name: "Preparar y sincronizar planillas" }));
  fireEvent.click(within(screen.getByRole("dialog", { name: "Preparar y sincronizar planillas" })).getByRole("button", { name: "Confirmar sincronización" }));
  await secFinal.findByText("Planillas sincronizadas: 1 selección actualizada en 1 jornada.");
  expect(secFinal.queryByRole("button", { name: "Publicar reglamento" })).toBeNull();
  expect(secFinal.getByText("Lista para abrir")).toBeVisible();
  expect(generarPlanillaVersion).toHaveBeenCalledWith("e1", "v1");
  expect(guardarSeleccion).toHaveBeenCalledWith("e1", "v1", "n1", "esp1", ["f1"]);
  expect(secFinal.getByText("Vista previa de planillas")).toBeVisible();
  expect(secFinal.getByText("Música")).toBeVisible();
  expect(secFinal.getByText(/Batería · Aramí/)).toBeVisible();

  // Ajustar excepciones está plegado por defecto y se puede abrir si hace falta
  expect(secFinal.queryByText("Planillas por noche")).toBeNull();
  fireEvent.click(secFinal.getByRole("button", { name: /Ajustar excepciones por noche/ }));
  expect(await secFinal.findByRole("heading", { name: "Planillas por noche" })).toBeVisible();
});

test("sincronizarPlanillaEdicion omits subject creation when a night is already open and still syncs DRAFT nights", async () => {
  const crearSujetoComparsa = vi.fn();
  const guardarSeleccion = vi.fn(async () => ({ ok: true, cuerpo: { configurada: true, filaIds: ["f2"] } }));

  const resultado = await sincronizarPlanillaEdicion({
    edicionId: "e1",
    versionActiva: { id: "v1", numero: 1, estado: "CONGELADA" },
    noches: [
      { id: "n1", orden: 1, nombre: "Noche 1", tipo: "COMPETENCIA", estado: "OPEN" },
      { id: "n2", orden: 2, nombre: "Noche 2", tipo: "COMPETENCIA", estado: "DRAFT" },
    ],
    especialidades: [{ id: "esp1", nombre: "Música", activa: true }],
    api: {
      crearSujetoComparsa,
    },
    planillas: {
      obtenerSeleccion: async () => ({ ok: true, cuerpo: { configurada: false, filaIds: [] } }),
      listarCandidatas: async () => ({
        ok: true,
        cuerpo: { items: [{ id: "f2", rubroNombre: "Batería", comparsaNombre: "Aymará" }] },
      }),
      guardarSeleccion,
    },
  });

  expect(resultado.ok).toBe(true);
  expect(crearSujetoComparsa).not.toHaveBeenCalled();
  expect(guardarSeleccion).toHaveBeenCalledTimes(1);
  expect(guardarSeleccion).toHaveBeenCalledWith("e1", "v1", "n2", "esp1", ["f2"]);
});

test("sincronizarPlanillaNoche updates existing non-empty selections when parade order changes and preserves confirmed empty ones", async () => {
  const guardarSeleccion = vi.fn(async () => ({ ok: true, cuerpo: { configurada: true, filaIds: ["f2", "f1"] } }));

  const res = await sincronizarPlanillaNoche({
    edicionId: "e1",
    versionId: "v1",
    noche: { id: "n2", nombre: "Noche 2", tipo: "COMPETENCIA", estado: "DRAFT" },
    especialidades: [
      { id: "esp1", nombre: "Música", activa: true },
      { id: "esp2", nombre: "Vestuario", activa: true },
    ],
    planillas: {
      obtenerSeleccion: async (_e, _v, _n, espId) => ({
        ok: true,
        cuerpo: espId === "esp1"
          ? { configurada: true, filaIds: ["f1", "f2"] }
          : { configurada: true, filaIds: [] },
      }),
      listarCandidatas: async () => ({
        ok: true,
        cuerpo: { items: [{ id: "f2" }, { id: "nueva" }, { id: "f1" }] },
      }),
      guardarSeleccion,
    },
    actualizarExistentes: true,
  });

  expect(res.ok).toBe(true);
  expect(res.seleccionesGuardadas).toBe(1);
  expect(guardarSeleccion).toHaveBeenCalledTimes(1);
  expect(guardarSeleccion).toHaveBeenCalledWith("e1", "v1", "n2", "esp1", ["f2", "f1"]);
});

test("sincronizarPlanillaEdicion does not auto-create GRUPO or PAREJA subjects", async () => {
  const crearSujetoComparsa = vi.fn(async () => ({ ok: true, cuerpo: { id: "s-auto" } }));
  const resultado = await sincronizarPlanillaEdicion({
    edicionId: "e1",
    versionActiva: { id: "v1", numero: 1, estado: "BORRADOR" },
    noches: [],
    especialidades: [],
    api: {
      obtenerEscala: async () => ({ ok: true, cuerpo: { minimo: 1, maximo: 5 } }),
      guardarEscala: vi.fn(),
      listarRubros: async () => ({
        ok: true,
        cuerpo: {
          items: [
            { id: "r1", nombre: "Comisión de Frente", tipoSujeto: "GRUPO", tipoRubro: "NOMINATIVO" },
            { id: "r2", nombre: "Cordoneras", tipoSujeto: "PAREJA", tipoRubro: "NOMINATIVO" },
            { id: "r3", nombre: "Batería", tipoSujeto: "BATERIA", tipoRubro: "NOMINATIVO" },
            { id: "r4", nombre: "Mejor traje", tipoSujeto: "TRAJE", tipoRubro: "ALEATORIO" },
            { id: "r5", nombre: "Carro Alegórico", tipoSujeto: "CARRO" },
            { id: "r6", nombre: "Impacto visual", tipoSujeto: "CARRO", padreId: "r5" },
          ],
        },
      }),
      listarComparsas: async () => ({
        ok: true,
        cuerpo: { items: [{ id: "c1", nombre: "Aramí", categoria: "PRIMERA", activa: true }] },
      }),
      listarSujetosComparsa: async () => ({ ok: true, cuerpo: { items: [] } }),
      crearSujetoComparsa,
      generarPlanillaVersion: async () => ({ ok: true, cuerpo: { creadas: 0 } }),
    },
    planillas: {
      obtenerSeleccion: async () => ({ ok: true, cuerpo: { configurada: false, filaIds: [] } }),
      listarCandidatas: async () => ({ ok: true, cuerpo: { items: [] } }),
      guardarSeleccion: vi.fn(),
    },
  });

  expect(resultado.ok).toBe(true);
  expect(crearSujetoComparsa).toHaveBeenCalledTimes(1);
  expect(crearSujetoComparsa).toHaveBeenCalledWith("e1", "c1", { tipoSujeto: "BATERIA", nombre: "Aramí" });
});

test("sincronizarPlanillaEdicion auto-creates 1:1 compound subjects (BATERIA, BANDA_MUSICAL, TEMA_INEDITO, COMPARSA) without duplicating existing ones or creating CARRO", async () => {
  const crearSujetoComparsa = vi.fn(async (_ed, _c, datos) => ({ ok: true, cuerpo: { id: `s-${datos.tipoSujeto}` } }));
  const guardarSeleccion = vi.fn(async (_ed, _v, _n, _e, ids) => ({ ok: true, cuerpo: { configurada: true, filaIds: ids } }));

  const resultado = await sincronizarPlanillaEdicion({
    edicionId: "e1",
    versionActiva: { id: "v1", numero: 1, estado: "BORRADOR" },
    noches: [{ id: "n1", orden: 1, nombre: "Noche 1", tipo: "COMPETENCIA", estado: "DRAFT" }],
    especialidades: [
      { id: "esp-baile", nombre: "Baile", activa: true },
      { id: "esp-bat", nombre: "Batería", activa: true },
    ],
    api: {
      obtenerEscala: async () => ({ ok: true, cuerpo: { minimo: 1, maximo: 5 } }),
      guardarEscala: vi.fn(),
      listarRubros: async () => ({
        ok: true,
        cuerpo: {
          items: [
            { id: "r-bat", nombre: "Batería", tipoSujeto: "BATERIA" },
            { id: "r-bat-arm", nombre: "Armonía", tipoSujeto: "BATERIA", padreId: "r-bat" },
            { id: "r-gm", nombre: "Grupo Musical", tipoSujeto: "BANDA_MUSICAL" },
            { id: "r-gm-int", nombre: "Interpretación", tipoSujeto: "BANDA_MUSICAL", padreId: "r-gm" },
            { id: "r-ti", nombre: "Tema Inédito", tipoSujeto: "TEMA_INEDITO" },
            { id: "r-ti-let", nombre: "Letra", tipoSujeto: "TEMA_INEDITO", padreId: "r-ti" },
            { id: "r-car", nombre: "Carro Alegórico", tipoSujeto: "CARRO" },
            { id: "r-car-dis", nombre: "Diseño", tipoSujeto: "CARRO", padreId: "r-car" },
            { id: "r-cz", nombre: "Carroza de Reina", tipoSujeto: "CARROZA_REINA" },
            { id: "r-cz-dis", nombre: "Diseño", tipoSujeto: "CARROZA_REINA", padreId: "r-cz" },
            { id: "r-dis", nombre: "Diseño e Interpretación", tipoSujeto: "COMPARSA" },
            { id: "r-tem", nombre: "Temática", tipoSujeto: "COMPARSA", padreId: "r-dis" },
          ],
        },
      }),
      listarComparsas: async () => ({
        ok: true,
        cuerpo: { items: [{ id: "c1", nombre: "Comparsa Sol", activa: true }] },
      }),
      listarSujetosComparsa: async () => ({
        ok: true,
        cuerpo: { items: [{ id: "s-manual", tipoSujeto: "BANDA_MUSICAL", nombre: "Banda Propia" }] },
      }),
      crearSujetoComparsa,
      generarPlanillaVersion: async () => ({ ok: true, cuerpo: { insertadas: 3 } }),
    },
    planillas: {
      obtenerSeleccion: async (_ed, _v, _n, espId) => ({
        ok: true,
        cuerpo: espId === "esp-baile"
          ? { configurada: true, filaIds: ["f-reina"] }
          : { configurada: false, filaIds: [] },
      }),
      listarCandidatas: async (_ed, _v, _n, espId) => ({
        ok: true,
        cuerpo: { items: espId === "esp-baile" ? [{ id: "f-reina" }, { id: "f-tem" }] : [{ id: "f-arm" }] },
      }),
      guardarSeleccion,
    },
  });

  expect(resultado.ok).toBe(true);
  expect(resultado.sujetosCreados).toBe(3);
  expect(crearSujetoComparsa).toHaveBeenCalledWith("e1", "c1", { tipoSujeto: "BATERIA", nombre: "Comparsa Sol" });
  expect(crearSujetoComparsa).toHaveBeenCalledWith("e1", "c1", { tipoSujeto: "TEMA_INEDITO", nombre: "Comparsa Sol" });
  expect(crearSujetoComparsa).toHaveBeenCalledWith("e1", "c1", { tipoSujeto: "COMPARSA", nombre: "Comparsa Sol" });
  expect(crearSujetoComparsa).not.toHaveBeenCalledWith("e1", "c1", expect.objectContaining({ tipoSujeto: "BANDA_MUSICAL" }));
  expect(crearSujetoComparsa).not.toHaveBeenCalledWith("e1", "c1", expect.objectContaining({ tipoSujeto: "CARRO" }));
  expect(crearSujetoComparsa).not.toHaveBeenCalledWith("e1", "c1", expect.objectContaining({ tipoSujeto: "CARROZA_REINA" }));
  // La selección parcial de Baile no debe ampliarse al generar filas.
  expect(guardarSeleccion).toHaveBeenCalledTimes(1);
  expect(resultado.avisos.join(" ")).toMatch(/Ajustar excepciones por noche/);
  expect(guardarSeleccion).toHaveBeenCalledWith("e1", "v1", "n1", "esp-bat", ["f-arm"]);
  expect(crearSujetoComparsa).not.toHaveBeenCalledWith("e1", "c1", expect.objectContaining({ tipoSujeto: "TRAJE" }));
});

test("avisa si falla la lectura de la selección en una jornada", async () => {
  const res = await sincronizarPlanillaEdicion({
    edicionId: "e1", versionActiva: { id: "v1", estado: "CONGELADA" },
    noches: [{ id: "n1", nombre: "Primera", tipo: "COMPETENCIA", estado: "DRAFT" }],
    especialidades: [{ id: "esp1", nombre: "Baile" }],
    api: {},
    planillas: { obtenerSeleccion: async () => ({ ok: false }), listarCandidatas: vi.fn(), guardarSeleccion: vi.fn() },
  });
  expect(res.ok).toBe(false);
  expect(res.mensaje).toMatch(/Primera.*Baile/);
});

test("sincronizarPlanillaEdicion tampoco crea sujetos ficticios TRAJE ante rubros infantiles nominativos", async () => {
  const crearSujetoComparsa = vi.fn(async (_ed, _c, datos) => ({ ok: true, cuerpo: { id: `s-${datos.tipoSujeto}` } }));
  const res = await sincronizarPlanillaEdicion({
    edicionId: "e1",
    versionActiva: { id: "v1", numero: 1, estado: "BORRADOR" },
    noches: [],
    especialidades: [],
    api: {
      obtenerEscala: async () => ({ ok: true, cuerpo: { minimo: 1, maximo: 5 } }),
      guardarEscala: vi.fn(),
      listarRubros: async () => ({
        ok: true,
        cuerpo: {
          items: [
            { id: "r-tfem-inf", nombre: "Traje Femenino Infantil", tipoSujeto: "TRAJE", tipoRubro: "NOMINATIVO" },
          ],
        },
      }),
      listarComparsas: async () => ({
        ok: true,
        cuerpo: { items: [{ id: "c1", nombre: "Porambá", categoria: "PRIMERA", activa: true }] },
      }),
      listarSujetosComparsa: async () => ({ ok: true, cuerpo: { items: [] } }),
      crearSujetoComparsa,
      generarPlanillaVersion: async () => ({ ok: true, cuerpo: { insertadas: 0 } }),
    },
    planillas: {
      obtenerSeleccion: async () => ({ ok: true, cuerpo: { configurada: false, filaIds: [] } }),
      listarCandidatas: async () => ({ ok: true, cuerpo: { items: [] } }),
      guardarSeleccion: vi.fn(),
    },
  });

  expect(res.ok).toBe(true);
  expect(crearSujetoComparsa).not.toHaveBeenCalled();
});
