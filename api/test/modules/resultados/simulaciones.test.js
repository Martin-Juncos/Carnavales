import assert from "node:assert/strict";
import test from "node:test";
import { compararEscenarios, simularResultados, simulacionHabilitada } from "../../../src/modules/resultados/simulaciones.js";

function entradas(notas = [[5, 1, 5], [1, 5, 1]]) {
  const noches = ["n1", "n2", "n3"];
  return {
    noches,
    comparsas: [{ id: "c", nombre: "Comparsa", categoria: "PRIMERA" }],
    sujetos: notas.map((_, i) => ({ id: `s${i}`, nombre: `Persona ${i}`, comparsaId: "c", tipoSujeto: "PERSONA" })),
    rubros: [{ id: "r", nombre: "Bailarina", codigo: "mejor_bailarina", tipoSujeto: "PERSONA", tipoRubro: "ALEATORIO", modalidadCalculo: "ALEATORIO", sumaAComparsa: false, evaluable: true }],
    puntajes: notas.flatMap((valores, i) => noches.flatMap((nocheId, j) => ["J1", "J2"].map((especialidadId) => ({
      filaId: `s${i}:${especialidadId}`, rubroVersionId: "r", sujetoId: `s${i}`, comparsaId: "c", nocheId, especialidadId, valor: valores[j], noPresentado: false,
    })))),
    penalizaciones: [], parametros: { categoriasGenerales: ["PRIMERA"], maxCarrosComparsa: 1 },
  };
}

test("cuatro fórmulas: aritmética independiente y sin mezclar al mejor final", () => {
  const resultado = compararEscenarios(entradas());
  assert.deepEqual(resultado.map((r) => r.comparsas[0].total), [5, 3.66, 15, 11]);
  assert.deepEqual(resultado[0].comparsas[0].noches.map((n) => n.individuales), [5, 5, 5]);
  assert.deepEqual(resultado[1].comparsas[0].noches.map((n) => n.individuales), [5, 1, 5]);
  assert.ok(resultado[1].comparsas[0].rubrosIndividuales[0].noches.every((n) => n.candidatos[0].sujetoId === "s0"));
  assert.doesNotThrow(() => JSON.stringify(resultado));
  for (const r of resultado) {
    assert.equal(r.comparsas[0].posicion, undefined);
    assert.equal(r.calculoId, undefined);
  }
});

test("empate final conserva candidatos y no fabrica subtotales nocturnos", () => {
  const [a, b] = compararEscenarios(entradas([[5, 1, 3], [1, 5, 3]]));
  assert.equal(a.comparsas[0].total, 4.33);
  assert.equal(b.comparsas[0].total, 3);
  assert.deepEqual(b.comparsas[0].noches.map((n) => n.individuales), [null, null, 3]);
  assert.equal(b.comparsas[0].rubrosIndividuales[0].noches[0].candidatos.length, 2);
});

test("un nominado, promedio entre jurados y descuento una sola vez", () => {
  const datos = entradas([[5, 4, 3]]);
  datos.puntajes.filter((p) => p.especialidadId === "J2").forEach((p) => { p.valor -= 2; });
  datos.penalizaciones = [{ comparsaId: "c", tipo: "RETRASO_INGRESO", puntosDescuento: 0.5 }];
  assert.deepEqual(compararEscenarios(datos).map((r) => r.comparsas[0].total), [2.5, 2.5, 8.5, 8.5]);
});

test("configuración cerrada por defecto y rechazo en producción antes de acceder a BD", async () => {
  assert.equal(simulacionHabilitada({}), false);
  assert.equal(simulacionHabilitada({ ENABLE_RESULT_SIMULATION: "true", NODE_ENV: "development" }), true);
  const env = { ENABLE_RESULT_SIMULATION: "true", NODE_ENV: "production" };
  assert.equal(simulacionHabilitada(env), false);
  await assert.rejects(simularResultados(null, { edicionId: "e", actorId: "u" }, env), { codigo: "simulacion_no_disponible" });
});

test("no simula noches suspendidas ni calendarios incompletos", async () => {
  for (const noches of [
    [{ estado: "CLOSED" }, { estado: "CLOSED" }],
    [{ estado: "CLOSED" }, { estado: "CLOSED" }, { estado: "SUSPENDED" }],
  ]) {
    const client = {
      async query(sql) {
        if (sql.includes("FROM edicion")) return { rows: [{ id: "e", estado: "CLOSED", version_motor: "GOYA_2027_V2_3" }] };
        if (sql.includes("escrutinio_abierto")) return { rowCount: 1 };
        if (sql.includes("FROM noche")) return { rows: noches };
        assert.ok(sql.startsWith("BEGIN") || sql === "ROLLBACK", "No debe escribir resultados ni auditoría al rechazar");
        return { rows: [] };
      },
      release() {},
    };
    await assert.rejects(simularResultados({ connect: async () => client }, { edicionId: "e", actorId: "u" }, {
      NODE_ENV: "test", ENABLE_RESULT_SIMULATION: "true",
    }), { codigo: "simulacion_noches_incompletas" });
  }
});
