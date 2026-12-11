import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Configuración de Vite (servidor de desarrollo, compilación y pruebas de componentes).
// El cliente y la API comparten origen: en desarrollo, Vite reenvía /api a Express,
// así las cookies de Better Auth funcionan sin CORS.
// Vitest corre las pruebas de componentes de src/ con jsdom; las pruebas de la API
// del cliente viven en test/ y se ejecutan con node --test.

// Dirección de la API en desarrollo. Se puede cambiar con la variable API_ORIGIN.
const apiOrigin = process.env.API_ORIGIN ?? "http://127.0.0.1:3000";

function listarArchivos(dir) {
  const salida = [];
  for (const entrada of readdirSync(dir, { withFileTypes: true })) {
    const ruta = join(dir, entrada.name);
    if (entrada.isDirectory()) {
      salida.push(...listarArchivos(ruta));
    } else if (entrada.isFile()) {
      salida.push(ruta);
    }
  }
  return salida;
}

function esRecursoPrecache(rutaRelativaPosix) {
  if (rutaRelativaPosix === "sw.js" || rutaRelativaPosix.endsWith(".map")) return false;
  return (
    rutaRelativaPosix === "index.html"
    || rutaRelativaPosix === "manifest.webmanifest"
    || rutaRelativaPosix.startsWith("icons/")
    || rutaRelativaPosix.startsWith("assets/")
  );
}

/** Inyecta la lista completa de assets y un hash de versión en `dist/sw.js` al compilar. */
function precacheServiceWorker() {
  let outDir = "dist";
  return {
    name: "carnavales-precache-sw",
    apply: "build",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const rutaSw = join(outDir, "sw.js");
      if (!existsSync(rutaSw)) {
        throw new Error(`No se encontró ${rutaSw} para inyectar el precache del Service Worker.`);
      }
      const archivos = listarArchivos(outDir)
        .map((rutaAbsoluta) => ({
          rutaAbsoluta,
          relativa: relative(outDir, rutaAbsoluta).split("\\").join("/"),
        }))
        .filter(({ relativa }) => esRecursoPrecache(relativa))
        .sort((a, b) => a.relativa.localeCompare(b.relativa));

      const hash = createHash("sha256");
      for (const archivo of archivos) {
        hash.update(archivo.relativa);
        hash.update(readFileSync(archivo.rutaAbsoluta));
      }
      const version = hash.digest("hex").slice(0, 12);
      const urls = ["/", ...archivos.map(({ relativa }) => `/${relativa}`)];

      const contenidoOriginal = readFileSync(rutaSw, "utf8");
      const patronCache = /const CACHE_NAME = "[^"]+";/;
      const patronUrls = /const PRECACHE_URLS = \[[\s\S]*?\];/;
      if (!patronCache.test(contenidoOriginal) || !patronUrls.test(contenidoOriginal)) {
        throw new Error("dist/sw.js no contiene los marcadores esperados CACHE_NAME / PRECACHE_URLS.");
      }

      const actualizado = contenidoOriginal
        .replace(patronCache, `const CACHE_NAME = "carnavales-shell-${version}";`)
        .replace(patronUrls, `const PRECACHE_URLS = ${JSON.stringify(urls, null, 2)};`);
      writeFileSync(rutaSw, actualizado, "utf8");
    },
  };
}

export default defineConfig({
  plugins: [react(), precacheServiceWorker()],
  build: {
    rolldownOptions: {
      output: {
        assetFileNames: (asset) => asset.names?.some((name) => name.endsWith(".traineddata.gz"))
          ? "assets/ocr/[hash]/[name][extname]" : "assets/[name]-[hash][extname]",
      },
    },
  },
  server: {
    proxy: {
      "/api": { target: apiOrigin, changeOrigin: false },
      "/health": { target: apiOrigin, changeOrigin: false },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: "./src/test/setup.js",
    include: ["src/**/*.test.{js,jsx}"],
    css: true,
  },
});
