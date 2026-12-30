import assert from "node:assert/strict";
import test from "node:test";
import * as motor from "../../../src/modules/resultados/resultados.engine.js";

function escenario(filas, noches = ["n1", "n2", "n3"]) {
  const comparsas = [...new Set(filas.map(([id]) => id))].map((id) => ({ id, categoria: "PRIMERA" }));
  const sujetos = comparsas.map(({ id }) => ({ id, comparsaId: id }));
  const rubros = new Map();
  const puntajes = [];
  for (const [sujetoId, id, modalidadCalculo, notas, especialidad = "e"] of filas) {
    rubros.set(id, { id, modalidadCalculo, evaluable: true, sumaAComparsa: modalidadCalculo !== "ALEATORIO",
      tipoRubro: modalidadCalculo === "ALEATORIO" ? "ALEATORIO" : null });
    notas.forEach((valor, i) => puntajes.push({
      sujetoId, rubroVersionId: id, nocheId: noches[i], valor, noPresentado: valor === 0,
      filaId: `${sujetoId}-${id}-${especialidad}`, planillaId: `${noches[i]}-${especialidad}`,
    }));
  }
  return { comparsas, sujetos, rubros: [...rubros.values()], noches, puntajes, penalizaciones: [],
    parametros: { categoriasGenerales: ["PRIMERA"], maxCarrosComparsa: 2 } };
}

const individual = "FIJO_INDIVIDUAL";
const general = "FIJO_GENERAL";
test("Reina Infantil clasifica a la niña por el mejor promedio de sus trajes", () => {
  const datos = escenario([
    ["A", "t1", null, [5, 3, 5]], ["A", "t2", null, [3, 5, 3]], ["B", "t1", null, [4, 4, 4]],
  ]);
  for (const sujeto of datos.sujetos) sujeto.tipoSujeto = "PERSONA";
  for (const hijo of datos.rubros) Object.assign(hijo, { padreId: "reina", tipoSujeto: "PERSONA", sumaAComparsa: false });
  datos.rubros.push({ id: "reina", reinaInfantil: true, tipoSujeto: "PERSONA", modalidadCalculo: individual, sumaAComparsa: false });
  const resultado = motor.calcularResultados2027(datos);
  assert.deepEqual(resultado.resultadosComparsa.map((c) => c.puntajeTotal), [0, 0]);
  assert.deepEqual(resultado.resultadosRubroSujeto.map((r) => [r.sujetoId, r.posicion]), [["A", 1], ["B", 2]]);
  const { detalle } = resultado.resultadosRubroSujeto[0];
  assert.equal(detalle.suma, 13);
  assert.equal(detalle.divisor, 3);
  assert.deepEqual(detalle.trajes.map((t) => t.suma), [13, 11]);
});

test("un rubro fijo individual sin aporte conserva su premio y no suma a la comparsa", () => {
  const datos = escenario([
    ["A", "infantil", individual, [5, 5, 5]],
    ["B", "infantil", individual, [3, 3, 3]],
  ]);
  datos.rubros[0].sumaAComparsa = false;

  const resultado = motor.calcularResultados2027(datos);

  assert.deepEqual(resultado.resultadosRubroSujeto.map((r) => [r.sujetoId, r.posicion]), [["A", 1], ["B", 2]]);
  assert.deepEqual(resultado.resultadosComparsa.map((c) => c.puntajeTotal), [0, 0]);
});
test("la ponderación invierte el ganador sin cambiar la reproducción histórica", () => {
  const datos = escenario([
    ["A", "i", individual, [5, 5, 5]], ["A", "g", general, [3, 3, 3]],
    ["B", "i", individual, [3, 3, 3]], ["B", "g", general, [5, 4, 4]],
  ]);
  const tabla = (resultado) => resultado.resultadosComparsa.map((c) => [c.comparsaId, c.puntajeTotal]);
  assert.deepEqual(tabla(motor.calcularResultadosV1(datos)), [["A", 24], ["B", 22]]);
  assert.deepEqual(tabla(motor.calcularResultados2027(datos)), [["B", 16], ["A", 14]]);
});

test("suma especialidades y consolida hijos una vez; el aleatorio no aporta", () => {
  const datos = escenario([
    ["A", "i", individual, [3, 4, 5]], ["A", "i", individual, [5, 5, 5], "otra"],
    ["A", "a", "ALEATORIO", [3, 4, 5]], ["A", "h1", null, [3, 4, 5]], ["A", "h2", null, [5, 5, 5]],
  ]);
  for (const hijo of datos.rubros.slice(2)) hijo.padreId = "p";
  datos.rubros.push({ id: "p", evaluable: false, modalidadCalculo: general, sumaAComparsa: true });
  const resultado = motor.calcularResultados2027(datos);
  assert.deepEqual(resultado.resultadosRubroSujeto.map((r) => r.puntajeArtistico), [9, 4, 27]);
  assert.equal(resultado.resultadosComparsa[0].puntajeTotal, 36);
});

