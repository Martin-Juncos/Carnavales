import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { App } from "../../../../App.jsx";
import { crearClienteApi } from "../../../../shared/api/cliente-api.js";
import { OrdenPasadaJurado, ReglamentoJurado } from "../SeccionesJurado/SeccionesJurado.jsx";

const edicion = { id: "ed-v23", nombre: "Goya 2027 V2.3", anio: 2027 };
const noche = { id: "n1", nombre: "Primera noche", orden: 1, estado: "OPEN", edicion };
const especialidad = { id: "esp-j1", codigo: "GOYA_CORE", nombre: "Baile" };
const contexto = { asignacionId: "asig-v23", noche, especialidad };

const planillaV23 = {
  ...contexto,
  versionId: "ver-v23",
  recepcionHabilitada: true,
  escala: { minimo: 1, maximo: 5 },
  comparsas: [{ id: "c1", nombre: "Aramí" }],
  filas: [
    {
      id: "f1",
      orden: 1,
      evaluable: true,
      rubro: { id: "r1", codigo: "coreografia_general", nombre: "Coreografía general", permiteNoPresentado: true },
      sujeto: { id: "s1", tipo: "COMPARSA", nombre: "Aramí", comparsa: { id: "c1", nombre: "Aramí" } },
    },
    {
      id: "f2",
      orden: 2,
      evaluable: true,
      rubro: { id: "r2", codigo: "reina_del_carnaval", nombre: "Reina del Carnaval", permiteNoPresentado: false },
      sujeto: { id: "s2", tipo: "PERSONA", nombre: "Sofía", comparsa: { id: "c1", nombre: "Aramí" } },
    },
  ],
};

const reglamentoV23 = {
  version: { id: "ver-v23", numero: 1, estado: "CONGELADA", fuente: "GOYA_2027_V2_3" },
  edicion,
  escala: { minimo: 1, maximo: 5 },
  especialidadesAsignadas: [especialidad],
  rubros: [
    { id: "r1", codigo: "coreografia_general", nombre: "Coreografía general", evaluable: true, especialidades: [especialidad] },
    { id: "r2", codigo: "reina_del_carnaval", nombre: "Reina del Carnaval", evaluable: true, especialidades: [especialidad] },
  ],
  requisitos: [],
  premios: [],
};

const ordenPasada = {
  nocheId: "n1",
  nocheNombre: "Primera noche",
  items: [
    { orden: 1, comparsaId: "c1", nombre: "Aramí", categoria: "PRIMERA" },
    { orden: 2, comparsaId: "c2", nombre: "Aymará", categoria: "PRIMERA" },
  ],
};

function crearEntornoPersistente(responderEnvio) {
  let online = true;
  const registros = new Map();
  const caches = new Map();
  const cacheOffline = {
    leer: vi.fn(async (clave) => caches.get(JSON.stringify(clave)) ?? null),
    escribir: vi.fn(async (clave, valor) => { caches.set(JSON.stringify(clave), valor); }),
  };
  const guardar = vi.fn(async (clave, actualizar) => {
    const id = JSON.stringify(clave);
    const actual = registros.get(id);
    const siguiente = actualizar(actual);
    if (siguiente !== actual) registros.set(id, siguiente);
    return siguiente;
  });
  const api = crearClienteApi(async (url, opciones) => {
    if (!online) throw new TypeError("Offline");
    if (url === "/api/jurado/planillas" && opciones.method === "POST") {
      return responderEnvio(JSON.parse(opciones.body));
    }
    const respuestas = {
      "/api/auth/get-session": { user: { id: "jur-1", name: "Jurado Baile" } },
      "/api/mi-cuenta/roles": { roles: ["JURADO"] },
      "/api/jurado/contextos": { items: [contexto] },
      "/api/jurado/planillas/asig-v23": planillaV23,
      "/api/jurado/reglamento/ed-v23": reglamentoV23,
      "/api/jurado/orden-pasada/n1": ordenPasada,
    };
    return Response.json(respuestas[url] ?? {}, { status: url in respuestas ? 200 : 404 });
  });
  return {
    api,
    cacheOffline,
    registros,
    conectar: (valor) => { online = valor; },
    montar: () => render(<App api={api} guardarPlanillaLocal={guardar} cacheOffline={cacheOffline} />),
  };
}

async function puntuarGrupo(grupo, valor) {
  const etiqueta = valor === 0 ? /No se presentó/ : new RegExp(`^${valor}$`);
  fireEvent.click(within(grupo).getByRole("button", { name: etiqueta }));
  const dialogo = await screen.findByRole("dialog", { name: /Confirmar votación/i });
  fireEvent.click(within(dialogo).getByRole("button", { name: "Confirmar voto" }));
  await vi.waitFor(() => expect(screen.queryByRole("dialog", { name: /Confirmar votación/i })).not.toBeInTheDocument());
}

async function confirmarPlanillaCompleta() {
  const btn = await screen.findByRole("button", { name: "Confirmar planilla" });
  await vi.waitFor(() => expect(btn).toBeEnabled());
  fireEvent.click(btn);
  fireEvent.click(await screen.findByRole("button", { name: "Guardar y bloquear" }));
}

afterEach(() => {
  window.localStorage.clear();
});

