import test from "node:test";
import assert from "node:assert/strict";
import { interpretarTabla, interpretarLineasPdf } from "../src/features/admin/ediciones/importacion/interpretar-nomina.js";

test("tabla conserva grupos e integrantes sin crear candidaturas individuales", () => {
  const resultado = interpretarTabla([
    ["nombre", "tipo", "rubros", "integrantes"],
    ["Guerreras", "GRUPO", "Mejor grupo", "Ana;Eva"],
  ], "Hoja 1");
  assert.equal(resultado.length, 1);
  assert.deepEqual(resultado[0].integrantes, ["Ana", "Eva"]);
  assert.equal(resultado[0].origen, "Hoja 1 · fila 2");
  assert.equal(resultado[0].revisado, false);
});

test("PDF conserva página y no interpreta puntajes vacíos como evaluaciones", () => {
  const filas = interpretarLineasPdf([
    { pagina: 1, izquierda: "Solista - Representa: Nefertiti", centro: "Susana Romero", derecha: "Mejor Bailarina" },
    { pagina: 1, izquierda: "", centro: "", derecha: "Puntaje: ........" },
  ]);
  assert.equal(filas.length, 1);
  assert.equal(filas[0].nombre, "Susana Romero");
  assert.equal(filas[0].tipoSujeto, "PERSONA");
  assert.deepEqual(filas[0].rubrosDeclarados, ["Mejor Bailarina"]);
  assert.equal(filas[0].revisado, false);
});

test("tabla rechaza encabezados desconocidos en lugar de inventar nombres", () => {
  assert.throws(() => interpretarTabla([["columna desconocida"], ["Ana"]]), /nombre/i);
});

test("PDF no agrega integrantes de grupo a una banda musical", () => {
  const [fila] = interpretarLineasPdf([
    { pagina: 1, izquierda: "Grupo musical: Los músicos", centro: "Director de prueba", derecha: "Banda musical" },
  ]);
  assert.equal(fila.tipoSujeto, "BANDA_MUSICAL");
  assert.deepEqual(fila.integrantes, []);
});
