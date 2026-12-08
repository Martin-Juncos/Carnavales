import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ThemeProvider } from "../../../../shared/theme/ThemeProvider.jsx";
import { TEMA_CLARO, TEMA_OSCURO } from "../../../../shared/theme/tema.js";
import { FeatherBackground } from "./FeatherBackground.jsx";

function primerPluma(container) {
  return container.querySelector('[style*="--feather-image"]');
}

describe("FeatherBackground", () => {
  it("renderiza todas las plumas con el recurso rojo salmón en modo claro", () => {
    const { container } = render(
      <ThemeProvider temaInicial={TEMA_CLARO}>
        <FeatherBackground />
      </ThemeProvider>,
    );

    const pluma = primerPluma(container);
    expect(container.querySelectorAll('[style*="--feather-image"]')).toHaveLength(30);
    expect(pluma.style.getPropertyValue("--feather-image")).toContain("pluma_rojo_salmon_ff5252");
  });

  it("cambia al recurso de fondo oscuro sin recolorear cuando el tema es oscuro", () => {
    const { container } = render(
      <ThemeProvider temaInicial={TEMA_OSCURO}>
        <FeatherBackground />
      </ThemeProvider>,
    );

    const pluma = primerPluma(container);
    expect(pluma.style.getPropertyValue("--feather-image")).toContain("plumaFondoOscuro");
    expect(pluma.style.getPropertyValue("--feather-image")).not.toContain("pluma_rojo_salmon");
  });
});
