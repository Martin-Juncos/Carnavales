import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { App } from "./App.jsx";

afterEach(() => {
  window.localStorage.clear();
  delete globalThis.indexedDB;
  window.history.replaceState(null, "", "/");
});

function indexedDbConLimpiezaPendiente() {
  let completarLimpieza;
  let resolverInicio;
  const inicio = new Promise((resolve) => { resolverInicio = resolve; });
  const base = {
    transaction() {
      const tx = {};
      return {
        get objectStore() {
          return () => ({
            openCursor() {
              const solicitud = { result: null, onsuccess: null };
              queueMicrotask(() => {
                resolverInicio();
                solicitud.onsuccess?.();
              });
              completarLimpieza = () => tx.oncomplete?.();
              return solicitud;
            },
          });
        },
        get oncomplete() { return tx.oncomplete; },
        set oncomplete(handler) { tx.oncomplete = handler; },
        get onerror() { return tx.onerror; },
        set onerror(handler) { tx.onerror = handler; },
        get onabort() { return tx.onabort; },
        set onabort(handler) { tx.onabort = handler; },
      };
    },
    close() {},
  };
  globalThis.indexedDB = {
    open() {
      const solicitud = {};
      queueMicrotask(() => {
        solicitud.result = base;
        solicitud.onsuccess?.();
      });
      return solicitud;
    },
  };
  return { inicio, completar: () => completarLimpieza?.() };
}

test("limpia el token de la URL al montar sin recargar la página", async () => {
  window.history.replaceState(null, "", "/aceptar-invitacion?token=secreto-123");

  render(
    <App
      api={{
        obtenerSesion: async () => ({ ok: true, cuerpo: { user: null } }),
        consultarInvitacion: async () => ({ ok: true, cuerpo: { correo: "a@ejemplo.com", venceEn: "2027-01-01T00:00:00Z" } }),
      }}
    />,
  );

  await screen.findByRole("heading", { name: "Aceptar invitación" });
  expect(window.location.search).toBe("");
});

test("espera la limpieza de caché de lectura antes de revocar la sesión", async () => {
  const limpieza = indexedDbConLimpiezaPendiente();
  const cerrarSesion = vi.fn().mockResolvedValue({ ok: true });
  const api = {
    obtenerSesion: async () => ({ ok: true, cuerpo: { user: { id: "j1", name: "Jurado Uno" } } }),
    obtenerMisRoles: async () => ({ ok: true, cuerpo: { roles: ["JURADO"] } }),
    listarContextosJurado: async () => ({ ok: true, cuerpo: { items: [] } }),
    cerrarSesion,
  };

  render(<App api={api} verificarPlanillasPendientes={async () => false} />);
  await screen.findByText(/No tenés asignaciones activas/);
  fireEvent.click(screen.getByRole("button", { name: "Abrir menú de navegación" }));
  fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
  await limpieza.inicio;

  expect(cerrarSesion).not.toHaveBeenCalled();
  await act(async () => { limpieza.completar(); });
  await vi.waitFor(() => expect(cerrarSesion).toHaveBeenCalledTimes(1));
});

test("un doble clic en cerrar sesión ejecuta una sola comprobación de pendientes", async () => {
  let resolverPendientes;
  const verificar = vi.fn(() => new Promise((resolve) => { resolverPendientes = resolve; }));
  const cerrarSesion = vi.fn().mockResolvedValue({ ok: true });
  const api = {
    obtenerSesion: async () => ({ ok: true, cuerpo: { user: { id: "j1", name: "Jurado Uno" } } }),
    obtenerMisRoles: async () => ({ ok: true, cuerpo: { roles: ["JURADO"] } }),
    listarContextosJurado: async () => ({ ok: true, cuerpo: { items: [] } }),
    cerrarSesion,
  };

  render(<App api={api} verificarPlanillasPendientes={verificar} />);
  await screen.findByText(/No tenés asignaciones activas/);
  fireEvent.click(screen.getByRole("button", { name: "Abrir menú de navegación" }));
  const botonSalir = screen.getByRole("button", { name: "Cerrar sesión" });
  await act(async () => {
    fireEvent.click(botonSalir);
    fireEvent.click(botonSalir);
  });

  expect(verificar).toHaveBeenCalledTimes(1);
  await act(async () => { resolverPendientes(false); });
  await vi.waitFor(() => expect(cerrarSesion).toHaveBeenCalledTimes(1));
});

