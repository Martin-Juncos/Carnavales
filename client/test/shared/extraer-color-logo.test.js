import assert from "node:assert/strict";
import test from "node:test";
import { extraerColoresDeLogoDataUrl, extraerColoresDesdePixeles } from "../../src/shared/theme/extraer-color-logo.js";

function crearBuffer(bloques) {
  const bytes = [];
  for (const { r, g, b, a = 255, cantidad } of bloques) {
    for (let i = 0; i < cantidad; i += 1) {
      bytes.push(r, g, b, a);
    }
  }
  return new Uint8ClampedArray(bytes);
}

test("extraerColoresDesdePixeles ignora transparencia/blancos/negros y prioriza el color identitario", () => {
  const pixeles = crearBuffer([
    { r: 255, g: 255, b: 255, a: 255, cantidad: 400 },
    { r: 0, g: 0, b: 0, a: 0, cantidad: 300 },
    { r: 10, g: 10, b: 10, a: 255, cantidad: 250 },
    { r: 220, g: 30, b: 95, a: 255, cantidad: 120 },
  ]);

  const colores = extraerColoresDesdePixeles(pixeles, { maxColores: 4 });
  assert.ok(colores.length >= 1);
  assert.equal(colores[0], "#dc1e5f");
});

test("extraerColoresDesdePixeles extrae múltiples colores distintos en un logo multicolor", () => {
  const pixeles = crearBuffer([
    { r: 26, g: 115, b: 232, a: 255, cantidad: 180 },
    { r: 255, g: 193, b: 7, a: 255, cantidad: 140 },
    { r: 46, g: 125, b: 50, a: 255, cantidad: 110 },
  ]);

  const colores = extraerColoresDesdePixeles(pixeles, { maxColores: 3 });
  assert.equal(colores.length, 3);
  assert.deepEqual(colores, ["#1a73e8", "#ffc107", "#2e7d32"]);
});

test("extraerColoresDesdePixeles maneja logos vacíos, transparentes o monocromáticos sin fallar", () => {
  assert.deepEqual(extraerColoresDesdePixeles(new Uint8ClampedArray([])), []);
  assert.deepEqual(extraerColoresDesdePixeles(crearBuffer([{ r: 255, g: 0, b: 0, a: 0, cantidad: 50 }])), []);

  const monocromatico = crearBuffer([{ r: 120, g: 120, b: 120, a: 255, cantidad: 50 }]);
  assert.deepEqual(extraerColoresDesdePixeles(monocromatico), ["#787878"]);
});

test("extraerColoresDeLogoDataUrl resuelve [] de forma segura sin entorno DOM o con dataUrl inválido", async () => {
  assert.deepEqual(await extraerColoresDeLogoDataUrl(""), []);
  assert.deepEqual(await extraerColoresDeLogoDataUrl("https://ejemplo.test/logo.png"), []);
  assert.deepEqual(await extraerColoresDeLogoDataUrl("data:image/png;base64,abc"), []);
});
