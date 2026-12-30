import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { SupervisionJornada } from "./SupervisionJornada.jsx";

const evento = { id: "ed-1", nombre: "Carnavales 2027", anio: 2027, estado: "OPEN" };
const noches = [
  { id: "n-1", nombre: "Noche inaugural", estado: "OPEN" },
  { id: "n-2", nombre: "Segunda noche", estado: "DRAFT" },
];

const supervisionEnVivo = {
  edicion: evento,
  noche: { id: "n-1", nombre: "Noche inaugural", orden: 1, estado: "OPEN", cerradaEn: null, puedeCerrar: false, motivoBloqueo: "planillas_pendientes" },
  instantaneaDisponible: true,
  actualizadoEn: "2027-02-10T23:45:10.000Z",
  resumen: {
    enCarga: 1,
    confirmadas: 1,
    reemplazadas: 1,
    totalVotante: 2,
    porcentajeConfirmacion: 50,
  },
  planillas: [
    {
      id: "det-1",
      asignacionId: "asig-1",
      especialidad: { id: "esp-1", nombre: "Evaluación artística", codigo: "ART" },
      jurado: { nombre: "Ana Suplente", correo: "ana@example.test" },
      rol: "SUPLENTE",
      relevo: true,
      estado: "EN_CARGA",
      progreso: {
        resueltas: 4,
        total: 6,
        porcentaje: 67,
        ultimoReporteEn: "2027-02-10T23:44:50.000Z",
        comparsas: [
          { id: "c-1", nombre: "Aramí", resueltas: 3, total: 3 },
          { id: "c-2", nombre: "Aymará", resueltas: 1, total: 3 },
        ],
      },
      custodia: {
        estado: "EN_VOTACION",
        planillaId: null,
        operationId: null,
        hashSha256: null,
        recibidaEn: null,
      },
    },
    {
      id: "det-2",
      asignacionId: "asig-2",
      especialidad: { id: "esp-2", nombre: "Batería", codigo: "BAT" },
      jurado: { nombre: "Carlos Titular", correo: "carlos@example.test" },
      rol: "TITULAR",
      relevo: false,
      estado: "RECIBIDA",
      progreso: {
        resueltas: 3,
        total: 3,
        porcentaje: 100,
        ultimoReporteEn: "2027-02-10T23:40:00.000Z",
        comparsas: [
          { id: "c-1", nombre: "Aramí", resueltas: 2, total: 2 },
          { id: "c-2", nombre: "Aymará", resueltas: 1, total: 1 },
        ],
      },
      custodia: {
        estado: "EN_CUSTODIA",
        planillaId: "plan-rec-2",
        operationId: "op-rec-2",
        hashSha256: "a".repeat(64),
        recibidaEn: "2027-02-10T23:40:00.000Z",
      },
    },
  ],
};

