import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { ConfiguracionEdicion } from "./components/ConfiguracionEdicion/ConfiguracionEdicion.jsx";

const edicionBase = {
  id: "e1",
  nombre: "Carnaval",
  anio: 2027,
  estado: "CONFIGURING",
  version: { id: "v1", numero: 1, estado: "BORRADOR" },
};

test("Etapa 3 (Comparsas y figuras) creates a comparsa and assigns a participant directly to a PERSONA rubro", async () => {
  let comparsas = [];
  let filasPlanilla = [];

  const crearComparsa = vi.fn(async (_e, cuerpo) => {
    const nueva = { ...cuerpo, id: "c1", activa: true };
    comparsas = [...comparsas, nueva];
    return { ok: true, cuerpo: nueva };
  });
  const actualizarComparsa = vi.fn(async (_e, id, cambios) => {
    const actualizada = { ...comparsas.find((comparsa) => comparsa.id === id), ...cambios };
    comparsas = comparsas.map((comparsa) => (comparsa.id === id ? actualizada : comparsa));
    return { ok: true, cuerpo: actualizada };
  });
  const crearParticipante = vi.fn(async (_e, cuerpo) => ({
    ok: true,
    cuerpo: { ...cuerpo, id: "p1", activo: true },
  }));
  const crearSujetoComparsa = vi.fn(async (_e, _c, cuerpo) => ({
    ok: true,
    cuerpo: { ...cuerpo, id: "s1", activo: true },
  }));
  const nominarEnRubro = vi.fn(async (_e, _v, rubroId, { sujetoId, especialidadId }) => {
    const fila = {
      id: `f-${especialidadId}`,
      rubroId,
      sujetoId,
      sujetoNombre: "Sofía Pérez",
      comparsaId: "c1",
      comparsaNombre: "Aramí",
      especialidadId,
      origen: "MANUAL",
      excluida: false,
    };
    filasPlanilla = [...filasPlanilla, fila];
    return { ok: true, cuerpo: fila };
  });

  render(<ConfiguracionEdicion
    edicion={edicionBase}
    alVolver={() => {}}
    api={{
      listarNochesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarEspecialidadesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarComparsas: async () => ({ ok: true, cuerpo: { items: comparsas } }),
      listarRubros: async () => ({
        ok: true,
        cuerpo: {
          items: [
            { id: "r-reina", nombre: "Reina de Comparsa", tipoSujeto: "PERSONA", tipoRubro: "NOMINATIVO", especialidadIds: ["esp1"] },
            { id: "r-bat", nombre: "Batería", tipoSujeto: "BATERIA", tipoRubro: "NOMINATIVO", especialidadIds: ["esp1"] },
          ],
        },
      }),
      listarPlanillaVersion: async () => ({ ok: true, cuerpo: { items: filasPlanilla } }),
      crearComparsa,
      actualizarComparsa,
      crearParticipante,
      crearSujetoComparsa,
      nominarEnRubro,
    }}
  />);

  fireEvent.click(screen.getByRole("button", { name: /Comparsas y figuras/ }));

  const secComparsas = within(await screen.findByRole("region", { name: "Comparsas" }));
  fireEvent.click(secComparsas.getByRole("button", { name: "Nueva comparsa" }));
  fireEvent.change(secComparsas.getByLabelText("Nombre de la comparsa"), { target: { value: "Aramí" } });
  fireEvent.change(secComparsas.getByLabelText("Categoría de la comparsa"), { target: { value: "PRIMERA" } });
  fireEvent.click(secComparsas.getByRole("button", { name: "Agregar comparsa" }));
  expect(await secComparsas.findByText("Aramí")).toBeVisible();
  fireEvent.click(secComparsas.getByRole("button", { name: "Editar comparsa Aramí" }));
  const edicion = within(screen.getByRole("dialog", { name: "Editar comparsa" }));
  expect(edicion.getByRole("button", { name: "Cerrar" })).toBeVisible();
  const campoNombre = edicion.getByLabelText("Nombre de la comparsa");
  expect(campoNombre).toHaveFocus();
  fireEvent.change(campoNombre, { target: { value: "Aramí del Sur" } });
  fireEvent.change(edicion.getByLabelText("Categoría de la comparsa"), { target: { value: "AGRUPACION" } });
  fireEvent.click(edicion.getByRole("checkbox", { name: /Activa/ }));
  fireEvent.click(edicion.getByRole("button", { name: "Guardar cambios" }));
  expect(await secComparsas.findByText("Aramí del Sur")).toBeVisible();
  expect(actualizarComparsa).toHaveBeenCalledWith("e1", "c1", expect.objectContaining({
    nombre: "Aramí del Sur", categoria: "AGRUPACION", activa: false,
  }));

  fireEvent.click(secComparsas.getByRole("button", { name: "Participantes de Aramí del Sur" }));
  const secParticipantes = within(await screen.findByRole("region", { name: "Participantes de Aramí del Sur" }));
  fireEvent.click(secParticipantes.getByRole("button", { name: "Agregar integrante a Aramí del Sur" }));
  // Solo aparecen los rubros que evalúan a una persona (Reina de Comparsa), no Batería.
  const rubrosDeSofia = within(secParticipantes.getByRole("group", { name: "Rubros en los que está nominado" }));
  expect(rubrosDeSofia.queryByRole("checkbox", { name: "Batería" })).toBeNull();

  fireEvent.change(secParticipantes.getByLabelText("Nombre del integrante"), { target: { value: "Sofía Pérez" } });
  fireEvent.click(rubrosDeSofia.getByRole("checkbox", { name: "Reina de Comparsa" }));
  fireEvent.click(secParticipantes.getByRole("button", { name: "Guardar integrante" }));

  expect(await secParticipantes.findByText("Sofía Pérez")).toBeVisible();
  expect(crearParticipante).toHaveBeenCalledWith("e1", { nombreCompleto: "Sofía Pérez", esMenor: false, activo: true });
  expect(crearSujetoComparsa).toHaveBeenCalledWith("e1", "c1", { tipoSujeto: "PERSONA", participanteId: "p1" });
  expect(nominarEnRubro).toHaveBeenCalledWith("e1", "v1", "r-reina", { sujetoId: "s1", especialidadId: "esp1" });
});

