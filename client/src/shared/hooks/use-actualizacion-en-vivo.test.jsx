/*
 * Pruebas del hook de actualización en vivo: el pulso sube con el intervalo solo con la pestaña
 * visible y con conexión, sube al volver a la pestaña o al reconectar, y no sube en pausa.
 */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useActualizacionEnVivo } from "./use-actualizacion-en-vivo.js";

let visibilidad = "visible";
let enLinea = true;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-02-10T21:00:00Z"));
  visibilidad = "visible";
  enLinea = true;
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibilidad);
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => enLinea);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test("el pulso sube en cada intervalo mientras la pestaña está visible", () => {
  const { result } = renderHook(() => useActualizacionEnVivo({ intervaloMs: 5000 }));
  expect(result.current.pulso).toBe(0);

  act(() => { vi.advanceTimersByTime(5000); });
  expect(result.current.pulso).toBe(1);
  act(() => { vi.advanceTimersByTime(5000); });
  expect(result.current.pulso).toBe(2);
});

test("con la pestaña oculta no pide datos, y al volver pide en el acto", () => {
  const { result } = renderHook(() => useActualizacionEnVivo({ intervaloMs: 5000 }));
  visibilidad = "hidden";
  act(() => { vi.advanceTimersByTime(15000); });
  expect(result.current.pulso).toBe(0);

  visibilidad = "visible";
  act(() => { document.dispatchEvent(new Event("visibilitychange")); });
  expect(result.current.pulso).toBe(1);
});

test("sin conexión no pide datos; al reconectar avisa y pide en el acto", () => {
  const { result } = renderHook(() => useActualizacionEnVivo({ intervaloMs: 5000 }));
  enLinea = false;
  act(() => { window.dispatchEvent(new Event("offline")); });
  expect(result.current.enLinea).toBe(false);
  act(() => { vi.advanceTimersByTime(15000); });
  expect(result.current.pulso).toBe(0);

  enLinea = true;
  act(() => { window.dispatchEvent(new Event("online")); });
  expect(result.current.enLinea).toBe(true);
  expect(result.current.pulso).toBe(1);
});

test("en pausa no sube el pulso", () => {
  const { result, rerender } = renderHook(({ pausado }) => useActualizacionEnVivo({ intervaloMs: 5000, pausado }), {
    initialProps: { pausado: true },
  });
  act(() => { vi.advanceTimersByTime(15000); });
  expect(result.current.pulso).toBe(0);

  rerender({ pausado: false });
  act(() => { vi.advanceTimersByTime(5000); });
  expect(result.current.pulso).toBe(1);
});
