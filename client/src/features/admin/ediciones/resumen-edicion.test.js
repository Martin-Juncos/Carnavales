/*
 * Pruebas de las reglas de progreso de una edición: qué paso está completo, cuál está en
 * curso, cuáles están bloqueados y cómo se cargan los conteos sin inventar datos.
 * Depende de resumen-edicion.js y de vitest.
 */
import { describe, expect, it, vi } from "vitest";
import { cargarResumenEdicion, estadosDePasos, progresoDeEdicion } from "./resumen-edicion.js";

const estados = (pasos) => pasos.map((paso) => paso.estado);

describe("estadosDePasos", () => {
  it("no muestra progreso cuando falta algún dato", () => {
    expect(estadosDePasos({
      estado: "CONFIGURING", noches: null, especialidades: 5, comparsas: 0, reglamentoPublicado: false,
    })).toBeNull();
  });

  it("marca completos los pasos cumplidos, el primero pendiente en curso y bloquea la apertura", () => {
    const pasos = estadosDePasos({
      estado: "CONFIGURING", noches: 3, especialidades: 5, comparsas: 0, reglamentoPublicado: false,
      rubros: 2, rubrosSinEspecialidad: 0,
    });

    expect(estados(pasos)).toEqual(["completo", "completo", "en_curso", "bloqueado"]);
    expect(progresoDeEdicion(pasos)).toEqual({ completos: 2, total: 4 });
  });

  it("el paso de reglamento queda completo antes de publicarlo si sus rubros están configurados", () => {
    const pasos = estadosDePasos({
      estado: "CONFIGURING", noches: 3, especialidades: 5, comparsas: 0, reglamentoPublicado: false,
      rubros: 2, rubrosSinEspecialidad: 0,
    });

    expect(estados(pasos)).toEqual(["completo", "completo", "en_curso", "bloqueado"]);
  });

  it("no completa la configuración del reglamento si falta una especialidad o no hay rubros", () => {
    const sinEspecialidad = estadosDePasos({
      estado: "CONFIGURING", noches: 3, especialidades: 5, comparsas: 0, reglamentoPublicado: false,
      rubros: 2, rubrosSinEspecialidad: 1,
    });
    const sinRubros = estadosDePasos({
      estado: "CONFIGURING", noches: 3, especialidades: 5, comparsas: 0, reglamentoPublicado: false,
      rubros: 0, rubrosSinEspecialidad: 0,
    });

    expect(sinEspecialidad[1].estado).toBe("en_curso");
    expect(sinRubros[1].estado).toBe("en_curso");
  });

  it("una edición con todo cargado queda lista para abrir, sin bloqueo", () => {
    const pasos = estadosDePasos({
      estado: "CONFIGURING", noches: 3, especialidades: 5, comparsas: 4, rubros: 2, rubrosSinEspecialidad: 0,
      planilla: 12,
    });

    expect(estados(pasos)).toEqual(["completo", "completo", "completo", "en_curso"]);
  });

  it("la participación queda pendiente mientras la versión tenga la planilla vacía o falte alguna comparsa activa", () => {
    const pasos = estadosDePasos({
      estado: "CONFIGURING", noches: 3, especialidades: 5, comparsas: 4, rubros: 2, rubrosSinEspecialidad: 0,
      planilla: 0,
    });

    expect(pasos[2].id).toBe("comparsas");
    expect(pasos[2].estado).toBe("en_curso");
    expect(pasos[3].estado).toBe("bloqueado");

    const faltaComparsa = estadosDePasos({
      estado: "CONFIGURING", noches: 3, especialidades: 5, comparsas: 2, rubros: 2, rubrosSinEspecialidad: 0,
      planilla: 3, comparsasSinPlanilla: 1,
    });
    expect(faltaComparsa[2].estado).toBe("en_curso");
    expect(faltaComparsa[3].estado).toBe("bloqueado");
  });

  it("una edición abierta o cerrada tiene la planilla y apertura completa", () => {
    const pasos = estadosDePasos({
      estado: "OPEN", noches: 3, especialidades: 5, comparsas: 4, rubros: 2, rubrosSinEspecialidad: 0,
    });

    expect(progresoDeEdicion(pasos)).toEqual({ completos: 4, total: 4 });
  });
});

