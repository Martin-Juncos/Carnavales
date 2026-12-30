import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { Planilla } from "./Planilla.jsx";
import { borradorVacio, claveCachePlanilla, clavePosicionPlanilla, confirmar } from "../../utils/planilla-local.js";

function crearAlmacenMemoria() {
  const mapa = new Map();
  const claveStr = (k) => JSON.stringify(k);
  const guardar = async (clave, updater) => {
    const k = claveStr(clave);
    const actual = mapa.get(k);
    const siguiente = updater(actual);
    if (siguiente !== actual) mapa.set(k, siguiente);
    return siguiente;
  };
  const cacheOffline = {
    leer: async (clave) => mapa.get(claveStr(clave)) ?? null,
    escribir: async (clave, valor) => { mapa.set(claveStr(clave), valor); },
  };
  return { mapa, guardar, cacheOffline };
}

function planillaConPasadasYGrises() {
  return {
    asignacionId: "asig-1",
    versionId: "ver-1",
    acuse: null,
    escala: { minimo: 1, maximo: 5 },
    recepcionHabilitada: true,
    noche: { id: "n1", nombre: "Noche 1", orden: 1, estado: "OPEN" },
    especialidad: { id: "esp-1", nombre: "Baile", codigo: "J1" },
    comparsas: [{ id: "c1", nombre: "Aramí Ficticia" }],
    filas: [
      {
        id: "f-bai",
        orden: 1,
        origen: "MANUAL",
        evaluable: true,
        rubro: { id: "r-bai", codigo: "mejor_bailarina", nombre: "Mejor Bailarina", permiteNoPresentado: true },
        sujeto: { id: "s-p1", tipo: "PERSONA", nombre: "Pasista Ficticia", comparsa: { id: "c1", nombre: "Aramí Ficticia" } },
      },
      {
        id: "f-tra",
        orden: 2,
        origen: "MANUAL",
        evaluable: true,
        rubro: { id: "r-tra", codigo: "mejor_traje", nombre: "Mejor Traje", permiteNoPresentado: true },
        sujeto: { id: "s-p1", tipo: "PERSONA", nombre: "Pasista Ficticia", comparsa: { id: "c1", nombre: "Aramí Ficticia" } },
      },
      {
        id: "f-ele",
        orden: 3,
        origen: "MANUAL",
        evaluable: true,
        rubro: { id: "r-ele", codigo: "elegancia", nombre: "Elegancia", permiteNoPresentado: true },
        sujeto: { id: "s-p1", tipo: "PERSONA", nombre: "Pasista Ficticia", comparsa: { id: "c1", nombre: "Aramí Ficticia" } },
      },
      {
        id: "f-car-real",
        orden: 4,
        origen: "GENERADA",
        evaluable: true,
        rubro: { id: "r-car-real", codigo: "realizacion", nombre: "Realización y acabados", padreNombre: "Carro Alegórico", permiteNoPresentado: true },
        sujeto: { id: "s-car", tipo: "CARRO", nombre: "Carro Ficticio", comparsa: { id: "c1", nombre: "Aramí Ficticia" } },
      },
    ],
    recorrido: [
      {
        comparsa: { id: "c1", nombre: "Aramí Ficticia" },
        elementos: [
          {
            tipo: "PASADA",
            id: "pas-1",
            orden: 1,
            posicionDesfile: 1,
            bloqueTitulo: "Bloque principal",
            esInformativa: false,
            sujeto: { id: "s-p1", tipo: "PERSONA", nombre: "Pasista Ficticia", representacion: "Apertura", comparsa: { id: "c1", nombre: "Aramí Ficticia" } },
            criterios: [
              { corresponde: true, esInformativo: false, filaId: "f-bai", evaluable: true, rubro: { id: "r-bai", nombre: "Mejor Bailarina", permiteNoPresentado: true } },
              { corresponde: true, esInformativo: false, filaId: "f-tra", evaluable: true, rubro: { id: "r-tra", nombre: "Mejor Traje", permiteNoPresentado: true } },
              { corresponde: true, esInformativo: false, filaId: "f-ele", evaluable: true, rubro: { id: "r-ele", nombre: "Elegancia", permiteNoPresentado: true } },
            ],
          },
          {
            tipo: "PASADA",
            id: "pas-solo-gris",
            orden: 2,
            posicionDesfile: 2,
            bloqueTitulo: "Bloque musical",
            esInformativa: false,
            sujeto: { id: "s-bat", tipo: "BATERIA", nombre: "Batería Solo J3", comparsa: { id: "c1", nombre: "Aramí Ficticia" } },
            criterios: [
              { corresponde: false, esInformativo: false, filaId: null, evaluable: false, rubro: { id: "r-arm", nombre: "Armonía" } },
            ],
          },
          {
            tipo: "BLOQUE",
            id: "blk-inf-ini",
            posicionDesfile: 3,
            titulo: "Inicio bloque infantil",
            descripcion: "A6",
            tipoBloque: "INICIO_BLOQUE",
          },
          {
            tipo: "PASADA",
            id: "pas-carro-en-inf",
            orden: 3,
            posicionDesfile: 4,
            bloqueTitulo: null,
            esInformativa: false,
            sujeto: { id: "s-car", tipo: "CARRO", nombre: "Carro Ficticio", comparsa: { id: "c1", nombre: "Aramí Ficticia" } },
            criterios: [
              { corresponde: false, esInformativo: false, filaId: null, evaluable: false, rubro: { id: "r-car-dis", nombre: "Diseño y creatividad", padreNombre: "Carro Alegórico" } },
              { corresponde: true, esInformativo: false, filaId: "f-car-real", evaluable: true, rubro: { id: "r-car-real", nombre: "Realización y acabados", padreNombre: "Carro Alegórico", permiteNoPresentado: true } },
            ],
          },
        ],
      },
    ],
  };
}

