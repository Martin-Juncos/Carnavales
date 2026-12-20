import { describe, expect, it } from "vitest";
import { moverElemento } from "./reordenar-lista.js";

describe("moverElemento", () => {
  it("mueve un elemento hacia adelante y hacia atrás sin mutar el arreglo original", () => {
    const original = ["a", "b", "c", "d"];
    const haciaAdelante = moverElemento(original, 0, 2);
    expect(haciaAdelante).toEqual(["b", "c", "a", "d"]);
    expect(original).toEqual(["a", "b", "c", "d"]);

    const haciaAtras = moverElemento(original, 3, 1);
    expect(haciaAtras).toEqual(["a", "d", "b", "c"]);
  });

  it("devuelve la misma referencia cuando los índices son iguales o están fuera de rango", () => {
    const original = ["a", "b", "c"];
    expect(moverElemento(original, 1, 1)).toBe(original);
    expect(moverElemento(original, -1, 1)).toBe(original);
    expect(moverElemento(original, 0, 5)).toBe(original);
    expect(moverElemento(original, 1.5, 2)).toBe(original);
  });
});
