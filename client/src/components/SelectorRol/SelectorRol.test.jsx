import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SelectorRol } from "./SelectorRol.jsx";

function renderSelector(overrides = {}) {
  const props = {
    roles: ["ADMINISTRADOR", "JURADO"],
    nombre: "Ana Pérez",
    onElegir: vi.fn(),
    onCerrarSesion: vi.fn(),
    ...overrides,
  };
  render(<SelectorRol {...props} />);
  return props;
}

describe("SelectorRol", () => {
  it("presenta la identidad del portal y solo los roles asignados", () => {
    renderSelector({ roles: ["JURADO", "ESCRIBANO"] });

    expect(screen.getByRole("heading", { name: "Carnaval 2027" })).toBeVisible();
    expect(screen.getByText("Portal de votación")).toBeVisible();
    expect(screen.getByText("Ana Pérez")).toBeVisible();

    expect(screen.getByRole("radio", { name: "Jurado" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Escribano" })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Administrador" })).not.toBeInTheDocument();
  });

  it("mantiene el ingreso deshabilitado hasta elegir un rol y envía la elección", async () => {
    const user = userEvent.setup();
    const props = renderSelector();
    const ingresar = screen.getByRole("button", { name: "Ingresar al portal" });

    expect(ingresar).toBeDisabled();

    await user.click(screen.getByText("Jurado"));

    expect(screen.getByRole("radio", { name: "Jurado" })).toBeChecked();
    expect(ingresar).toBeEnabled();

    await user.click(ingresar);

    expect(props.onElegir).toHaveBeenCalledWith("JURADO");
  });

  it("permite cambiar de rol antes de ingresar", async () => {
    const user = userEvent.setup();
    const props = renderSelector();

    await user.click(screen.getByText("Jurado"));
    await user.click(screen.getByText("Administrador"));

    expect(screen.getByRole("radio", { name: "Jurado" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "Administrador" })).toBeChecked();

    await user.click(screen.getByRole("button", { name: "Ingresar al portal" }));

    expect(props.onElegir).toHaveBeenCalledWith("ADMINISTRADOR");
  });

  it("conserva la acción de cerrar sesión", async () => {
    const user = userEvent.setup();
    const props = renderSelector();

    await user.click(screen.getByRole("button", { name: "Cerrar sesión" }));

    expect(props.onCerrarSesion).toHaveBeenCalledTimes(1);
  });
});
