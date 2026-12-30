import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ThemeProvider } from "../../../../shared/theme/ThemeProvider.jsx";
import { TEMA_CLARO, TEMA_OSCURO } from "../../../../shared/theme/tema.js";
import { FeatherBackground } from "./FeatherBackground.jsx";

function capaFondo(container) {
  return container.querySelector('[style*="--feather-bg-image"]');
}

describe("FeatherBackground", () => {
  it("renderiza la textura de plumas clara cuando el tema es claro", () => {
    const { container } = render(
      <ThemeProvider temaInicial={TEMA_CLARO}>
        <FeatherBackground />
      </ThemeProvider>,
    );

    const capa = capaFondo(container);
    expect(capa).not.toBeNull();
    expect(capa.style.getPropertyValue("--feather-bg-image")).toContain("fondo-plumas-claro");
  });

  it("cambia a la textura de fondo oscuro cuando el tema es oscuro", () => {
    const { container } = render(
      <ThemeProvider temaInicial={TEMA_OSCURO}>
        <FeatherBackground />
      </ThemeProvider>,
    );

    const capa = capaFondo(container);
    expect(capa).not.toBeNull();
    expect(capa.style.getPropertyValue("--feather-bg-image")).toContain("fondo-plumas-oscuro");
    expect(capa.style.getPropertyValue("--feather-bg-image")).not.toContain("fondo-plumas-claro");
  });
});
