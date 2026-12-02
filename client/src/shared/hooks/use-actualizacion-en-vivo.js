import { useEffect, useRef, useState } from "react";

// Frecuencia por defecto con la que una vista vuelve a pedir sus datos a la API.
export const INTERVALO_EN_VIVO_MS = 10_000;

// Evita pedir dos veces seguidas cuando varios eventos llegan juntos (volver a la pestaña y reconectar).
const SEPARACION_MINIMA_MS = 1_000;

function pestanaVisible() {
  return typeof document === "undefined" || document.visibilityState !== "hidden";
}

function conRed() {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

/*
 * Mantiene una vista al día con lo que cambian otras personas u otros dispositivos.
 * Devuelve `pulso`, un contador que sube cada vez que conviene volver a pedir los datos:
 * la vista lo agrega a las dependencias de su efecto de carga. Sube cada `intervaloMs`
 * mientras la pestaña está visible y hay conexión, y además en el acto al volver a la
 * pestaña o al recuperar la conexión. Con `pausado` no sube (por ejemplo, mientras se
 * confirma una acción en un modal). `enLinea` indica si el navegador tiene conexión.
 */
export function useActualizacionEnVivo({ intervaloMs = INTERVALO_EN_VIVO_MS, pausado = false } = {}) {
  const [pulso, setPulso] = useState(0);
  const [enLinea, setEnLinea] = useState(conRed);
  const ultimoPulso = useRef(0);

  useEffect(() => {
    function alConectar() {
      setEnLinea(true);
    }
    function alDesconectar() {
      setEnLinea(false);
    }
    window.addEventListener("online", alConectar);
    window.addEventListener("offline", alDesconectar);
    return () => {
      window.removeEventListener("online", alConectar);
      window.removeEventListener("offline", alDesconectar);
    };
  }, []);

  useEffect(() => {
    if (pausado) return undefined;

    function latir() {
      if (!pestanaVisible() || !conRed()) return;
      const ahora = Date.now();
      if (ahora - ultimoPulso.current < SEPARACION_MINIMA_MS) return;
      ultimoPulso.current = ahora;
      setPulso((n) => n + 1);
    }
    function alCambiarVisibilidad() {
      if (pestanaVisible()) latir();
    }

    const temporizador = setInterval(latir, intervaloMs);
    document.addEventListener("visibilitychange", alCambiarVisibilidad);
    window.addEventListener("online", latir);
    return () => {
      clearInterval(temporizador);
      document.removeEventListener("visibilitychange", alCambiarVisibilidad);
      window.removeEventListener("online", latir);
    };
  }, [intervaloMs, pausado]);

  return { pulso, enLinea };
}