test("al cambiar de cuenta en el mismo dispositivo no reutiliza el acceso ni la caché anterior", async () => {
  window.localStorage.setItem("jurado:activa:v1", JSON.stringify({ usuarioId: "j1", nombre: "Jurado Uno" }));
  const contextoNuevo = {
    asignacionId: "asignacion-j2",
    noche: { nombre: "Segunda noche", estado: "OPEN", fecha: "2026-12-22", edicion: { nombre: "Carnaval 2027" } },
    especialidad: { nombre: "Vestuario" },
  };
  const cacheOffline = {
    leer: vi.fn(async () => ({ items: [] })),
    escribir: vi.fn(async () => {}),
  };
  const api = {
    obtenerSesion: async () => ({ ok: true, cuerpo: { user: { id: "j2", name: "Jurado Dos" } } }),
    obtenerMisRoles: async () => ({ ok: true, cuerpo: { roles: ["JURADO"] } }),
    listarContextosJurado: async () => ({ ok: true, cuerpo: { items: [contextoNuevo] } }),
  };

  render(
    <App
      api={api}
      cacheOffline={cacheOffline}
      guardarPlanillaLocal={async () => undefined}
    />,
  );

  expect(await screen.findByRole("button", { name: /Segunda noche.*Vestuario/ })).toBeVisible();
  expect(JSON.parse(window.localStorage.getItem("jurado:activa:v1")).usuarioId).toBe("j2");
  expect(cacheOffline.escribir).toHaveBeenCalledWith(["j2", "__cache_contextos__"], { items: [contextoNuevo] });
  expect(cacheOffline.leer).not.toHaveBeenCalledWith(["j1", "__cache_contextos__"]);
});

test("cierre de sesión de jurado con planillas pendientes exige confirmación en modal", async () => {
  const cerrarSesion = vi.fn().mockResolvedValue({ ok: true, cuerpo: {} });
  const api = {
    obtenerSesion: async () => ({ ok: true, cuerpo: { user: { id: "j1", name: "Jurado Uno" } } }),
    obtenerMisRoles: async () => ({ ok: true, cuerpo: { roles: ["JURADO"] } }),
    listarContextosJurado: async () => ({ ok: true, cuerpo: { items: [] } }),
    cerrarSesion,
  };

  render(<App api={api} verificarPlanillasPendientes={async () => true} />);
  await screen.findByText(/No tenés asignaciones activas/);

  fireEvent.click(screen.getByRole("button", { name: "Abrir menú de navegación" }));
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
  });

  const dialogo = await screen.findByRole("dialog", { name: /Planilla pendiente de recepción/i });
  expect(cerrarSesion).not.toHaveBeenCalled();

  await act(async () => {
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cerrar sesión igualmente" }));
  });
  expect(cerrarSesion).toHaveBeenCalledTimes(1);
});

test("no cierra silenciosamente sesión de Jurado si no puede verificar pendientes locales", async () => {
  const cerrarSesion = vi.fn().mockResolvedValue({ ok: true });
  const api = {
    obtenerSesion: async () => ({ ok: true, cuerpo: { user: { id: "j1", name: "Jurado Uno" } } }),
    obtenerMisRoles: async () => ({ ok: true, cuerpo: { roles: ["JURADO"] } }),
    listarContextosJurado: async () => ({ ok: true, cuerpo: { items: [] } }),
    cerrarSesion,
  };
  render(<App api={api} verificarPlanillasPendientes={async () => "NO_VERIFICABLE"} />);
  await screen.findByText(/No tenés asignaciones activas/);
  fireEvent.click(screen.getByRole("button", { name: "Abrir menú de navegación" }));
  fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
  const dialogo = await screen.findByRole("dialog", { name: /No se pudo verificar el almacenamiento/i });
  expect(within(dialogo).getByText(/No se pudo comprobar si hay planillas o registros pendientes/i)).toBeVisible();
  expect(cerrarSesion).not.toHaveBeenCalled();
  fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
  expect(cerrarSesion).not.toHaveBeenCalled();
});