test("Etapa 4 (Operación en vivo) permite ordenar comparsas de una jornada DRAFT inline y guarda tras confirmar en modal", async () => {
  const guardarOrdenNoche = vi.fn(async () => ({ ok: true, cuerpo: { items: [] } }));

  render(<ConfiguracionEdicion
    edicion={edicionBase}
    alVolver={() => {}}
    api={{
      listarNochesEdicion: async () => ({
        ok: true,
        cuerpo: { items: [{ id: "n1", orden: 1, nombre: "Primera noche", tipo: "COMPETENCIA", estado: "DRAFT" }] },
      }),
      listarEspecialidadesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarComparsas: async () => ({
        ok: true,
        cuerpo: {
          items: [
            { id: "c1", nombre: "Aramí", categoria: "PRIMERA", activa: true },
            { id: "c2", nombre: "Aymará", categoria: "PRIMERA", activa: true },
          ],
        },
      }),
      obtenerOrdenNoche: async () => ({
        ok: true,
        cuerpo: {
          items: [
            { comparsaId: "c1", orden: 1 },
            { comparsaId: "c2", orden: 2 },
          ],
        },
      }),
      guardarOrdenNoche,
      abrirNoche: vi.fn(async () => ({ ok: true, cuerpo: { estado: "OPEN" } })),
    }}
  />);

  await screen.findByText("Primera noche");
  fireEvent.click(screen.getByRole("button", { name: /Planilla y apertura/ }));

  fireEvent.click(await screen.findByRole("button", { name: "Orden de pasada de Primera noche" }));
  const secOrden = within(await screen.findByRole("region", { name: "Orden de pasada de Primera noche" }));
  expect(await secOrden.findByText(/1\. Aramí/)).toBeVisible();
  fireEvent.click(secOrden.getByRole("button", { name: "Subir Aymará" }));
  expect(secOrden.getByText(/1\. Aymará/)).toBeVisible();

  fireEvent.click(secOrden.getByRole("button", { name: "Guardar orden" }));
  const modal = within(screen.getByRole("dialog", { name: "Guardar orden de salida" }));
  fireEvent.click(modal.getByRole("button", { name: "Confirmar orden" }));

  await secOrden.findByText("Orden guardado.");
  expect(guardarOrdenNoche).toHaveBeenCalledWith("e1", "n1", [
    { comparsaId: "c2", orden: 1 },
    { comparsaId: "c1", orden: 2 },
  ]);
});

