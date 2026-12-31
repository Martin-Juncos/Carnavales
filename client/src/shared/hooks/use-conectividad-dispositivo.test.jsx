import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useConectividadDispositivo } from "./use-conectividad-dispositivo.js";

let enLinea = true;

beforeEach(() => {
  enLinea = true;
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => enLinea);
});

afterEach(() => {
  vi.restoreAllMocks();
});

test("refleja el estado inicial de navigator.onLine", () => {
  enLinea = false;
  const { result } = renderHook(() => useConectividadDispositivo());
  expect(result.current.enLinea).toBe(false);
});

test("se actualiza al desconectar y reconectar sin intervalos", () => {
  const setIntervalSpy = vi.spyOn(window, "setInterval");
  const { result } = renderHook(() => useConectividadDispositivo());
  expect(result.current.enLinea).toBe(true);
  expect(setIntervalSpy).not.toHaveBeenCalled();

  enLinea = false;
  act(() => { window.dispatchEvent(new Event("offline")); });
  expect(result.current.enLinea).toBe(false);

  enLinea = true;
  act(() => { window.dispatchEvent(new Event("online")); });
  expect(result.current.enLinea).toBe(true);
});
