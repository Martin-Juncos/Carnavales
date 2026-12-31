import { render, screen } from "@testing-library/react";
import { createRef, useState } from "react";
import { createPortal } from "react-dom";
import { describe, expect, it } from "vitest";
import { ProveedorAccionesHeader, useAccionesHeader } from "../../shared/layout/acciones-header.jsx";
import { AppHeader } from "./AppHeader.jsx";

function AccionDelPortal() {
  const contenedor = useAccionesHeader();
  return contenedor ? createPortal(<button type="button">Abrir menú móvil</button>, contenedor) : null;
}

function AnfitrionConPortal() {
  const [contenedor, setContenedor] = useState(null);
  return (
    <ProveedorAccionesHeader contenedor={contenedor}>
      <AppHeader
        titulo="Panel de control"
        nombre="Ana"
        rol="Administrador"
        contenedorAcciones={setContenedor}
      />
      <AccionDelPortal />
    </ProveedorAccionesHeader>
  );
}

describe("AppHeader", () => {
  it("mantiene el isotipo decorativo a la izquierda de la identidad institucional", () => {
    render(<AppHeader titulo="Panel de administración" tituloId="vista-titulo" />);

    const cabecera = screen.getByRole("banner");
    const lead = cabecera.firstElementChild;
    const isotipo = lead.querySelector("img");
    const identidad = screen.getByText("Carnavales Goyanos 2027");

    expect(lead.firstElementChild).toBe(isotipo);
    expect(isotipo).toHaveAttribute("aria-hidden", "true");
    expect(isotipo).toHaveAttribute("alt", "");
    expect(isotipo.compareDocumentPosition(identidad) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Panel de administración" })).toHaveAttribute("id", "vista-titulo");
  });

  it("conserva subtítulo y acciones existentes sin obligar nombre, rol ni contexto", () => {
    render(
      <AppHeader
        titulo="Recepción de planillas"
        subtitulo="Noche 1 · Comparsas activas"
        acciones={<button type="button">Actualizar</button>}
      />,
    );

    expect(screen.getByText("Recepción de planillas")).toBeTruthy();
    expect(screen.getByText("Noche 1 · Comparsas activas")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Actualizar" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /isotipo/i })).toBeNull();
  });

  it("muestra nombre y rol del usuario sin duplicarlos", () => {
    render(<AppHeader titulo="Vista" nombre="Ana Pérez" rol="Escribano" />);

    const nombre = screen.getByText("Ana Pérez");
    const rol = screen.getByText("Escribano");
    const usuario = nombre.parentElement;
    expect(usuario).toBe(rol.parentElement);
    expect(usuario.textContent).toContain("Ana Pérez");
    expect(usuario.textContent).toContain("Escribano");
    expect(screen.getAllByText("Ana Pérez")).toHaveLength(1);
    expect(screen.getAllByText("Escribano")).toHaveLength(1);
  });

  it("admite información contextual y permite ocultar o reemplazar la identidad", () => {
    const { rerender } = render(
      <AppHeader
        titulo="Vista"
        identidad={null}
        contexto={<span>Noche 2 · Sin conexión</span>}
      />,
    );

    expect(screen.queryByText("Carnavales Goyanos 2027")).toBeNull();
    expect(screen.getByText("Noche 2 · Sin conexión")).toBeTruthy();

    rerender(<AppHeader titulo="Vista" identidad="Carnavales Goyanos" />);
    expect(screen.getByText("Carnavales Goyanos")).toBeTruthy();
  });

  it("aloja el portal de ProveedorAccionesHeader sin perder identidad, isotipo, nombre ni rol", () => {
    render(<AnfitrionConPortal />);

    const cabecera = screen.getByRole("banner");
    const slot = cabecera.querySelector(".app-header-actions");
    expect(slot).toBeTruthy();
    expect(slot.contains(screen.getByRole("button", { name: "Abrir menú móvil" }))).toBe(true);
    expect(cabecera.querySelector("img")).toBeTruthy();
    expect(screen.getByText("Carnavales Goyanos 2027")).toBeVisible();
    const nombre = screen.getByText("Ana");
    const rol = screen.getByText("Administrador");
    expect(nombre.parentElement).toBe(rol.parentElement);
    expect(screen.getByRole("heading", { level: 2, name: "Panel de control" })).toBeVisible();
  });

  it("admite ref de objeto y conserva las acciones pasadas por prop", () => {
    const contenedor = createRef();
    render(
      <AppHeader
        titulo="Vista"
        acciones={<button type="button">Actualizar</button>}
        contenedorAcciones={contenedor}
      />,
    );

    expect(contenedor.current).toBeTruthy();
    expect(contenedor.current.classList.contains("app-header-actions")).toBe(true);
    expect(contenedor.current.contains(screen.getByRole("button", { name: "Actualizar" }))).toBe(true);
  });

  it("en variante global conserva isotipo, identidad como h1 y el contenedor de acciones", () => {
    const contenedor = createRef();
    render(
      <AppHeader
        variante="global"
        titulo="Carnavales Goyanos 2027"
        identidad={null}
        tituloComoH1
        nombre="Ana"
        rol="Administrador"
        contenedorAcciones={contenedor}
      />,
    );

    const cabecera = screen.getByRole("banner");
    expect(cabecera.firstElementChild.firstElementChild.tagName).toBe("IMG");
    expect(screen.getByRole("heading", { level: 1, name: "Carnavales Goyanos 2027" })).toBe(cabecera.querySelector("h1"));
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
    const nombre = screen.getByText("Ana");
    const rol = screen.getByText("Administrador");
    expect(nombre.parentElement).toBe(rol.parentElement);
    expect(contenedor.current.classList.contains("app-header-actions")).toBe(true);
  });

  it("en variante global compacta aplica clases exclusivas y aloja acciones izquierda y derecha", () => {
    const acciones = createRef();
    const accionesIzq = createRef();
    const { rerender } = render(
      <AppHeader
        variante="global"
        titulo="Carnavales Goyanos 2027"
        identidad={null}
        tituloComoH1
        nombre="Ana"
        rol="Administrador"
        compacto
        contenedorAcciones={acciones}
        contenedorAccionesIzquierda={accionesIzq}
      />,
    );

    const cabecera = screen.getByRole("banner");
    expect(cabecera.className).toMatch(/globalCompacto/);
    expect(cabecera.querySelector("img")?.className).toMatch(/logotipoCompacto/);
    expect(accionesIzq.current).toBeTruthy();
    expect(accionesIzq.current.classList.contains("app-header-actions-left")).toBe(true);
    expect(acciones.current).toBeTruthy();
    expect(acciones.current.classList.contains("app-header-actions")).toBe(true);
    expect(screen.getByText("Ana")).toBeVisible();
    expect(screen.getByText("Administrador")).toBeVisible();

    rerender(
      <AppHeader
        variante="global"
        titulo="Carnavales Goyanos 2027"
        identidad={null}
        tituloComoH1
        nombre="Ana"
        rol="Administrador"
        compacto={false}
        contenedorAcciones={acciones}
        contenedorAccionesIzquierda={accionesIzq}
      />,
    );
    expect(screen.getByRole("banner").className).not.toMatch(/globalCompacto/);
    expect(screen.getByRole("banner").querySelector("img")?.className).not.toMatch(/logotipoCompacto/);
  });
});
