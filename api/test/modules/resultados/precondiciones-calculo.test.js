import assert from "node:assert/strict";
import test from "node:test";
import { analizarEstructuraCalculo } from "../../../src/modules/resultados/precondiciones-calculo.js";

test("acepta una estructura de carro fija general con sujeto consistente", () => {
  const rubros = [
    {
      id: "carro",
      padreId: null,
      tipoSujeto: "CARRO",
      modalidadCalculo: "FIJO_GENERAL",
      sumaAComparsa: true,
      reinaInfantil: false,
    },
    {
      id: "diseno",
      padreId: "carro",
      tipoSujeto: "CARRO",
      modalidadCalculo: null,
      sumaAComparsa: true,
      reinaInfantil: false,
    },
  ];

  assert.deepEqual(analizarEstructuraCalculo(rubros).hallazgos, []);
});

test("marca como selección pendiente una estructura de carro que no es fija general", () => {
  const rubros = [{
    id: "carro",
    padreId: null,
    tipoSujeto: "CARRO",
    modalidadCalculo: "FIJO_INDIVIDUAL",
    sumaAComparsa: true,
    reinaInfantil: false,
  }];

  assert.deepEqual(analizarEstructuraCalculo(rubros).hallazgos, [
    { codigo: "seleccion_pendiente", rubroId: "carro" },
  ]);
});

test("marca como selección pendiente una carroza contribuyente con sujeto descendiente incompatible", () => {
  const rubros = [
    {
      id: "carroza",
      padreId: null,
      tipoSujeto: "CARROZA_REINA",
      modalidadCalculo: "FIJO_GENERAL",
      sumaAComparsa: true,
      reinaInfantil: false,
    },
    {
      id: "detalle",
      padreId: "carroza",
      tipoSujeto: "PERSONA",
      modalidadCalculo: null,
      sumaAComparsa: true,
      reinaInfantil: false,
    },
  ];

  assert.deepEqual(analizarEstructuraCalculo(rubros).hallazgos, [
    { codigo: "seleccion_pendiente", rubroId: "carroza" },
  ]);
});

test("marca como incompleta una jerarquía cuyo subrubro no encuentra su padre", () => {
  const rubros = [{
    id: "hijo",
    padreId: "inexistente",
    tipoSujeto: "PERSONA",
    modalidadCalculo: null,
    sumaAComparsa: false,
    reinaInfantil: false,
  }];

  assert.deepEqual(analizarEstructuraCalculo(rubros).hallazgos, [
    { codigo: "filas_incompletas", rubroId: "hijo" },
  ]);
});

test("marca como incompleto un rubro de categoría infantil que suma a comparsa", () => {
  const rubros = [{
    id: "infantil",
    padreId: null,
    tipoSujeto: "PERSONA",
    modalidadCalculo: "FIJO_INDIVIDUAL",
    sumaAComparsa: true,
    reinaInfantil: false,
    categoriaEsInfantil: true,
  }];

  assert.deepEqual(analizarEstructuraCalculo(rubros).hallazgos, [
    { codigo: "filas_incompletas", rubroId: "infantil" },
  ]);
});