test("renders Resumen KPIs, Jurados, Planillas breakdown, and Custodia SHA-256 verification without scores", async () => {
  const verificarCustodiaPlanilla = vi.fn()
    .mockResolvedValueOnce({
      ok: true,
      cuerpo: {
        planillaId: "plan-rec-2",
        coincide: true,
        hashAlmacenado: "a".repeat(64),
        hashRecalculado: "a".repeat(64),
        verificadaEn: "2027-02-10T23:46:00.000Z",
      },
    })
    .mockResolvedValueOnce({
      ok: true,
      cuerpo: {
        planillaId: "plan-rec-2",
        coincide: false,
        hashAlmacenado: "a".repeat(64),
        hashRecalculado: "b".repeat(64),
        verificadaEn: "2027-02-10T23:46:10.000Z",
      },
    })
    .mockRejectedValueOnce(new TypeError("Network error"));

  const api = {
    consultarSupervisionNoche: vi.fn().mockResolvedValue({ ok: true, cuerpo: supervisionEnVivo }),
    verificarCustodiaPlanilla,
  };

  render(
    <SupervisionJornada
      api={api}
      evento={evento}
      noches={noches}
      nocheSeleccionadaId="n-1"
      onSeleccionarNoche={vi.fn()}
      onIrACierre={vi.fn()}
    />,
  );

  // Resumen (sin Reabiertas ni Incidencias)
  const panelResumen = await screen.findByRole("tabpanel");
  expect(within(panelResumen).getByText("En carga").nextSibling).toHaveTextContent("1");
  expect(within(panelResumen).getByText("Confirmadas").nextSibling).toHaveTextContent("1");
  expect(within(panelResumen).getByText("Reemplazadas").nextSibling).toHaveTextContent("1");
  expect(within(panelResumen).getByText("Total votante").nextSibling).toHaveTextContent("2");
  expect(screen.getByRole("progressbar", { name: "Confirmación de planillas" })).toHaveAttribute("aria-valuenow", "1");
  expect(screen.queryByText(/Reabiertas/i)).toBeNull();
  expect(screen.queryByRole("tab", { name: /Incidencias/i })).toBeNull();

  // Navegación por teclado entre pestañas -> Jurados
  const tabResumen = screen.getByRole("tab", { name: /Resumen/ });
  fireEvent.keyDown(tabResumen, { key: "ArrowRight" });
  const tabJurados = screen.getByRole("tab", { name: /Jurados/ });
  expect(tabJurados).toHaveAttribute("aria-selected", "true");
  expect(screen.getByText("Ana Suplente")).toBeVisible();
  expect(screen.getByText("ana@example.test")).toBeVisible();
  expect(screen.getByText("4 de 6 rubros resueltos", { exact: false })).toBeVisible();

  // Pestaña Planillas: desglose por comparsa y salto "Ver custodia"
  fireEvent.click(screen.getByRole("tab", { name: /Planillas/ }));
  expect(screen.getByText(/Aramí \(3\/3\)/)).toBeVisible();
  expect(screen.getByText(/Aymará \(1\/3\)/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Ver custodia" }));

  // Pestaña Custodia: verificación SHA-256 íntegra, discrepancia y fallo de red
  expect(screen.getByRole("tab", { name: /Custodia/ })).toHaveAttribute("aria-selected", "true");
  const btnVerificar = screen.getByRole("button", { name: "Comprobar planilla" });
  fireEvent.click(btnVerificar);
  expect(await screen.findByText(/La planilla coincide con la recibida/)).toBeVisible();

  fireEvent.click(btnVerificar);
  expect(await screen.findByText(/La comprobación detectó una diferencia/)).toBeVisible();

  fireEvent.click(btnVerificar);
  expect(await screen.findByRole("alert")).toHaveTextContent(/No se pudo comprobar la planilla/);
  expect(verificarCustodiaPlanilla).toHaveBeenCalledTimes(3);
});

test("shows empty state for DRAFT night without snapshot and jumps to closure when ready via live polling", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const onIrACierre = vi.fn();
    const consultarSupervisionNoche = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        cuerpo: {
          ...supervisionEnVivo,
          noche: { ...supervisionEnVivo.noche, id: "n-2", nombre: "Segunda noche", estado: "DRAFT" },
          instantaneaDisponible: false,
          planillas: [],
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        cuerpo: {
          ...supervisionEnVivo,
          noche: { ...supervisionEnVivo.noche, puedeCerrar: true, motivoBloqueo: null },
          resumen: { enCarga: 0, confirmadas: 2, reemplazadas: 0, totalVotante: 2, porcentajeConfirmacion: 100 },
        },
      });

    const listarActasJornada = vi.fn().mockResolvedValue({ ok: true, cuerpo: { items: [] } });
    const { rerender } = render(
      <SupervisionJornada
        api={{ consultarSupervisionNoche, listarActasJornada }}
        evento={evento}
        noches={noches}
        nocheSeleccionadaId="n-2"
        onSeleccionarNoche={vi.fn()}
        onIrACierre={onIrACierre}
      />,
    );

    expect(await screen.findByText("Jornada sin planillas congeladas")).toBeVisible();
    expect(listarActasJornada).not.toHaveBeenCalled();

    rerender(
      <SupervisionJornada
        api={{ consultarSupervisionNoche }}
        evento={evento}
        noches={noches}
        nocheSeleccionadaId="n-1"
        onSeleccionarNoche={vi.fn()}
        onIrACierre={onIrACierre}
      />,
    );

    const botonCierre = await screen.findByRole("button", { name: "Ir a cerrar noche" });
    fireEvent.click(botonCierre);
    expect(onIrACierre).toHaveBeenCalledExactlyOnceWith("n-1");
  } finally {
    vi.useRealTimers();
  }
});

