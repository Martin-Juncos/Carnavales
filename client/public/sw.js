const CACHE_NAME = "carnavales-shell-dev";
const SHELL_CACHE_PREFIX = "carnavales-shell-";
const PRECACHE_URLS = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-512-maskable.png",
];
const clientesListos = new Set();

async function obtenerClientesVentana() {
  if (typeof self.clients?.matchAll !== "function") return [];
  try {
    const lista = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    return Array.isArray(lista) ? lista : [];
  } catch {
    return [];
  }
}

async function limpiarCachesObsoletas({ conservarUltimaAnterior = false } = {}) {
  const keys = await caches.keys();
  const anteriores = keys.filter((key) => key.startsWith(SHELL_CACHE_PREFIX) && key !== CACHE_NAME);
  const aBorrar = conservarUltimaAnterior ? anteriores.slice(0, -1) : anteriores;
  await Promise.all(aBorrar.map((key) => caches.delete(key)));
}

async function buscarRecursoEnCachesShell(request) {
  const cacheActual = await caches.open(CACHE_NAME);
  const enActual = await cacheActual.match(request);
  if (enActual) return { cacheActual, respuesta: enActual };

  const keys = await caches.keys();
  const anteriores = keys
    .filter((key) => key.startsWith(SHELL_CACHE_PREFIX) && key !== CACHE_NAME)
    .reverse();
  for (const key of anteriores) {
    const cacheAnterior = await caches.open(key);
    const enAnterior = await cacheAnterior.match(request);
    if (enAnterior) return { cacheActual, respuesta: enAnterior };
  }
  return { cacheActual, respuesta: null };
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch(async (error) => {
        await caches.delete(CACHE_NAME).catch(() => {});
        throw error;
      }),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const clientes = await obtenerClientesVentana();
      const hayClientesAnteriores = clientes.some((cliente) => !clientesListos.has(cliente.id));
      await limpiarCachesObsoletas({ conservarUltimaAnterior: hayClientesAnteriores });
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
    return;
  }
  if (event.data?.type === "CLIENT_READY" || event.data?.type === "CLEANUP_OLD_CACHES") {
    if (event.source?.id) clientesListos.add(event.source.id);
    const tarea = (async () => {
      const clientes = await obtenerClientesVentana();
      if (!clientes.some((cliente) => !clientesListos.has(cliente.id))) {
        await limpiarCachesObsoletas({ conservarUltimaAnterior: false });
      }
    })();
    if (typeof event.waitUntil === "function") event.waitUntil(tarea);
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // La API, la autenticación y el health check nunca se cachean en el Service Worker.
  if (url.pathname === "/api" || url.pathname.startsWith("/api/") || url.pathname === "/health") {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).then((response) => {
        if (response.status >= 500) throw new Error("Navigation server error.");
        return response;
      }).catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        const enCache = (await cache.match("/index.html")) || (await cache.match("/"));
        if (enCache) return enCache;
        return new Response(
          "<!doctype html><html lang=\"es\"><meta charset=\"utf-8\"><title>Sin conexión</title><body><p>Sin conexión. Volvé a intentarlo cuando tengas red.</p></body></html>",
          { status: 503, headers: { "content-type": "text/html; charset=utf-8" } },
        );
      }),
    );
    return;
  }

  const esAsset = url.pathname.startsWith("/assets/");
  if (
    esAsset
    || url.pathname.startsWith("/icons/")
    || url.pathname === "/manifest.webmanifest"
  ) {
    event.respondWith(
      buscarRecursoEnCachesShell(request).then(({ cacheActual, respuesta: cached }) => {
        if (cached) return cached;
        return fetch(request)
          .then((response) => {
            const contentType = response.headers?.get?.("content-type") ?? "";
            if (
              response.status >= 500
              || (esAsset && response.status === 404)
              || (esAsset && contentType.includes("text/html"))
            ) {
              return new Response(
                "Recurso no disponible temporalmente. Recargá la aplicación cuando vuelva la conexión.",
                {
                  status: 503,
                  headers: { "content-type": "text/plain; charset=utf-8" },
                },
              );
            }
            if (response.ok && response.type === "basic") {
              const copia = response.clone();
              const guardar = cacheActual.put(request, copia).catch(() => {});
              if (typeof event.waitUntil === "function") event.waitUntil(guardar);
            }
            return response;
          })
          .catch(() => new Response("Recurso no disponible sin conexión.", {
            status: 503,
            headers: { "content-type": "text/plain; charset=utf-8" },
          }));
      }),
    );
  }
});
