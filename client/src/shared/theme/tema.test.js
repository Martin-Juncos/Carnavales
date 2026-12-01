import { describe, expect, it } from "vitest";
import {
  ATRIBUTO_TEMA,
  CLAVE_TEMA,
  TEMA_CLARO,
  TEMA_OSCURO,
  aplicarTema,
  esTemaValido,
  guardarTema,
  leerTemaAlmacenado,
  normalizarTema,
  temaAlterno,
  temaInicial,
} from "./tema.js";

function crearRaiz() {
  return {
    atributos: {},
    style: {},
    setAttribute(nombre, valor) {
      this.atributos[nombre] = valor;
    },
  };
}

describe("tema", () => {
  it("reconoce únicamente los temas soportados", () => {
    expect(esTemaValido(TEMA_CLARO)).toBe(true);
    expect(esTemaValido(TEMA_OSCURO)).toBe(true);
    expect(esTemaValido("auto")).toBe(false);
    expect(esTemaValido(undefined)).toBe(false);
  });

  it("usa el tema guardado cuando es válido", () => {
    expect(temaInicial({ almacenado: TEMA_OSCURO, prefiereOscuro: false })).toBe(TEMA_OSCURO);
    expect(temaInicial({ almacenado: TEMA_CLARO, prefiereOscuro: true })).toBe(TEMA_CLARO);
  });

  it("cae a la preferencia del sistema y luego al modo claro", () => {
    expect(temaInicial({ almacenado: null, prefiereOscuro: true })).toBe(TEMA_OSCURO);
    expect(temaInicial({ almacenado: "invalido", prefiereOscuro: false })).toBe(TEMA_CLARO);
  });

  it("alterna entre claro y oscuro", () => {
    expect(temaAlterno(TEMA_CLARO)).toBe(TEMA_OSCURO);
    expect(temaAlterno(TEMA_OSCURO)).toBe(TEMA_CLARO);
    expect(temaAlterno("invalido")).toBe(TEMA_CLARO);
  });

  it("normaliza valores desconocidos al modo claro", () => {
    expect(normalizarTema(TEMA_OSCURO)).toBe(TEMA_OSCURO);
    expect(normalizarTema("otro")).toBe(TEMA_CLARO);
  });

  it("aplica el tema en el atributo compartido del documento", () => {
    const raiz = crearRaiz();
    aplicarTema(TEMA_OSCURO, raiz);

    expect(raiz.atributos[ATRIBUTO_TEMA]).toBe(TEMA_OSCURO);
    expect(raiz.style.colorScheme).toBe("dark");
  });

  it("persiste y recupera el tema desde el almacenamiento", () => {
    const datos = new Map();
    const almacenamiento = {
      getItem: (clave) => datos.get(clave) ?? null,
      setItem: (clave, valor) => datos.set(clave, valor),
    };

    guardarTema(TEMA_OSCURO, almacenamiento);

    expect(datos.get(CLAVE_TEMA)).toBe(TEMA_OSCURO);
    expect(leerTemaAlmacenado(almacenamiento)).toBe(TEMA_OSCURO);
  });
});