test("si obtenerSesion falla por red mantiene la pantalla de acceso sin autologuin offline", async () => {
  const apiOffline = {
    obtenerSesion: async () => { throw new TypeError("Offline"); },
    obtenerMisRoles: async () => { throw new TypeError("Offline"); },
  };

  render(<App api={apiOffline} verificarPlanillasPendientes={async () => false} />);
  expect(await screen.findByRole("region", { name: "Iniciar sesión" })).toBeVisible();
});

test("si obtenerSesion falla por red con acceso local de Jurado recupera PanelJurado offline", async () => {
  window.localStorage.setItem("jurado:activa:v1", JSON.stringify({ usuarioId: "j1", nombre: "Jurado Offline" }));
  const cacheOffline = {
    leer: vi.fn(async () => ({ items: [] })),
    escribir: vi.fn(async () => {}),
  };
  const apiOffline = {
    obtenerSesion: async () => { throw new TypeError("Offline"); },
    listarContextosJurado: async () => { throw new TypeError("Offline"); },
  };

  render(<App api={apiOffline} cacheOffline={cacheOffline} verificarPlanillasPendientes={async () => false} />);
  expect(await screen.findByText(/No tenés asignaciones activas/)).toBeVisible();
});

test("si falla la consulta de roles recupera Jurado del mismo usuario y revisa pendientes al cerrar", async () => {
  window.localStorage.setItem("jurado:activa:v1", JSON.stringify({ usuarioId: "j1", nombre: "Jurado Local" }));
  const cerrarSesion = vi.fn().mockResolvedValue({ ok: true });
  const api = {
    obtenerSesion: async () => ({ ok: true, cuerpo: { user: { id: "j1", name: "Jurado Uno" } } }),
    obtenerMisRoles: async () => { throw new TypeError("Offline"); },
    listarContextosJurado: async () => { throw new TypeError("Offline"); },
    cerrarSesion,
  };
  render(<App api={api} verificarPlanillasPendientes={async () => true} />);

  expect(await screen.findByText(/No se pudieron consultar las asignaciones/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Abrir menú de navegación" }));
  fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));

  const dialogo = await screen.findByRole("dialog", { name: /Planilla pendiente de recepción/i });
  expect(cerrarSesion).not.toHaveBeenCalled();
  expect(within(dialogo).getByText(/planillas confirmadas localmente/i)).toBeVisible();
});

test.each([
  { status: 401, usuarioLocal: "j1" },
  { status: 403, usuarioLocal: "j1" },
  { status: 503, usuarioLocal: "otro-usuario" },
])("no recupera una copia Jurado ante status $status con acceso que no debe habilitarse", async ({ status, usuarioLocal }) => {
  window.localStorage.setItem("jurado:activa:v1", JSON.stringify({ usuarioId: usuarioLocal, nombre: "Jurado Local" }));
  const api = {
    obtenerSesion: async () => ({ ok: true, cuerpo: { user: { id: "j1", name: "Jurado Uno" } } }),
    obtenerMisRoles: async () => ({ ok: false, status }),
  };

  render(<App api={api} />);

  expect(await screen.findByRole("alert")).toHaveTextContent(/No se pudieron cargar tus roles/);
  expect(screen.queryByRole("heading", { name: "Planilla del jurado" })).not.toBeInTheDocument();
  if (status === 401 || status === 403) {
    expect(window.localStorage.getItem("jurado:activa:v1")).toBeNull();
  }
});