test("live polling refreshes SupervisionJornada every 5 seconds", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const consultarSupervisionNoche = vi.fn()
      .mockResolvedValueOnce({ ok: true, cuerpo: supervisionEnVivo })
      .mockResolvedValue({
        ok: true,
        cuerpo: {
          ...supervisionEnVivo,
          noche: { ...supervisionEnVivo.noche, puedeCerrar: true, motivoBloqueo: null },
          resumen: { enCarga: 0, confirmadas: 2, reemplazadas: 1, totalVotante: 2, porcentajeConfirmacion: 100 },
        },
      });

    render(
      <SupervisionJornada
        api={{ consultarSupervisionNoche }}
        evento={evento}
        noches={[noches[0]]}
        nocheSeleccionadaId="n-1"
        onSeleccionarNoche={vi.fn()}
        onIrACierre={vi.fn()}
      />,
    );

    expect(await screen.findByText("1 de 2 planillas confirmadas oficialmente")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Ir a cerrar noche" })).toBeNull();

    await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });

    expect(await screen.findByText("2 de 2 planillas confirmadas oficialmente")).toBeVisible();
    expect(screen.getByRole("button", { name: "Ir a cerrar noche" })).toBeVisible();
  } finally {
    vi.useRealTimers();
  }
});

test("2027 oculta impresión individual y lote con la noche abierta", async () => {
  const api = {
    consultarSupervisionNoche: vi.fn().mockResolvedValue({ ok: true, cuerpo: supervisionEnVivo }),
    emitirActaPlanillaJornada: vi.fn(), descargarLoteActasJornada: vi.fn(),
  };
  render(<SupervisionJornada api={api} evento={evento} noches={noches} nocheSeleccionadaId="n-1" />);
  await screen.findByRole("tabpanel");
  fireEvent.click(screen.getByRole("tab", { name: /Custodia/ }));
  expect(screen.queryByRole("button", { name: /Imprimir todas las planillas|Emitir acta/ })).toBeNull();
  expect(screen.getByText(/PDF se habilitan al cerrar la jornada/)).toBeVisible();
});

