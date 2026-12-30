import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { ConfiguracionEdicion } from "./components/ConfiguracionEdicion/ConfiguracionEdicion.jsx";
import { OrdenDesfileComparsa } from "./OrdenDesfileComparsa.jsx";
import { diagnosticoOrdenComparsa } from "./sincronizar-planilla.js";

test("prepara Batería antes de confirmar el orden sin tocar las selecciones nocturnas", async () => {
  const api = apiBase({ noches: [] });
  const sujetos = [];
  api.listarRubros = async () => ({ ok: true, cuerpo: { items: [
    { id: "r-bat", nombre: "Armonía", tipoSujeto: "BATERIA", evaluable: true },
  ] } });
  api.listarSujetosComparsa = async () => ({ ok: true, cuerpo: { items: sujetos } });
  api.crearSujetoComparsa = vi.fn(async () => {
    sujetos.push({ id: "s-bat", tipoSujeto: "BATERIA" });
    return { ok: true };
  });
  api.generarPlanillaVersion = vi.fn(async () => ({ ok: true, cuerpo: { insertadas: 1 } }));
  api.obtenerOrdenDesfileComparsa = async () => ({ ok: true, cuerpo: {
    editable: true, personalizado: true,
    items: api.generarPlanillaVersion.mock.calls.length ? [itemsIniciales[0], { ...itemsIniciales[1], pendiente: true }] : [itemsIniciales[0]],
  } });
  render(<OrdenDesfileComparsa edicion={{ id: "e1" }} versionActiva={{ id: "v1", estado: "BORRADOR" }}
    comparsa={{ id: "c1", nombre: "Itá Verá" }} api={api} alCerrar={() => {}} />);
  const guardar = await screen.findByRole("button", { name: "Guardar orden de desfile" });
  expect(await screen.findByText(/Falta preparar.*Armonía/)).toBeVisible();
  expect(guardar).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Generar filas automáticas" }));
  expect(api.crearSujetoComparsa).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar generación" }));
  expect(await screen.findByText(/2\. Batería › Armonía/)).toBeVisible();
  expect(screen.getByText("Pendiente de ordenar")).toBeVisible();
  expect(api.crearSujetoComparsa).toHaveBeenCalledTimes(1);
  expect(api.generarPlanillaVersion).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button", { name: "Guardar orden de desfile" })).toBeEnabled();
});

const itemsIniciales = [
  {
    sujetoId: "s-reina",
    rubroId: "r-t1",
    orden: 1,
    sujetoNombre: "Aldana Centurión",
    tipoSujeto: "PERSONA",
    representacion: "1er traje",
    rubroCodigo: "T1",
    rubroNombre: "Reina 1er Traje",
    rubroPadreId: null,
    rubroPadreNombre: null,
    evaluable: true,
    especialidades: [
      { id: "esp1", codigo: "J1", nombre: "Coreografía" },
      { id: "esp2", codigo: "J2", nombre: "Vestuario" },
    ],
  },
  {
    sujetoId: "s-bat",
    rubroId: "r-bat",
    orden: 2,
    sujetoNombre: "Samba Vera",
    tipoSujeto: "BATERIA",
    representacion: null,
    rubroCodigo: "BAT",
    rubroNombre: "Armonía",
    rubroPadreId: "r-bat-p",
    rubroPadreNombre: "Batería",
    evaluable: true,
    especialidades: [
      { id: "esp3", codigo: "J3", nombre: "Batería" },
    ],
  },
  {
    sujetoId: "s-reina",
    rubroId: "r-t2",
    orden: 3,
    sujetoNombre: "Aldana Centurión",
    tipoSujeto: "PERSONA",
    representacion: "2do traje en carroza",
    rubroCodigo: "T2",
    rubroNombre: "Reina 2do Traje",
    rubroPadreId: null,
    rubroPadreNombre: null,
    evaluable: true,
    especialidades: [
      { id: "esp2", codigo: "J2", nombre: "Vestuario" },
    ],
  },
];

