import { calcularResultados2027V23, ErrorCalculo, truncarRacional2 } from "./resultados.engine.js";
import { cargarEntradasCalculo, exigirEdicionCerrada, prepararCalculo, ErrorResultado } from "./resultados.js";
import { registrarAuditoria } from "../../shared/auditoria.js";

export function simulacionHabilitada(env = process.env) {
  return env.NODE_ENV !== "production" && env.ENABLE_RESULT_SIMULATION === "true";
}

const escenarios = [
  ["A", "MEJOR_POR_NOCHE", "PROMEDIO_NOCHES"],
  ["B", "MEJOR_PROMEDIO_FINAL", "PROMEDIO_NOCHES"],
  ["C", "MEJOR_POR_NOCHE", "SUMA_NOCHES"],
  ["D", "MEJOR_PROMEDIO_FINAL", "SUMA_NOCHES"],
];

function comparar(a, b) {
  const diferencia = BigInt(a.num) * BigInt(b.den) - BigInt(b.num) * BigInt(a.den);
  return diferencia > 0n ? 1 : diferencia < 0n ? -1 : 0;
}

function mejores(candidatos, obtenerValor) {
  const maximo = candidatos.reduce((mayor, candidato) =>
    comparar(obtenerValor(candidato), mayor) > 0 ? obtenerValor(candidato) : mayor,
  obtenerValor(candidatos[0]));
  return candidatos.filter((candidato) => comparar(obtenerValor(candidato), maximo) === 0);
}

function sumarExactos(valores) {
  const suma = valores.reduce((a, b) => ({
    num: a.num * BigInt(b.den) + BigInt(b.num) * a.den,
    den: a.den * BigInt(b.den),
  }), { num: 0n, den: 1n });
  return truncarRacional2(suma.num, suma.den).numero;
}

// Proyección explícita: no devuelve posiciones, ganadores, empates ni IDs publicables.
export function compararEscenarios(entradas) {
  const sujetos = new Map(entradas.sujetos.map((s) => [s.id, s.nombre]));
  const rubros = new Map(entradas.rubros.map((r) => [r.id, r.nombre]));
  const comparsas = new Map(entradas.comparsas.map((c) => [c.id, c.nombre]));
  return escenarios.map(([codigo, seleccionNominado, acumulacionIndividuales]) => {
    const formula = { seleccionNominado, acumulacionIndividuales };
    const calculado = calcularResultados2027V23({
      ...entradas,
      parametros: { ...entradas.parametros, escenarioC1: formula, trazarSimulacion: true },
    });
    return {
      codigo, formula,
      comparsas: calculado.resultadosComparsa.map((c) => {
        const detalle = c.detalle;
        const individuales = detalle.trazabilidadIndividuales.map((r) => {
          const seleccionFinal = mejores(r.sujetos, (s) => s.exactoFinal);
          return {
            rubroId: r.rubroId, nombre: rubros.get(r.rubroId),
            aporte: detalle.rubros.find((rubro) => rubro.rubroId === r.rubroId).puntaje,
            noches: entradas.noches.map((nocheId, i) => {
              const seleccionados = seleccionNominado === "MEJOR_POR_NOCHE"
                ? mejores(r.sujetos, (s) => s.noches[i].exacto) : seleccionFinal;
              const valores = seleccionados.map((s) => s.noches[i].exacto);
              const unico = valores.every((v) => comparar(v, valores[0]) === 0);
              return {
                nocheId,
                aporte: unico ? seleccionados[0].noches[i].promedio : null,
                exacto: unico ? valores[0] : null,
                candidatos: seleccionados.map((s) => ({
                  sujetoId: s.sujetoId, nombre: sujetos.get(s.sujetoId),
                  promedio: s.noches[i].promedio, promedioFinal: s.promedioFinal,
                })),
              };
            }),
          };
        });
        return {
          comparsaId: c.comparsaId, nombre: comparsas.get(c.comparsaId),
          excluidaCampeonato: c.descalificadaComparsa,
          generalesBruto: detalle.generalesBruto, individuales: detalle.individualesBruto,
          descuentoRubros: c.descuentoRubros, descuentoGeneral: c.descuentoGeneral,
          total: c.puntajeTotal,
          noches: entradas.noches.map((nocheId, i) => {
            const valores = individuales.map((r) => r.noches[i].exacto);
            return {
              nocheId, generales: detalle.nochesGenerales[i].total,
              individuales: valores.every(Boolean) ? sumarExactos(valores) : null,
            };
          }),
          rubrosIndividuales: individuales.map((r) => ({
            ...r, noches: r.noches.map(({ exacto: _exacto, ...noche }) => noche),
          })),
        };
      }).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    };
  });
}

export async function simularResultados(pool, { edicionId, actorId }, env = process.env) {
  if (!simulacionHabilitada(env)) {
    throw new ErrorResultado("simulacion_no_disponible", "La simulación no está habilitada en este entorno.", 404);
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    const edicion = await exigirEdicionCerrada(client, edicionId);
    if (edicion.version_motor !== "GOYA_2027_V2_3") {
      throw new ErrorResultado("simulacion_no_aplicable", "La simulación requiere el reglamento Goya 2027 V2.3.", 409);
    }
    const { rows: noches } = await client.query(
      "SELECT id, nombre, estado FROM noche WHERE edicion_id = $1 AND tipo = 'COMPETENCIA' ORDER BY orden, id",
      [edicionId],
    );
    if (noches.length !== 3 || noches.some((n) => n.estado !== "CLOSED")) {
      throw new ErrorResultado("simulacion_noches_incompletas", "La simulación requiere tres noches competitivas cerradas, sin suspensiones.", 409);
    }
    const contexto = await prepararCalculo(client, edicion, []);
    if (contexto.noches.length !== 3) {
      throw new ErrorResultado("simulacion_noches_incompletas", "Las tres noches deben tener una instantánea verificable y completa.", 409);
    }
    const entradas = await cargarEntradasCalculo(client, edicionId, contexto, {
      maxCarrosComparsa: 1, categoriasGenerales: ["PRIMERA"], criterioDesempateGenerales: "NETO",
    });
    const resultado = {
      tipo: "SIMULACION", oficial: false,
      edicion: { id: edicion.id, nombre: edicion.nombre },
      versionId: contexto.versionId, generadoEn: new Date().toISOString(),
      noches: noches.map(({ id, nombre }) => ({ id, nombre })),
      escenarios: compararEscenarios(entradas),
    };
    await registrarAuditoria(client, { actorId, edicionId, operacion: "simulacion_resultados_consultada", entidadTipo: "edicion", entidadId: edicionId });
    await client.query("COMMIT");
    return resultado;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error instanceof ErrorCalculo) throw new ErrorResultado(error.codigo, error.message, 409);
    throw error;
  } finally {
    client.release();
  }
}
