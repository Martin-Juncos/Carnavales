import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { ThemeProvider } from "../../shared/theme/ThemeProvider.jsx";
import { CLAVE_TEMA, TEMA_CLARO, TEMA_OSCURO } from "../../shared/theme/tema.js";
import { ThemeToggle } from "./ThemeToggle.jsx";

describe("ThemeToggle", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
  });

  it("se muestra como interruptor y anuncia el modo actual", () => {
    render(
      <ThemeProvider temaInicial={TEMA_CLARO}>
        <ThemeToggle />
      </ThemeProvider>,
    );

    const control = screen.getByRole("switch");
    expect(control).toHaveAttribute("aria-checked", "false");
    expect(control).toHaveAccessibleName("Cambiar a modo oscuro");
  });

  it("cambia el tema del documento y lo conserva al alternar", async () => {
    const usuario = userEvent.setup();
    render(
      <ThemeProvider temaInicial={TEMA_CLARO}>
        <ThemeToggle />
      </ThemeProvider>,
    );

    await usuario.click(screen.getByRole("switch"));

    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
    expect(document.documentElement).toHaveAttribute("data-theme", TEMA_OSCURO);
    expect(localStorage.getItem(CLAVE_TEMA)).toBe(TEMA_OSCURO);

    await usuario.click(screen.getByRole("switch"));

    expect(document.documentElement).toHaveAttribute("data-theme", TEMA_CLARO);
    expect(localStorage.getItem(CLAVE_TEMA)).toBe(TEMA_CLARO);
  });
});
