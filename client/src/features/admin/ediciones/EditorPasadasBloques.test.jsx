import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { OrdenDesfileComparsa } from "./OrdenDesfileComparsa.jsx";
import { PasoPlanillaYHabilitacion } from "./PasoPlanillaYHabilitacion.jsx";

const baseItems = [
  {
    sujetoId: "s-reina",
    rubroId: "r-reina",
    orden: 1,
    sujetoNombre: "Reina Ficticia",
    tipoSujeto: "PERSONA",
    representacion: "Apertura",
    rubroCodigo: "reina_de_comparsa",
    rubroNombre: "Reina de comparsa",
    rubroPadreId: null,
    rubroPadreNombre: null,
    evaluable: true,
    especialidades: [
      { id: "esp1", codigo: "J1", nombre: "Baile" },
      { id: "esp2", codigo: "J2", nombre: "Vestuario" },
    ],
  },
  {
    sujetoId: "s-bat",
    rubroId: "r-bat",
    orden: 2,
    sujetoNombre: "Batería Ficticia",
    tipoSujeto: "BATERIA",
    representacion: null,
    rubroCodigo: "bateria",
    rubroNombre: "Batería",
    rubroPadreId: null,
    rubroPadreNombre: null,
    evaluable: true,
    especialidades: [
      { id: "esp3", codigo: "J3", nombre: "Batería" },
    ],
  },
];

test("P22-102..106: editor de pasadas permite bloques informativos, segunda pasada informativa, matriz J1/J2/J3 y guarda payload estructurado", async () => {
  const guardar = vi.fn(async (_e, _v, _c, payload) => ({
    ok: true,
    cuerpo: {
      comparsaId: "c1",
      versionId: "v1",
      editable: true,
      usaPasadas: true,
      bloques: payload.bloques,
      pasadas: payload.pasadas.map((p) => ({
        ...p,
        sujetoNombre: p.sujetoId === "s-reina" ? "Reina Ficticia" : "Batería Ficticia",
        criterios: p.criterios.map((c) => ({
          ...c,
          rubroNombre: c.rubroId === "r-reina" ? "Reina de comparsa" : "Batería",
          especialidades: c.rubroId === "r-reina" ? baseItems[0].especialidades : baseItems[1].especialidades,
        })),
      })),
      elementos: [],
      items: baseItems,
      nochesActualizadas: 1,
    },
  }));

  const api = {
    obtenerOrdenDesfileComparsa: vi.fn(async () => ({
      ok: true,
      cuerpo: { comparsaId: "c1", versionId: "v1", editable: true, usaPasadas: false, items: baseItems },
    })),
    guardarOrdenDesfileComparsa: guardar,
  };

  render(
    <OrdenDesfileComparsa
      edicion={{ id: "e1" }}
      versionActiva={{ id: "v1", estado: "PUBLICADA" }}
      comparsa={{ id: "c1", nombre: "Comparsa Ficticia" }}
      especialidades={[
        { id: "esp1", codigo: "J1", nombre: "Baile" },
        { id: "esp2", codigo: "J2", nombre: "Vestuario" },
        { id: "esp3", codigo: "J3", nombre: "Batería" },
      ]}
      api={api}
      alCerrar={() => {}}
    />,
  );

  fireEvent.click(await screen.findByRole("button", { name: "Modo pasadas y bloques" }));
  expect(await screen.findByText(/Secuencia válida/)).toBeVisible();
  expect(screen.getByText(/J1: Evalúa/)).toBeVisible();
  expect(screen.getByText(/J3: Gris/)).toBeVisible();

  // Agregar inicio bloque infantil y duplicar Reina como segunda pasada informativa.
  fireEvent.click(screen.getByRole("button", { name: "Inicio bloque infantil" }));
  fireEvent.click(screen.getAllByRole("button", { name: "Duplicar pasada informativa" })[0]);
  expect(screen.getByText(/Segunda pasada \(informativa\)/)).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "Guardar orden de desfile" }));
  fireEvent.click(within(screen.getByRole("dialog", { name: "Confirmar orden de desfile" })).getByRole("button", { name: "Confirmar guardado" }));

  expect(guardar).toHaveBeenCalledTimes(1);
  const payload = guardar.mock.calls[0][3];
  expect(payload.bloques.length).toBe(1);
  expect(payload.bloques[0].tipo).toBe("INICIO_BLOQUE");
  expect(payload.pasadas.length).toBe(3);
  const informativa = payload.pasadas.find((p) => p.esInformativa);
  expect(informativa.sujetoId).toBe("s-reina");
  expect(informativa.criterios[0].esObligacion).toBe(false);
});

