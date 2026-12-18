import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, expect, test, vi } from "vitest";
import { Documentos } from "./Documentos.jsx";

beforeAll(() => {
  // jsdom no implementa URL.createObjectURL: se verifica la descarga sin escribir archivos.
  Object.defineProperty(URL, "createObjectURL", { value: vi.fn(() => "blob:muestra"), configurable: true });
  Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
});

const ok = (cuerpo, status = 200) => ({ ok: true, status, cuerpo });

function crearApi() {
  const documentos = [];
  const pendientes = ["Sin marca de salida.", "Incidentes sin resolución de la COC: 1."];
  const api = {
    documentos,
    listarDocumentosComisario: vi.fn(async () => ok({ muestra: true, items: documentos.slice(), pendientes })),
    emitirDocumentoComisario: vi.fn(async (_noche, _pasada, cuerpo) => {
      const documentoSiguiente = {
        id: `d${documentos.length + 1}`,
        tipo: "PLANILLA_PASADA",
        version: documentos.length ? documentos[0].version + 1 : 1,
        generadoEn: "2027-01-31T03:30:00.000Z",
        generadoPorNombre: "Ana",
        tamanioBytes: 548331,
        sha256: "a".repeat(64),
        hashContenido: "b".repeat(64),
        reemplazaId: documentos[0]?.id ?? null,
        motivoRectificacion: cuerpo.motivoRectificacion ?? null,
        firmas: [],
        firmasPendientes: ["COMISARIO", "REPRESENTANTE_LEGAL"],
      };
      documentos.unshift(documentoSiguiente);
      return ok(documentoSiguiente, 201);
    }),
    descargarDocumentoComisario: vi.fn(async () => ok({
      blob: new Blob(["%PDF-"]), nombreArchivo: "planilla-control-pasada-1-v001.pdf",
    })),
    verificarDocumentoComisario: vi.fn(async () => ok({
      coincide: true, hashAlmacenado: "a".repeat(64), hashRecalculado: "a".repeat(64), version: 1,
    })),
    registrarFirmaDocumentoComisario: vi.fn(async (_noche, id, cuerpo) => {
      const documento = documentos.find((item) => item.id === id);
      documento.firmas = [...documento.firmas, { firmante: cuerpo.firmante, referencia: cuerpo.referencia }];
      documento.firmasPendientes = documento.firmasPendientes.filter((clave) => clave !== cuerpo.firmante);
      return ok({ documentoId: id, firmante: cuerpo.firmante, referencia: cuerpo.referencia }, 201);
    }),
  };
  return api;
}

function montar(api, { cola = 0, soloLectura = false, sinRed = false } = {}) {
  render(<Documentos api={api} jornada={{ id: "n", nombre: "Primera noche" }}
    pasada={{ id: "p", comparsa: "Aramí" }} cola={cola} soloLectura={soloLectura} sinRed={sinRed} volver={vi.fn()} />);
}

test("si se pierde el acuse, reintentar desde el diálogo conserva el UUID", async () => {
  const api = crearApi();
  api.emitirDocumentoComisario.mockRejectedValueOnce(new Error("red"));
  montar(api);
  fireEvent.click(await screen.findByRole("button", { name: "Emitir planilla" }));
  const dialogo = within(screen.getByRole("dialog"));
  fireEvent.click(dialogo.getByRole("button", { name: "Emitir planilla" }));
  await dialogo.findByRole("alert");
  fireEvent.click(dialogo.getByRole("button", { name: "Emitir planilla" }));
  await screen.findByText(/Muestra emitida: versión 1/);
  const [primera, segunda] = api.emitirDocumentoComisario.mock.calls;
  expect(segunda[2].operationId).toEqual(primera[2].operationId);
});

test("bloquea la emisión mientras haya registros locales sin acuse", async () => {
  const api = crearApi();
  montar(api, { cola: 2 });
  expect(await screen.findByText(/Hay 2 registros locales sin acuse del servidor/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Emitir planilla" })).toBeDisabled();
  expect(api.listarDocumentosComisario).toHaveBeenCalledWith("n", "p");
});

test("muestra los pendientes y exige motivo al rectificar sin sobrescribir la versión anterior", async () => {
  const api = crearApi();
  montar(api);
  expect(await screen.findByText("Sin marca de salida.")).toBeVisible();
  expect(screen.getByText(/Muestra para validación · documento no oficial/)).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "Emitir planilla" }));
  const modal = screen.getByRole("dialog");
  expect(within(modal).getByText("Sin marca de salida.")).toBeVisible();
  expect(within(modal).queryByLabelText(/Motivo de la rectificación/)).not.toBeInTheDocument();
  fireEvent.click(within(modal).getByRole("button", { name: "Emitir planilla" }));

  expect(await screen.findByText("Muestra emitida: versión 1. Guardá el PDF y verificá su hash.")).toBeVisible();
  expect(api.emitirDocumentoComisario).toHaveBeenCalledWith("n", "p",
    expect.objectContaining({ confirmar: true }));
  expect(api.emitirDocumentoComisario.mock.calls[0][2].motivoRectificacion).toBeUndefined();

  fireEvent.click(await screen.findByRole("button", { name: "Rectificar · versión 2" }));
  const rectificacion = screen.getByRole("dialog");
  const boton = within(rectificacion).getByRole("button", { name: "Rectificar planilla" });
  expect(boton).toBeDisabled();
  fireEvent.change(within(rectificacion).getByLabelText(/Motivo de la rectificación/),
    { target: { value: "Se agregó la marca de salida" } });
  fireEvent.click(boton);

  expect(await screen.findByText("Muestra emitida: versión 2. Guardá el PDF y verificá su hash.")).toBeVisible();
  expect(api.emitirDocumentoComisario).toHaveBeenLastCalledWith("n", "p",
    expect.objectContaining({ confirmar: true, motivoRectificacion: "Se agregó la marca de salida" }));
  const botonVersion2 = await screen.findByRole("button", { name: /Versión 2/ });
  expect(botonVersion2).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByText("Reemplaza una versión anterior. Motivo: Se agregó la marca de salida."))
    .not.toBeInTheDocument();
  fireEvent.click(botonVersion2);
  expect(botonVersion2).toHaveAttribute("aria-expanded", "true");
  expect(await screen.findByText("Reemplaza una versión anterior. Motivo: Se agregó la marca de salida.")).toBeVisible();
});

