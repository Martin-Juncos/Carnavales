/*
 * Pruebas del menú lateral: arranca oculto, se abre con el isotipo, atrapa y
 * restaura el foco, y se cierra con el botón interno, Escape o el fondo.
 * Depende de MenuLateral, Testing Library y vitest.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProveedorAccionesHeader } from "../../shared/layout/acciones-header.jsx";
import { MenuLateral } from "./MenuLateral.jsx";

function renderMenu() {
  return render(
    <MenuLateral titulo="Navegación" descripcion="Secciones disponibles">
      <button type="button">Inicio</button>
    </MenuLateral>,
  );
}

describe("MenuLateral", () => {
  it("monta el disparador en el espacio de acciones del encabezado global", () => {
    const contenedor = document.createElement("div");
    document.body.appendChild(contenedor);
    const { unmount } = render(
      <ProveedorAccionesHeader contenedor={contenedor}>
        <MenuLateral titulo="Navegación">
          <button type="button">Inicio</button>
        </MenuLateral>
      </ProveedorAccionesHeader>,
    );

    expect(within(contenedor).getByRole("button", { name: "Abrir menú de navegación" })).toBeVisible();
    unmount();
    contenedor.remove();
  });

  it("permanece oculto hasta que se activa el disparador", () => {
    renderMenu();

    expect(screen.queryByRole("dialog", { name: "Navegación" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Abrir menú de navegación" }));

    const dialog = screen.getByRole("dialog", { name: "Navegación" });
    expect(dialog).toBeVisible();
    expect(dialog).toContainElement(screen.getByRole("button", { name: "Inicio" }));
  });

  it("cierra con el botón interno y devuelve el foco al disparador", async () => {
    renderMenu();
    const trigger = screen.getByRole("button", { name: "Abrir menú de navegación" });
    trigger.focus();
    fireEvent.click(trigger);

    fireEvent.click(screen.getByRole("button", { name: "Cerrar menú" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("cierra con Escape", async () => {
    renderMenu();
    fireEvent.click(screen.getByRole("button", { name: "Abrir menú de navegación" }));
    expect(screen.getByRole("dialog", { name: "Navegación" })).toBeVisible();

    fireEvent.keyDown(document, { key: "Escape" });

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("cierra al pulsar el fondo difuminado", async () => {
    renderMenu();
    fireEvent.click(screen.getByRole("button", { name: "Abrir menú de navegación" }));
    const dialog = screen.getByRole("dialog", { name: "Navegación" });

    fireEvent.click(dialog.parentElement);

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