test("P33: agrupa, separa y reasigna obligaciones solo entre apariciones del mismo sujeto", async () => {
  const items = [
    ...baseItems,
    { ...baseItems[0], orden: 3, rubroId: "traje", rubroNombre: "Traje", especialidades: [baseItems[0].especialidades[1]] },
    { ...baseItems[0], orden: 4, rubroId: "elegancia", rubroNombre: "Elegancia", especialidades: [baseItems[0].especialidades[0]] },
  ];
  const api = {
    obtenerOrdenDesfileComparsa: async () => ({ ok: true, cuerpo: { items, editable: true } }),
    guardarOrdenDesfileComparsa: vi.fn(async () => ({ ok: true, cuerpo: { items } })),
  };
  render(<OrdenDesfileComparsa edicion={{ id: "e1" }} versionActiva={{ id: "v1", estado: "PUBLICADA" }}
    comparsa={{ id: "c1", nombre: "Comparsa" }} especialidades={items[0].especialidades} api={api} alCerrar={() => {}} />);
  fireEvent.click(await screen.findByRole("button", { name: "Modo pasadas y bloques" }));
  const destino = () => screen.getByRole("combobox", { name: /Pasada de Traje para Reina Ficticia/ });
  expect(within(destino()).queryByRole("option", { name: /Batería/ })).toBeNull();
  const agrupar = (campo) => fireEvent.change(campo, {
    target: { value: within(campo).getByRole("option", { name: /Posición 1 · Reina/ }).value },
  });
  agrupar(screen.getByRole("combobox", { name: /Pasada de Elegancia para Reina/ }));
  agrupar(destino());
  expect(destino()).toHaveFocus();
  expect(screen.getAllByLabelText(/Representación de Reina/)).toHaveLength(1);
  expect(screen.getAllByText("J2: Evalúa")).toHaveLength(2);
  fireEvent.change(destino(), { target: { value: "nueva" } });
  expect(screen.getAllByLabelText(/Representación de Reina/)).toHaveLength(2);
  fireEvent.change(screen.getAllByLabelText(/Representación de Reina/)[1], { target: { value: "Final" } });
  agrupar(destino());
  expect(screen.getByDisplayValue("Final")).toBeVisible();
  expect(screen.getByText(/Segunda pasada \(informativa\)/)).toBeVisible();
  fireEvent.change(destino(), { target: { value: within(destino()).getByRole("option", { name: /Final/ }).value } });
  expect(screen.getByText(/Secuencia válida/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Guardar orden de desfile" }));
  expect(api.guardarOrdenDesfileComparsa).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar guardado" }));
  const { pasadas } = api.guardarOrdenDesfileComparsa.mock.calls[0][3];
  expect(pasadas.map((p) => [p.sujetoId, p.representacion, p.esInformativa, p.criterios])).toEqual([
    ["s-reina", "Apertura", false, [
      { rubroId: "r-reina", orden: 1, esObligacion: true },
      { rubroId: "elegancia", orden: 2, esObligacion: true },
    ]],
    ["s-reina", "Final", false, [{ rubroId: "traje", orden: 1, esObligacion: true }]],
    ["s-bat", null, false, [{ rubroId: "r-bat", orden: 1, esObligacion: true }]],
  ]);
});

test("P27-130: PasoPlanillaYHabilitacion muestra reglas vigentes, acuerdos, provisionales y C1-C6", async () => {
  const api = {
    obtenerChecklistPublicacion: vi.fn(async () => ({
      ok: true,
      cuerpo: { publicable: true, bloqueantes: [], advertencias: [], resumen: { filasPorEspecialidad: [] } },
    })),
    obtenerVistaPreviaVersion: vi.fn(async () => ({ ok: true, cuerpo: { grupos: [] } })),
    obtenerDiagnosticoReglamentario: vi.fn(async () => ({
      ok: true,
      cuerpo: {
        esHistorica: false,
        calculoOficialHabilitado: false,
        reglasVigentes: ["Escala 1–5; «No se presentó» registrado con valor 0."],
        acuerdosOperativos: ["Minutos completos para descuento."],
        escenariosProvisionales: ["Escenario de trabajo 650 no fijado como constante."],
        decisionesPendientes: [
          { id: "C1", estado: "PENDIENTE", titulo: "Fórmula oficial", consecuencia: "Bloquea cálculo oficial." },
        ],
      },
    })),
  };

  render(
    <PasoPlanillaYHabilitacion
      edicion={{ id: "e1", nombre: "Goya 2027", anio: 2027, versionMotor: "GOYA_2027_V2_3" }}
      estadoEdicionActual="CONFIGURING"
      versionActiva={{ id: "v1", estado: "BORRADOR", numero: 1 }}
      noches={[]}
      especialidades={[]}
      api={api}
      planillas={{}}
      soloLectura={false}
    />,
  );

  const region = await screen.findByRole("article", { name: "Diagnóstico reglamentario" });
  expect(within(region).getByText("Bloqueado hasta ratificación")).toBeVisible();
  const botonDetalle = within(region).getByRole("button", { name: "Ver detalle C1–C6" });
  expect(botonDetalle).toHaveAttribute("aria-expanded", "false");
  expect(within(region).queryByText(/Escala 1–5/)).toBeNull();
  expect(within(region).queryByText(/C1 \(Pendiente\)/)).toBeNull();

  fireEvent.click(botonDetalle);
  expect(within(region).getByRole("button", { name: "Ocultar detalle" })).toHaveAttribute("aria-expanded", "true");
  expect(within(region).getByText(/Escala 1–5/)).toBeVisible();
  expect(within(region).getByText(/Minutos completos/)).toBeVisible();
  expect(within(region).getByText(/Escenario de trabajo 650/)).toBeVisible();
  expect(within(region).getByText(/C1 \(Pendiente\)/)).toBeVisible();
});