test("el modal de rectificación enfoca el motivo, explica el bloqueo, cuenta caracteres y solo se cierra con la X", async () => {
  const api = crearApi();
  montar(api);
  await emitirPrimera();
  fireEvent.click(await screen.findByRole("button", { name: "Rectificar · versión 2" }));
  const modal = within(screen.getByRole("dialog"));

  const textarea = modal.getByLabelText(/Motivo de la rectificación/);
  expect(textarea).toHaveFocus();
  const submit = modal.getByRole("button", { name: "Rectificar planilla" });
  expect(submit).toBeDisabled();
  expect(modal.getByText(/Escribí el motivo de la rectificación/)).toBeVisible();
  expect(modal.getByText("0/2000")).toBeVisible();
  expect(modal.queryByRole("button", { name: /Cancelar/ })).not.toBeInTheDocument();
  expect(modal.getAllByRole("button", { name: "Cerrar" })).toHaveLength(1);

  fireEvent.change(textarea, { target: { value: "Motivo" } });
  expect(modal.getByText("6/2000")).toBeVisible();
  expect(submit).toBeEnabled();

  fireEvent.click(modal.getByRole("button", { name: "Cerrar" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test("bloquea emitir en jornada en solo consulta o sin conexión", async () => {
  const api = crearApi();
  const { unmount } = render(<Documentos api={api} jornada={{ id: "n", nombre: "Primera noche" }}
    pasada={{ id: "p", comparsa: "Aramí" }} soloLectura volver={vi.fn()} />);
  expect(await screen.findByRole("button", { name: "Emitir planilla" })).toBeDisabled();
  expect(screen.getByText(/Jornada cerrada o suspendida · solo consulta/)).toBeVisible();
  unmount();

  const otraApi = crearApi();
  render(<Documentos api={otraApi} jornada={{ id: "n", nombre: "Primera noche" }}
    pasada={{ id: "p", comparsa: "Aramí" }} sinRed volver={vi.fn()} />);
  expect(await screen.findByRole("button", { name: "Emitir planilla" })).toBeDisabled();
  expect(await screen.findByText(/Sin conexión\. No se puede emitir/)).toBeVisible();
});

test("descarga el PDF y verifica el hash almacenado contra el recalculado", async () => {
  const api = crearApi();
  montar(api);
  await screen.findByText("Todavía no se emitió ninguna muestra para Aramí.");
  await emitirPrimera();

  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  fireEvent.click(await screen.findByRole("button", { name: /Versión 1/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Descargar PDF" }));
  expect(await screen.findByText(/Descarga preparada: planilla-control-pasada-1-v001.pdf/)).toBeVisible();
  expect(api.descargarDocumentoComisario).toHaveBeenCalledWith("n", "d1");
  expect(URL.createObjectURL).toHaveBeenCalled();
  click.mockRestore();

  fireEvent.click(screen.getByRole("button", { name: "Verificar hash" }));
  expect(await screen.findByText(/el hash recalculado coincide con el almacenado/)).toBeVisible();
  expect(screen.getAllByText("a".repeat(64)).length).toBeGreaterThan(0);
});

test("registra la referencia de la firma sin almacenar la firma en sí", async () => {
  const api = crearApi();
  montar(api);
  await screen.findByText("Todavía no se emitió ninguna muestra para Aramí.");
  await emitirPrimera();

  fireEvent.click(await screen.findByRole("button", { name: /Versión 1/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Registrar referencia de firma" }));
  const modal = screen.getByRole("dialog");
  expect(within(modal).getByText(/El sistema no guarda la firma ni una imagen de ella/)).toBeVisible();
  fireEvent.change(within(modal).getByLabelText("Referencia del ejemplar firmado"),
    { target: { value: "Original en carpeta de actas, folio 12" } });
  fireEvent.click(within(modal).getByRole("button", { name: "Registrar referencia" }));

  expect(await screen.findByText(/Referencia de firma registrada/)).toBeVisible();
  expect(api.registrarFirmaDocumentoComisario).toHaveBeenCalledWith("n", "d1", expect.objectContaining({
    firmante: "COMISARIO", referencia: "Original en carpeta de actas, folio 12", confirmar: true,
  }));
  expect(await screen.findByText(/Representante legal/)).toBeVisible();
});

test("las tarjetas de emisión están colapsadas por defecto y muestran solo título y estado", async () => {
  const api = crearApi();
  montar(api);
  await emitirPrimera();
  const boton = await screen.findByRole("button", { name: /Versión 1/ });
  expect(boton).toHaveAttribute("aria-expanded", "false");
  expect(within(boton).getByText("Vigente")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Descargar PDF" })).not.toBeInTheDocument();
  fireEvent.keyDown(boton, { key: "Enter" });
  fireEvent.click(boton);
  expect(boton).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("button", { name: "Descargar PDF" })).toBeVisible();
});

async function emitirPrimera() {
  fireEvent.click(await screen.findByRole("button", { name: "Emitir planilla" }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Emitir planilla" }));
  await screen.findByText(/Muestra emitida: versión 1/);
}
