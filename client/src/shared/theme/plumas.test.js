import { describe, expect, it } from "vitest";
import { plumaPorTema } from "./plumas.js";
import { TEMA_CLARO, TEMA_OSCURO } from "./tema.js";

describe("plumas decorativas", () => {
  it("usa el recurso rojo salmón en modo claro", () => {
    expect(plumaPorTema(TEMA_CLARO)).toContain("pluma_rojo_salmon_ff5252");
  });

  it("usa el recurso original de fondo oscuro en modo oscuro", () => {
    expect(plumaPorTema(TEMA_OSCURO)).toContain("plumaFondoOscuro");
  });

  it("nunca entrega el mismo recurso para ambos temas", () => {
    expect(plumaPorTema(TEMA_CLARO)).not.toBe(plumaPorTema(TEMA_OSCURO));
  });
});