test("si obtenerMisRoles responde 503 recupera solo el acceso Jurado de la cuenta autenticada", async () => {
  window.localStorage.setItem("jurado:activa:v1", JSON.stringify({ usuarioId: "j1", nombre: "Jurado Local" }));
  const api = {
    obtenerSesion: async () => ({ ok: true, cuerpo: { user: { id: "j1", name: "Jurado Uno" } } }),
    obtenerMisRoles: async () => ({ ok: false, status: 503 }),
    listarContextosJurado: async () => ({ ok: false, status: 503 }),
  };

  render(<App api={api} />);

  expect(await screen.findByRole("heading", { name: "Planilla del jurado" })).toBeVisible();
});

test("cierre de sesión desde SelectorRol con planillas pendientes abre el modal de confirmación", async () => {
  const cerrarSesion = vi.fn().mockResolvedValue({ ok: true, cuerpo: {} });
  const api = {
    obtenerSesion: async () => ({ ok: true, cuerpo: { user: { id: "u-multi", name: "Multi Rol" } } }),
    obtenerMisRoles: async () => ({ ok: true, cuerpo: { roles: ["ADMINISTRADOR", "JURADO"] } }),
    cerrarSesion,
  };

  render(<App api={api} verificarPlanillasPendientes={async () => true} />);
  await screen.findByText(/Elegí con qué rol ingresar/i);

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
  });

  const dialogo = await screen.findByRole("dialog", { name: /Planilla pendiente de recepción/i });
  expect(cerrarSesion).not.toHaveBeenCalled();

  await act(async () => {
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
  });
  expect(cerrarSesion).not.toHaveBeenCalled();
});

test("cierre de sesión de Comisario con cola offline pendiente exige confirmación en modal", async () => {
  window.localStorage.setItem(
    `comisario:v1:${JSON.stringify(["c1", "e1", "n1"])}`,
    JSON.stringify({
      formato: 1,
      usuarioId: "c1",
      jornada: { id: "n1", edicion: { id: "e1", nombre: "Edición", anio: 2027 }, pasadas: [] },
      series: { "items:general": { items: [] } },
      cola: [{ serie: "items", pasadaId: null, registro: { version: 0, operationId: "op1", observadaEn: "2027-01-01T00:00:00Z" } }],
    }),
  );
  window.localStorage.setItem("comisario:activa:v1", JSON.stringify({ usuarioId: "c1", edicionId: "e1", nocheId: "n1" }));
  const cerrarSesion = vi.fn().mockResolvedValue({ ok: true, cuerpo: {} });
  const apiOffline = {
    obtenerSesion: async () => { throw new TypeError("Offline"); },
    obtenerJornadaComisario: async () => { throw new TypeError("Offline"); },
    cerrarSesion,
  };

  render(<App api={apiOffline} />);
  const botonSalir = await screen.findByRole("button", { name: /Cerrar sesión/i });
  await act(async () => {
    fireEvent.click(botonSalir);
  });

  const dialogo = await screen.findByRole("dialog", { name: /Registros pendientes de envío/i });
  expect(cerrarSesion).not.toHaveBeenCalled();

  await act(async () => {
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cerrar sesión igualmente" }));
  });
  expect(cerrarSesion).toHaveBeenCalledTimes(1);
});

test("Jurado conserva el encabezado operativo actual", async () => {
  const api = {
    obtenerSesion: async () => ({ ok: true, cuerpo: { user: { id: "j1", name: "Jurado Uno" } } }),
    obtenerMisRoles: async () => ({ ok: true, cuerpo: { roles: ["JURADO"] } }),
    listarContextosJurado: async () => ({ ok: true, cuerpo: { items: [] } }),
    cerrarSesion: vi.fn(),
  };

  render(<App api={api} verificarPlanillasPendientes={async () => false} />);
  await screen.findByText(/No tenés asignaciones activas/);

  expect(screen.getByRole("heading", { level: 1, name: "Carnavales · Votación" })).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Carnavales Goyanos 2027" })).toBeNull();
  expect(document.querySelector("main > .app-header > header")).toBeNull();
});