function apiBase({ noches, estadoEdicion = "CONFIGURING", ordenEditable = true, guardarOrdenDesfileComparsa }) {
  return {
    listarNochesEdicion: async () => ({ ok: true, cuerpo: { items: noches } }),
    listarEspecialidadesEdicion: async () => ({
      ok: true,
      cuerpo: {
        items: [
          { id: "esp1", nombre: "Coreografía", codigo: "J1", orden: 1, activa: true },
          { id: "esp2", nombre: "Vestuario", codigo: "J2", orden: 2, activa: true },
          { id: "esp3", nombre: "Batería", codigo: "J3", orden: 3, activa: true },
        ],
      },
    }),
    listarComparsas: async () => ({
      ok: true,
      cuerpo: { items: [{ id: "c1", nombre: "Itá Verá", categoria: "PRIMERA", activa: true }] },
    }),
    listarRubros: async () => ({ ok: true, cuerpo: { items: [] } }),
    listarPlanillaVersion: async () => ({ ok: true, cuerpo: { items: [] } }),
    listarParticipantes: async () => ({ ok: true, cuerpo: { items: [] } }),
    listarSujetosComparsa: async () => ({ ok: true, cuerpo: { items: [] } }),
    obtenerOrdenDesfileComparsa: vi.fn(async () => ({
      ok: true,
      cuerpo: {
        comparsaId: "c1",
        versionId: "v1",
        personalizado: false,
        editable: ordenEditable,
        items: itemsIniciales,
      },
    })),
    guardarOrdenDesfileComparsa: guardarOrdenDesfileComparsa ?? vi.fn(async (_e, _v, _c, ordenados) => ({
      ok: true,
      cuerpo: {
        comparsaId: "c1",
        versionId: "v1",
        personalizado: true,
        editable: ordenEditable,
        nochesActualizadas: 1,
        items: ordenados.map((o, idx) => ({
          ...itemsIniciales.find((i) => i.sujetoId === o.sujetoId && i.rubroId === o.rubroId),
          orden: idx + 1,
        })),
      },
    })),
    estadoEdicion,
  };
}

test("permite abrir Orden de desfile desde PasoPadron, previsualizar por especialidad, reordenar con drag-and-drop o Subir/Bajar y guardar con modal", async () => {
  const guardarOrdenDesfileComparsa = vi.fn(async (_e, _v, _c, ordenados) => ({
    ok: true,
    cuerpo: {
      comparsaId: "c1",
      versionId: "v1",
      personalizado: true,
      editable: true,
      nochesActualizadas: 1,
      items: ordenados.map((o, idx) => ({
        ...itemsIniciales.find((i) => i.sujetoId === o.sujetoId && i.rubroId === o.rubroId),
        orden: idx + 1,
      })),
    },
  }));
  const generarPlanillaVersion = vi.fn(async () => ({ ok: true, cuerpo: { insertadas: 0 } }));

  render(
    <ConfiguracionEdicion
      edicion={{
        id: "e1",
        nombre: "Carnaval",
        anio: 2027,
        estado: "CONFIGURING",
        version: { id: "v1", numero: 1, estado: "BORRADOR" },
      }}
      alVolver={() => {}}
      api={{
        ...apiBase({
          noches: [{ id: "n1", orden: 1, nombre: "Noche 1", tipo: "COMPETENCIA", estado: "DRAFT" }],
          guardarOrdenDesfileComparsa,
        }),
        generarPlanillaVersion,
      }}
    />,
  );

  fireEvent.click(screen.getByRole("button", { name: /Comparsas y participantes/ }));
  const btnOrden = await screen.findByRole("button", { name: "Orden de desfile de Itá Verá" });
  fireEvent.click(btnOrden);

  const drawer = await screen.findByRole("dialog", { name: "Itá Verá — Orden de desfile" });
  const sec = within(drawer);
  expect(await sec.findByText(/1\. Aldana Centurión/)).toBeVisible();
  expect(sec.getByText("2 rubros")).toBeVisible();
  expect(sec.getByText("Reina 1er Traje")).toBeVisible();
  expect(sec.getByText("Reina 2do Traje")).toBeVisible();
  expect(sec.getByText(/2\. Batería › Armonía/)).toBeVisible();
  expect(sec.getByRole("button", { name: /Subir Batería/i })).toBeVisible();
  expect(sec.getByRole("button", { name: /Bajar Aldana/i })).toBeVisible();

  // Generar filas automáticas exige confirmación en modal antes de llamar a la API.
  fireEvent.click(sec.getByRole("button", { name: "Generar filas automáticas" }));
  expect(generarPlanillaVersion).not.toHaveBeenCalled();
  const modalGen = await screen.findByRole("dialog", { name: "Generar filas automáticas" });
  fireEvent.click(within(modalGen).getByRole("button", { name: "Cancelar" }));
  expect(generarPlanillaVersion).not.toHaveBeenCalled();

  // Vista previa filtrada por especialidad
  fireEvent.change(sec.getByLabelText("Vista previa por especialidad"), { target: { value: "esp3" } });
  expect(sec.getByText(/Batería › Armonía/)).toBeVisible();
  expect(sec.queryByText(/Reina 1er Traje/)).toBeNull();
  expect(sec.getByText(/Volvé a «Todas» para reordenar/)).toBeVisible();

  // Volver a Todas, ignorar drop externo y arrastrar Batería encima de Aldana (los 2 rubros de Aldana bajan juntos)
  fireEvent.change(sec.getByLabelText("Vista previa por especialidad"), { target: { value: "TODAS" } });
  const filas = sec.getAllByRole("listitem").filter((el) => el.hasAttribute("draggable"));
  expect(filas).toHaveLength(2);
  fireEvent.drop(filas[0], { dataTransfer: { getData: () => "1" } });
  expect(sec.getByText(/1\. Aldana Centurión/)).toBeVisible();

  fireEvent.dragStart(filas[1]);
  fireEvent.dragOver(filas[0]);
  fireEvent.drop(filas[0]);

  expect(sec.getByText(/1\. Batería › Armonía/)).toBeVisible();
  expect(sec.getByText(/2\. Aldana Centurión/)).toBeVisible();

  // También funciona con botones táctiles/accesibles Subir/Bajar
  fireEvent.click(sec.getByRole("button", { name: /Subir Aldana/i }));
  expect(sec.getByText(/1\. Aldana Centurión/)).toBeVisible();
  fireEvent.click(sec.getByRole("button", { name: /Bajar Aldana/i }));
  expect(sec.getByText(/1\. Batería › Armonía/)).toBeVisible();

  // Reordenamiento por teclado (ArrowUp / ArrowDown / Home / End) manteniendo foco en el asa.
  const asaAldana = sec.getByRole("button", { name: /Reordenar Aldana Centurión/i });
  asaAldana.focus();
  fireEvent.keyDown(asaAldana, { key: "Home" });
  expect(sec.getByText(/1\. Aldana Centurión/)).toBeVisible();
  expect(sec.getByRole("button", { name: /Reordenar Aldana Centurión/i })).toHaveFocus();
  fireEvent.keyDown(sec.getByRole("button", { name: /Reordenar Aldana Centurión/i }), { key: "End" });
  expect(sec.getByText(/1\. Batería › Armonía/)).toBeVisible();
  expect(sec.getByRole("button", { name: /Reordenar Aldana Centurión/i })).toHaveFocus();

  fireEvent.click(sec.getByRole("button", { name: "Guardar orden de desfile" }));
  const modal = await screen.findByRole("dialog", { name: "Confirmar orden de desfile" });
  fireEvent.click(within(modal).getByRole("button", { name: "Confirmar guardado" }));

  await sec.findByText(/Orden de desfile guardado y aplicado a 1 jornada en borrador/);
  expect(guardarOrdenDesfileComparsa).toHaveBeenCalledWith("e1", "v1", "c1", [
    { sujetoId: "s-bat", rubroId: "r-bat" },
    { sujetoId: "s-reina", rubroId: "r-t1" },
    { sujetoId: "s-reina", rubroId: "r-t2" },
  ]);
});