test("Etapa 4 permite editar el orden de pasada de Noche 2 y resincroniza su planilla aunque Noche 1 ya esté abierta", async () => {
  const guardarOrdenNoche = vi.fn(async () => ({ ok: true, cuerpo: { items: [] } }));
  const guardarSeleccion = vi.fn(async () => ({ ok: true, cuerpo: { configurada: true, filaIds: ["f2", "f1"] } }));

  render(<ConfiguracionEdicion
    edicion={{
      id: "e1",
      nombre: "Carnaval",
      anio: 2027,
      estado: "OPEN",
      version: { id: "v1", numero: 1, estado: "CONGELADA" },
    }}
    alVolver={() => {}}
    planillas={{
      listarVersiones: async () => ({ ok: true, cuerpo: { items: [{ id: "v1", numero: 1, estado: "CONGELADA" }] } }),
      obtenerSeleccion: async () => ({ ok: true, cuerpo: { configurada: false, filaIds: [] } }),
      listarCandidatas: async () => ({
        ok: true,
        cuerpo: {
          items: [
            { id: "f2", rubroNombre: "Batería", comparsaNombre: "Aymará" },
            { id: "f1", rubroNombre: "Batería", comparsaNombre: "Aramí" },
          ],
        },
      }),
      guardarSeleccion,
    }}
    api={{
      listarNochesEdicion: async () => ({
        ok: true,
        cuerpo: {
          items: [
            { id: "n1", orden: 1, nombre: "Noche 01", fecha: "2026-12-11", tipo: "COMPETENCIA", estado: "OPEN" },
            { id: "n2", orden: 2, nombre: "Noche 02", fecha: "2026-12-18", tipo: "COMPETENCIA", estado: "DRAFT" },
          ],
        },
      }),
      listarEspecialidadesEdicion: async () => ({
        ok: true,
        cuerpo: { items: [{ id: "esp1", nombre: "Música", codigo: "MUSICA", orden: 1, activa: true }] },
      }),
      listarComparsas: async () => ({
        ok: true,
        cuerpo: {
          items: [
            { id: "c1", nombre: "Aramí", categoria: "PRIMERA", activa: true },
            { id: "c2", nombre: "Aymará", categoria: "PRIMERA", activa: true },
          ],
        },
      }),
      obtenerOrdenNoche: async (_e, nocheId) => ({
        ok: true,
        cuerpo: {
          items: nocheId === "n1"
            ? [{ comparsaId: "c1", orden: 1 }, { comparsaId: "c2", orden: 2 }]
            : [],
        },
      }),
      guardarOrdenNoche,
      abrirNoche: vi.fn(async () => ({ ok: true, cuerpo: { estado: "OPEN" } })),
    }}
  />);

  await screen.findByText("Noche 01");
  fireEvent.click(screen.getByRole("button", { name: /Planilla y apertura/ }));

  // Las fechas de las jornadas se muestran en formato día/mes/año
  expect(screen.getByText(/11\/12\/2026/)).toBeVisible();
  expect(screen.getByText(/18\/12\/2026/)).toBeVisible();
  expect(screen.queryByText(/2026-12-11/)).toBeNull();

  // Los textos de cabecera y operación reflejan el estado congelado tras abrir Noche 01
  expect(screen.getByText(/El reglamento y las comparsas están congelados/)).toBeVisible();
  expect(screen.getByText(/Edición en curso\. El reglamento y las comparsas ya están congelados/)).toBeVisible();
  expect(screen.queryByText(/Al abrirla, todavía podés completar el reglamento/)).toBeNull();

  // Noche 01 abierta es de solo lectura
  fireEvent.click(await screen.findByRole("button", { name: "Orden de pasada de Noche 01" }));
  const secN1 = within(await screen.findByRole("region", { name: "Orden de pasada de Noche 01" }));
  expect(await secN1.findByText("Orden bloqueado al abrir la jornada.")).toBeVisible();
  expect(secN1.queryByRole("button", { name: "Guardar orden" })).toBeNull();

  // Noche 02 en DRAFT bloquea «Abrir jornada» hasta que tenga orden de pasada
  const btnAbrirNoche2 = screen.getByRole("button", { name: "Abrir Noche 02" });
  await vi.waitFor(() => expect(btnAbrirNoche2).toBeDisabled());

  // Noche 02 en DRAFT permite cargar orden y resincroniza su planilla automáticamente
  fireEvent.click(screen.getByRole("button", { name: "Orden de pasada de Noche 02" }));
  const secN2 = within(await screen.findByRole("region", { name: "Orden de pasada de Noche 02" }));
  fireEvent.click(await secN2.findByRole("button", { name: "+ Agregar Aymará" }));
  fireEvent.click(secN2.getByRole("button", { name: "+ Agregar Aramí" }));
  fireEvent.click(secN2.getByRole("button", { name: "Guardar orden" }));
  const modal = within(screen.getByRole("dialog", { name: "Guardar orden de salida" }));
  fireEvent.click(modal.getByRole("button", { name: "Confirmar orden" }));

  await secN2.findByText("Orden guardado.");
  await vi.waitFor(() => expect(btnAbrirNoche2).toBeEnabled());
  expect(guardarOrdenNoche).toHaveBeenCalledWith("e1", "n2", [
    { comparsaId: "c2", orden: 1 },
    { comparsaId: "c1", orden: 2 },
  ]);
  await vi.waitFor(() => {
    expect(guardarSeleccion).toHaveBeenCalledWith("e1", "v1", "n2", "esp1", ["f2", "f1"]);
  });
});