test("Custodia emite acta individual con confirmación, conserva operationId al reintentar, descarga, verifica y emite lote sin exponer puntajes", async () => {
  const emitirActaPlanillaJornada = vi.fn()
    .mockRejectedValueOnce(new TypeError("Fallo de red"))
    .mockResolvedValueOnce({
      ok: true,
      cuerpo: {
        id: "acta-j-1",
        edicionId: "ed-1",
        nocheId: "n-1",
        planillaId: "plan-rec-2",
        numero: 1,
        generadaEn: "2027-02-10T23:50:00.000Z",
        generadaPorNombre: "Escribano Oficial",
        hashPlanillaOrigen: "a".repeat(64),
        sha256: "c".repeat(64),
        tamanioBytes: 1200,
        contentType: "application/pdf",
      },
    });

  const descargarActaJornada = vi.fn().mockResolvedValue({
    ok: true,
    cuerpo: { blob: new Blob(["%PDF-1.4"], { type: "application/pdf" }), nombreArchivo: "acta-jornada-0001.pdf" },
  });

  const verificarActaJornada = vi.fn()
    .mockResolvedValueOnce({
      ok: true,
      cuerpo: { coincide: true, hashAlmacenado: "c".repeat(64), hashRecalculado: "c".repeat(64) },
    })
    .mockResolvedValueOnce({
      ok: true,
      cuerpo: { coincide: false, hashAlmacenado: "c".repeat(64), hashRecalculado: "d".repeat(64) },
    });

  const descargarLoteActasJornada = vi.fn().mockResolvedValue({
    ok: true,
    cuerpo: { blob: new Blob(["%PDF-1.4 lote"], { type: "application/pdf" }), nombreArchivo: "actas-jornada-noche-1.pdf" },
  });

  const listarActasJornada = vi.fn().mockResolvedValue({ ok: true, cuerpo: { items: [] } });

  const api = {
    consultarSupervisionNoche: vi.fn().mockResolvedValue({ ok: true, cuerpo: {
      ...supervisionEnVivo, noche: { ...supervisionEnVivo.noche, estado: "CLOSED" },
    } }),
    verificarCustodiaPlanilla: vi.fn(),
    listarActasJornada,
    emitirActaPlanillaJornada,
    descargarActaJornada,
    verificarActaJornada,
    descargarLoteActasJornada,
  };

  render(
    <SupervisionJornada
      api={api}
      evento={evento}
      noches={[noches[0]]}
      nocheSeleccionadaId="n-1"
      onSeleccionarNoche={vi.fn()}
      onIrACierre={vi.fn()}
    />,
  );

  await screen.findByRole("tabpanel");
  fireEvent.click(screen.getByRole("tab", { name: /Custodia/ }));

  expect(screen.getByRole("button", { name: /Imprimir todas las planillas/ })).toBeVisible();
  const btnEmitir = screen.getByRole("button", { name: /Emitir acta \(PDF\)/ });
  fireEvent.click(btnEmitir);

  // Modal de confirmación: todavía no llama a la API.
  const dialogIndividual = await screen.findByRole("dialog");
  expect(within(dialogIndividual).getByText(/Emitir acta de registro de votación/)).toBeVisible();
  expect(emitirActaPlanillaJornada).not.toHaveBeenCalled();

  // Primer intento falla y conserva operationId en el segundo intento.
  const btnConfirmarEmision = within(dialogIndividual).getByRole("button", { name: "Confirmar emisión y descargar" });
  fireEvent.click(btnConfirmarEmision);
  expect(await within(dialogIndividual).findByRole("alert")).toHaveTextContent(/Podés reintentar con el mismo identificador/);

  fireEvent.click(btnConfirmarEmision);
  expect(await screen.findByText("Acta N° 0001")).toBeVisible();
  expect(emitirActaPlanillaJornada).toHaveBeenCalledTimes(2);
  expect(emitirActaPlanillaJornada.mock.calls[0][3]).toBe(emitirActaPlanillaJornada.mock.calls[1][3]);
  expect(descargarActaJornada).toHaveBeenCalledWith("ed-1", "n-1", "acta-j-1");

  // El botón cambia a "Emitir nueva versión".
  expect(screen.getByRole("button", { name: /Emitir nueva versión/ })).toBeVisible();

  // Descarga manual y verificación PDF (válida y discrepante).
  fireEvent.click(screen.getByRole("button", { name: "Descargar PDF" }));
  expect(await screen.findByText(/PDF listo para descarga\.|Descarga iniciada\./)).toBeVisible();

  const btnVerificarPdf = screen.getByRole("button", { name: "Verificar PDF" });
  fireEvent.click(btnVerificarPdf);
  expect(await screen.findByText("Integridad del PDF verificada.")).toBeVisible();

  fireEvent.click(btnVerificarPdf);
  expect(await screen.findByText(/Discrepancia detectada en el PDF del acta/)).toBeVisible();

  // Lote en PDF con modal de confirmación.
  fireEvent.click(screen.getByRole("button", { name: /Imprimir todas las planillas/ }));
  const dialogLote = await screen.findByRole("dialog");
  expect(within(dialogLote).getByText(/Imprimir lote de actas de la jornada/)).toBeVisible();
  expect(descargarLoteActasJornada).not.toHaveBeenCalled();

  fireEvent.click(within(dialogLote).getByRole("button", { name: "Confirmar y descargar lote" }));
  expect(await screen.findByText(/Lote de actas PDF generado correctamente\.|Descarga del lote de actas iniciada\./)).toBeVisible();
  expect(descargarLoteActasJornada).toHaveBeenCalledWith("ed-1", "n-1");
});