test("tres tercios periódicos se suman exactamente y empatan con 10", () => {
  const datos = escenario([1, 2, 3].flatMap((n) => [
    ["A", `r${n}`, individual, [3, 3, 4]], ["B", `r${n}`, individual, Array(3).fill(n === 3 ? 4 : 3)],
  ]));
  const resultado = motor.calcularResultados2027(datos);
  assert.equal(resultado.resultadosRubroSujeto[0].puntajeArtistico, 3.33);
  assert.deepEqual(resultado.resultadosComparsa.map((c) => [c.puntajeTotal, c.empatado]), [[10, true], [10, true]]);
});

test("dos noches válidas: cuenta el cero, rechaza una fila ausente", () => {
  const datos = escenario([["A", "i", individual, [0, 5]]], ["n1", "n3"]);
  assert.equal(motor.calcularResultados2027(datos).resultadosComparsa[0].puntajeTotal, 2.5);
  datos.puntajes.pop();
  assert.throws(() => motor.calcularResultados2027(datos), { codigo: "filas_incompletas" });
});

test("descuentos por rubro y generales se restan sin perder tercios", () => {
  const datos = escenario([["A", "i", individual, [4, 4, 3]]]);
  datos.penalizaciones.push(
    { tipo: "EXCESO_SHOW_BATERIA", comparsaId: "A", rubroVersionId: "i", puntosDescuento: "0.50" },
    { tipo: "RETRASO_INGRESO", comparsaId: "A", puntosDescuento: "1.00" },
  );
  const resultado = motor.calcularResultados2027(datos);
  const [c] = resultado.resultadosComparsa;
  assert.equal(resultado.resultadosRubroSujeto[0].puntajeNeto, 3.17);
  assert.equal(c.puntajeTotal, 2.17);
  assert.deepEqual([c.detalle.totalUnidades, c.detalle.escala], [650, 300]);
});

test("D24: aporta el mejor carro acumulado, no el mejor de cada noche; la carroza suma aparte", () => {
  const datos = escenario([
    ["A", "carro", general, [5, 2, 5]], ["B", "carro", general, [4, 5, 4]],
    ["C", "carro", general, [3, 3, 3]], ["R", "reina", general, [4, 4, 4]],
  ]);
  datos.comparsas = datos.comparsas.slice(0, 1);
  datos.rubros[0].tipoSujeto = "CARRO";
  datos.rubros[1].tipoSujeto = "CARROZA_REINA";
  for (const s of datos.sujetos) {
    s.comparsaId = "A";
    s.tipoSujeto = s.id === "R" ? "CARROZA_REINA" : "CARRO";
  }
  const resultado = motor.calcularResultados2027(datos);
  const [c] = resultado.resultadosComparsa;
  assert.deepEqual([c.puntajeCarros, c.puntajeFijos, c.puntajeTotal], [13, 12, 25]);
  assert.deepEqual(c.detalle.carrosComputados, [{ sujetoId: "B", puntaje: 13, unidades: 3900 }]);
  assert.equal(resultado.resultadosRubroSujeto.length, 4);
  assert.equal(motor.calcularResultadosV1(datos).resultadosComparsa[0].puntajeTotal, 37);

  datos.puntajes[1].valor = 3;
  const empate = motor.calcularResultados2027(datos);
  assert.equal(empate.resultadosComparsa[0].puntajeTotal, 25);
  assert.deepEqual(empate.resultadosComparsa[0].detalle.carrosComputados,
    [{ sujetoId: null, candidatosIds: ["A", "B"], puntaje: 13, unidades: 3900 }]);
  assert.deepEqual(empate.empates[0].candidatosIds.sort(), ["A", "B"]);
});

test("D24: no admite dos carrozas de reina de la misma comparsa", () => {
  const datos = escenario([["A", "r", general, [3, 4, 5]], ["B", "r", general, [5, 4, 3]]]);
  datos.rubros[0].tipoSujeto = "CARROZA_REINA";
  for (const s of datos.sujetos) Object.assign(s, { comparsaId: "A", tipoSujeto: "CARROZA_REINA" });
  assert.throws(() => motor.calcularResultados2027(datos), { codigo: "seleccion_pendiente" });
});

test("bloquea carros individuales y varios sujetos de otros fijos de una misma comparsa", () => {
  const datos = escenario([["A", "i", individual, [3, 4, 5]], ["B", "i", individual, [5, 4, 3]]]);
  datos.rubros[0].tipoSujeto = "CARRO";
  assert.throws(() => motor.calcularResultados2027(datos), { codigo: "seleccion_pendiente" });
  datos.rubros[0].tipoSujeto = "PERSONA";
  datos.sujetos[1].comparsaId = "A";
  assert.throws(() => motor.calcularResultados2027(datos), { codigo: "seleccion_pendiente" });
});