test("Etapa 3 allows attaching an optional PNG logo when creating a comparsa and renders its thumbnail", async () => {
  let comparsas = [];
  const crearComparsa = vi.fn(async (_e, cuerpo) => {
    const nueva = { ...cuerpo, id: "c-logo", activa: true };
    comparsas = [...comparsas, nueva];
    return { ok: true, cuerpo: nueva };
  });

  render(<ConfiguracionEdicion
    edicion={edicionBase}
    alVolver={() => {}}
    api={{
      listarNochesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarEspecialidadesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarComparsas: async () => ({ ok: true, cuerpo: { items: comparsas } }),
      listarRubros: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarPlanillaVersion: async () => ({ ok: true, cuerpo: { items: [] } }),
      crearComparsa,
    }}
  />);

  fireEvent.click(screen.getByRole("button", { name: /Comparsas y figuras/ }));
  const secComparsas = within(await screen.findByRole("region", { name: "Comparsas" }));
  fireEvent.click(secComparsas.getByRole("button", { name: "Nueva comparsa" }));
  fireEvent.change(secComparsas.getByLabelText("Nombre de la comparsa"), { target: { value: "Itá Verá" } });

  const archivo = new File([new Uint8Array([137, 80, 78, 71])], "ita-vera.png", { type: "image/png" });
  fireEvent.change(secComparsas.getByLabelText("Logo de la comparsa (opcional)"), { target: { files: [archivo] } });
  expect(await secComparsas.findByAltText("Vista previa del logo")).toBeVisible();

  fireEvent.click(secComparsas.getByRole("button", { name: "Agregar comparsa" }));
  expect(await secComparsas.findByAltText("Logo de Itá Verá")).toBeVisible();
  expect(crearComparsa).toHaveBeenCalledWith("e1", expect.objectContaining({
    nombre: "Itá Verá",
    logoDataUrl: expect.stringMatching(/^data:image\/png;base64,/),
  }));
});

