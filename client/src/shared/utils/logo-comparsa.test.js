import { describe, expect, it } from "vitest";
import { esLogoDataUrlSeguro } from "./logo-comparsa.js";

describe("esLogoDataUrlSeguro", () => {
  it("acepta data URLs base64 de png, jpeg y webp", () => {
    expect(esLogoDataUrlSeguro("data:image/png;base64,iVBORw0KGgo=")).toBe(true);
    expect(esLogoDataUrlSeguro("data:image/jpeg;base64,/9j/4AAQSkZJRg==")).toBe(true);
    expect(esLogoDataUrlSeguro("data:image/webp;base64,UklGRg==")).toBe(true);
  });

  it("rechaza svg, esquemas peligrosos y valores mal formados", () => {
    expect(esLogoDataUrlSeguro("data:image/svg+xml;base64,PHN2Zz4=")).toBe(false);
    expect(esLogoDataUrlSeguro("data:image/png;utf8,<script>alert(1)</script>")).toBe(false);
    expect(esLogoDataUrlSeguro("javascript:alert(1)")).toBe(false);
    expect(esLogoDataUrlSeguro("https://ejemplo.com/logo.png")).toBe(false);
    expect(esLogoDataUrlSeguro(null)).toBe(false);
    expect(esLogoDataUrlSeguro("")).toBe(false);
  });
});
