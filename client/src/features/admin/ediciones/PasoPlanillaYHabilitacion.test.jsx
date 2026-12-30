import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { PasoPlanillaYHabilitacion } from "./PasoPlanillaYHabilitacion.jsx";

test("limpia el error de carga previo tras una recarga exitosa del checklist (F4)", async () => {
  const edicion = { id: "e1", nombre: "Carnaval 2027", anio: 2027, estado: "CONFIGURING" };
  const versionActiva = { id: "v1", numero: 1, estado: "BORRADOR" };
  const api = {
    obtenerChecklistPublicacion: vi.fn()
      .mockResolvedValueOnce({ ok: false, cuerpo: { mensaje: "Fallo temporal del checklist." } })
      .mockResolvedValueOnce({ ok: true, cuerpo: { publicable: true, bloqueantes: [], advertencias: [], resumen: {} } }),
    obtenerVistaPreviaVersion: vi.fn().mockResolvedValue({ ok: true, cuerpo: { grupos: [] } }),
    generarPlanillaVersion: vi.fn().mockResolvedValue({ ok: true, cuerpo: { insertadas: 0 } }),
  };

  render(
    <PasoPlanillaYHabilitacion
      edicion={edicion}
      estadoEdicionActual="CONFIGURING"
      versionActiva={versionActiva}
      noches={[]}
      especialidades={[]}
      api={api}
      planillas={{}}
      soloLectura={false}
    />,
  );

  expect(await screen.findByRole("alert")).toHaveTextContent("Fallo temporal del checklist.");

  fireEvent.click(screen.getByRole("button", { name: "Preparar y sincronizar planillas" }));
  fireEvent.click(await screen.findByRole("button", { name: "Confirmar sincronización" }));

  await waitFor(() => expect(api.obtenerChecklistPublicacion).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
});