test("Etapa 3 explains that person rubros are chosen in step 2 when none exist", async () => {
  const actualizarRubro = vi.fn();
  render(<ConfiguracionEdicion
    edicion={edicionBase}
    alVolver={() => {}}
    api={{
      listarNochesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarEspecialidadesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarComparsas: async () => ({
        ok: true,
        cuerpo: { items: [{ id: "c1", nombre: "Ita Vera", categoria: "PRIMERA", activa: true }] },
      }),
      listarRubros: async () => ({
        ok: true,
        cuerpo: {
          items: [
            { id: "r-reina", nombre: "Reina de Carnaval", tipoSujeto: "COMPARSA", tipoRubro: "NOMINATIVO", especialidadIds: ["esp1"] },
          ],
        },
      }),
      listarPlanillaVersion: async () => ({ ok: true, cuerpo: { items: [] } }),
      actualizarRubro,
      crearParticipante: vi.fn(),
      crearSujetoComparsa: vi.fn(),
      nominarEnRubro: vi.fn(),
    }}
  />);

  fireEvent.click(screen.getByRole("button", { name: /Comparsas y figuras/ }));
  const secComparsas = within(await screen.findByRole("region", { name: "Comparsas" }));
  fireEvent.click(secComparsas.getByRole("button", { name: "Participantes de Ita Vera" }));

  const secParticipantes = within(await screen.findByRole("region", { name: "Participantes de Ita Vera" }));
  expect(await secParticipantes.findByText(/Primero configurá un rubro de tipo Persona o Pareja/)).toBeVisible();
  // El reglamento ya no se edita desde este paso: no hay casillas para cambiar el tipo de los rubros.
  expect(secParticipantes.queryByRole("group", { name: "Rubros que requieren nombre de participante" })).toBeNull();
  expect(secParticipantes.queryByRole("button", { name: "Agregar integrante a Ita Vera" })).toBeNull();
  expect(actualizarRubro).not.toHaveBeenCalled();
});

test("Etapa 3 allows assigning the same participant to multiple rubros without creating duplicates", async () => {
  let filasPlanilla = [];
  const crearParticipante = vi.fn(async (_e, cuerpo) => ({
    ok: true,
    cuerpo: { ...cuerpo, id: "p-ana", activo: true },
  }));
  const crearSujetoComparsa = vi.fn(async (_e, _c, cuerpo) => ({
    ok: true,
    cuerpo: { ...cuerpo, id: "s-ana", activo: true },
  }));
  const nominarEnRubro = vi.fn(async (_e, _v, rubroId, { sujetoId, especialidadId }) => {
    const fila = {
      id: `f-${rubroId}-${especialidadId}`,
      rubroId,
      sujetoId,
      sujetoNombre: "Ana Gómez",
      comparsaId: "c1",
      comparsaNombre: "Poramba",
      especialidadId,
      origen: "MANUAL",
      excluida: false,
    };
    filasPlanilla = [...filasPlanilla, fila];
    return { ok: true, cuerpo: fila };
  });

  render(<ConfiguracionEdicion
    edicion={edicionBase}
    alVolver={() => {}}
    api={{
      listarNochesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarEspecialidadesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarComparsas: async () => ({
        ok: true,
        cuerpo: { items: [{ id: "c1", nombre: "Poramba", categoria: "PRIMERA", activa: true }] },
      }),
      listarRubros: async () => ({
        ok: true,
        cuerpo: {
          items: [
            { id: "r1", nombre: "Reina de Comparsas", tipoSujeto: "PERSONA", tipoRubro: "NOMINATIVO", especialidadIds: ["esp1"] },
            { id: "r2", nombre: "Reina del Carnaval", tipoSujeto: "PERSONA", tipoRubro: "ALEATORIO", nominadosMaximosPorComparsa: 3, especialidadIds: ["esp1"] },
            { id: "r3", nombre: "Mejor Traje Femenino", tipoSujeto: "PERSONA", tipoRubro: "ALEATORIO", nominadosMaximosPorComparsa: 1, especialidadIds: ["esp1"] },
          ],
        },
      }),
      listarPlanillaVersion: async () => ({ ok: true, cuerpo: { items: filasPlanilla } }),
      crearParticipante,
      crearSujetoComparsa,
      nominarEnRubro,
    }}
  />);

  fireEvent.click(screen.getByRole("button", { name: /Comparsas y figuras/ }));
  const secComparsas = within(await screen.findByRole("region", { name: "Comparsas" }));
  fireEvent.click(secComparsas.getByRole("button", { name: "Participantes de Poramba" }));

  const secParticipantes = within(await screen.findByRole("region", { name: "Participantes de Poramba" }));
  // Un solo nombre; los tres rubros se marcan en el mismo alta.
  fireEvent.click(secParticipantes.getByRole("button", { name: "Agregar integrante a Poramba" }));
  fireEvent.change(secParticipantes.getByLabelText("Nombre del integrante"), { target: { value: "Ana Gómez" } });
  const rubrosDeAna = within(secParticipantes.getByRole("group", { name: "Rubros en los que está nominado" }));
  fireEvent.click(rubrosDeAna.getByRole("checkbox", { name: "Reina de Comparsas" }));
  fireEvent.click(rubrosDeAna.getByRole("checkbox", { name: "Reina del Carnaval" }));
  fireEvent.click(rubrosDeAna.getByRole("checkbox", { name: "Mejor Traje Femenino" }));
  fireEvent.click(secParticipantes.getByRole("button", { name: "Guardar integrante" }));

  const grupoAna = within(await secParticipantes.findByRole("group", { name: "Rubros de Ana Gómez" }));
  expect(grupoAna.getByRole("checkbox", { name: "Reina de Comparsas" })).toBeChecked();
  expect(grupoAna.getByRole("checkbox", { name: "Reina del Carnaval" })).toBeChecked();
  expect(grupoAna.getByRole("checkbox", { name: "Mejor Traje Femenino" })).toBeChecked();

  expect(crearParticipante).toHaveBeenCalledTimes(1);
  expect(crearSujetoComparsa).toHaveBeenCalledTimes(1);
  expect(nominarEnRubro).toHaveBeenCalledTimes(3);
  expect(nominarEnRubro).toHaveBeenNthCalledWith(1, "e1", "v1", "r1", { sujetoId: "s-ana", especialidadId: "esp1" });
  expect(nominarEnRubro).toHaveBeenNthCalledWith(2, "e1", "v1", "r2", { sujetoId: "s-ana", especialidadId: "esp1" });
  expect(nominarEnRubro).toHaveBeenNthCalledWith(3, "e1", "v1", "r3", { sujetoId: "s-ana", especialidadId: "esp1" });
});