test.each(["pas-1", "sint-c1-s-p1"])("P33: vista inicial sin bloques, grises ni referencias para %s", async (id) => {
  const planilla = planillaConPasadasYGrises();
  planilla.filas = planilla.filas.slice(0, 3);
  const [pasada] = planilla.recorrido[0].elementos;
  planilla.recorrido[0].elementos = [{ ...pasada, id, bloqueTitulo: null }];
  const { guardar, cacheOffline } = crearAlmacenMemoria();
  const api = { obtenerPlanillaJurado: async () => ({ ok: true, status: 200, cuerpo: planilla }) };
  render(<Planilla api={api} juradoId="j-1" contexto={planilla} guardar={guardar} cacheOffline={cacheOffline}
    onVolver={() => {}} onCambioEstado={() => {}} />);
  if (id === "pas-1") {
    expect(await screen.findByText(/Pasada 1 de 1/)).toBeVisible();
    expect(screen.getByText("0 de 3")).toBeVisible();
  } else {
    expect(await screen.findByRole("button", { name: "Vista por pasadas" })).toBeVisible();
    expect(screen.queryByText(/Pasada 1 de 1/)).toBeNull();
  }
});

test("P23/P24: tarjetas por pasada agrupan criterios (2 de 3), grises sin controles, bloque infantil no salta carro y planilla completa comparte borrador", async () => {
  const { guardar, cacheOffline } = crearAlmacenMemoria();
  const planilla = planillaConPasadasYGrises();
  const api = {
    obtenerPlanillaJurado: vi.fn(async () => ({ ok: true, status: 200, cuerpo: planilla })),
  };

  const contexto = {
    asignacionId: "asig-1",
    acuse: null,
    noche: { id: "n1", nombre: "Noche 1", orden: 1, estado: "OPEN", edicion: { id: "ed-1", nombre: "Goya 2027", anio: 2027 } },
    especialidad: { id: "esp-1", nombre: "Baile", codigo: "J1" },
  };
  render(
    <Planilla
      api={api}
      juradoId="j-1"
      contexto={contexto}
      guardar={guardar}
      cacheOffline={cacheOffline}
      onVolver={() => {}}
      onCambioEstado={() => {}}
    />,
  );

  // Tarjeta 1: 3 criterios independientes, progreso 0 de 3.
  expect(await screen.findByText(/Aramí Ficticia · Pasada 1 de 3 · Bloque principal/)).toBeVisible();
  expect(screen.getByText("0 de 3")).toBeVisible();

  // Puntuar 2 criterios -> progreso 2 de 3.
  fireEvent.click(screen.getByRole("button", { name: "Puntuar Mejor Bailarina con 5" }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Confirmar voto" }));
  await screen.findByText("¡Voto registrado!");
  fireEvent.click(screen.getByRole("button", { name: "Aceptar" }));

  fireEvent.click(screen.getByRole("button", { name: "Puntuar Mejor Traje con 4" }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Confirmar voto" }));
  await screen.findByText("¡Voto registrado!");
  fireEvent.click(screen.getByRole("button", { name: "Aceptar" }));

  expect(screen.getByText("2 de 3")).toBeVisible();

  // Avanzar a pasada 2 (solo gris): muestra "No corresponde a tu especialidad" sin botones de nota.
  fireEvent.click(screen.getByRole("button", { name: "Siguiente →" }));
  expect(await screen.findByText(/Pasada 2 de 3 · Bloque musical/)).toBeVisible();
  expect(screen.getAllByText("No corresponde a tu especialidad").length).toBeGreaterThanOrEqual(1);
  expect(screen.queryByRole("button", { name: /Puntuar Armonía/ })).toBeNull();

  // "Ir a la próxima evaluación" NO debe saltar el carro dentro del bloque infantil.
  fireEvent.click(screen.getByRole("button", { name: "Ir a la próxima evaluación" }));
  expect(await screen.findByText(/Pasada 3 de 3 · Inicio bloque infantil/)).toBeVisible();
  expect(screen.getByText(/Realización y acabados/)).toBeVisible();
  expect(screen.getByText(/Diseño y creatividad/)).toBeVisible();
  expect(screen.queryByRole("button", { name: /Puntuar Diseño/ })).toBeNull();

  // Cambiar a "Planilla completa" y verificar que comparte exactamente los puntajes guardados sin exponer notas.
  fireEvent.click(screen.getByRole("tab", { name: "Planilla completa" }));
  const tabla = await screen.findByRole("region", { name: "Planilla completa" });
  expect(within(tabla).getAllByText("Votado")).toHaveLength(2);
  expect(within(tabla).queryByText(/Evaluado ·|5 puntos|4 puntos/)).toBeNull();
  expect(within(tabla).getAllByText("No corresponde a tu especialidad").length).toBeGreaterThanOrEqual(2);
});

test("P28-133..137: recupera recorrido y posición offline tras reinicio y confirmación solo envía filas requeridas sin grises", async () => {
  const { mapa, guardar, cacheOffline } = crearAlmacenMemoria();
  const planilla = planillaConPasadasYGrises();
  // Precargar caché offline y posición guardada (simulando cierre y reinicio sin red).
  await cacheOffline.escribir(claveCachePlanilla("j-1", "asig-1"), { planilla, dispositivoId: undefined });
  await cacheOffline.escribir(clavePosicionPlanilla("j-1", "asig-1"), {
    comparsaActiva: null,
    pasadaActivaId: "pas-carro-en-inf",
    vistaModo: "tarjetas",
  });
  await guardar(["j-1", "asig-1"], () => ({
    estado: "borrador",
    versionId: "ver-1",
    puntajes: { "f-bai": 5, "f-tra": 4, "f-ele": 3 },
  }));

  const apiOffline = {
    obtenerPlanillaJurado: vi.fn(async () => { throw new Error("Sin conexión"); }),
  };

  const contexto = {
    asignacionId: "asig-1",
    acuse: null,
    noche: { id: "n1", nombre: "Noche 1", orden: 1, estado: "OPEN", edicion: { id: "ed-1", nombre: "Goya 2027", anio: 2027 } },
    especialidad: { id: "esp-1", nombre: "Baile", codigo: "J1" },
  };
  render(
    <Planilla
      api={apiOffline}
      juradoId="j-1"
      contexto={contexto}
      guardar={guardar}
      cacheOffline={cacheOffline}
      onVolver={() => {}}
      onCambioEstado={() => {}}
    />,
  );

  // Recupera automáticamente la pasada guardada y el modo offline.
  expect(await screen.findByText(/Sin conexión: trabajando con la copia guardada/)).toBeVisible();
  await waitFor(() => {
    expect(screen.getByText(/Pasada 3 de 3 · Inicio bloque infantil/)).toBeVisible();
  });

  // Confirmar solo incluye las 4 filas requeridas, jamás criterios grises ni bloques.
  const requeridas = new Set(["f-bai", "f-tra", "f-ele", "f-car-real"]);
  const confirmado = confirmar(
    { estado: "borrador", versionId: "ver-1", puntajes: { "f-bai": 5, "f-tra": 4, "f-ele": 3, "f-car-real": 5 } },
    "ver-1",
    planilla.filas,
    requeridas,
    { "f-bai": 5, "f-tra": 4, "f-ele": 3, "f-car-real": 5 },
  );
  expect(confirmado.estado).toBe("pendiente");
  expect(Object.keys(confirmado.puntajes).sort()).toEqual(["f-bai", "f-car-real", "f-ele", "f-tra"]);
  expect(confirmado.operationId).toBeTruthy();
  expect(mapa.size).toBeGreaterThan(0);

  // Verificar compatibilidad con borrador vacío sin versión.
  expect(borradorVacio.estado).toBe("borrador");
});
