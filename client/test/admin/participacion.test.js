import assert from "node:assert/strict";
import test from "node:test";
import {
  aceptaNominacion,
  claveParticipacion,
  cuerpoNominacion,
  cuerpoSujetoComparsa,
  cupoNominados,
  jerarquiaRubros,
  participacionDesdePlanilla,
  sujetosDelTipo,
} from "../../src/features/admin/ediciones/participacion.js";

test("los subrubros se agrupan bajo su padre y no cuentan como raíz", () => {
  const { raices, hijosPorPadre } = jerarquiaRubros([
    { id: "h2", padreId: "padre", nombre: "Traje 2", orden: 2 },
    { id: "raiz", nombre: "Reina", orden: 1 },
    { id: "h1", padreId: "padre", nombre: "Traje 1", orden: 1 },
    { id: "padre", nombre: "Reina Infantil", orden: 3 },
  ]);

  assert.deepEqual(raices.map((r) => r.id), ["raiz", "padre"]);
  assert.deepEqual(hijosPorPadre.get("padre").map((r) => r.id), ["h1", "h2"]);
  assert.equal(hijosPorPadre.has("raiz"), false);
});

test("el cupo cuenta sujetos distintos, no filas por especialidad", () => {
  const filas = [
    { comparsaId: "c1", rubroId: "r1", sujetoId: "s1", especialidadId: "e1" },
    { comparsaId: "c1", rubroId: "r1", sujetoId: "s1", especialidadId: "e2" },
    { comparsaId: "c1", rubroId: "r1", sujetoId: "s2", especialidadId: "e1" },
    { comparsaId: "c2", rubroId: "r1", sujetoId: "s3", especialidadId: "e1" },
    { comparsaId: "c1", rubroId: "r2", sujetoId: "s4", especialidadId: "e1" },
  ];

  assert.deepEqual(cupoNominados({ filas, comparsaId: "c1", rubroId: "r1", maximo: 3 }), {
    cantidad: 2, maximo: 3, excedido: false,
  });
  assert.deepEqual(cupoNominados({ filas, comparsaId: "c1", rubroId: "r1", maximo: 2 }), {
    cantidad: 2, maximo: 2, excedido: true,
  });
  assert.deepEqual(cupoNominados({ filas, comparsaId: "c1", rubroId: "r1", maximo: null }), {
    cantidad: 2, maximo: null, excedido: false,
  });
});

test("la participación inicial sale de la planilla y ignora filas excluidas", () => {
  const claves = participacionDesdePlanilla([
    { comparsaId: "c1", rubroId: "r1", excluida: false },
    { comparsaId: "c1", rubroId: "r2", excluida: true },
    { comparsaId: "c2", rubroId: "r1" },
  ]);

  assert.equal(claves.has(claveParticipacion("c1", "r1")), true);
  assert.equal(claves.has(claveParticipacion("c1", "r2")), false);
  assert.equal(claves.has(claveParticipacion("c2", "r1")), true);
});

test("la nominación viaja como sujeto por rubro y especialidad, sin rol ni comparsa del cliente", () => {
  assert.deepEqual(cuerpoNominacion({ sujetoId: "s1", especialidadId: "e1", comparsaId: "c1", rol: "ADMIN" }), {
    sujetoId: "s1", especialidadId: "e1",
  });
});

test("una persona se crea con participante; el resto con nombre", () => {
  assert.deepEqual(cuerpoSujetoComparsa({ tipoSujeto: "PERSONA", participanteId: "p1", nombre: "Ana" }), {
    tipoSujeto: "PERSONA", participanteId: "p1",
  });
  assert.deepEqual(cuerpoSujetoComparsa({ tipoSujeto: "BATERIA", nombre: "Batería", participanteId: null }), {
    tipoSujeto: "BATERIA", nombre: "Batería",
  });
});

test("solo las hojas de tipo persona, pareja, grupo y los aleatorios admiten nominación manual", () => {
  assert.equal(aceptaNominacion({ tipoRubro: "ALEATORIO", tipoSujeto: "COMPARSA" }), true);
  assert.equal(aceptaNominacion({ tipoRubro: null, tipoSujeto: "PERSONA" }), true);
  assert.equal(aceptaNominacion({ tipoRubro: "NOMINATIVO", tipoSujeto: "COMPARSA" }), false);
  assert.equal(aceptaNominacion({ tipoRubro: null, tipoSujeto: "BATERIA" }), false);
});

test("los sujetos inactivos no se ofrecen como nominados", () => {
  const sujetos = [
    { id: "s1", tipoSujeto: "PERSONA", activo: true },
    { id: "s2", tipoSujeto: "PERSONA", activo: false },
    { id: "s3", tipoSujeto: "PAREJA" },
  ];
  assert.deepEqual(sujetosDelTipo(sujetos, "PERSONA").map((s) => s.id), ["s1"]);
});
