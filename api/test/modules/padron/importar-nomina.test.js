import test from "node:test";
import assert from "node:assert/strict";
import { normalizarImportacion } from "../../../src/modules/padron/importar-nomina.js";

const id = "10000000-0000-0000-0000-000000000027";
const datos = () => ({ operationId: id, versionId: id, huellaArchivo: "a".repeat(64), confirmar: true,
  items: [{ nombre: "Ana", tipoSujeto: "PERSONA", rubroIds: [id], integrantes: [], revisado: true, origen: "Página 1" }] });

test("importación exige revisión explícita y confirmación", () => {
  const entrada = datos();
  entrada.items[0].revisado = false;
  assert.throws(() => normalizarImportacion(entrada), /revis/i);
  assert.throws(() => normalizarImportacion({ ...datos(), confirmar: false }), /confirm/i);
});

test("importación no acepta tipos inventados ni identificadores inválidos", () => {
  const entrada = datos();
  entrada.items[0].tipoSujeto = "SOLISTA";
  assert.throws(() => normalizarImportacion(entrada), /tipo/i);
  assert.throws(() => normalizarImportacion({ ...datos(), operationId: "ayer" }), /identificador/i);
});

test("normaliza para idempotencia y no recibe especialidades decididas por el cliente", () => {
  const entrada = datos();
  entrada.items[0].nombre = " Ana ";
  entrada.items[0].especialidadIds = [id];
  const resultado = normalizarImportacion(entrada);
  assert.equal(resultado.items[0].nombre, "Ana");
  assert.equal(resultado.items[0].especialidadIds, undefined);
});
