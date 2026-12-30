import "../../test/bloqueos-comisario.js";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import PanelComisario from "./PanelComisario.jsx";

const hora = (minutos) => new Date(Date.UTC(2026, 1, 2, 2, 55 + minutos)).toISOString();
const tipos = ["INGRESO", "INICIO_BATERIA", "INTERRUPCION", "REANUDACION", "FIN_BATERIA", "SALIDA"];
const marcas = [0, 3, 5, 7, 10, 45].map((m, i) => ({ tipo: tipos[i], observadaEn: hora(m), version: i + 1 }));
const ok = cuerpo => ({ ok: true, cuerpo });

async function abrir(historial) {
  localStorage.clear();
  const noche = { id: "n", nombre: "Primera", edicion: { id: "e", nombre: "Goya" }, estado: "OPEN" };
  const api = {
    obtenerSesion: async () => ok({ user: { id: "c" } }),
    consultarControles: async () => ok({ items: [] }),
    listarNochesComisario: async () => ok({ items: [noche] }),
    obtenerNocheComisario: async () => ok({ ...noche, ayudantes: [], pasadas: [{ id: "p", orden: 1, comparsa: "Aramí" }] }),
    consultarMarcas: async () => ok({ marcas: historial, servidorEn: new Date(Date.now() - 60000).toISOString() }),
    registrarMarca: vi.fn().mockRejectedValueOnce(new Error("timeout")).mockResolvedValue({ ok: false, status: 409 }),
  };
  render(<PanelComisario api={api} nombre="Ana" usuarioId="c" />);
  fireEvent.click(await screen.findByRole("button", { name: /Primera/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Comparsa en curso" }));
  return api;
}

test("reconstruye ambos tiempos al cruzar medianoche sin restar la interrupción", async () => {
  await abrir(marcas);
  expect(await screen.findByText("00:45:00")).toBeVisible();
  expect(screen.getByText("00:07:00")).toBeVisible();
  expect(screen.getByText(/desfase/i)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Registrar ingreso" })).toBeNull();
});

test("reintenta la misma marca tras timeout y detiene el envío ante conflicto", async () => {
  const api = await abrir([]);
  fireEvent.click(await screen.findByRole("button", { name: "Registrar presencia" }));
  fireEvent.click(await screen.findByRole("button", { name: "Reintentar marca" }));
  await waitFor(() => expect(api.registrarMarca).toHaveBeenCalledTimes(2));
  expect(api.registrarMarca.mock.calls[1]).toEqual(api.registrarMarca.mock.calls[0]);
  expect(await screen.findByText(/conflicto/i)).toBeVisible();
  expect(screen.queryByText("Reintentar marca")).toBeNull();
});

test("al volver de suspensión recupera los minutos reales y advierte si perdió conexión", async () => {
  const reloj = vi.spyOn(Date, "now").mockReturnValue(Date.parse(hora(8)));
  try {
    await abrir(marcas.slice(0, 2));
    expect(await screen.findByText("00:08:00")).toBeVisible();
    reloj.mockReturnValue(Date.parse(hora(19)));
    act(() => {
      window.dispatchEvent(new Event("offline"));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(screen.getByText("00:19:00")).toBeVisible();
    expect(screen.getByText("00:16:00")).toBeVisible();
    expect(screen.getByText(/sin sincronizar/i)).toBeVisible();
  } finally {
    reloj.mockRestore();
  }
});

test("tolera desfase leve de hasta 5 segundos en marca activa sin mostrar error transitorio", async () => {
  const reloj = vi.spyOn(Date, "now").mockReturnValue(Date.parse(hora(0)) - 3_000);
  try {
    await abrir([{ tipo: "INGRESO", observadaEn: hora(0), version: 1 }]);
    expect(await screen.findByText("00:00:00")).toBeVisible();
    expect(screen.queryByText("Revisá el reloj")).toBeNull();
  } finally {
    reloj.mockRestore();
  }
});

test("muestra Revisá el reloj cuando el desfase supera 5 segundos o la salida antecede al ingreso", async () => {
  const reloj = vi.spyOn(Date, "now").mockReturnValue(Date.parse(hora(0)) - 10_000);
  try {
    await abrir([{ tipo: "INGRESO", observadaEn: hora(0), version: 1 }]);
    expect(await screen.findByText("Revisá el reloj")).toBeVisible();
  } finally {
    reloj.mockRestore();
  }
});
