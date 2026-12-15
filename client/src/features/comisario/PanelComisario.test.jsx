import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { App } from "../../App.jsx";

beforeEach(() => localStorage.clear());

test("recupera batería tras reiniciar sin red y reenvía en orden tras perder el primer acuse", async () => {
  const noche = { id: "n", nombre: "Primera", edicion: { id: "e", nombre: "Goya" }, estado: "OPEN" };
  const ok = cuerpo => ({ ok: true, cuerpo });
  let red = true;
  const marcas = [{ tipo: "INGRESO", observadaEn: new Date().toISOString(), version: 1 }];
  const api = {
    obtenerSesion: async () => {
      if (!red) throw Error("sin red");
      return ok({ user: { id: "c", name: "Ana" } });
    },
    obtenerMisRoles: async () => ok({ roles: ["COMISARIO"] }),
    listarNochesComisario: async () => ok({ items: [noche] }),
    obtenerNocheComisario: async () => ok({ ...noche, ayudantes: [], pasadas: [{ id: "p", comparsa: "Aramí" }] }),
    consultarControles: async () => ok({ items: [] }),
    consultarMarcas: async () => ok({ marcas: [...marcas], servidorEn: new Date().toISOString() }),
    registrarMarca: vi.fn(async (_, __, marca) => {
      if (!marcas.some(m => m.operationId === marca.operationId)) {
        marcas.push({ ...marca, version: marcas.length + 1 });
        if (marcas.length === 2) { red = false; throw Error("acuse perdido"); }
      }
      return api.consultarMarcas();
    }),
  };
  const primera = render(<App api={api} />);
  const pulsar = async name => fireEvent.click(await screen.findByRole("button", { name }));
  await pulsar(/Primera/);
  await pulsar(/Cronometraje/);
  await pulsar("Registrar primer pitazo");
  await waitFor(() => expect(api.registrarMarca).toHaveBeenCalledTimes(1));
  primera.unmount();
  render(<App api={api} />);
  await pulsar(/Cronometraje/);
  await pulsar("Finalizar batería");
  expect(await screen.findByText(/Pendientes de recepción: 2/)).toBeVisible();
  red = true;
  await pulsar("Reintentar marca");
  await waitFor(() => expect(api.registrarMarca).toHaveBeenCalledTimes(3));
  expect(api.registrarMarca.mock.calls[1]).toEqual(api.registrarMarca.mock.calls[0]);
  expect(marcas.map(m => m.tipo)).toEqual(["INGRESO", "INICIO_BATERIA", "FIN_BATERIA"]);
  expect(await screen.findByText("Marcas recibidas")).toBeVisible();
});

test("Comisario consulta la jornada elegida y pierde el detalle al revocarse", async () => {
  const noche = { id: "n1", nombre: "Primera", edicion: { id: "e", nombre: "Goya" }, estado: "OPEN" };
  const api = {
    obtenerSesion: async () => ({ ok: true, cuerpo: { user: { id: "c", name: "Ana" } } }),
    obtenerMisRoles: async () => ({ ok: true, cuerpo: { roles: ["COMISARIO"] } }),
    consultarControles: async () => ({ ok: true, cuerpo: { items: [] } }),
    consultarMarcas: async () => ({ ok: true, cuerpo: { marcas: [] } }),
    listarNochesComisario: async () => ({ ok: true, cuerpo: { items: [noche] } }),
    obtenerNocheComisario: vi.fn().mockResolvedValueOnce({ ok: true, cuerpo: {
      ...noche, ayudantes: ["Luz", "Eva", "Leo"], pasadas: [{ id: "p", orden: 1, comparsa: "Aramí" }],
    } }).mockResolvedValue({ ok: false, status: 404 }),
  };
  render(<App api={api} />);
  fireEvent.click(await screen.findByRole("button", { name: /Goya.*Primera/ }));
  expect(await screen.findByText("Aramí")).toBeVisible();
  expect(screen.getByText(/Luz/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Actualizar" }));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.queryByText("Aramí")).toBeNull();
});
