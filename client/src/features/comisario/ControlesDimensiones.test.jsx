import "../../test/bloqueos-comisario.js";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import PanelComisario from "./PanelComisario.jsx";

async function abrirComparsa() {
  localStorage.clear();
  const noche = { id: "n", nombre: "Primera", edicion: { id: "e", nombre: "Goya" }, estado: "OPEN" };
  const ok = (cuerpo) => ({ ok: true, cuerpo });
  const contexto = { items: [], categoria: "PRIMERA", soloLectura: false };
  const api = {
    obtenerSesion: async () => ok({ user: { id: "c" } }),
    consultarMarcas: async () => ok({ marcas: [] }),
    listarNochesComisario: async () => ok({ items: [noche] }),
    obtenerNocheComisario: async () => ok({ ...noche, ayudantes: [], pasadas: [{ id: "p", orden: 1, comparsa: "Aramí" }] }),
    consultarControles: async () => ok({ ...contexto, items: contexto.items.slice() }),
    registrarControl: vi.fn(async (_n, _p, registro) => {
      contexto.items = [...contexto.items, { ...registro, version: registro.version + 1 }];
      return ok({ ...contexto, items: contexto.items.slice() });
    }),
  };
  render(<PanelComisario api={api} nombre="Ana" usuarioId="c" />);
  fireEvent.click(await screen.findByRole("button", { name: /Primera/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Comparsa en curso" }));
  fireEvent.click(await screen.findByText("Medidas de carros y carrozas"));
  return api;
}

test("ControlDimensiones inicia cerrado y registra estructuras con referencia al acta inicial", async () => {
  const api = await abrirComparsa();
  const seccion = await screen.findByRole("region", { name: "Control de dimensiones" });
  expect(within(seccion).queryAllByRole("spinbutton")).toHaveLength(0);

  fireEvent.click(within(seccion).getByRole("button", { name: "Registrar dimensiones" }));
  fireEvent.change(within(seccion).getByLabelText("Referencia del acta inicial"), {
    target: { value: "Acta Inicial N° 12/2027" },
  });
  fireEvent.click(within(seccion).getByLabelText("Cronómetros sincronizados al inicio"));
  fireEvent.change(within(seccion).getByLabelText("Nombre de estructura 1"), {
    target: { value: "Carro Sol" },
  });
  fireEvent.change(within(seccion).getByLabelText("Ancho (m) estructura 1"), {
    target: { value: "1.9" },
  });
  fireEvent.change(within(seccion).getByLabelText("Largo (m) estructura 1"), {
    target: { value: "3" },
  });

  fireEvent.click(within(seccion).getByRole("button", { name: "Agregar estructura" }));
  fireEvent.change(within(seccion).getByLabelText("Tipo de estructura 2"), {
    target: { value: "CARROZA_REINA" },
  });
  fireEvent.change(within(seccion).getByLabelText("Nombre de estructura 2"), {
    target: { value: "Carroza Reina" },
  });
  fireEvent.change(within(seccion).getByLabelText("Ancho (m) estructura 2"), {
    target: { value: "2" },
  });
  fireEvent.change(within(seccion).getByLabelText("Largo (m) estructura 2"), {
    target: { value: "4" },
  });

  fireEvent.click(within(seccion).getByRole("button", { name: "Guardar dimensiones" }));

  await waitFor(() => expect(api.registrarControl).toHaveBeenCalledWith(
    "n",
    "p",
    expect.objectContaining({
      tipo: "DIMENSIONES",
      version: 0,
      datos: {
        referenciaActaInicial: "Acta Inicial N° 12/2027",
        cronometrosSincronizados: true,
        estructuras: [
          { tipo: "CARRO", nombre: "Carro Sol", anchoM: 1.9, largoM: 3 },
          { tipo: "CARROZA_REINA", nombre: "Carroza Reina", anchoM: 2, largoM: 4 },
        ],
      },
    }),
  ));
  expect(await within(seccion).findByText(/Acta Inicial N° 12\/2027/)).toBeVisible();
  expect(within(seccion).getByText(/Sin sanción automática/i)).toBeVisible();
});
