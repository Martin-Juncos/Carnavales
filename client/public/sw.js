const CACHE_NAME = "carnavales-shell-dev";
const PRECACHE_URLS = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-512-maskable.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS)),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("carnavales-shell-") && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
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
      fetch(request)
        .then((response) => {
          const tipo = response.headers.get("content-type") ?? "";
          if (response.ok && tipo.includes("text/html")) {
            const copia = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put("/index.html", copia)).catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const enCache = (await caches.match("/index.html")) || (await caches.match("/"));
          if (enCache) return enCache;
          return new Response(
            "<!doctype html><html lang=\"es\"><meta charset=\"utf-8\"><title>Sin conexión</title><body><p>Sin conexión. Volvé a intentarlo cuando tengas red.</p></body></html>",
            { status: 503, headers: { "content-type": "text/html; charset=utf-8" } },
          );
        }),
    );
    return;
  }

  if (
    url.pathname.startsWith("/assets/")
    || url.pathname.startsWith("/icons/")
    || url.pathname === "/manifest.webmanifest"
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request)
          .then((response) => {
            if (response.ok && response.type === "basic") {
              const copia = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copia)).catch(() => {});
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
