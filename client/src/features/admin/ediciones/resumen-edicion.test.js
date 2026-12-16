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

    expect(estados(pasos)).toEqual(["completo", "completo", "en_curso", "pendiente", "bloqueado"]);
    expect(progresoDeEdicion(pasos)).toEqual({ completos: 2, total: 5 });
  });

  it("el paso de reglamento queda completo antes de publicarlo si sus rubros están configurados", () => {
    const pasos = estadosDePasos({
      estado: "CONFIGURING", noches: 3, especialidades: 5, comparsas: 0, reglamentoPublicado: false,
      rubros: 2, rubrosSinEspecialidad: 0,
    });

    expect(estados(pasos)).toEqual(["completo", "completo", "en_curso", "pendiente", "bloqueado"]);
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

    expect(estados(pasos)).toEqual(["completo", "completo", "completo", "completo", "en_curso"]);
  });

  it("la participación queda pendiente mientras la versión tenga la planilla vacía", () => {
    const pasos = estadosDePasos({
      estado: "CONFIGURING", noches: 3, especialidades: 5, comparsas: 4, rubros: 2, rubrosSinEspecialidad: 0,
      planilla: 0,
    });

    expect(pasos[3].id).toBe("participacion");
    expect(pasos[3].estado).toBe("en_curso");
    expect(pasos[4].estado).toBe("bloqueado");
  });

  it("una edición abierta o cerrada tiene la planilla y apertura completa", () => {
    const pasos = estadosDePasos({
      estado: "OPEN", noches: 3, especialidades: 5, comparsas: 4, rubros: 2, rubrosSinEspecialidad: 0,
    });

    expect(progresoDeEdicion(pasos)).toEqual({ completos: 5, total: 5 });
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
});
