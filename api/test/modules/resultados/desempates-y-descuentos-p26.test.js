import assert from "node:assert/strict";
import test from "node:test";
import { calcularResultados2027V23 } from "../../../src/modules/resultados/resultados.engine.js";

const parametrosBase = {
  categoriasGenerales: ["PRIMERA"],
  escenarioC1: { seleccionNominado: "MEJOR_POR_NOCHE", acumulacionIndividuales: "PROMEDIO_NOCHES" },
  criterioDesempateGenerales: "NETO",
};

test("P26-127: desempate de campeona por generales NETO incluye Batería e ingreso/salida sin duplicar descuentos en el total", () => {
  const rubros = [
    { id: "r-bat", codigo: "bateria", padreId: null, modalidadCalculo: "FIJO_GENERAL", sumaAComparsa: true, evaluable: true, tipoSujeto: "BATERIA" },
    { id: "r-mus", codigo: "grupo_musical", padreId: null, modalidadCalculo: "FIJO_GENERAL", sumaAComparsa: true, evaluable: true, tipoSujeto: "BANDA_MUSICAL" },
    { id: "r-reina", codigo: "reina_de_comparsa", padreId: null, modalidadCalculo: "FIJO_INDIVIDUAL", sumaAComparsa: true, evaluable: true, tipoSujeto: "PERSONA" },
  ];
  const comparsas = [
    { id: "c-alfa", categoria: "PRIMERA" },
    { id: "c-beta", categoria: "PRIMERA" },
  ];
  const sujetos = [
    { id: "s-ba", comparsaId: "c-alfa", tipoSujeto: "BATERIA" },
    { id: "s-ma", comparsaId: "c-alfa", tipoSujeto: "BANDA_MUSICAL" },
    { id: "s-ra", comparsaId: "c-alfa", tipoSujeto: "PERSONA" },
    { id: "s-bb", comparsaId: "c-beta", tipoSujeto: "BATERIA" },
    { id: "s-mb", comparsaId: "c-beta", tipoSujeto: "BANDA_MUSICAL" },
    { id: "s-rb", comparsaId: "c-beta", tipoSujeto: "PERSONA" },
  ];
  const noches = ["n1"];
  // Alfa: gen bruto = 5 + 5 = 10; ind = 4; desc Batería = 1; desc ingreso = 1 -> gen neto = 8, total = 12 (NO 11).
  // Beta: gen bruto = 4 + 4 = 8; ind = 4; sin descuentos -> gen neto = 8, total = 12.
  // Empatan en total = 12 Y en generales NETO = 8 -> debe quedar empate pendiente para COC (NO ganar Alfa por bruto).
  const puntajes = [
    { filaId: "f1", nocheId: "n1", rubroVersionId: "r-bat", sujetoId: "s-ba", valor: 5, noPresentado: false },
    { filaId: "f2", nocheId: "n1", rubroVersionId: "r-mus", sujetoId: "s-ma", valor: 5, noPresentado: false },
    { filaId: "f3", nocheId: "n1", rubroVersionId: "r-reina", sujetoId: "s-ra", valor: 4, noPresentado: false },
    { filaId: "f4", nocheId: "n1", rubroVersionId: "r-bat", sujetoId: "s-bb", valor: 4, noPresentado: false },
    { filaId: "f5", nocheId: "n1", rubroVersionId: "r-mus", sujetoId: "s-mb", valor: 4, noPresentado: false },
    { filaId: "f6", nocheId: "n1", rubroVersionId: "r-reina", sujetoId: "s-rb", valor: 4, noPresentado: false },
  ];
  const penalizaciones = [
    { comparsaId: "c-alfa", tipo: "EXCESO_SHOW_BATERIA", rubroVersionId: "r-bat", puntosDescuento: 1 },
    { comparsaId: "c-alfa", tipo: "RETRASO_INGRESO", puntosDescuento: 1 },
  ];

  const resNeto = calcularResultados2027V23({ comparsas, sujetos, rubros, puntajes, noches, penalizaciones, parametros: parametrosBase });
  const alfa = resNeto.resultadosComparsa.find((c) => c.comparsaId === "c-alfa");
  const beta = resNeto.resultadosComparsa.find((c) => c.comparsaId === "c-beta");

  assert.equal(alfa.puntajeTotal, 12);
  assert.equal(beta.puntajeTotal, 12);
  assert.equal(alfa.detalle.generalesBruto, 10);
  assert.equal(alfa.detalle.generalesNeto, 9);
  assert.equal(alfa.detalle.generalesDesempateNeto, 8);
  assert.equal(beta.detalle.generalesDesempateNeto, 8);
  assert.equal(resNeto.empates.some((e) => e.ambito === "COMPARSA"), true);

  // Con criterio BRUTO sí gana Alfa por 10 vs 8 en generales brutos.
  const resBruto = calcularResultados2027V23({
    comparsas,
    sujetos,
    rubros,
    puntajes,
    noches,
    penalizaciones,
    parametros: { ...parametrosBase, criterioDesempateGenerales: "BRUTO" },
  });
  const alfaBruto = resBruto.resultadosComparsa.find((c) => c.comparsaId === "c-alfa");
  assert.equal(alfaBruto.posicion, 1);
  assert.equal(alfaBruto.empatado, false);
});

test("P26-128: Batería 8 con descuento 10 y Música 15 dejan 15 generales (no 13) y conservan descuento nominal 10", () => {
  const rubros = [
    { id: "r-bat", codigo: "bateria", padreId: null, modalidadCalculo: "FIJO_GENERAL", sumaAComparsa: true, evaluable: true, tipoSujeto: "BATERIA" },
    { id: "r-mus", codigo: "grupo_musical", padreId: null, modalidadCalculo: "FIJO_GENERAL", sumaAComparsa: true, evaluable: true, tipoSujeto: "BANDA_MUSICAL" },
  ];
  const comparsas = [{ id: "c1", categoria: "PRIMERA" }];
  const sujetos = [
    { id: "s-b", comparsaId: "c1", tipoSujeto: "BATERIA" },
    { id: "s-m", comparsaId: "c1", tipoSujeto: "BANDA_MUSICAL" },
  ];
  const noches = ["n1"];
  const puntajes = [
    { filaId: "fb1", nocheId: "n1", rubroVersionId: "r-bat", sujetoId: "s-b", valor: 4, noPresentado: false },
    { filaId: "fb2", nocheId: "n1", rubroVersionId: "r-bat", sujetoId: "s-b", valor: 4, noPresentado: false },
    { filaId: "fm1", nocheId: "n1", rubroVersionId: "r-mus", sujetoId: "s-m", valor: 5, noPresentado: false },
    { filaId: "fm2", nocheId: "n1", rubroVersionId: "r-mus", sujetoId: "s-m", valor: 5, noPresentado: false },
    { filaId: "fm3", nocheId: "n1", rubroVersionId: "r-mus", sujetoId: "s-m", valor: 5, noPresentado: false },
  ];
  const penalizaciones = [
    { comparsaId: "c1", tipo: "EXCESO_SHOW_BATERIA", rubroVersionId: "r-bat", puntosDescuento: 10 },
  ];

  const res = calcularResultados2027V23({ comparsas, sujetos, rubros, puntajes, noches, penalizaciones, parametros: parametrosBase });
  const c1 = res.resultadosComparsa[0];
  assert.equal(c1.detalle.generalesBruto, 23);
  assert.equal(c1.descuentoRubros, 10);
  assert.equal(c1.detalle.generalesNeto, 15);
  assert.equal(c1.puntajeTotal, 15);
});
