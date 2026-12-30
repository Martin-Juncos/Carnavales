import assert from "node:assert/strict";
import test from "node:test";
import {
  contrasteWcag,
  esColorHexValido,
  generarPaletaComparsa,
  normalizarColorHex,
  variablesEstiloComparsa,
} from "../../src/shared/theme/paleta-comparsa.js";

const COLORES_EXTREMOS = [
  "#ffff00",
  "#ffffff",
  "#000000",
  "#00e5ff",
  "#808080",
  "#1a237e",
  "#e91e63",
  "#ff5722",
  "#8bc34a",
];

test("valida y normaliza colores hexadecimales", () => {
  assert.equal(esColorHexValido("#1A73E8"), true);
  assert.equal(esColorHexValido("1A73E8"), false);
  assert.equal(esColorHexValido("#fff"), false);
  assert.equal(normalizarColorHex(" #1A73E8 "), "#1a73e8");
  assert.equal(normalizarColorHex("rojo"), null);
});

test("garantiza contraste WCAG AA en header y acentos para colores extremos en modo claro y oscuro", () => {
  for (const oscuro of [false, true]) {
    const superficie = oscuro ? "#000000" : "#ffffff";
    for (const color of COLORES_EXTREMOS) {
      const paleta = generarPaletaComparsa(color, { oscuro });
      assert.ok(paleta, `Paleta generada para ${color}`);

      assert.ok(
        contrasteWcag(paleta.headerBg, paleta.headerFg) >= 4.5,
        `Contraste headerBg/headerFg >= 4.5 para ${color} (oscuro=${oscuro})`,
      );
      assert.ok(
        contrasteWcag(paleta.headerBgEnd, paleta.headerFg) >= 4.5,
        `Contraste headerBgEnd/headerFg >= 4.5 para ${color} (oscuro=${oscuro})`,
      );
      assert.ok(
        contrasteWcag(paleta.headerBg, paleta.headerSubFg) >= 4.5,
        `Contraste headerBg/headerSubFg >= 4.5 para ${color} (oscuro=${oscuro})`,
      );
      assert.ok(
        contrasteWcag(paleta.accent, superficie) >= 3.0,
        `Contraste accent/superficie >= 3.0 para ${color} (oscuro=${oscuro})`,
      );
      assert.ok(
        contrasteWcag(paleta.accent, paleta.accentFg) >= 4.5,
        `Contraste accent/accentFg >= 4.5 para ${color} (oscuro=${oscuro})`,
      );
    }
  }
});

test("variablesEstiloComparsa devuelve objeto vacío cuando no hay color y nunca sobreescribe colores semánticos", () => {
  assert.deepEqual(variablesEstiloComparsa(null), {});
  assert.deepEqual(variablesEstiloComparsa("invalido"), {});

  const vars = variablesEstiloComparsa("#1a73e8");
  assert.ok(vars["--comparsa-header-bg"]);
  assert.ok(vars["--comparsa-header-fg"]);
  assert.ok(vars["--color-jurado-accent"]);
  assert.equal("--color-jurado-success" in vars, false);
  assert.equal("--color-jurado-warning" in vars, false);
  assert.equal("--color-jurado-danger" in vars, false);
});
