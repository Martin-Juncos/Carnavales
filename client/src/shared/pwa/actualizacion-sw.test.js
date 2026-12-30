import { afterEach, describe, expect, test, vi } from "vitest";
import { crearCoordinadorActualizacionSw } from "./actualizacion-sw.js";

function crearEmitter() {
  const listeners = new Map();
  return {
    addEventListener(tipo, fn) {
      if (!listeners.has(tipo)) listeners.set(tipo, new Set());
      listeners.get(tipo).add(fn);
    },
    removeEventListener(tipo, fn) {
      listeners.get(tipo)?.delete(fn);
    },
    emit(tipo, event = {}) {
      for (const fn of [...(listeners.get(tipo) ?? [])]) fn(event);
    },
    count(tipo) {
      return listeners.get(tipo)?.size ?? 0;
    },
  };
}

function crearEntornoSw({ waiting = null, controller = null } = {}) {
  const swEmitter = crearEmitter();
  const regEmitter = crearEmitter();
  const canalEmitter = crearEmitter();

  const registration = {
    waiting,
    installing: null,
    active: controller,
    addEventListener: regEmitter.addEventListener,
    removeEventListener: regEmitter.removeEventListener,
    update: vi.fn(async () => {}),
    emit: regEmitter.emit,
  };

  const serviceWorker = {
    controller,
    register: vi.fn(async () => registration),
    addEventListener: swEmitter.addEventListener,
    removeEventListener: swEmitter.removeEventListener,
    emit: swEmitter.emit,
    count: swEmitter.count,
  };

  const canal = {
    postMessage: vi.fn(),
    addEventListener: canalEmitter.addEventListener,
    removeEventListener: canalEmitter.removeEventListener,
    close: vi.fn(),
    emit: canalEmitter.emit,
  };

  const recargar = vi.fn();

  return { serviceWorker, registration, canal, recargar };
}

function crearWorker(estado = "installed") {
  const emitter = crearEmitter();
  return {
    state: estado,
    postMessage: vi.fn(),
    addEventListener: emitter.addEventListener,
    removeEventListener: emitter.removeEventListener,
    cambiarEstado(nuevo) {
      this.state = nuevo;
      emitter.emit("statechange");
    },
  };
}

