import { readFileSync, readdirSync } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import test from "node:test";

const src = fileURLToPath(new URL("../../src/", import.meta.url));
const featuresDir = resolve(src, "features") + sep;
const patronArchivoCodigo = /\.(js|jsx|mjs|cjs)$/;
const patronImports = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["'](\.{1,2}\/[^"']+)["']/g;

function archivos(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (
    e.isDirectory()
      ? archivos(resolve(dir, e.name))
      : patronArchivoCodigo.test(e.name) && !e.name.includes(".test.")
        ? [resolve(dir, e.name)]
        : []
  ));
}

function apuntaAFeatures(archivoOrigen, especificador, raizFeatures = featuresDir) {
  const baseConSeparador = raizFeatures.endsWith(sep) ? raizFeatures : raizFeatures + sep;
  const destino = resolve(dirname(archivoOrigen), especificador);
  return destino.startsWith(baseConSeparador);
}

for (const area of ["shared", "components"]) {
  test(`${area} no importa funcionalidades de negocio`, () => {
    const errores = archivos(resolve(src, area)).flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(patronImports)]
        .filter((m) => apuntaAFeatures(file, m[1]))
        .map((m) => `${relative(src, file)} -> ${m[1]}`),
    );
    assert.deepEqual(errores, []);
  });
}

test("la comprobación de rutas hacia features no confunde carpetas con el mismo prefijo", () => {
  const origen = resolve(src, "shared", "ejemplo.js");
  assert.equal(apuntaAFeatures(origen, "../features/jurado/index.js"), true);
  assert.equal(apuntaAFeatures(origen, "../features-extra/algo.js"), false);
});

test("el grafo de dependencias entre funcionalidades del cliente es acíclico", () => {
  const grafo = new Map();
  for (const file of archivos(resolve(src, "features"))) {
    const origen = relative(resolve(src, "features"), file).split(sep)[0];
    if (!grafo.has(origen)) grafo.set(origen, new Set());
    for (const m of readFileSync(file, "utf8").matchAll(patronImports)) {
      if (!apuntaAFeatures(file, m[1])) continue;
      const destino = relative(resolve(src, "features"), resolve(dirname(file), m[1])).split(sep)[0];
      if (destino !== origen) grafo.get(origen).add(destino);
    }
  }

  const estado = new Map();
  const pila = [];
  const ciclos = [];
  function visitar(nodo) {
    estado.set(nodo, 1);
    pila.push(nodo);
    for (const vecino of grafo.get(nodo) ?? []) {
      if (estado.get(vecino) === 1) {
        ciclos.push([...pila.slice(pila.indexOf(vecino)), vecino].join(" -> "));
      } else if (!estado.get(vecino)) {
        visitar(vecino);
      }
    }
    pila.pop();
    estado.set(nodo, 2);
  }

  for (const nodo of [...grafo.keys()].sort()) {
    if (!estado.get(nodo)) visitar(nodo);
  }
  assert.deepEqual(ciclos, []);
});
