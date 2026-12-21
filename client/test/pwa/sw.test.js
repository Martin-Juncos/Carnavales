import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import test from "node:test";

async function cargarSw({ fetchImpl } = {}) {
  const listeners = new Map();
  const almacen = new Map();
  let skipWaitingCalled = false;
  let claimed = false;

  const caches = {
    async open(name) {
      if (!almacen.has(name)) almacen.set(name, new Map());
      const map = almacen.get(name);
      return {
        async addAll(urls) {
          for (const u of urls) map.set(u, new Response(`cached:${u}`, { status: 200 }));
        },
        async put(req, res) {
          const clave = typeof req === "string" ? req : req.url;
          map.set(clave, res);
        },
        async match(req) {
          const clave = typeof req === "string" ? req : req.url;
          return map.get(clave) ?? null;
        },
      };
    },
    async keys() {
      return [...almacen.keys()];
    },
    async delete(name) {
      return almacen.delete(name);
    },
  };

  const self = {
    location: { origin: "https://carnavales.test" },
    clients: { async claim() { claimed = true; } },
    skipWaiting() { skipWaitingCalled = true; },
    addEventListener(tipo, fn) { listeners.set(tipo, fn); },
  };

  const codigo = await readFile(new URL("../../public/sw.js", import.meta.url), "utf8");
  const contexto = vm.createContext({
    self,
    caches,
    URL,
    Response,
    fetch: fetchImpl ?? (async () => new Response("network", { status: 200 })),
    Promise,
  });
  vm.runInContext(codigo, contexto);

  return {
    listeners,
    almacen,
    wasSkipWaitingCalled: () => skipWaitingCalled,
    wasClaimed: () => claimed,
  };
}

test("sw.js nunca intercepta ni cachea /api/* ni /health", async () => {
  const { listeners, almacen } = await cargarSw();
  const fetchHandler = listeners.get("fetch");

  for (const ruta of ["/api/auth/get-session", "/api/jurado/contextos", "/api", "/health"]) {
    let interceptada = false;
    fetchHandler({
      request: { method: "GET", url: `https://carnavales.test${ruta}`, mode: "cors" },
      respondWith() { interceptada = true; },
    });
    assert.equal(interceptada, false, `${ruta} no debe ser interceptada por el SW`);
  }
  assert.equal(almacen.size, 0);
});

test("sw.js activa limpieza de cachés viejos, soporta SKIP_WAITING y no sobrescribe /index.html", async () => {
  const sw = await cargarSw({
    fetchImpl: async () => new Response("<html>nuevo</html>", {
      status: 200,
      headers: { "content-type": "text/html" },
    }),
  });

  // Precargar caché actual y una caché vieja.
  const tareasInstall = [];
  sw.listeners.get("install")({ waitUntil: (p) => tareasInstall.push(p) });
  await Promise.all(tareasInstall);
  sw.almacen.set("carnavales-shell-old", new Map([["/index.html", new Response("old")]]));

  const tareasActivate = [];
  sw.listeners.get("activate")({ waitUntil: (p) => tareasActivate.push(p) });
  await Promise.all(tareasActivate);
  assert.equal(sw.almacen.has("carnavales-shell-old"), false);
  assert.equal(sw.wasClaimed(), true);

  // Mensaje SKIP_WAITING.
  sw.listeners.get("message")({ data: { type: "SKIP_WAITING" } });
  assert.equal(sw.wasSkipWaitingCalled(), true);

  // Navigate en línea NO sobrescribe /index.html del caché precacheado.
  let promesaNav;
  sw.listeners.get("fetch")({
    request: { method: "GET", url: "https://carnavales.test/", mode: "navigate" },
    respondWith(p) { promesaNav = p; },
  });
  const resOnline = await promesaNav;
  assert.equal(await resOnline.text(), "<html>nuevo</html>");
  const cacheActual = sw.almacen.get("carnavales-shell-dev");
  assert.equal(await cacheActual.get("/index.html").text(), "cached:/index.html");
});