describe("coordinadorActualizacionSw", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test("detecta registration.waiting al iniciar cuando hay controller sin recargar automáticamente", async () => {
    const controller = crearWorker("activated");
    const waiting = crearWorker("installed");
    const { serviceWorker, canal, recargar } = crearEntornoSw({ waiting, controller });
    const coord = crearCoordinadorActualizacionSw({ serviceWorker, canal, recargar });

    await coord.iniciar();

    expect(serviceWorker.register).toHaveBeenCalledWith("/sw.js");
    expect(coord.obtenerEstado()).toMatchObject({
      disponible: true,
      actualizando: false,
      activadaEnOtraPestana: false,
      error: "",
    });
    expect(recargar).not.toHaveBeenCalled();
    expect(controller.postMessage).not.toHaveBeenCalled();
    coord.detener();
  });

  test("detecta updatefound -> installing -> installed sin recargar y envía CLIENT_READY cuando no hay versión pendiente", async () => {
    const controller = crearWorker("activated");
    const installing = crearWorker("installing");
    const { serviceWorker, registration, canal, recargar } = crearEntornoSw({ controller });
    const coord = crearCoordinadorActualizacionSw({ serviceWorker, canal, recargar });
    const cambios = [];
    coord.suscribir((estado) => cambios.push(estado));

    await coord.iniciar();
    expect(controller.postMessage).toHaveBeenCalledWith({ type: "CLIENT_READY" });
    expect(coord.obtenerEstado().disponible).toBe(false);

    registration.installing = installing;
    registration.emit("updatefound");
    installing.cambiarEstado("installed");

    expect(coord.obtenerEstado().disponible).toBe(true);
    expect(recargar).not.toHaveBeenCalled();
    expect(cambios.some((e) => e.disponible)).toBe(true);

    window.dispatchEvent(new Event("focus"));
    expect(controller.postMessage).toHaveBeenCalledTimes(1);
    coord.detener();
  });

  test("envía CLIENT_READY al recuperar foco o visibilidad cuando no hay actualización pendiente", async () => {
    const controller = crearWorker("activated");
    const { serviceWorker, canal, recargar } = crearEntornoSw({ controller });
    const coord = crearCoordinadorActualizacionSw({ serviceWorker, canal, recargar });

    await coord.iniciar();
    expect(controller.postMessage).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new Event("focus"));
    expect(controller.postMessage).toHaveBeenCalledTimes(2);

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(controller.postMessage).toHaveBeenCalledTimes(3);

    coord.detener();
    window.dispatchEvent(new Event("focus"));
    expect(controller.postMessage).toHaveBeenCalledTimes(3);
  });

  test("aplicarActualizacion envía SKIP_WAITING y recarga una sola vez tras controllerchange", async () => {
    const controller = crearWorker("activated");
    const waiting = crearWorker("installed");
    const { serviceWorker, canal, recargar } = crearEntornoSw({ waiting, controller });
    const coord = crearCoordinadorActualizacionSw({ serviceWorker, canal, recargar });

    await coord.iniciar();
    const promesa = coord.aplicarActualizacion();

    expect(coord.obtenerEstado().actualizando).toBe(true);
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    expect(canal.postMessage).toHaveBeenCalledWith({ type: "SW_UPDATE_REQUESTED" });
    expect(recargar).not.toHaveBeenCalled();

    serviceWorker.controller = waiting;
    serviceWorker.emit("controllerchange");
    serviceWorker.emit("controllerchange");
    await promesa;

    expect(recargar).toHaveBeenCalledTimes(1);
    coord.detener();
  });

  test("en dos pestañas, la pestaña pasiva no recarga automáticamente y recarga solo tras confirmación manual", async () => {
    const controller = crearWorker("activated");
    const waiting = crearWorker("installed");
    const { serviceWorker, canal, recargar } = crearEntornoSw({ waiting, controller });
    const coord = crearCoordinadorActualizacionSw({ serviceWorker, canal, recargar });

    await coord.iniciar();
    canal.emit("message", { data: { type: "SW_UPDATE_REQUESTED" } });
    serviceWorker.controller = waiting;
    serviceWorker.emit("controllerchange");

    expect(recargar).not.toHaveBeenCalled();
    expect(coord.obtenerEstado()).toMatchObject({
      disponible: true,
      actualizando: false,
      activadaEnOtraPestana: true,
      error: "",
    });

    await coord.aplicarActualizacion();
    expect(recargar).toHaveBeenCalledTimes(1);
    coord.detener();
  });

  test("informa error y no recarga si el worker pasa a redundant", async () => {
    const controller = crearWorker("activated");
    const waiting = crearWorker("installed");
    const { serviceWorker, canal, recargar } = crearEntornoSw({ waiting, controller });
    const coord = crearCoordinadorActualizacionSw({ serviceWorker, canal, recargar });

    await coord.iniciar();
    const promesa = coord.aplicarActualizacion();
    waiting.cambiarEstado("redundant");
    await promesa;

    expect(recargar).not.toHaveBeenCalled();
    expect(coord.obtenerEstado().actualizando).toBe(false);
    expect(coord.obtenerEstado().error).toMatch(/actualización/i);
    coord.detener();
  });

  test("informa error y no recarga si postMessage lanza un error", async () => {
    const controller = crearWorker("activated");
    const waiting = crearWorker("installed");
    waiting.postMessage.mockImplementation(() => {
      throw new Error("canal cerrado");
    });
    const { serviceWorker, canal, recargar } = crearEntornoSw({ waiting, controller });
    const coord = crearCoordinadorActualizacionSw({ serviceWorker, canal, recargar });

    await coord.iniciar();
    await coord.aplicarActualizacion();

    expect(recargar).not.toHaveBeenCalled();
    expect(coord.obtenerEstado().actualizando).toBe(false);
    expect(coord.obtenerEstado().error).toMatch(/actualización/i);
    coord.detener();
  });

  test("informa error y no recarga si controllerchange no llega antes de timeoutActivacionMs", async () => {
    vi.useFakeTimers();
    const controller = crearWorker("activated");
    const waiting = crearWorker("installed");
    const { serviceWorker, canal, recargar } = crearEntornoSw({ waiting, controller });
    const coord = crearCoordinadorActualizacionSw({
      serviceWorker,
      canal,
      recargar,
      timeoutActivacionMs: 1000,
    });

    await coord.iniciar();
    const promesa = coord.aplicarActualizacion();
    await vi.advanceTimersByTimeAsync(1000);
    await promesa;

    expect(recargar).not.toHaveBeenCalled();
    expect(coord.obtenerEstado().actualizando).toBe(false);
    expect(coord.obtenerEstado().error).toMatch(/no se completó/i);
    coord.detener();
  });
});