test("Administrador recibe el encabezado institucional compacto y conserva el panel", async () => {
  const respuesta = (cuerpo) => ({ ok: true, cuerpo });
  const listar = async () => respuesta({ items: [], total: 0 });
  render(<App api={{
    obtenerSesion: async () => respuesta({ user: { id: "admin", name: "Ana" } }),
    obtenerMisRoles: async () => respuesta({ roles: ["ADMINISTRADOR"] }),
    cerrarSesion: vi.fn().mockResolvedValue(respuesta({})),
    listarEdiciones: listar, listarJurados: listar, listarNoches: listar,
    listarEspecialidades: listar, listarAsignaciones: listar,
    listarUsuarios: listar, listarInvitaciones: listar,
  }} />);

  expect(await screen.findByRole("heading", { name: "Mis eventos" }, { timeout: 3000 })).toBeVisible();
  const global = document.querySelector("main > .app-header > header");
  expect(global).toBeTruthy();
  expect(global.className).toMatch(/globalCompacto/);
  expect(within(global).getByRole("heading", { level: 1, name: "Carnavales Goyanos 2027" })).toBeVisible();
  expect(within(global).getByText("Ana")).toBeVisible();
  expect(within(global).getByText("Administrador")).toBeVisible();
  const slotIzq = global.querySelector(".app-header-actions-left");
  expect(slotIzq).toBeTruthy();
  expect(slotIzq.querySelector("button")).toBeTruthy();
  expect(screen.queryByRole("heading", { level: 1, name: "Carnavales · Votación" })).toBeNull();
});

test("Escribano conserva el encabezado operativo actual", async () => {
  const respuesta = (cuerpo) => ({ ok: true, cuerpo });
  const listar = async () => respuesta({ items: [], total: 0 });
  render(<App api={{
    obtenerSesion: async () => respuesta({ user: { id: "e1", name: "Marta" } }),
    obtenerMisRoles: async () => respuesta({ roles: ["ESCRIBANO"] }),
    cerrarSesion: vi.fn().mockResolvedValue(respuesta({})),
    listarNochesEscribano: listar,
    listarEdicionesEscribano: listar,
  }} />);

  expect(await screen.findByRole("heading", { level: 1, name: "Carnavales · Votación" })).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Carnavales Goyanos 2027" })).toBeNull();
  expect(document.querySelector("main > .app-header > header")).toBeNull();
});

test("Comisario conserva el encabezado operativo actual", async () => {
  const respuesta = (cuerpo) => ({ ok: true, cuerpo });
  render(<App api={{
    obtenerSesion: async () => respuesta({ user: { id: "c1", name: "Comi" } }),
    obtenerMisRoles: async () => respuesta({ roles: ["COMISARIO"] }),
    cerrarSesion: vi.fn().mockResolvedValue(respuesta({})),
    listarNochesComisario: async () => respuesta({ items: [] }),
  }} />);

  expect(
    await screen.findByRole("heading", {
      level: 1,
      name: "Carnavales · Votación",
      hidden: true
    })
  ).toBeInTheDocument();
  expect(
    await screen.findByRole("heading", {
      name: "Mis jornadas"
    })
  ).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Carnavales Goyanos 2027" })).toBeNull();
  expect(document.querySelector("main > .app-header > header")).toBeNull();
});