test("sigue editable cuando Noche 1 está OPEN y Noche 2 está DRAFT, y pasa a solo lectura cuando todas salieron de DRAFT", async () => {
  const { unmount } = render(
    <ConfiguracionEdicion
      edicion={{
        id: "e1",
        nombre: "Carnaval",
        anio: 2027,
        estado: "OPEN",
        version: { id: "v1", numero: 1, estado: "CONGELADA" },
      }}
      alVolver={() => {}}
      api={apiBase({
        noches: [
          { id: "n1", orden: 1, nombre: "Noche 1", tipo: "COMPETENCIA", estado: "OPEN" },
          { id: "n2", orden: 2, nombre: "Noche 2", tipo: "COMPETENCIA", estado: "DRAFT" },
        ],
        ordenEditable: true,
      })}
    />,
  );

  await screen.findByText("Noche 1");
  fireEvent.click(screen.getByRole("button", { name: /Comparsas y participantes/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Orden de desfile de Itá Verá" }));

  const drawerEditable = within(await screen.findByRole("dialog", { name: "Itá Verá — Orden de desfile" }));
  expect(await drawerEditable.findByRole("button", { name: "Guardar orden de desfile" })).toBeVisible();
  unmount();

  render(
    <ConfiguracionEdicion
      edicion={{
        id: "e1",
        nombre: "Carnaval",
        anio: 2027,
        estado: "OPEN",
        version: { id: "v1", numero: 1, estado: "CONGELADA" },
      }}
      alVolver={() => {}}
      api={apiBase({
        noches: [
          { id: "n1", orden: 1, nombre: "Noche 1", tipo: "COMPETENCIA", estado: "OPEN" },
          { id: "n2", orden: 2, nombre: "Noche 2", tipo: "COMPETENCIA", estado: "CLOSED" },
        ],
        ordenEditable: false,
      })}
    />,
  );

  await screen.findByText("Noche 1");
  fireEvent.click(screen.getByRole("button", { name: /Comparsas y participantes/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Orden de desfile de Itá Verá" }));

  const drawerBloqueado = within(await screen.findByRole("dialog", { name: "Itá Verá — Orden de desfile" }));
  expect(await drawerBloqueado.findByText(/Orden bloqueado porque todas las jornadas competitivas ya salieron de borrador/)).toBeVisible();
  expect(drawerBloqueado.queryByRole("button", { name: "Guardar orden de desfile" })).toBeNull();
});

test("no escribe al abrir, respeta exclusiones y muestra rubros manuales/nominativos sin bloquear el guardado", async () => {
  const api = apiBase({ noches: [] });
  api.listarRubros = async () => ({
    ok: true,
    cuerpo: {
      items: [
        { id: "r-bat", nombre: "Armonía", tipoSujeto: "BATERIA", evaluable: true, especialidadIds: ["esp3"] },
        { id: "r-car", nombre: "Carro Alegórico", tipoSujeto: "CARRO", evaluable: true, especialidadIds: ["esp2"] },
        { id: "r-ale", nombre: "Mejor Destaque", tipoSujeto: "PERSONA", tipoRubro: "ALEATORIO", evaluable: true, especialidadIds: ["esp1"] },
      ],
    },
  });
  api.listarSujetosComparsa = async () => ({
    ok: true,
    cuerpo: { items: [{ id: "s-bat", tipoSujeto: "BATERIA", activo: true }] },
  });
  api.listarPlanillaVersion = async () => ({
    ok: true,
    cuerpo: {
      items: [{ id: "f-excl", comparsaId: "c1", sujetoId: "s-bat", rubroId: "r-bat", especialidadId: "esp3", excluida: true }],
    },
  });
  api.crearSujetoComparsa = vi.fn(async () => ({ ok: true }));
  api.guardarEscala = vi.fn(async () => ({ ok: true }));
  api.generarPlanillaVersion = vi.fn(async () => ({ ok: true, cuerpo: { insertadas: 0 } }));
  api.guardarSeleccion = vi.fn(async () => ({ ok: true }));

  render(
    <OrdenDesfileComparsa
      edicion={{ id: "e1" }}
      versionActiva={{ id: "v1", numero: 1, estado: "BORRADOR" }}
      comparsa={{ id: "c1", nombre: "Itá Verá" }}
      api={api}
      alCerrar={() => {}}
    />,
  );

  const guardar = await screen.findByRole("button", { name: "Guardar orden de desfile" });
  expect(guardar).toBeEnabled();
  expect(screen.queryByText(/Falta preparar:/)).toBeNull();
  expect(screen.getByText(/Sin registrar en Participación \(si corresponde\): Carro Alegórico, Mejor Destaque\./)).toBeVisible();
  expect(api.crearSujetoComparsa).not.toHaveBeenCalled();
  expect(api.guardarEscala).not.toHaveBeenCalled();
  expect(api.generarPlanillaVersion).not.toHaveBeenCalled();
  expect(api.guardarOrdenDesfileComparsa).not.toHaveBeenCalled();
  expect(api.guardarSeleccion).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Generar filas automáticas" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirmar generación" }));
  await screen.findByText("No había nuevas filas automáticas pendientes.");
  expect(api.crearSujetoComparsa).not.toHaveBeenCalled();
});

test("reingreso tras generación muestra filas pendientes sin repetir falta preparar ni escribir al montar", async () => {
  const api = apiBase({ noches: [] });
  api.listarRubros = async () => ({
    ok: true,
    cuerpo: {
      items: [
        { id: "r-bat", nombre: "Armonía", tipoSujeto: "BATERIA", evaluable: true, especialidadIds: ["esp3"] },
      ],
    },
  });
  api.listarSujetosComparsa = async () => ({
    ok: true,
    cuerpo: { items: [{ id: "s-bat", tipoSujeto: "BATERIA", activo: true }] },
  });
  api.listarPlanillaVersion = async () => ({
    ok: true,
    cuerpo: {
      items: [{ id: "f-bat", comparsaId: "c1", sujetoId: "s-bat", rubroId: "r-bat", especialidadId: "esp3", excluida: false }],
    },
  });
  api.crearSujetoComparsa = vi.fn(async () => ({ ok: true }));
  api.generarPlanillaVersion = vi.fn(async () => ({ ok: true, cuerpo: { insertadas: 0 } }));
  api.obtenerOrdenDesfileComparsa = vi.fn(async () => ({
    ok: true,
    cuerpo: {
      editable: true,
      personalizado: true,
      items: [itemsIniciales[0], { ...itemsIniciales[1], pendiente: true }],
    },
  }));

  const { unmount } = render(
    <OrdenDesfileComparsa
      edicion={{ id: "e1" }}
      versionActiva={{ id: "v1", numero: 1, estado: "BORRADOR" }}
      comparsa={{ id: "c1", nombre: "Itá Verá" }}
      api={api}
      alCerrar={() => {}}
    />,
  );
  expect(await screen.findByText("Pendiente de ordenar")).toBeVisible();
  unmount();

  render(
    <OrdenDesfileComparsa
      edicion={{ id: "e1" }}
      versionActiva={{ id: "v1", numero: 1, estado: "BORRADOR" }}
      comparsa={{ id: "c1", nombre: "Itá Verá" }}
      api={api}
      alCerrar={() => {}}
    />,
  );
  expect(await screen.findByText("Pendiente de ordenar")).toBeVisible();
  expect(screen.queryByText(/Falta preparar:/)).toBeNull();
  expect(api.crearSujetoComparsa).not.toHaveBeenCalled();
  expect(api.generarPlanillaVersion).not.toHaveBeenCalled();
  expect(api.guardarOrdenDesfileComparsa).not.toHaveBeenCalled();
});

test("doble clic rápido en Confirmar generación ejecuta una sola llamada de escritura", async () => {
  const api = apiBase({ noches: [] });
  let resolverCrear;
  let resolverGenerar;
  const sujetos = [];
  api.listarRubros = async () => ({
    ok: true,
    cuerpo: { items: [{ id: "r-bat", nombre: "Armonía", tipoSujeto: "BATERIA", evaluable: true, especialidadIds: ["esp3"] }] },
  });
  api.listarSujetosComparsa = async () => ({ ok: true, cuerpo: { items: sujetos } });
  api.crearSujetoComparsa = vi.fn(() => new Promise((resolve) => {
    resolverCrear = () => {
      sujetos.push({ id: "s-bat", tipoSujeto: "BATERIA", activo: true });
      resolve({ ok: true });
    };
  }));
  api.generarPlanillaVersion = vi.fn(() => new Promise((resolve) => {
    resolverGenerar = () => resolve({ ok: true, cuerpo: { insertadas: 1 } });
  }));

  render(
    <OrdenDesfileComparsa
      edicion={{ id: "e1" }}
      versionActiva={{ id: "v1", numero: 1, estado: "BORRADOR" }}
      comparsa={{ id: "c1", nombre: "Itá Verá" }}
      api={api}
      alCerrar={() => {}}
    />,
  );
  await screen.findByText(/Falta preparar: Armonía/);
  fireEvent.click(screen.getByRole("button", { name: "Generar filas automáticas" }));
  const confirmar = await screen.findByRole("button", { name: "Confirmar generación" });
  fireEvent.click(confirmar);
  fireEvent.click(confirmar);

  await vi.waitFor(() => expect(api.crearSujetoComparsa).toHaveBeenCalledTimes(1));
  resolverCrear();
  await vi.waitFor(() => expect(api.generarPlanillaVersion).toHaveBeenCalledTimes(1));
  resolverGenerar();
  await screen.findByText("Se generaron 1 filas automáticas en la planilla base.");
  expect(api.crearSujetoComparsa).toHaveBeenCalledTimes(1);
  expect(api.generarPlanillaVersion).toHaveBeenCalledTimes(1);
});

test("ante fallo parcial al preparar sujetos, el reintento no duplica los ya creados y completa la generación", async () => {
  const api = apiBase({ noches: [] });
  const sujetos = [];
  let fallarBateria = true;
  api.listarRubros = async () => ({
    ok: true,
    cuerpo: {
      items: [
        { id: "r-comp", nombre: "Puesta en escena", tipoSujeto: "COMPARSA", evaluable: true, especialidadIds: ["esp1"] },
        { id: "r-bat", nombre: "Vestuario de Batería", tipoSujeto: "BATERIA", evaluable: true, especialidadIds: ["esp3"] },
      ],
    },
  });
  api.listarSujetosComparsa = async () => ({ ok: true, cuerpo: { items: [...sujetos] } });
  api.listarPlanillaVersion = async () => ({
    ok: true,
    cuerpo: {
      items: api.generarPlanillaVersion.mock.calls.length
        ? [
            { id: "f-comp", comparsaId: "c1", sujetoId: "s-comp", rubroId: "r-comp", especialidadId: "esp1", excluida: false },
            { id: "f-bat", comparsaId: "c1", sujetoId: "s-bat", rubroId: "r-bat", especialidadId: "esp3", excluida: false },
          ]
        : [],
    },
  });
  api.crearSujetoComparsa = vi.fn(async (_ed, _c, body) => {
    if (body.tipoSujeto === "BATERIA" && fallarBateria) {
      fallarBateria = false;
      return { ok: false, cuerpo: { mensaje: "Fallo temporal al crear batería." } };
    }
    sujetos.push({ id: body.tipoSujeto === "COMPARSA" ? "s-comp" : "s-bat", tipoSujeto: body.tipoSujeto, activo: true });
    return { ok: true };
  });
  api.generarPlanillaVersion = vi.fn(async () => ({ ok: true, cuerpo: { insertadas: 2 } }));

  render(
    <OrdenDesfileComparsa
      edicion={{ id: "e1" }}
      versionActiva={{ id: "v1", numero: 1, estado: "BORRADOR" }}
      comparsa={{ id: "c1", nombre: "Itá Verá" }}
      api={api}
      alCerrar={() => {}}
    />,
  );
  await screen.findByText(/Falta preparar: Puesta en escena, Vestuario de Batería/);
  fireEvent.click(screen.getByRole("button", { name: "Generar filas automáticas" }));
  fireEvent.click(await screen.findByRole("button", { name: "Confirmar generación" }));
  expect(await screen.findByText("Fallo temporal al crear batería.")).toBeVisible();
  expect(api.generarPlanillaVersion).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Generar filas automáticas" }));
  fireEvent.click(await screen.findByRole("button", { name: "Confirmar generación" }));
  await screen.findByText("Se generaron 2 filas automáticas en la planilla base.");

  const llamadasComparsa = api.crearSujetoComparsa.mock.calls.filter(([, , b]) => b.tipoSujeto === "COMPARSA");
  const llamadasBateria = api.crearSujetoComparsa.mock.calls.filter(([, , b]) => b.tipoSujeto === "BATERIA");
  expect(llamadasComparsa).toHaveLength(1);
  expect(llamadasBateria).toHaveLength(2);
  expect(api.generarPlanillaVersion).toHaveBeenCalledTimes(1);
  await vi.waitFor(() => {
    expect(screen.getByRole("button", { name: "Guardar orden de desfile" })).toBeEnabled();
  });
});

test("regresión: Reina ya ordenada con 4 filas generales faltantes las agrega al final como pendientes y guarda con Reina primera", async () => {
  const api = apiBase({ noches: [] });
  const reinaItem = {
    ...itemsIniciales[0],
    rubroNombre: "Reina de Comparsa",
    pendiente: false,
  };
  const cuatroGenerales = [
    { sujetoId: "s-comp", rubroId: "r-puesta", orden: 2, pendiente: true, sujetoNombre: "Itá Verá", tipoSujeto: "COMPARSA", rubroCodigo: "PUE", rubroNombre: "Puesta en escena", evaluable: true, especialidades: [{ id: "esp1", codigo: "J1", nombre: "Coreografía" }] },
    { sujetoId: "s-comp", rubroId: "r-anim", orden: 3, pendiente: true, sujetoNombre: "Itá Verá", tipoSujeto: "COMPARSA", rubroCodigo: "ANI", rubroNombre: "Animación", evaluable: true, especialidades: [{ id: "esp1", codigo: "J1", nombre: "Coreografía" }] },
    { sujetoId: "s-tema", rubroId: "r-letra", orden: 4, pendiente: true, sujetoNombre: "Itá Verá", tipoSujeto: "TEMA_INEDITO", rubroCodigo: "LET", rubroNombre: "Letra", evaluable: true, especialidades: [{ id: "esp2", codigo: "J2", nombre: "Vestuario" }] },
    { sujetoId: "s-bat", rubroId: "r-vbat", orden: 5, pendiente: true, sujetoNombre: "Itá Verá", tipoSujeto: "BATERIA", rubroCodigo: "VBAT", rubroNombre: "Vestuario de Batería", evaluable: true, especialidades: [{ id: "esp3", codigo: "J3", nombre: "Batería" }] },
  ];
  const sujetos = [];
  api.listarRubros = async () => ({
    ok: true,
    cuerpo: {
      items: [
        { id: "r-puesta", nombre: "Puesta en escena", tipoSujeto: "COMPARSA", evaluable: true, especialidadIds: ["esp1"] },
        { id: "r-anim", nombre: "Animación", tipoSujeto: "COMPARSA", evaluable: true, especialidadIds: ["esp1"] },
        { id: "r-letra", nombre: "Letra", tipoSujeto: "TEMA_INEDITO", evaluable: true, especialidadIds: ["esp2"] },
        { id: "r-vbat", nombre: "Vestuario de Batería", tipoSujeto: "BATERIA", evaluable: true, especialidadIds: ["esp3"] },
      ],
    },
  });
  api.listarSujetosComparsa = async () => ({ ok: true, cuerpo: { items: sujetos } });
  api.crearSujetoComparsa = vi.fn(async (_ed, _c, body) => {
    const id = body.tipoSujeto === "COMPARSA" ? "s-comp" : body.tipoSujeto === "TEMA_INEDITO" ? "s-tema" : "s-bat";
    sujetos.push({ id, tipoSujeto: body.tipoSujeto, activo: true });
    return { ok: true };
  });
  api.generarPlanillaVersion = vi.fn(async () => ({ ok: true, cuerpo: { insertadas: 4 } }));
  api.listarPlanillaVersion = async () => ({
    ok: true,
    cuerpo: {
      items: api.generarPlanillaVersion.mock.calls.length
        ? [
            { id: "f-pue", comparsaId: "c1", sujetoId: "s-comp", rubroId: "r-puesta", especialidadId: "esp1", excluida: false },
            { id: "f-ani", comparsaId: "c1", sujetoId: "s-comp", rubroId: "r-anim", especialidadId: "esp1", excluida: false },
            { id: "f-let", comparsaId: "c1", sujetoId: "s-tema", rubroId: "r-letra", especialidadId: "esp2", excluida: false },
            { id: "f-vbat", comparsaId: "c1", sujetoId: "s-bat", rubroId: "r-vbat", especialidadId: "esp3", excluida: false },
          ]
        : [],
    },
  });
  api.obtenerOrdenDesfileComparsa = vi.fn(async () => ({
    ok: true,
    cuerpo: {
      editable: true,
      personalizado: true,
      items: api.generarPlanillaVersion.mock.calls.length ? [reinaItem, ...cuatroGenerales] : [reinaItem],
    },
  }));
  api.guardarOrdenDesfileComparsa = vi.fn(async (_e, _v, _c, ordenados) => ({
    ok: true,
    cuerpo: {
      editable: true,
      personalizado: true,
      nochesActualizadas: 0,
      items: ordenados.map((o, idx) => ({
        ...[reinaItem, ...cuatroGenerales].find((i) => i.sujetoId === o.sujetoId && i.rubroId === o.rubroId),
        orden: idx + 1,
        pendiente: false,
      })),
    },
  }));

  render(
    <OrdenDesfileComparsa
      edicion={{ id: "e1" }}
      versionActiva={{ id: "v1", numero: 1, estado: "BORRADOR" }}
      comparsa={{ id: "c1", nombre: "Itá Verá" }}
      api={api}
      alCerrar={() => {}}
    />,
  );

  expect(await screen.findByText(/Falta preparar: Puesta en escena, Animación, Letra, Vestuario de Batería/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Guardar orden de desfile" })).toBeDisabled();

  fireEvent.click(screen.getByRole("button", { name: "Generar filas automáticas" }));
  fireEvent.click(await screen.findByRole("button", { name: "Confirmar generación" }));

  expect(await screen.findByText("2. Puesta en escena")).toBeVisible();
  expect(screen.getByText("1. Reina de Comparsa")).toBeVisible();
  expect(screen.getByText("3. Animación")).toBeVisible();
  expect(screen.getByText("4. Letra")).toBeVisible();
  expect(screen.getByText("5. Vestuario de Batería")).toBeVisible();
  expect(screen.getAllByText("Pendiente de ordenar")).toHaveLength(4);

  fireEvent.click(screen.getByRole("button", { name: "Guardar orden de desfile" }));
  fireEvent.click(await screen.findByRole("button", { name: "Confirmar guardado" }));
  await screen.findByText("Orden de desfile guardado.");
  expect(api.guardarOrdenDesfileComparsa).toHaveBeenCalledWith("e1", "v1", "c1", [
    { sujetoId: "s-reina", rubroId: "r-t1" },
    { sujetoId: "s-comp", rubroId: "r-puesta" },
    { sujetoId: "s-comp", rubroId: "r-anim" },
    { sujetoId: "s-tema", rubroId: "r-letra" },
    { sujetoId: "s-bat", rubroId: "r-vbat" },
  ]);
});

test("en GOYA_2027_V2_3 no marca Comisión de Frente ni Grupos reutilizados como pendientes y preserva V1", async () => {
  const rubros = [
    { id: "r-cf-nom", codigo: "comision_de_frente", nombre: "Comisión de Frente (Premio)", tipoSujeto: "GRUPO", tipoRubro: "NOMINATIVO", evaluable: true, especialidadIds: ["esp1", "esp2"] },
    { id: "r-cf-gen", codigo: "coreografia_comision_de_frente", nombre: "Comisión de Frente", tipoSujeto: "COMPARSA", evaluable: true, especialidadIds: ["esp1", "esp2"] },
    { id: "r-mg", codigo: "mejor_grupo", nombre: "Mejor Grupo de Pasistas", tipoSujeto: "GRUPO", tipoRubro: "ALEATORIO", evaluable: true, especialidadIds: ["esp1", "esp2"] },
    { id: "r-gi", codigo: "grupo_infantil", nombre: "Mejor Grupo Infantil", tipoSujeto: "GRUPO", tipoRubro: "NOMINATIVO", evaluable: true, especialidadIds: ["esp1", "esp2"] },
    { id: "r-ev", codigo: "evolucion_de_grupos", nombre: "Grupos", tipoSujeto: "COMPARSA", evaluable: true, especialidadIds: ["esp1", "esp2"] },
  ];
  const sujetos = [
    { id: "s-comp", tipoSujeto: "COMPARSA", activo: true },
    { id: "s-cf", tipoSujeto: "GRUPO", activo: true },
    { id: "s-g1", tipoSujeto: "GRUPO", activo: true },
    { id: "s-gi", tipoSujeto: "GRUPO", activo: true },
  ];
  const filasCubiertas = [
    { id: "f1", comparsaId: "c1", sujetoId: "s-cf", rubroId: "r-cf-nom", especialidadId: "esp1", excluida: false },
    { id: "f2", comparsaId: "c1", sujetoId: "s-cf", rubroId: "r-cf-nom", especialidadId: "esp2", excluida: false },
    { id: "f3", comparsaId: "c1", sujetoId: "s-g1", rubroId: "r-mg", especialidadId: "esp1", excluida: false },
    { id: "f4", comparsaId: "c1", sujetoId: "s-g1", rubroId: "r-mg", especialidadId: "esp2", excluida: false },
    { id: "f5", comparsaId: "c1", sujetoId: "s-gi", rubroId: "r-gi", especialidadId: "esp1", excluida: false },
    { id: "f6", comparsaId: "c1", sujetoId: "s-gi", rubroId: "r-gi", especialidadId: "esp2", excluida: false },
  ];
  const api = apiBase({ noches: [] });
  api.listarRubros = async () => ({ ok: true, cuerpo: { items: rubros } });
  api.listarSujetosComparsa = async () => ({ ok: true, cuerpo: { items: sujetos } });
  api.listarPlanillaVersion = async () => ({ ok: true, cuerpo: { items: filasCubiertas } });
  api.generarPlanillaVersion = vi.fn(async () => ({ ok: true, cuerpo: { insertadas: 0 } }));

  const diagV23 = await diagnosticoOrdenComparsa(api, "e1", "v1", "c1", { versionMotor: "GOYA_2027_V2_3" });
  expect(diagV23.pendientes).toEqual([]);

  const diagSinMejorGrupo = await diagnosticoOrdenComparsa(
    {
      ...api,
      listarPlanillaVersion: async () => ({
        ok: true,
        cuerpo: { items: filasCubiertas.filter((f) => f.rubroId !== "r-mg") },
      }),
    },
    "e1",
    "v1",
    "c1",
    { versionMotor: "GOYA_2027_V2_3" },
  );
  expect(diagSinMejorGrupo.pendientes).toContain("Grupos");

  const diagV1 = await diagnosticoOrdenComparsa(api, "e1", "v1", "c1", { versionMotor: "GOYA_2027_V1" });
  expect(diagV1.pendientes).toEqual(["Comisión de Frente", "Grupos"]);

  render(
    <OrdenDesfileComparsa
      edicion={{ id: "e1", versionMotor: "GOYA_2027_V2_3" }}
      versionActiva={{ id: "v1", numero: 1, estado: "BORRADOR" }}
      comparsa={{ id: "c1", nombre: "Itá Verá" }}
      api={api}
      alCerrar={() => {}}
    />,
  );
  const guardar = await screen.findByRole("button", { name: "Guardar orden de desfile" });
  expect(guardar).toBeEnabled();
  expect(screen.queryByText(/Falta preparar:/)).toBeNull();
});