test("descarta respuestas tardías de verificación SHA-256 al cambiar de jornada", async () => {
  let resolverVerificacion;
  const verificarCustodiaPlanilla = vi.fn(
    () => new Promise((resolve) => {
      resolverVerificacion = resolve;
    }),
  );

  const consultarSupervisionNoche = vi.fn((_edId, nocheId) => Promise.resolve({
    ok: true,
    cuerpo: nocheId === "n-1"
      ? supervisionEnVivo
      : {
          ...supervisionEnVivo,
          noche: { ...supervisionEnVivo.noche, id: "n-2", nombre: "Segunda noche", estado: "DRAFT" },
          instantaneaDisponible: false,
          planillas: [],
        },
  }));

  const api = {
    consultarSupervisionNoche,
    verificarCustodiaPlanilla,
  };

  const { rerender } = render(
    <SupervisionJornada
      api={api}
      evento={evento}
      noches={noches}
      nocheSeleccionadaId="n-1"
      onSeleccionarNoche={vi.fn()}
      onIrACierre={vi.fn()}
    />,
  );

  await screen.findByRole("tabpanel");
  fireEvent.click(screen.getByRole("tab", { name: /Custodia/ }));
  fireEvent.click(screen.getByRole("button", { name: "Comprobar planilla" }));
  expect(verificarCustodiaPlanilla).toHaveBeenCalledTimes(1);

  rerender(
    <SupervisionJornada
      api={api}
      evento={evento}
      noches={noches}
      nocheSeleccionadaId="n-2"
      onSeleccionarNoche={vi.fn()}
      onIrACierre={vi.fn()}
    />,
  );

  expect(await screen.findByText("Jornada sin planillas congeladas")).toBeVisible();

  await act(async () => {
    resolverVerificacion({
      ok: true,
      cuerpo: {
        planillaId: "plan-rec-2",
        coincide: true,
        hashAlmacenado: "a".repeat(64),
        hashRecalculado: "a".repeat(64),
        verificadaEn: "2027-02-10T23:46:00.000Z",
      },
    });
  });

  expect(screen.queryByText(/La planilla coincide con la recibida/)).toBeNull();
});

test("carga actas emitidas si la jornada figura DRAFT localmente pero el servidor responde CLOSED", async () => {
  const consultarSupervisionNoche = vi.fn().mockResolvedValue({
    ok: true,
    cuerpo: {
      ...supervisionEnVivo,
      noche: { ...supervisionEnVivo.noche, id: "n-2", nombre: "Segunda noche", estado: "CLOSED", cerradaEn: "2027-02-11T03:00:00.000Z" },
      instantaneaDisponible: true,
    },
  });
  const listarActasJornada = vi.fn().mockResolvedValue({
    ok: true,
    cuerpo: {
      items: [
        {
          id: "acta-j-9",
          edicionId: "ed-1",
          nocheId: "n-2",
          planillaId: "plan-rec-2",
          numero: 1,
          generadaEn: "2027-02-11T02:55:00.000Z",
          generadaPorNombre: "Escribano Oficial",
          hashPlanillaOrigen: "a".repeat(64),
          sha256: "e".repeat(64),
          tamanioBytes: 1200,
          contentType: "application/pdf",
        },
      ],
    },
  });

  render(
    <SupervisionJornada
      api={{ consultarSupervisionNoche, listarActasJornada }}
      evento={evento}
      noches={[noches[1]]}
      nocheSeleccionadaId="n-2"
      onSeleccionarNoche={vi.fn()}
      onIrACierre={vi.fn()}
    />,
  );

  await screen.findByRole("tabpanel");
  expect(listarActasJornada).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("tab", { name: /Custodia/ }));
  expect(await screen.findByText("Acta N° 0001")).toBeVisible();
});

