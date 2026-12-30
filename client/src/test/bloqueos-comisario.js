import { afterEach, beforeEach, vi } from "vitest";

beforeEach(() => {
  const ocupadas = new Set();
  const locks = {
    async request(nombre, opciones, ejecutar) {
      if (ocupadas.has(nombre) && opciones.ifAvailable) return ejecutar(null);
      ocupadas.add(nombre);
      try { return await ejecutar({ name: nombre }); }
      finally { ocupadas.delete(nombre); }
    },
  };
  vi.stubGlobal("navigator", { onLine: true, locks });
});

afterEach(() => vi.unstubAllGlobals());