test("P16: caché offline de OrdenPasadaJurado y ReglamentoJurado sobrevive tras reinicio sin red", async () => {
  const ent = crearEntornoPersistente(() => Response.json({}, { status: 503 }));
  const r1 = render(<ReglamentoJurado api={ent.api} contextos={[contexto]} juradoId="jur-1" cacheOffline={ent.cacheOffline} />);
  expect(await screen.findByText(/Escala de puntaje: 1 a 5/i)).toBeVisible();
  r1.unmount();

  const o1 = render(<OrdenPasadaJurado api={ent.api} contextos={[contexto]} juradoId="jur-1" cacheOffline={ent.cacheOffline} />);
  expect(await screen.findByText(/1\. Aramí/)).toBeVisible();
  o1.unmount();

  ent.conectar(false);
  render(<ReglamentoJurado api={ent.api} contextos={[contexto]} juradoId="jur-1" cacheOffline={ent.cacheOffline} />);
  expect(await screen.findByText(/Sin conexión: mostrando la última copia guardada del reglamento/i)).toBeVisible();
  expect(screen.getByText(/Especialidades asignadas: Baile/i)).toBeVisible();

  render(<OrdenPasadaJurado api={ent.api} contextos={[contexto]} juradoId="jur-1" cacheOffline={ent.cacheOffline} />);
  expect(await screen.findByText(/Sin conexión: mostrando la última copia guardada del orden de pasada/i)).toBeVisible();
  expect(screen.getByText(/2\. Aymará/)).toBeVisible();
});

test("P16: desconexión al confirmar, reinicio de navegador, revalidación y conciliación con mismo operationId", async () => {
  const envios = [];
  const ent = crearEntornoPersistente((cuerpo) => {
    envios.push(cuerpo);
    if (envios.length === 1) return Response.json({}, { status: 503 });
    return Response.json({
      estado: "RECIBIDA",
      asignacionId: cuerpo.asignacionId,
      operationId: cuerpo.operationId,
      recibidaEn: "2027-01-10T03:00:00Z",
    }, { status: 201 });
  });

  // 1. Carga online inicial (guarda caché de planilla y contextos)
  const v1 = ent.montar();
  fireEvent.click(await screen.findByRole("button", { name: /Primera noche.*Baile/ }));
  expect(await screen.findByText(/Escala 1 a 5 · 0 = No se presentó/i)).toBeVisible();

  // 2. Se corta la red durante la carga
  ent.conectar(false);

  // Fila 1 permite No se presentó (0)
  const g1 = await screen.findByRole("group", { name: /Coreografía general/i });
  await puntuarGrupo(g1, 0);

  // Confirmar incompleta bloqueado (no aparece habilitado)
  const btnConfirmar = screen.getByRole("button", { name: /Confirmar planilla/i });
  expect(btnConfirmar).toBeDisabled();

  // Fila 2 NO admite No se presentó; se puntúa 5
  fireEvent.click(screen.getByRole("button", { name: /Siguiente/i }));
  const g2 = await screen.findByRole("group", { name: /Reina del Carnaval/i });
  expect(within(g2).queryByRole("button", { name: /No se presentó/i })).toBeNull();
  await puntuarGrupo(g2, 5);

  // Confirmar planilla offline -> queda en estado local pendiente, no recibida
  await confirmarPlanillaCompleta();
  await screen.findByText(/pendiente de recepción/i);
  const clave = JSON.stringify(["jur-1", "asig-v23"]);
  expect(ent.registros.get(clave).estado).toBe("pendiente");
  const operationIdOriginal = ent.registros.get(clave).operationId;
  expect(operationIdOriginal).toMatch(/^[0-9a-f-]{36}$/);

  // 3. Cierre total del navegador / reinicio de dispositivo
  v1.unmount();
  const v2 = ent.montar();
  fireEvent.click(await screen.findByRole("button", { name: /Primera noche.*Baile/ }));
  expect(await screen.findByText(/pendiente de recepción/i)).toBeVisible();
  // No permite edición ordinaria de notas ya confirmadas
  expect(screen.queryByRole("button", { name: /^4$/ })).toBeNull();

  // 4. Vuelve la conexión: primer intento devuelve 503, reintento manual concilia con mismo operationId
  ent.conectar(true);
  await act(async () => { window.dispatchEvent(new Event("online")); });
  await vi.waitFor(() => expect(envios.length).toBeGreaterThanOrEqual(1));
  expect(envios[0].operationId).toBe(operationIdOriginal);

  fireEvent.click(await screen.findByRole("button", { name: /Reintentar/i }));
  await vi.waitFor(() => expect(ent.registros.get(clave).estado).toBe("recibida"));
  expect(envios[1].operationId).toBe(operationIdOriginal);
  expect(envios[1].puntajes).toEqual([
    { filaId: "f1", valor: 0, noPresentado: true },
    { filaId: "f2", valor: 5, noPresentado: false },
  ]);
  v2.unmount();
});

test("P16: respuesta 409 detiene reintentos automáticos y preserva la evidencia local pendiente", async () => {
  const envios = [];
  const ent = crearEntornoPersistente((cuerpo) => {
    envios.push(cuerpo);
    return Response.json({ error: "operacion_conflictiva", mensaje: "Conflicto" }, { status: 409 });
  });

  const vista = ent.montar();
  fireEvent.click(await screen.findByRole("button", { name: /Primera noche.*Baile/ }));
  await puntuarGrupo(await screen.findByRole("group", { name: /Coreografía general/i }), 4);
  fireEvent.click(screen.getByRole("button", { name: /Siguiente/i }));
  await puntuarGrupo(await screen.findByRole("group", { name: /Reina del Carnaval/i }), 5);

  await confirmarPlanillaCompleta();

  await vi.waitFor(() => expect(envios).toHaveLength(1));
  const clave = JSON.stringify(["jur-1", "asig-v23"]);
  await vi.waitFor(() => expect(ent.registros.get(clave).conflicto).toBe(true));
  expect(ent.registros.get(clave).estado).toBe("pendiente");

  await act(async () => { window.dispatchEvent(new Event("online")); });
  expect(envios).toHaveLength(1);
  vista.unmount();
});