test("A04: arranque offline multirol en jurado:activa:v1 recupera usuario y roles al reconectar sin desmontar la planilla", async () => {
  window.localStorage.setItem("jurado:activa:v1", JSON.stringify({ usuarioId: "j-multi", nombre: "Jurado Multi" }));
  let offline = true;
  const contextoMulti = {
    asignacionId: "asig-multi",
    noche: { nombre: "Primera noche", estado: "OPEN", edicion: { nombre: "Carnaval 2027" } },
    especialidad: { nombre: "Vestuario" },
  };
  const caches = new Map([[JSON.stringify(["j-multi", "__cache_contextos__"]), { items: [contextoMulti] }]]);
  const cacheOffline = {
    leer: vi.fn(async (clave) => caches.get(JSON.stringify(clave)) ?? null),
    escribir: vi.fn(async (clave, valor) => { caches.set(JSON.stringify(clave), valor); }),
  };
  const api = {
    obtenerSesion: vi.fn(async () => {
      if (offline) throw new TypeError("Offline");
      return { ok: true, cuerpo: { user: { id: "j-multi", name: "Jurado Multi Real" } } };
    }),
    obtenerMisRoles: vi.fn(async () => ({ ok: true, cuerpo: { roles: ["ADMINISTRADOR", "JURADO"] } })),
    listarContextosJurado: vi.fn(async () => {
      if (offline) throw new TypeError("Offline");
      return { ok: true, cuerpo: { items: [contextoMulti] } };
    }),
  };

  render(<App api={api} cacheOffline={cacheOffline} guardarPlanillaLocal={async () => undefined} />);
  expect(await screen.findByText(/Sin conexión: mostrando tus asignaciones guardadas/)).toBeVisible();

  offline = false;
  await act(async () => { window.dispatchEvent(new Event("offline")); });
  await act(async () => { window.dispatchEvent(new Event("online")); });

  await vi.waitFor(() => expect(api.obtenerMisRoles).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole("button", { name: "Abrir menú de navegación" }));
  const botonCambiarRol = await screen.findByRole("button", { name: "Cambiar rol" });
  fireEvent.click(botonCambiarRol);
  expect(await screen.findByText(/Elegí con qué rol ingresar/i)).toBeVisible();
});

test("A04: si al reconectar obtenerMisRoles excluye JURADO, limpia jurado:activa:v1 y sale de PanelJurado", async () => {
  window.localStorage.setItem("jurado:activa:v1", JSON.stringify({ usuarioId: "j-rev", nombre: "Jurado Revocado" }));
  let offline = true;
  const caches = new Map([[JSON.stringify(["j-rev", "__cache_contextos__"]), { items: [] }]]);
  const cacheOffline = {
    leer: vi.fn(async (clave) => caches.get(JSON.stringify(clave)) ?? null),
    escribir: vi.fn(async () => {}),
  };
  const api = {
    obtenerSesion: vi.fn(async () => {
      if (offline) throw new TypeError("Offline");
      return { ok: true, cuerpo: { user: { id: "j-rev", name: "Jurado Revocado" } } };
    }),
    obtenerMisRoles: vi.fn(async () => ({ ok: true, cuerpo: { roles: ["COMISARIO"] } })),
    listarNochesComisario: vi.fn(async () => ({ ok: true, cuerpo: { items: [] } })),
    listarContextosJurado: vi.fn(async () => {
      if (offline) throw new TypeError("Offline");
      return { ok: true, cuerpo: { items: [] } };
    }),
  };

  render(<App api={api} cacheOffline={cacheOffline} />);
  expect(await screen.findByText(/No tenés asignaciones activas/)).toBeVisible();

  offline = false;
  await act(async () => { window.dispatchEvent(new Event("offline")); });
  await act(async () => { window.dispatchEvent(new Event("online")); });

  expect(await screen.findByText("Comisario de Corsos")).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Planilla del jurado" })).not.toBeInTheDocument();
  expect(window.localStorage.getItem("jurado:activa:v1")).toBeNull();
});

test.each([408, 429])("A04: obtenerSesion con HTTP %s recupera modo offline sin borrar jurado:activa:v1", async (status) => {
  window.localStorage.setItem("jurado:activa:v1", JSON.stringify({ usuarioId: "j-trans", nombre: "Jurado Transitorio" }));
  const cacheOffline = {
    leer: vi.fn(async () => ({ items: [] })),
    escribir: vi.fn(async () => {}),
  };
  const api = {
    obtenerSesion: async () => ({ ok: false, status }),
    listarContextosJurado: async () => ({ ok: false, status }),
  };

  render(<App api={api} cacheOffline={cacheOffline} />);
  expect(await screen.findByText(/No tenés asignaciones activas/)).toBeVisible();
  expect(window.localStorage.getItem("jurado:activa:v1")).not.toBeNull();
});
