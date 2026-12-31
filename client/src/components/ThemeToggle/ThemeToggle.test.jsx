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

  it("en modo compacto muestra solo el icono y mantiene el rol switch accesible", async () => {
    const usuario = userEvent.setup();
    render(
      <ThemeProvider temaInicial={TEMA_CLARO}>
        <ThemeToggle compacto />
      </ThemeProvider>,
    );

    const control = screen.getByRole("switch", { name: "Cambiar a modo oscuro" });
    expect(control).toHaveAttribute("aria-checked", "false");
    expect(control).toHaveAttribute("data-tooltip", "Cambiar a modo oscuro");
    expect(screen.queryByText("Claro")).toBeNull();

    await usuario.click(control);
    expect(control).toHaveAttribute("aria-checked", "true");
    expect(control).toHaveAccessibleName("Cambiar a modo claro");
    expect(document.documentElement).toHaveAttribute("data-theme", TEMA_OSCURO);
  });

  it("en variante circular muestra el icono del tema activo y alterna el tema", async () => {
    const usuario = userEvent.setup();
    render(
      <ThemeProvider temaInicial={TEMA_CLARO}>
        <ThemeToggle variante="circular" />
      </ThemeProvider>,
    );

    const control = screen.getByRole("switch", { name: "Cambiar a modo oscuro" });
    expect(control).toHaveAttribute("aria-checked", "false");
    expect(control).not.toHaveTextContent("Claro");

    await usuario.click(control);
    expect(control).toHaveAttribute("aria-checked", "true");
    expect(control).toHaveAccessibleName("Cambiar a modo claro");
    expect(document.documentElement).toHaveAttribute("data-theme", TEMA_OSCURO);
  });

  it("en variante riel se alinea como fila limpia y alterna entre compacto y expandido", async () => {
    const usuario = userEvent.setup();
    const { rerender } = render(
      <ThemeProvider temaInicial={TEMA_CLARO}>
        <ThemeToggle variante="riel" compacto />
      </ThemeProvider>,
    );

    const control = screen.getByRole("switch", { name: "Cambiar a modo oscuro" });
    expect(control).toHaveAttribute("data-tooltip", "Cambiar a modo oscuro");

    await usuario.click(control);
    expect(control).toHaveAttribute("aria-checked", "true");
    expect(document.documentElement).toHaveAttribute("data-theme", TEMA_OSCURO);

    rerender(
      <ThemeProvider temaInicial={TEMA_OSCURO}>
        <ThemeToggle variante="riel" compacto={false} />
      </ThemeProvider>,
    );
    const expandido = screen.getByRole("switch", { name: "Cambiar a modo claro" });
    expect(expandido).not.toHaveAttribute("data-tooltip");
    expect(expandido).toHaveTextContent("Tema oscuro");
  });

  it("en variante menu muestra icono único y alterna entre compacto y expandido", async () => {
    const usuario = userEvent.setup();
    const { rerender } = render(
      <ThemeProvider temaInicial={TEMA_CLARO}>
        <ThemeToggle variante="menu" compacto />
      </ThemeProvider>,
    );

    const control = screen.getByRole("switch", { name: "Cambiar a modo oscuro" });
    expect(control).toHaveAttribute("data-tooltip", "Cambiar a modo oscuro");
    const etiquetaCompacta = screen.getByText("Tema claro");
    expect(control).toContainElement(etiquetaCompacta);
    expect(etiquetaCompacta.className).toMatch(/srOnly/);

    await usuario.click(control);
    expect(control).toHaveAttribute("aria-checked", "true");
    expect(document.documentElement).toHaveAttribute("data-theme", TEMA_OSCURO);

    rerender(
      <ThemeProvider temaInicial={TEMA_OSCURO}>
        <ThemeToggle variante="menu" compacto={false} />
      </ThemeProvider>,
    );
    const expandido = screen.getByRole("switch", { name: "Cambiar a modo claro" });
    expect(expandido).not.toHaveAttribute("data-tooltip");
    const etiquetaExpandida = screen.getByText("Tema oscuro");
    expect(expandido).toContainElement(etiquetaExpandida);
    expect(etiquetaExpandida.className).not.toMatch(/srOnly/);
  });
});