test("permite suspender una jornada abierta con motivo y referencia de acta y muestra banner SUSPENDED", async () => {
  const suspenderNoche = vi.fn().mockResolvedValue({
    ok: true,
    cuerpo: {
      nocheId: "n-1",
      estado: "SUSPENDED",
      suspendidaEn: "2027-02-11T01:00:00.000Z",
      motivoSuspension: "Lluvia intensa",
      referenciaActaSuspension: "Acta COC 04/2027",
    },
  });
  const consultarSupervisionNoche = vi.fn()
    .mockResolvedValueOnce({
      ok: true,
      cuerpo: {
        ...supervisionEnVivo,
        noche: { ...supervisionEnVivo.noche, puedeSuspender: true },
      },
    })
    .mockResolvedValue({
      ok: true,
      cuerpo: {
        ...supervisionEnVivo,
        noche: {
          ...supervisionEnVivo.noche,
          estado: "SUSPENDED",
          puedeCerrar: false,
          puedeSuspender: false,
          suspendidaEn: "2027-02-11T01:00:00.000Z",
          motivoSuspension: "Lluvia intensa",
          referenciaActaSuspension: "Acta COC 04/2027",
        },
      },
    });
  const onNocheSuspendida = vi.fn();

  render(
    <SupervisionJornada
      api={{ consultarSupervisionNoche, suspenderNoche }}
      evento={evento}
      noches={noches}
      nocheSeleccionadaId="n-1"
      onSeleccionarNoche={vi.fn()}
      onIrACierre={vi.fn()}
      onNocheSuspendida={onNocheSuspendida}
    />,
  );

  await screen.findByRole("tabpanel");
  fireEvent.click(screen.getByRole("button", { name: "Suspender jornada (no computable)" }));
  const modal = screen.getByRole("dialog", { name: "Suspender jornada (no computable)" });
  fireEvent.change(within(modal).getByLabelText("Motivo de suspensión"), { target: { value: "Lluvia intensa" } });
  fireEvent.change(within(modal).getByLabelText("Referencia de acta / resolución COC"), { target: { value: "Acta COC 04/2027" } });
  fireEvent.click(within(modal).getByRole("button", { name: "Confirmar suspensión" }));

  await vi.waitFor(() => {
    expect(suspenderNoche).toHaveBeenCalledWith("ed-1", "n-1", {
      motivo: "Lluvia intensa",
      referenciaActa: "Acta COC 04/2027",
    });
  });
  expect(await screen.findByText(/Jornada suspendida \(no computable\)/)).toBeVisible();
  expect(screen.getByText(/Lluvia intensa/)).toBeVisible();
  expect(screen.getByText(/Acta COC 04\/2027/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Suspender jornada (no computable)" })).toBeNull();
  expect(onNocheSuspendida).toHaveBeenCalledTimes(1);
});

test("re-consulta supervisión y actas cuando cambia el estado de la noche activa (F1)", async () => {
  const consultarSupervisionNoche = vi.fn()
    .mockResolvedValueOnce({ ok: true, cuerpo: supervisionEnVivo })
    .mockResolvedValueOnce({
      ok: true,
      cuerpo: { ...supervisionEnVivo, noche: { ...supervisionEnVivo.noche, estado: "CLOSED" } },
    });
  const listarActasJornada = vi.fn().mockResolvedValue({ ok: true, cuerpo: { items: [] } });

  const { rerender } = render(
    <SupervisionJornada
      api={{ consultarSupervisionNoche, listarActasJornada }}
      evento={evento}
      noches={noches}
      nocheSeleccionadaId="n-1"
      onSeleccionarNoche={vi.fn()}
      onIrACierre={vi.fn()}
    />,
  );

  await screen.findByRole("tabpanel");
  expect(consultarSupervisionNoche).toHaveBeenCalledTimes(1);
  expect(listarActasJornada).not.toHaveBeenCalled();

  rerender(
    <SupervisionJornada
      api={{ consultarSupervisionNoche, listarActasJornada }}
      evento={evento}
      noches={[{ id: "n-1", nombre: "Noche inaugural", estado: "CLOSED" }, noches[1]]}
      nocheSeleccionadaId="n-1"
      onSeleccionarNoche={vi.fn()}
      onIrACierre={vi.fn()}
    />,
  );

  await vi.waitFor(() => {
    expect(consultarSupervisionNoche).toHaveBeenCalledTimes(2);
    expect(listarActasJornada).toHaveBeenCalledTimes(1);
  });
});

test("informa errores al listar actas aunque la supervisión sea exitosa (F2)", async () => {
  const consultarSupervisionNoche = vi.fn().mockResolvedValue({
    ok: true,
    cuerpo: { ...supervisionEnVivo, noche: { ...supervisionEnVivo.noche, estado: "CLOSED" } },
  });
  const listarActasJornada = vi.fn().mockRejectedValue(new TypeError("Offline"));

  render(
    <SupervisionJornada
      api={{ consultarSupervisionNoche, listarActasJornada }}
      evento={evento}
      noches={[{ id: "n-1", nombre: "Noche inaugural", estado: "CLOSED" }, noches[1]]}
      nocheSeleccionadaId="n-1"
      onSeleccionarNoche={vi.fn()}
      onIrACierre={vi.fn()}
    />,
  );

  expect(await screen.findByRole("tabpanel")).toBeVisible();
  expect(await screen.findByRole("alert")).toHaveTextContent(/No se pudieron consultar las actas/i);
});
