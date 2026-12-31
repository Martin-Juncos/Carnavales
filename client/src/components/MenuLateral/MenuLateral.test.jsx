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

  it("mueve el foco fuera del cajón antes de marcar el overlay como aria-hidden al cerrar", async () => {
    renderMenu();
    const trigger = screen.getByRole("button", { name: "Abrir menú de navegación" });
    trigger.focus();
    fireEvent.click(trigger);

    const cerrarBtn = screen.getByRole("button", { name: "Cerrar menú" });
    cerrarBtn.focus();
    fireEvent.click(cerrarBtn);

    const overlay = document.querySelector('[aria-hidden="true"]._overlay_') ?? screen.getByRole("dialog", { hidden: true }).parentElement;
    expect(overlay).toHaveAttribute("aria-hidden", "true");
    expect(overlay).not.toContainElement(document.activeElement);
    expect(trigger).toHaveFocus();

    await waitFor(() => expect(screen.queryByRole("dialog", { hidden: true })).toBeNull());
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

describe("MenuLateral modo riel", () => {
  it("inicia colapsado sin bloquear la página y se expande en su lugar desde el isotipo", () => {
    const contenedor = document.createElement("div");
    document.body.appendChild(contenedor);

    const { unmount } = render(
      <ProveedorAccionesHeader contenedor={contenedor}>
        <MenuLateral
          modo="riel"
          titulo="Administración"
          descripcion="Ana · Administrador"
          footer={({ expandido }) => (
            <button type="button" data-expandido={String(expandido)}>Cerrar sesión</button>
          )}
        >
          {({ cerrar, expandido }) => (
            <button type="button" data-expandido={String(expandido)} onClick={cerrar}>
              Inicio
            </button>
          )}
        </MenuLateral>
      </ProveedorAccionesHeader>,
    );

    const aside = screen.getByLabelText("Administración");
    expect(aside).toHaveAttribute("data-colapsado", "true");
    expect(aside).not.toHaveAttribute("data-expandido");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("Ana · Administrador")).toBeNull();
    expect(document.body.style.overflow).toBe("");

    const inicioColapsado = screen.getByRole("button", { name: "Inicio" });
    expect(inicioColapsado).toHaveAttribute("data-expandido", "false");
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toHaveAttribute("data-expandido", "false");

    const trigger = screen.getByRole("button", { name: "Abrir menú de navegación" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    trigger.focus();
    fireEvent.click(trigger);

    expect(aside).toHaveAttribute("data-expandido", "true");
    expect(aside).not.toHaveAttribute("data-colapsado");
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.body.style.overflow).toBe("");
    expect(screen.getByText("Ana · Administrador")).toBeVisible();
    expect(screen.getByRole("button", { name: "Inicio" })).toHaveAttribute("data-expandido", "true");
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toHaveAttribute("data-expandido", "true");

    fireEvent.click(screen.getByRole("button", { name: "Cerrar menú" }));
    expect(aside).toHaveAttribute("data-colapsado", "true");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();

    fireEvent.click(trigger);
    expect(aside).toHaveAttribute("data-expandido", "true");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(aside).toHaveAttribute("data-colapsado", "true");
    expect(trigger).toHaveFocus();

    fireEvent.click(trigger);
    expect(aside).toHaveAttribute("data-expandido", "true");
    // Al hacer clic fuera (sobre el tablero difuminado) se colapsa el menú lateral.
    fireEvent.pointerDown(document.body);
    expect(aside).toHaveAttribute("data-colapsado", "true");

    // En móvil el telón también permite cerrar al tocar fuera.
    fireEvent.click(trigger);
    expect(aside).toHaveAttribute("data-expandido", "true");
    fireEvent.click(aside.previousElementSibling);
    expect(aside).toHaveAttribute("data-colapsado", "true");

    const mobileTrigger = within(contenedor).getByLabelText("Abrir menú móvil");
    expect(mobileTrigger).not.toBeVisible();
    fireEvent.click(mobileTrigger);
    expect(aside).toHaveAttribute("data-expandido", "true");
    fireEvent.click(mobileTrigger);
    expect(aside).toHaveAttribute("data-colapsado", "true");

    unmount();
    contenedor.remove();
  });

  it("funciona en modo autónomo sin encabezado global y colapsa al elegir una etapa", () => {
    render(
      <MenuLateral modo="riel" titulo="Escribanía">
        {({ cerrar, expandido }) => (
          <button type="button" onClick={cerrar}>
            {expandido ? "Etapa expandida" : "Etapa compacta"}
          </button>
        )}
      </MenuLateral>,
    );

    const aside = screen.getByLabelText("Escribanía");
    expect(aside).toHaveAttribute("data-colapsado", "true");
    fireEvent.click(screen.getByRole("button", { name: "Abrir menú de navegación" }));

    expect(aside).toHaveAttribute("data-expandido", "true");
    expect(screen.getByRole("button", { name: "Etapa expandida" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Etapa expandida" }));
    expect(aside).toHaveAttribute("data-colapsado", "true");
    expect(screen.getByRole("button", { name: "Etapa compacta" })).toBeVisible();
  });

  it("en modo riel en móvil atrapa el foco, bloquea scroll del body y restaura foco al cerrar", () => {
    const matchOriginal = window.matchMedia;
    window.matchMedia = (query) => ({
      matches: query === "(max-width: 900px)",
      media: query,
      addEventListener() {},
      removeEventListener() {},
    });
    const contenedor = document.createElement("div");
    document.body.appendChild(contenedor);
    try {
      const { unmount } = render(
        <ProveedorAccionesHeader contenedor={contenedor}>
          <MenuLateral modo="riel" titulo="Administración">
            {() => <button type="button">Sección 1</button>}
          </MenuLateral>
        </ProveedorAccionesHeader>,
      );

      const mobileTrigger = within(contenedor).getByLabelText("Abrir menú móvil");
      mobileTrigger.style.display = "grid";
      mobileTrigger.focus();
      fireEvent.click(mobileTrigger);

      const aside = screen.getByLabelText("Administración");
      expect(aside).toHaveAttribute("data-expandido", "true");
      expect(document.body.style.overflow).toBe("hidden");

      const botones = within(aside).getAllByRole("button");
      const primero = botones[0];
      const ultimo = botones[botones.length - 1];
      expect(primero).toHaveFocus();

      fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
      expect(ultimo).toHaveFocus();

      fireEvent.keyDown(document, { key: "Tab" });
      expect(primero).toHaveFocus();

      fireEvent.keyDown(document, { key: "Escape" });
      expect(aside).toHaveAttribute("data-colapsado", "true");
      expect(document.body.style.overflow).toBe("");
      expect(mobileTrigger).toHaveFocus();

      unmount();
    } finally {
      window.matchMedia = matchOriginal;
      document.body.style.overflow = "";
      contenedor.remove();
    }
  });

  it("conserva overflow hidden y no roba foco si hay otro modal activo al cerrar (F7)", async () => {
    const otroModal = document.createElement("div");
    otroModal.setAttribute("role", "dialog");
    otroModal.setAttribute("aria-modal", "true");
    const botonModal = document.createElement("button");
    botonModal.textContent = "Aceptar";
    otroModal.appendChild(botonModal);
    document.body.appendChild(otroModal);
    try {
      renderMenu();
      const trigger = screen.getByRole("button", { name: "Abrir menú de navegación" });
      fireEvent.click(trigger);
      expect(document.body.style.overflow).toBe("hidden");

      botonModal.focus();
      fireEvent.click(screen.getByRole("button", { name: "Cerrar menú" }));

      await waitFor(() => expect(screen.queryByLabelText("Navegación")).toBeNull());
      expect(document.body.style.overflow).toBe("hidden");
      expect(botonModal).toHaveFocus();
    } finally {
      otroModal.remove();
      document.body.style.overflow = "";
    }
  });

  it("en la variante admin de escritorio usa el control de expansión personalizado y conserva foco/escape", () => {
    const contenedor = document.createElement("div");
    document.body.appendChild(contenedor);
    const { unmount } = render(
      <ProveedorAccionesHeader contenedor={contenedor}>
        <MenuLateral modo="riel" variante="admin" titulo="Administración" perfilNombre="Ana Pérez" perfilRol="Administrador">
          {({ expandido }) => <button type="button">{expandido ? "Vista expandida" : "Vista compacta"}</button>}
        </MenuLateral>
      </ProveedorAccionesHeader>,
    );

    const aside = screen.getByLabelText("Administración");
    const control = screen.getByRole("button", { name: "Expandir menú lateral" });
    expect(screen.queryByRole("button", { name: "Abrir menú de navegación" })).toBeNull();
    expect(control).toHaveAttribute("aria-expanded", "false");
    expect(control).toHaveAttribute("aria-controls", aside.id);
    expect(screen.getByText("Vista compacta")).toBeVisible();

    control.focus();
    fireEvent.click(control);

    expect(aside).toHaveAttribute("data-expandido", "true");
    expect(screen.getByText("Vista expandida")).toBeVisible();
    const cerrar = within(aside).getByRole("button", { name: "Cerrar menú", expanded: true });
    expect(cerrar).toHaveAttribute("aria-controls", aside.id);

    fireEvent.click(cerrar);
    expect(aside).toHaveAttribute("data-colapsado", "true");
    expect(screen.getByRole("button", { name: "Expandir menú lateral" })).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Expandir menú lateral" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(aside).toHaveAttribute("data-colapsado", "true");
    expect(screen.getByRole("button", { name: "Expandir menú lateral" })).toHaveFocus();

    unmount();
    contenedor.remove();
  });

  it("en la variante admin móvil abre el drawer con cabecera, perfil y cierre por X", async () => {
    const matchOriginal = window.matchMedia;
    window.matchMedia = (query) => ({
      matches: query === "(max-width: 900px)",
      media: query,
      addEventListener() {},
      removeEventListener() {},
    });
    const contenedor = document.createElement("div");
    document.body.appendChild(contenedor);
    try {
      const { unmount } = render(
        <ProveedorAccionesHeader contenedor={contenedor}>
          <MenuLateral modo="riel" variante="admin" titulo="Administración" perfilNombre="Ana Pérez" perfilRol="Administrador">
            {() => <button type="button">Inicio</button>}
          </MenuLateral>
        </ProveedorAccionesHeader>,
      );

      const mobileTrigger = within(contenedor).getByLabelText("Abrir menú móvil");
      mobileTrigger.style.display = "grid";
      mobileTrigger.focus();
      fireEvent.click(mobileTrigger);

      const aside = screen.getByLabelText("Administración");
      expect(aside).toHaveAttribute("data-expandido", "true");
      const menus = within(aside).getAllByText("Menú");
      expect(menus).toHaveLength(2); // railTituloMovil (<=40rem) + railTitle brand (tablet/desktop), alternados por CSS
      expect(within(aside).queryByText("AP")).toBeNull();
      expect(within(aside).queryByText("Ana Pérez")).toBeNull();
      expect(within(aside).queryByText("Administrador")).toBeNull();

      const cerrarX = within(aside).getAllByLabelText("Cerrar menú").find((btn) => !btn.hasAttribute("aria-expanded"));
      expect(cerrarX).toBeTruthy();
      fireEvent.click(cerrarX);

      await waitFor(() => expect(aside).toHaveAttribute("data-colapsado", "true"));
      expect(mobileTrigger).toHaveFocus();
      unmount();
    } finally {
      window.matchMedia = matchOriginal;
      document.body.style.overflow = "";
      contenedor.remove();
    }
  });

  it("en la variante escribano usa el control de expansión sin isotipo y conserva título/descripción", () => {
    render(
      <MenuLateral modo="riel" variante="escribano" titulo="Escribanía" descripcion="Ana · Escribano">
        {({ expandido }) => <span>{expandido ? "Abierto" : "Cerrado"}</span>}
      </MenuLateral>,
    );

    const aside = screen.getByLabelText("Escribanía");
    const control = screen.getByRole("button", { name: "Expandir menú lateral" });
    expect(screen.queryByRole("button", { name: "Abrir menú de navegación" })).toBeNull();
    expect(control).toHaveAttribute("aria-expanded", "false");
    expect(control).toHaveAttribute("aria-controls", aside.id);
    expect(screen.getByText("Cerrado")).toBeVisible();

    control.focus();
    fireEvent.click(control);
    expect(aside).toHaveAttribute("data-expandido", "true");
    expect(screen.getByText("Escribanía")).toBeVisible();
    expect(screen.getByText("Ana · Escribano")).toBeVisible();
    expect(screen.getByText("Abierto")).toBeVisible();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(aside).toHaveAttribute("data-colapsado", "true");
    expect(screen.getByRole("button", { name: "Expandir menú lateral" })).toHaveFocus();
  });
});
