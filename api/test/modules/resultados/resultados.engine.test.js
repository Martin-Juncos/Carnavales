import assert from "node:assert/strict";
import test from "node:test";
import { calcularResultadosV1 } from "../../../src/modules/resultados/resultados.engine.js";
import { calcularResultadosV1 as servicio } from "../../../src/modules/resultados/resultados.js";

function entradas() {
  return {
    comparsas: [{id:"a",categoria:"PRIMERA"},{id:"b",categoria:"PRIMERA"}],
    sujetos: [{id:"sa",comparsaId:"a"},{id:"sb",comparsaId:"b"}],
    rubros: [{id:"r",evaluable:true,sumaAComparsa:true,tipoSujeto:"COMPARSA",tipoRubro:null}],
    puntajes: [{rubroVersionId:"r",sujetoId:"sa",valor:4},{rubroVersionId:"r",sujetoId:"sa",valor:3},
      {rubroVersionId:"r",sujetoId:"sb",valor:5}],
    penalizaciones: [], parametros:{maxCarrosComparsa:2,categoriasGenerales:["PRIMERA"]},
  };
}
test("el servicio conserva el export del motor y la suma artistica sin descarte", () => {
  assert.equal(servicio, calcularResultadosV1);
  assert.deepEqual(calcularResultadosV1(entradas()).resultadosComparsa.map(c => [c.comparsaId,c.puntajeTotal,c.posicion]),
    [["a",7,1],["b",5,2]]);
});
test("el motor es determinista y no modifica las entradas", () => {
  const datos=entradas(), copia=structuredClone(datos);
  const freeze=value => { if(value && typeof value==="object"){Object.values(value).forEach(freeze);Object.freeze(value);} };
  freeze(datos);
  assert.deepEqual(calcularResultadosV1(datos),calcularResultadosV1(datos));
  assert.deepEqual(datos,copia);
});
test("los padres suman hijos e ignoran notas manuales del padre", () => {
  const datos=entradas();datos.rubros[0].padreId="padre";
  datos.rubros.push({id:"padre",evaluable:true,sumaAComparsa:true,tipoSujeto:"COMPARSA"});
  datos.puntajes.push({rubroVersionId:"padre",sujetoId:"sa",valor:5});
  const salida=calcularResultadosV1(datos);
  assert.equal(salida.resultadosRubroSujeto.find(r=>r.rubroVersionId==="padre"&&r.sujetoId==="sa").puntajeArtistico,7);
  assert.equal(salida.resultadosComparsa[0].puntajeTotal,7);
});
test("un empate conserva ambos candidatos sin elegir ganador", () => {
  const datos=entradas();datos.puntajes=[{rubroVersionId:"r",sujetoId:"sa",valor:5},{rubroVersionId:"r",sujetoId:"sb",valor:5}];
  const salida=calcularResultadosV1(datos);
  assert.deepEqual(salida.resultadosComparsa.map(c=>[c.posicion,c.empatado]),[[1,true],[1,true]]);
  assert.deepEqual(salida.empates.find(e=>e.ambito==="COMPARSA").candidatosIds,["a","b"]);
});
test("las penalizaciones no producen totales negativos ni borran puntajes artisticos", () => {
  const datos=entradas();datos.penalizaciones=[{comparsaId:"a",tipo:"RETRASO_INGRESO",puntosDescuento:15}];
  const salida=calcularResultadosV1(datos);
  assert.equal(salida.resultadosComparsa.find(c=>c.comparsaId==="a").puntajeTotal,0);
  assert.equal(salida.resultadosRubroSujeto.find(r=>r.sujetoId==="sa").puntajeArtistico,7);
});

test("un padre con evaluable=false suma hijos y propaga EXCESO_SHOW_BATERIA de un subítem", () => {
  const datos = {
    comparsas: [{ id: "a", categoria: "PRIMERA" }, { id: "b", categoria: "PRIMERA" }],
    sujetos: [{ id: "sa", comparsaId: "a" }, { id: "sb", comparsaId: "b" }],
    rubros: [
      { id: "padre", evaluable: false, sumaAComparsa: true, tipoSujeto: "COMPARSA", tipoRubro: null },
      { id: "h1", padreId: "padre", evaluable: true, sumaAComparsa: true, tipoSujeto: "COMPARSA", tipoRubro: null },
      { id: "h2", padreId: "padre", evaluable: true, sumaAComparsa: true, tipoSujeto: "COMPARSA", tipoRubro: null },
    ],
    puntajes: [
      { rubroVersionId: "h1", sujetoId: "sa", valor: 5 },
      { rubroVersionId: "h2", sujetoId: "sa", valor: 4 },
      { rubroVersionId: "h1", sujetoId: "sb", valor: 4 },
      { rubroVersionId: "h2", sujetoId: "sb", valor: 3 },
    ],
    penalizaciones: [
      { comparsaId: "a", tipo: "EXCESO_SHOW_BATERIA", rubroVersionId: "h2", puntosDescuento: 2 },
    ],
    parametros: { maxCarrosComparsa: 2, categoriasGenerales: ["PRIMERA"] },
  };
  const salida = calcularResultadosV1(datos);
  const compA = salida.resultadosComparsa.find((c) => c.comparsaId === "a");
  const compB = salida.resultadosComparsa.find((c) => c.comparsaId === "b");
  assert.equal(compA.puntajeFijos, 7);
  assert.equal(compA.descuentoRubros, 2);
  assert.equal(compA.puntajeTotal, 7);
  assert.equal(compB.puntajeTotal, 7);
  assert.equal(salida.empates.find((e) => e.ambito === "COMPARSA")?.candidatosIds.length, 2);
  assert.equal(salida.empates.find((e) => e.ambito === "RUBRO" && e.rubroVersionId === "padre")?.candidatosIds.length, 2);
});