describe("cargarResumenEdicion", () => {
  it("cuenta los elementos de cada listado y deja null lo que la API no puede responder", async () => {
    const api = {
      listarNochesEdicion: vi.fn(async () => ({ ok: true, cuerpo: { items: [{ id: "n1" }, { id: "n2" }] } })),
      listarEspecialidadesEdicion: vi.fn(async () => { throw new Error("red caída"); }),
    };

    const resumen = await cargarResumenEdicion(api, "e1");

    expect(resumen).toEqual({
      noches: 2, especialidades: null, comparsas: null, rubros: null, rubrosSinEspecialidad: null, planilla: null,
    });
    expect(api.listarNochesEdicion).toHaveBeenCalledWith("e1", undefined);
  });

  it("en 2027 exige modalidad en la raíz y especialidad solo en las hojas", async () => {
    const items = [{ id: "padre", modalidadCalculo: null }, { id: "hijo", padreId: "padre", especialidadIds: ["J1"] }];
    const api = { listarRubros: async () => ({ ok: true, cuerpo: { items } }) };
    const paso = async () => estadosDePasos({
      ...await cargarResumenEdicion(api, "e1", undefined, "v1"),
      noches: 3, especialidades: 3, comparsas: 1, exigirModalidad: true,
    })[1].estado;
    expect(await paso()).toBe("en_curso");
    items[0].modalidadCalculo = "FIJO_GENERAL";
    expect(await paso()).toBe("completo");
  });

  it("obtiene el estado de los rubros del borrador sin exigir su publicación", async () => {
    const resumen = await cargarResumenEdicion({
      listarNochesEdicion: async () => ({ ok: true, cuerpo: { items: [{ id: "n1" }] } }),
      listarEspecialidadesEdicion: async () => ({ ok: true, cuerpo: { items: [{ id: "esp1" }] } }),
      listarComparsas: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarRubros: async () => ({
        ok: true,
        cuerpo: { items: [{ especialidadIds: ["esp1"] }, { especialidadIds: [] }] },
      }),
    }, "e1", undefined, "v1");

    expect(resumen).toMatchObject({ rubros: 2, rubrosSinEspecialidad: 1 });
  });

  it("calcula comparsasSinPlanilla según las comparsas activas sin filas activas en la planilla", async () => {
    const resumen = await cargarResumenEdicion({
      listarNochesEdicion: async () => ({ ok: true, cuerpo: { items: [{ id: "n1" }] } }),
      listarEspecialidadesEdicion: async () => ({ ok: true, cuerpo: { items: [{ id: "esp1" }] } }),
      listarComparsas: async () => ({
        ok: true,
        cuerpo: {
          items: [
            { id: "c1", nombre: "Ita Vera", activa: true },
            { id: "c2", nombre: "Porambá", activa: true },
            { id: "c3", nombre: "Inactiva", activa: false },
          ],
        },
      }),
      listarRubros: async () => ({ ok: true, cuerpo: { items: [{ especialidadIds: ["esp1"] }] } }),
      listarPlanillaVersion: async () => ({
        ok: true,
        cuerpo: { items: [{ id: "f1", comparsaId: "c1", excluida: false }] },
      }),
    }, "e1", undefined, "v1");

    expect(resumen.comparsasSinPlanilla).toBe(1);
  });

  it("en GOYA_2027_V2_3 exige 3 jornadas competitivas y no requiere premiación", async () => {
    const base = {
      estado: "CONFIGURING",
      especialidades: 3,
      comparsas: 0,
      rubros: 0,
      rubrosSinEspecialidad: 0,
      requiereTresJornadas: true,
    };

    const conDos = estadosDePasos({ ...base, noches: 2, nochesCompetitivas: 2, nochesPremiacion: 0 });
    expect(conDos[0].estado).toBe("en_curso");

    const conPremiacion = estadosDePasos({ ...base, noches: 4, nochesCompetitivas: 3, nochesPremiacion: 1 });
    expect(conPremiacion[0].estado).toBe("en_curso");

    const conTres = estadosDePasos({ ...base, noches: 3, nochesCompetitivas: 3, nochesPremiacion: 0 });
    expect(conTres[0].estado).toBe("completo");

    const resumen = await cargarResumenEdicion({
      listarNochesEdicion: async () => ({
        ok: true,
        cuerpo: {
          items: [
            { id: "n1", tipo: "COMPETENCIA" },
            { id: "n2", tipo: "COMPETENCIA" },
            { id: "n3", tipo: "PREMIACION" },
          ],
        },
      }),
    }, "e1");
    expect(resumen.noches).toBe(3);
    expect(resumen.nochesCompetitivas).toBe(2);
    expect(resumen.nochesPremiacion).toBe(1);
  });
});
