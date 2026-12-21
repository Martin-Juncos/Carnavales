const CANAL_ACTUALIZACION = "carnavales-sw-update";

const ESTADO_INICIAL = {
  disponible: false,
  actualizando: false,
  activadaEnOtraPestana: false,
  error: "",
};

/** Coordina el aviso y la activación manual del Service Worker sin recargas automáticas. */
export function crearCoordinadorActualizacionSw({
  serviceWorker,
  recargar,
  canal,
  timeoutActivacionMs = 4000,
} = {}) {
  let estado = { ...ESTADO_INICIAL };
  const suscriptores = new Set();
  let swActivo = null;
  let registration = null;
  let workerInstalando = null;
  let workerEsperando = null;
  let canalActivo = null;
  let canalPropio = false;
  let iniciado = false;
  let solicitadoAqui = false;
  let yaRecargo = false;
  let timeoutId = null;
  let resolverActivacion = null;

  function notificar(parcial) {
    estado = { ...estado, ...parcial };
    for (const listener of [...suscriptores]) listener(estado);
  }

  function ejecutarRecarga() {
    if (yaRecargo) return;
    yaRecargo = true;
    const fn = recargar ?? (() => globalThis.location?.reload?.());
    fn();
  }

  function limpiarTimeout() {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
      timeoutId = null;
    }
  }

  function finalizarEsperaActivacion() {
    limpiarTimeout();
    const resolver = resolverActivacion;
    resolverActivacion = null;
    if (resolver) resolver();
  }

  function enviarClienteListo() {
    if (estado.disponible || estado.actualizando) return;
    try {
      swActivo?.controller?.postMessage?.({ type: "CLIENT_READY" });
    } catch {
      // El controlador puede estar cambiando o no disponible temporalmente.
    }
  }

  function alCambiarEstadoWaiting() {
    if (workerEsperando?.state === "redundant" && estado.actualizando) {
      solicitadoAqui = false;
      notificar({
        actualizando: false,
        error: "No se pudo aplicar la actualización. Revisá la conexión e intentá nuevamente.",
      });
      finalizarEsperaActivacion();
    }
  }

  function observarWaiting(worker) {
    if (!worker || worker === workerEsperando) return;
    workerEsperando?.removeEventListener?.("statechange", alCambiarEstadoWaiting);
    workerEsperando = worker;
    workerEsperando.addEventListener?.("statechange", alCambiarEstadoWaiting);
  }

  function alCambiarEstadoInstalando() {
    if (workerInstalando?.state === "installed" && swActivo?.controller) {
      observarWaiting(workerInstalando);
      notificar({ disponible: true, error: "" });
    }
  }

  function alEncontrarActualizacion() {
    workerInstalando?.removeEventListener?.("statechange", alCambiarEstadoInstalando);
    workerInstalando = registration?.installing ?? null;
    workerInstalando?.addEventListener?.("statechange", alCambiarEstadoInstalando);
  }

  function alCambiarControlador() {
    if (solicitadoAqui) {
      solicitadoAqui = false;
      notificar({
        disponible: false,
        actualizando: false,
        activadaEnOtraPestana: false,
        error: "",
      });
      finalizarEsperaActivacion();
      ejecutarRecarga();
      return;
    }
    notificar({
      disponible: true,
      actualizando: false,
      activadaEnOtraPestana: true,
      error: "",
    });
  }

  function alRecibirMensajeCanal(event) {
    if (event?.data?.type === "SW_UPDATE_REQUESTED" && !solicitadoAqui) {
      notificar({
        disponible: true,
        actualizando: false,
        activadaEnOtraPestana: true,
      });
    }
  }

  function alRecuperarFoco() {
    enviarClienteListo();
  }

  function alCambiarVisibilidad() {
    if (globalThis.document?.visibilityState === "visible") {
      enviarClienteListo();
    }
  }

  async function iniciar() {
    if (iniciado) return;
    const sw = serviceWorker ?? globalThis.navigator?.serviceWorker;
    if (!sw || typeof sw.register !== "function") return;
    iniciado = true;
    swActivo = sw;

    canalActivo = canal ?? (
      typeof globalThis.BroadcastChannel === "function"
        ? new globalThis.BroadcastChannel(CANAL_ACTUALIZACION)
        : null
    );
    canalPropio = !canal && Boolean(canalActivo);

    swActivo.addEventListener?.("controllerchange", alCambiarControlador);
    canalActivo?.addEventListener?.("message", alRecibirMensajeCanal);
    globalThis.window?.addEventListener?.("focus", alRecuperarFoco);
    globalThis.document?.addEventListener?.("visibilitychange", alCambiarVisibilidad);

    try {
      registration = await swActivo.register("/sw.js");
    } catch {
      return;
    }
    if (!iniciado || !registration) return;

    registration.addEventListener?.("updatefound", alEncontrarActualizacion);
    if (registration.waiting && swActivo.controller) {
      observarWaiting(registration.waiting);
      notificar({ disponible: true, error: "" });
    } else if (registration.installing) {
      alEncontrarActualizacion();
    }
    enviarClienteListo();
  }

  function aplicarActualizacion() {
    if (estado.actualizando) return Promise.resolve();
    if (estado.activadaEnOtraPestana) {
      notificar({ actualizando: true, error: "" });
      ejecutarRecarga();
      return Promise.resolve();
    }
    const target = registration?.waiting ?? workerEsperando;
    if (!target) {
      notificar({
        actualizando: false,
        error: "No hay una actualización lista para aplicar todavía. Volvé a intentarlo.",
      });
      return Promise.resolve();
    }

    solicitadoAqui = true;
    notificar({ actualizando: true, error: "" });

    try {
      canalActivo?.postMessage?.({ type: "SW_UPDATE_REQUESTED" });
    } catch {
      // Continuamos aunque el canal entre pestañas no esté disponible.
    }

    try {
      target.postMessage({ type: "SKIP_WAITING" });
    } catch {
      solicitadoAqui = false;
      notificar({
        actualizando: false,
        error: "No se pudo aplicar la actualización. Revisá la conexión e intentá nuevamente.",
      });
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      resolverActivacion = resolve;
      timeoutId = setTimeout(() => {
        if (!solicitadoAqui) return;
        solicitadoAqui = false;
        notificar({
          actualizando: false,
          error: "La actualización no se completó a tiempo. Revisá la conexión e intentá nuevamente.",
        });
        finalizarEsperaActivacion();
      }, timeoutActivacionMs);
    });
  }

  function detener() {
    iniciado = false;
    solicitadoAqui = false;
    finalizarEsperaActivacion();
    workerEsperando?.removeEventListener?.("statechange", alCambiarEstadoWaiting);
    workerEsperando = null;
    workerInstalando?.removeEventListener?.("statechange", alCambiarEstadoInstalando);
    workerInstalando = null;
    registration?.removeEventListener?.("updatefound", alEncontrarActualizacion);
    registration = null;
    swActivo?.removeEventListener?.("controllerchange", alCambiarControlador);
    swActivo = null;
    canalActivo?.removeEventListener?.("message", alRecibirMensajeCanal);
    if (canalPropio) canalActivo?.close?.();
    canalActivo = null;
    canalPropio = false;
    globalThis.window?.removeEventListener?.("focus", alRecuperarFoco);
    globalThis.document?.removeEventListener?.("visibilitychange", alCambiarVisibilidad);
  }

  return {
    obtenerEstado: () => estado,
    suscribir(listener) {
      suscriptores.add(listener);
      listener(estado);
      return () => suscriptores.delete(listener);
    },
    iniciar,
    aplicarActualizacion,
    detener,
  };
}

export const coordinadorSwPorDefecto = crearCoordinadorActualizacionSw();

export function iniciarActualizacionSw() {
  return coordinadorSwPorDefecto.iniciar();
}