test("EXCESO_SHOW_BATERIA en rubro CARRO con dos carros se descuenta una sola vez", () => {
  const datos = {
    comparsas: [{ id: "a", categoria: "PRIMERA" }],
    sujetos: [{ id: "c1", comparsaId: "a" }, { id: "c2", comparsaId: "a" }],
    rubros: [{ id: "rc", evaluable: true, sumaAComparsa: true, tipoSujeto: "CARRO", tipoRubro: null }],
    puntajes: [
      { rubroVersionId: "rc", sujetoId: "c1", valor: 5 },
      { rubroVersionId: "rc", sujetoId: "c2", valor: 4 },
    ],
    penalizaciones: [
      { comparsaId: "a", tipo: "EXCESO_SHOW_BATERIA", rubroVersionId: "rc", puntosDescuento: 1.5 },
    ],
    parametros: { maxCarrosComparsa: 2, categoriasGenerales: ["PRIMERA"] },
  };
  const salida = calcularResultadosV1(datos);
  const compA = salida.resultadosComparsa[0];
  assert.equal(compA.descuentoRubros, 1.5);
  assert.equal(compA.puntajeCarros, 7.5);
  assert.equal(compA.puntajeTotal, 7.5);
});

test("puestosPremiados > 1 detecta empates en puestos 2 y 3 (p. ej. Reina y Princesas) y EXCESO_SHOW_BATERIA aplica sobre rubro padre", () => {
  const datos = {
    comparsas: [
      { id: "c1", categoria: "PRIMERA" },
      { id: "c2", categoria: "PRIMERA" },
      { id: "c3", categoria: "PRIMERA" },
      { id: "c4", categoria: "PRIMERA" },
    ],
    sujetos: [
      { id: "s1", comparsaId: "c1" },
      { id: "s2", comparsaId: "c2" },
      { id: "s3", comparsaId: "c3" },
      { id: "s4", comparsaId: "c4" },
    ],
    rubros: [
      { id: "reina", evaluable: true, sumaAComparsa: false, tipoSujeto: "PERSONA", tipoRubro: "NOMINATIVO", puestosPremiados: 3 },
      { id: "bat-padre", evaluable: false, sumaAComparsa: true, tipoSujeto: "COMPARSA", tipoRubro: null, puestosPremiados: 1 },
      { id: "bat-h1", padreId: "bat-padre", evaluable: true, sumaAComparsa: true, tipoSujeto: "COMPARSA", tipoRubro: null },
    ],
    puntajes: [
      // Reina: s1=10 (pos 1), s2=8 & s3=8 (empate pos 2), s4=6 (pos 4)
      { rubroVersionId: "reina", sujetoId: "s1", valor: 10 },
      { rubroVersionId: "reina", sujetoId: "s2", valor: 8 },
      { rubroVersionId: "reina", sujetoId: "s3", valor: 8 },
      { rubroVersionId: "reina", sujetoId: "s4", valor: 6 },
      // Show de batería padre/hijo: c1=9 con descuento 2 en bat-padre -> 7
      { rubroVersionId: "bat-h1", sujetoId: "s1", valor: 9 },
    ],
    penalizaciones: [
      { comparsaId: "c1", tipo: "EXCESO_SHOW_BATERIA", rubroVersionId: "bat-padre", puntosDescuento: 2 },
    ],
    parametros: { maxCarrosComparsa: 2, categoriasGenerales: ["PRIMERA"] },
  };
  const salida = calcularResultadosV1(datos);
  const empatesReina = salida.empates.filter((e) => e.ambito === "RUBRO" && e.rubroVersionId === "reina");
  assert.equal(empatesReina.length, 1);
  assert.equal(empatesReina[0].posicionEmpatada, 2);
  assert.deepEqual(empatesReina[0].candidatosIds.sort(), ["s2", "s3"]);

  const comp1 = salida.resultadosComparsa.find((c) => c.comparsaId === "c1");
  assert.equal(comp1.descuentoRubros, 2);
  assert.equal(comp1.puntajeFijos, 7);
});
