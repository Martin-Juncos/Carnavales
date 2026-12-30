import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import test from "node:test";

async function cargarSw({ fetchImpl, clientsList = [], cacheInicial = null, addAllImpl = null } = {}) {
  const listeners = new Map();
  const almacen = new Map();
  if (cacheInicial) {
    for (const [nombre, entradas] of Object.entries(cacheInicial)) {
      almacen.set(nombre, new Map(Object.entries(entradas)));
    }
  }
  let skipWaitingCalled = false;
  let claimed = false;

  const caches = {
    async open(name) {
      if (!almacen.has(name)) almacen.set(name, new Map());
      const map = almacen.get(name);
      return {
        async addAll(urls) {
          if (addAllImpl) return addAllImpl(urls, map);
          for (const u of urls) map.set(u, new Response(`cached:${u}`, { status: 200 }));
        },
        async put(req, res) {
          const clave = typeof req === "string" ? req : req.url;
          map.set(clave, res);
        },
        async match(req) {
          const clave = typeof req === "string" ? req : req.url;
          if (map.has(clave)) return map.get(clave);
          try {
            const ruta = new URL(clave).pathname;
            return map.get(ruta) ?? null;
          } catch {
            return null;
          }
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
    clients: {
      async claim() { claimed = true; },
      async matchAll() { return clientsList; },
    },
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

test("sw.js sirve el shell guardado ante respuestas de navegación 5xx", async () => {
  const sw = await cargarSw({
    fetchImpl: async () => new Response("error del servidor", { status: 503 }),
  });
  const tareasInstall = [];
  sw.listeners.get("install")({ waitUntil: (p) => tareasInstall.push(p) });
  await Promise.all(tareasInstall);

  let promesaNav;
  sw.listeners.get("fetch")({
    request: { method: "GET", url: "https://carnavales.test/jurado", mode: "navigate" },
    respondWith(p) { promesaNav = p; },
  });

  const respuesta = await promesaNav;
  assert.equal(respuesta.status, 200);
  assert.equal(await respuesta.text(), "cached:/index.html");
});

test("sw.js devuelve un estado de recuperación 503 para un recurso diferido no disponible", async () => {
  const sw = await cargarSw({
    fetchImpl: async () => new Response("error del servidor", { status: 500 }),
  });

  let promesaRecurso;
  sw.listeners.get("fetch")({
    request: {
      method: "GET",
      url: "https://carnavales.test/assets/panel-jurado.js",
      mode: "cors",
    },
    respondWith(p) { promesaRecurso = p; },
  });

  const respuesta = await promesaRecurso;
  assert.equal(respuesta.status, 503);
  assert.equal(await respuesta.text(), "Recurso no disponible temporalmente. Recargá la aplicación cuando vuelva la conexión.");
});

test("sw.js muestra recuperación cuando un 5xx de navegación no tiene shell guardado", async () => {
  const sw = await cargarSw({
    fetchImpl: async () => new Response("error del servidor", { status: 503 }),
  });

  let promesaNav;
  sw.listeners.get("fetch")({
    request: { method: "GET", url: "https://carnavales.test/jurado", mode: "navigate" },
    respondWith(p) { promesaNav = p; },
  });

  const respuesta = await promesaNav;
  assert.equal(respuesta.status, 503);
  assert.equal(
    await respuesta.text(),
    "<!doctype html><html lang=\"es\"><meta charset=\"utf-8\"><title>Sin conexión</title><body><p>Sin conexión. Volvé a intentarlo cuando tengas red.</p></body></html>",
  );
});

test("sw.js conserva respuestas de navegación que no son 5xx", async () => {
  const sw = await cargarSw({
    fetchImpl: async () => new Response("no encontrado", { status: 404 }),
  });

  let promesaNav;
  sw.listeners.get("fetch")({
    request: { method: "GET", url: "https://carnavales.test/jurado", mode: "navigate" },
    respondWith(p) { promesaNav = p; },
  });

  const respuesta = await promesaNav;
  assert.equal(respuesta.status, 404);
  assert.equal(await respuesta.text(), "no encontrado");
});

test("sw.js conserva los marcadores CACHE_NAME y PRECACHE_URLS requeridos por vite.config.js", async () => {
  const codigo = await readFile(new URL("../../public/sw.js", import.meta.url), "utf8");
  assert.match(codigo, /const CACHE_NAME = "[^"]+";/);
  assert.match(codigo, /const PRECACHE_URLS = \[[\s\S]*?\];/);
});

test("sw.js retiene la caché anterior con pestañas antiguas y la elimina cuando todas confirman CLIENT_READY", async () => {
  const sw = await cargarSw({
    clientsList: [{ id: "tab-a" }, { id: "tab-b" }],
    cacheInicial: {
      "carnavales-shell-v0": { "/assets/ancient.js": new Response("ancient", { status: 200 }) },
      "carnavales-shell-v1": { "/assets/old-chunk.js": new Response("old-chunk-js", { status: 200 }) },
    },
    fetchImpl: async () => new Response("not found", { status: 404 }),
  });

  const tareasInstall = [];
  sw.listeners.get("install")({ waitUntil: (p) => tareasInstall.push(p) });
  await Promise.all(tareasInstall);

  const tareasActivate = [];
  sw.listeners.get("activate")({ waitUntil: (p) => tareasActivate.push(p) });
  await Promise.all(tareasActivate);

  assert.equal(sw.almacen.has("carnavales-shell-v0"), false);
  assert.equal(sw.almacen.has("carnavales-shell-v1"), true);
  assert.equal(sw.wasClaimed(), true);

  let promesaOld;
  sw.listeners.get("fetch")({
    request: {
      method: "GET",
      url: "https://carnavales.test/assets/old-chunk.js",
      mode: "cors",
    },
    respondWith(p) { promesaOld = p; },
  });
  const resOld = await promesaOld;
  assert.equal(resOld.status, 200);
  assert.equal(await resOld.text(), "old-chunk-js");

  const tareasMsg1 = [];
  sw.listeners.get("message")({
    data: { type: "CLIENT_READY" },
    source: { id: "tab-b" },
    waitUntil: (p) => tareasMsg1.push(p),
  });
  await Promise.all(tareasMsg1);
  assert.equal(sw.almacen.has("carnavales-shell-v1"), true);

  const tareasMsg2 = [];
  sw.listeners.get("message")({
    data: { type: "CLIENT_READY" },
    source: { id: "tab-a" },
    waitUntil: (p) => tareasMsg2.push(p),
  });
  await Promise.all(tareasMsg2);
  assert.equal(sw.almacen.has("carnavales-shell-v1"), false);
});

test("sw.js evita envenenar la caché con respuestas 404 o text/html para /assets/* y luego cachea JS válido", async () => {
  const respuestas = [
    new Response("no encontrado", { status: 404, headers: { "content-type": "text/plain" } }),
    new Response("<!doctype html>", { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }),
    new Response("export const ok = true;", {
      status: 200,
      headers: { "content-type": "application/javascript" },
    }),
  ];
  let idx = 0;
  const sw = await cargarSw({
    fetchImpl: async () => {
      const base = respuestas[idx++];
      return Object.defineProperty(base.clone(), "type", { value: "basic" });
    },
  });

  const pedir = async () => {
    let promesa;
    sw.listeners.get("fetch")({
      request: {
        method: "GET",
        url: "https://carnavales.test/assets/chunk.js",
        mode: "cors",
      },
      respondWith(p) { promesa = p; },
    });
    return promesa;
  };

  const res404 = await pedir();
  assert.equal(res404.status, 503);
  assert.equal(await res404.text(), "Recurso no disponible temporalmente. Recargá la aplicación cuando vuelva la conexión.");
  assert.equal(sw.almacen.get("carnavales-shell-dev")?.size ?? 0, 0);

  const resHtml = await pedir();
  assert.equal(resHtml.status, 503);
  assert.equal(await resHtml.text(), "Recurso no disponible temporalmente. Recargá la aplicación cuando vuelva la conexión.");
  assert.equal(sw.almacen.get("carnavales-shell-dev")?.size ?? 0, 0);

  const resJs = await pedir();
  assert.equal(resJs.status, 200);
  assert.equal(await resJs.text(), "export const ok = true;");
  assert.equal(sw.almacen.get("carnavales-shell-dev").has("https://carnavales.test/assets/chunk.js"), true);
});

test("sw.js sirve el shell y recursos guardados tras reinicio sin conexión", async () => {
  const sw = await cargarSw({
    cacheInicial: {
      "carnavales-shell-dev": {
        "/index.html": new Response("cached:/index.html", { status: 200 }),
        "/assets/app.js": new Response("cached-app-js", { status: 200 }),
      },
    },
    fetchImpl: async () => { throw new TypeError("offline"); },
  });

  let promesaNav;
  sw.listeners.get("fetch")({
    request: { method: "GET", url: "https://carnavales.test/jurado", mode: "navigate" },
    respondWith(p) { promesaNav = p; },
  });
  const resNav = await promesaNav;
  assert.equal(resNav.status, 200);
  assert.equal(await resNav.text(), "cached:/index.html");

  let promesaAsset;
  sw.listeners.get("fetch")({
    request: { method: "GET", url: "https://carnavales.test/assets/app.js", mode: "cors" },
    respondWith(p) { promesaAsset = p; },
  });
  const resAsset = await promesaAsset;
  assert.equal(resAsset.status, 200);
  assert.equal(await resAsset.text(), "cached-app-js");
});

test("sw.js elimina la caché parcial y conserva la versión anterior si falla install sin conexión", async () => {
  const sw = await cargarSw({
    cacheInicial: {
      "carnavales-shell-v1": { "/index.html": new Response("v1-index", { status: 200 }) },
    },
    addAllImpl: async (_urls, map) => {
      map.set("/index.html", new Response("partial", { status: 200 }));
      throw new TypeError("network failed");
    },
  });

  const tareasInstall = [];
  sw.listeners.get("install")({ waitUntil: (p) => tareasInstall.push(p) });

  await assert.rejects(() => Promise.all(tareasInstall), /network failed/);
  assert.equal(sw.almacen.has("carnavales-shell-dev"), false);
  assert.equal(sw.almacen.has("carnavales-shell-v1"), true);
});