test("Etapa 3 permite elegir y actualizar el colorPrimario de una comparsa", async () => {
  let comparsas = [{ id: "c1", nombre: "Poramba", categoria: "PRIMERA", activa: true }];
  const crearComparsa = vi.fn(async (_edicionId, cuerpo) => {
    const creada = { id: "c2", ...cuerpo };
    comparsas = [...comparsas, creada];
    return { ok: true, cuerpo: creada };
  });
  const actualizarComparsa = vi.fn(async (_edicionId, id, cambios) => {
    const actualizada = { ...comparsas.find((c) => c.id === id), ...cambios };
    comparsas = comparsas.map((c) => (c.id === id ? actualizada : c));
    return { ok: true, cuerpo: actualizada };
  });

  render(<ConfiguracionEdicion
    edicion={edicionBase}
    alVolver={() => {}}
    api={{
      listarNochesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarEspecialidadesEdicion: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarComparsas: async () => ({ ok: true, cuerpo: { items: comparsas } }),
      listarRubros: async () => ({ ok: true, cuerpo: { items: [] } }),
      listarPlanillaVersion: async () => ({ ok: true, cuerpo: { items: [] } }),
      crearComparsa,
      actualizarComparsa,
    }}
  />);

  fireEvent.click(screen.getByRole("button", { name: /Comparsas y figuras/ }));
  const secComparsas = within(await screen.findByRole("region", { name: "Comparsas" }));

  fireEvent.click(secComparsas.getByRole("button", { name: "Nueva comparsa" }));
  fireEvent.change(secComparsas.getByLabelText("Nombre de la comparsa"), { target: { value: "Aymara" } });
  fireEvent.change(secComparsas.getByLabelText("Color de la comparsa"), { target: { value: "#1A73E8" } });
  fireEvent.click(secComparsas.getByRole("button", { name: "Agregar comparsa" }));
  expect(await secComparsas.findByText("Aymara")).toBeVisible();

  expect(crearComparsa).toHaveBeenCalledWith("e1", expect.objectContaining({
    nombre: "Aymara",
    colorPrimario: "#1a73e8",
  }));

  fireEvent.click(secComparsas.getByRole("button", { name: "Editar comparsa Poramba" }));
  const dialogo = await screen.findByRole("dialog", { name: "Editar comparsa" });
  fireEvent.change(within(dialogo).getByLabelText("Color de la comparsa"), { target: { value: "#ff5722" } });
  fireEvent.click(within(dialogo).getByRole("button", { name: "Guardar cambios" }));

  await vi.waitFor(() => expect(actualizarComparsa).toHaveBeenCalledWith("e1", "c1", expect.objectContaining({
    nombre: "Poramba",
    colorPrimario: "#ff5722",
  })));
});
