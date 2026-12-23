import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { ConfiguracionEdicion } from "./components/ConfiguracionEdicion/ConfiguracionEdicion.jsx";
import { OrdenDesfileComparsa } from "./OrdenDesfileComparsa.jsx";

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
