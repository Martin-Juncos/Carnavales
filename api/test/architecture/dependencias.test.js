import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Regla de dependencias de la API: shared/, infra/ y http/ son transversales y nunca importan
// módulos de negocio. Así el grafo no vuelve a acoplarse en los hubs (por ejemplo, manejo-errores).
const srcDir = fileURLToPath(new URL("../../src/", import.meta.url));
const modulosDir = path.join(srcDir, "modules") + path.sep;

function archivosJs(dir) {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = path.join(dir, nombre);
    if (statSync(ruta).isDirectory()) return archivosJs(ruta);
    return /\.(js|mjs|cjs)$/.test(nombre) ? [ruta] : [];
  });
}

// Devuelve los módulos de negocio que importa un archivo (relativos a src/).
function modulosImportados(archivo) {
  const texto = readFileSync(archivo, "utf8");
  const especificadores = [...texto.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["'](\.{1,2}\/[^"']*)["']/g)]
    .map((coincidencia) => coincidencia[1]);
  return especificadores
    .map((especificador) => path.resolve(path.dirname(archivo), especificador))
    .filter((destino) => destino.startsWith(modulosDir))
    .map((destino) => path.relative(srcDir, destino));
}

for (const carpeta of ["shared", "infra", "http"]) {
  test(`${carpeta}/ no importa módulos de negocio`, () => {
    const incumplimientos = archivosJs(path.join(srcDir, carpeta)).flatMap((archivo) =>
      modulosImportados(archivo).map((destino) => `${path.relative(srcDir, archivo)} -> ${destino}`));
    assert.deepEqual(incumplimientos, []);
  });
}

// El motor puro se mantiene independiente de servicios y efectos externos.
test("el motor de resultados no importa infraestructura ni servicios", () => {
  const motor=readFileSync(path.join(srcDir,"modules/resultados/resultados.engine.js"),"utf8");
  const imports = [...motor.matchAll(/(?:from\s*|import\s*\(\s*|import\s+)["']([^"']+)["']/g)]
    .map((coincidencia) => coincidencia[1]);
  assert.deepEqual(imports, ["./precondiciones-calculo.js"]);
});

test("el grafo de dependencias entre módulos de negocio es acíclico", () => {
  const grafo = new Map();
  for (const archivo of archivosJs(modulosDir)) {
    const origen = path.relative(modulosDir, archivo).split(path.sep)[0];
    if (!grafo.has(origen)) grafo.set(origen, new Set());
    const texto = readFileSync(archivo, "utf8");
    const especificadores = [...texto.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["'](\.{1,2}\/[^"']*)["']/g)]
      .map((coincidencia) => coincidencia[1]);
    for (const especificador of especificadores) {
      const destinoAbsoluto = path.resolve(path.dirname(archivo), especificador);
      if (!destinoAbsoluto.startsWith(modulosDir)) continue;
      const destino = path.relative(modulosDir, destinoAbsoluto).split(path.sep)[0];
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
