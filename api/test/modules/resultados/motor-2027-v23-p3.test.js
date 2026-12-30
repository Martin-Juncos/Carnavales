import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import * as motor from "../../../src/modules/resultados/resultados.engine.js";
import {
  abrirEscrutinio,
  calcularResultadosEdicion,
  publicarResultadoEdicion,
  resolverEmpateResultado,
} from "../../../src/modules/resultados/resultados.js";
import { recibirPlanilla } from "../../../src/modules/votacion/recepcion-planillas.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";

const ESCENARIO_A = {
  seleccionNominado: "MEJOR_POR_NOCHE",
  acumulacionIndividuales: "PROMEDIO_NOCHES",
};

const ESCENARIO_B = {
  seleccionNominado: "MEJOR_PROMEDIO_FINAL",
  acumulacionIndividuales: "PROMEDIO_NOCHES",
};

const ESCENARIO_SUMA = {
  seleccionNominado: "MEJOR_POR_NOCHE",
  acumulacionIndividuales: "SUMA_NOCHES",
};

function paramsV23(escenarioC1 = ESCENARIO_A, extra = {}) {
  return {
    categoriasGenerales: ["PRIMERA"],
    maxCarrosComparsa: 1,
    ...(escenarioC1 ? { escenarioC1 } : {}),
    ...extra,
  };
}

function p(rubroVersionId, sujetoId, nocheId, valor, especialidadId = "J1", comparsaId = "A") {
  return {
    filaId: `${rubroVersionId}:${sujetoId}:${especialidadId}`,
    rubroVersionId,
    sujetoId,
    comparsaId,
    nocheId,
    especialidadId,
    valor,
    noPresentado: valor === 0,
  };
}

function crearSieteGeneralesCompletos({ noches = ["n1", "n2", "n3"], comparsas = ["A"], nota = 5, grupoNotas = null } = {}) {
  const rubros = [
    { id: "diseno", codigo: "diseno", tipoSujeto: "COMPARSA", tipoRubro: "NOMINATIVO", modalidadCalculo: "FIJO_GENERAL", sumaAComparsa: true, evaluable: false },
    { id: "dis_diseno", codigo: "diseno_vestuario", padreId: "diseno", tipoSujeto: "COMPARSA", evaluable: true, sumaAComparsa: true },
    { id: "dis_real", codigo: "realizacion_vestuario", padreId: "diseno", tipoSujeto: "COMPARSA", evaluable: true, sumaAComparsa: true },
    { id: "dis_tem", codigo: "tematica", padreId: "diseno", tipoSujeto: "COMPARSA", evaluable: true, sumaAComparsa: true },

    { id: "carro", codigo: "carro_alegorico", tipoSujeto: "CARRO", tipoRubro: "NOMINATIVO", modalidadCalculo: "FIJO_GENERAL", sumaAComparsa: true, evaluable: false },
    { id: "car_dis", codigo: "carro_diseno", padreId: "carro", tipoSujeto: "CARRO", evaluable: true, sumaAComparsa: true },
    { id: "car_real", codigo: "carro_realizacion", padreId: "carro", tipoSujeto: "CARRO", evaluable: true, sumaAComparsa: true },
    { id: "car_imp", codigo: "carro_impacto", padreId: "carro", tipoSujeto: "CARRO", evaluable: true, sumaAComparsa: true },

    { id: "carroza", codigo: "carroza_reina", tipoSujeto: "CARROZA_REINA", tipoRubro: "NOMINATIVO", modalidadCalculo: "FIJO_GENERAL", sumaAComparsa: true, evaluable: false },
    { id: "cza_dis", codigo: "carroza_diseno", padreId: "carroza", tipoSujeto: "CARROZA_REINA", evaluable: true, sumaAComparsa: true },
    { id: "cza_real", codigo: "carroza_realizacion", padreId: "carroza", tipoSujeto: "CARROZA_REINA", evaluable: true, sumaAComparsa: true },
    { id: "cza_imp", codigo: "carroza_impacto", padreId: "carroza", tipoSujeto: "CARROZA_REINA", evaluable: true, sumaAComparsa: true },

    { id: "coreo", codigo: "coreografia", tipoSujeto: "COMPARSA", tipoRubro: "NOMINATIVO", modalidadCalculo: "FIJO_GENERAL", sumaAComparsa: true, evaluable: false },
    { id: "cor_gen", codigo: "coreografia_general", padreId: "coreo", tipoSujeto: "COMPARSA", evaluable: true, sumaAComparsa: true },
    { id: "cor_com", codigo: "coreografia_comision_de_frente", padreId: "coreo", tipoSujeto: "COMPARSA", evaluable: true, sumaAComparsa: true },
    { id: "cor_grp", codigo: "evolucion_de_grupos", padreId: "coreo", tipoSujeto: "COMPARSA", evaluable: true, sumaAComparsa: true },
    { id: "cor_pue", codigo: "puesta_en_escena", padreId: "coreo", tipoSujeto: "COMPARSA", evaluable: true, sumaAComparsa: true },

    { id: "musica", codigo: "grupo_musical", tipoSujeto: "BANDA_MUSICAL", tipoRubro: "NOMINATIVO", modalidadCalculo: "FIJO_GENERAL", sumaAComparsa: true, evaluable: false },
    { id: "mus_int", codigo: "musica_interpretacion", padreId: "musica", tipoSujeto: "BANDA_MUSICAL", evaluable: true, sumaAComparsa: true },
    { id: "mus_ani", codigo: "musica_animacion", padreId: "musica", tipoSujeto: "BANDA_MUSICAL", evaluable: true, sumaAComparsa: true },
    { id: "mus_ori", codigo: "musica_originalidad", padreId: "musica", tipoSujeto: "BANDA_MUSICAL", evaluable: true, sumaAComparsa: true },

    { id: "tema", codigo: "tema_inedito", tipoSujeto: "TEMA_INEDITO", tipoRubro: "NOMINATIVO", modalidadCalculo: "FIJO_GENERAL", sumaAComparsa: true, evaluable: false },
    { id: "tem_let", codigo: "tema_letra", padreId: "tema", tipoSujeto: "TEMA_INEDITO", evaluable: true, sumaAComparsa: true },
    { id: "tem_mel", codigo: "tema_melodia", padreId: "tema", tipoSujeto: "TEMA_INEDITO", evaluable: true, sumaAComparsa: true },
    { id: "tem_ori", codigo: "tema_originalidad", padreId: "tema", tipoSujeto: "TEMA_INEDITO", evaluable: true, sumaAComparsa: true },

    { id: "bateria", codigo: "bateria", tipoSujeto: "BATERIA", tipoRubro: "NOMINATIVO", modalidadCalculo: "FIJO_GENERAL", sumaAComparsa: true, evaluable: false },
    { id: "bat_arm", codigo: "bateria_armonia", padreId: "bateria", tipoSujeto: "BATERIA", evaluable: true, sumaAComparsa: true },
    { id: "bat_ecu", codigo: "bateria_ecualizacion", padreId: "bateria", tipoSujeto: "BATERIA", evaluable: true, sumaAComparsa: true },
    { id: "bat_rit", codigo: "bateria_ritmo", padreId: "bateria", tipoSujeto: "BATERIA", evaluable: true, sumaAComparsa: true },
    { id: "bat_ves", codigo: "bateria_vestuario", padreId: "bateria", tipoSujeto: "BATERIA", evaluable: true, sumaAComparsa: true },
    { id: "bat_for", codigo: "bateria_formacion", padreId: "bateria", tipoSujeto: "BATERIA", evaluable: true, sumaAComparsa: true },

    // Comisión de Frente y Mejor Grupo (reutilizados en Coreografía)
    { id: "comision", codigo: "comision_de_frente", tipoSujeto: "GRUPO", tipoRubro: "NOMINATIVO", modalidadCalculo: "FIJO_INDIVIDUAL", sumaAComparsa: false, evaluable: true },
    { id: "mejor_grupo", codigo: "mejor_grupo", tipoSujeto: "GRUPO", tipoRubro: "ALEATORIO", modalidadCalculo: "ALEATORIO", sumaAComparsa: false, evaluable: true },
  ];

  const sujetos = [];
  const puntajes = [];
  for (const cid of comparsas) {
    sujetos.push(
      { id: `${cid}:comp`, comparsaId: cid, tipoSujeto: "COMPARSA" },
      { id: `${cid}:carro1`, comparsaId: cid, tipoSujeto: "CARRO" },
      { id: `${cid}:carroza`, comparsaId: cid, tipoSujeto: "CARROZA_REINA" },
      { id: `${cid}:banda`, comparsaId: cid, tipoSujeto: "BANDA_MUSICAL" },
      { id: `${cid}:tema`, comparsaId: cid, tipoSujeto: "TEMA_INEDITO" },
      { id: `${cid}:bat`, comparsaId: cid, tipoSujeto: "BATERIA" },
      { id: `${cid}:com`, comparsaId: cid, tipoSujeto: "GRUPO" },
      { id: `${cid}:g1`, comparsaId: cid, tipoSujeto: "GRUPO" },
    );
    const v = typeof nota === "function" ? (n, r) => nota(cid, n, r) : () => nota;
    for (const n of noches) {
      // 1.1 Diseño e Interpretación: J1=5, J2=15, J3=5 => 25
      puntajes.push(
        p("dis_diseno", `${cid}:comp`, n, v(n, "dis_diseno"), "J2", cid),
        p("dis_real", `${cid}:comp`, n, v(n, "dis_real"), "J2", cid),
        p("dis_tem", `${cid}:comp`, n, v(n, "dis_tem"), "J1", cid),
        p("dis_tem", `${cid}:comp`, n, v(n, "dis_tem"), "J2", cid),
        p("dis_tem", `${cid}:comp`, n, v(n, "dis_tem"), "J3", cid),
      );
      // 1.2 Carro Alegórico: J1=10, J2=10, J3=5 => 25
      puntajes.push(
        p("car_dis", `${cid}:carro1`, n, v(n, "car_dis"), "J2", cid),
        p("car_real", `${cid}:carro1`, n, v(n, "car_real"), "J1", cid),
        p("car_real", `${cid}:carro1`, n, v(n, "car_real"), "J2", cid),
        p("car_imp", `${cid}:carro1`, n, v(n, "car_imp"), "J1", cid),
        p("car_imp", `${cid}:carro1`, n, v(n, "car_imp"), "J3", cid),
      );
      // 1.3 Carroza de Reina: J1=10, J2=10, J3=5 => 25
      puntajes.push(
        p("cza_dis", `${cid}:carroza`, n, v(n, "cza_dis"), "J2", cid),
        p("cza_real", `${cid}:carroza`, n, v(n, "cza_real"), "J1", cid),
        p("cza_real", `${cid}:carroza`, n, v(n, "cza_real"), "J2", cid),
        p("cza_imp", `${cid}:carroza`, n, v(n, "cza_imp"), "J1", cid),
        p("cza_imp", `${cid}:carroza`, n, v(n, "cza_imp"), "J3", cid),
      );
      // 1.4 Coreografía: general(J1) + puesta(J1) + comision(J1,J2 cargada UNA vez) + mejor_grupo(J1,J2)
      const [g1J1, g1J2] = grupoNotas ?? [v(n, "mejor_grupo"), v(n, "mejor_grupo")];
      puntajes.push(
        p("cor_gen", `${cid}:comp`, n, v(n, "cor_gen"), "J1", cid),
        p("cor_pue", `${cid}:comp`, n, v(n, "cor_pue"), "J1", cid),
        p("comision", `${cid}:com`, n, v(n, "comision"), "J1", cid),
        p("comision", `${cid}:com`, n, v(n, "comision"), "J2", cid),
        p("mejor_grupo", `${cid}:g1`, n, g1J1, "J1", cid),
        p("mejor_grupo", `${cid}:g1`, n, g1J2, "J2", cid),
      );
      // 1.5 Grupo Musical: J1=5, J2=5, J3=15 => 25
      puntajes.push(
        p("mus_int", `${cid}:banda`, n, v(n, "mus_int"), "J3", cid),
        p("mus_ani", `${cid}:banda`, n, v(n, "mus_ani"), "J1", cid),
        p("mus_ani", `${cid}:banda`, n, v(n, "mus_ani"), "J2", cid),
        p("mus_ani", `${cid}:banda`, n, v(n, "mus_ani"), "J3", cid),
        p("mus_ori", `${cid}:banda`, n, v(n, "mus_ori"), "J3", cid),
      );
      // 1.6 Tema Inédito: J1=5, J2=5, J3=15 => 25
      puntajes.push(
        p("tem_let", `${cid}:tema`, n, v(n, "tem_let"), "J1", cid),
        p("tem_let", `${cid}:tema`, n, v(n, "tem_let"), "J2", cid),
        p("tem_let", `${cid}:tema`, n, v(n, "tem_let"), "J3", cid),
        p("tem_mel", `${cid}:tema`, n, v(n, "tem_mel"), "J3", cid),
        p("tem_ori", `${cid}:tema`, n, v(n, "tem_ori"), "J3", cid),
      );
      // 1.7 Batería: J1=5, J2=5, J3=15 => 25
      puntajes.push(
        p("bat_arm", `${cid}:bat`, n, v(n, "bat_arm"), "J3", cid),
        p("bat_ecu", `${cid}:bat`, n, v(n, "bat_ecu"), "J3", cid),
        p("bat_rit", `${cid}:bat`, n, v(n, "bat_rit"), "J3", cid),
        p("bat_ves", `${cid}:bat`, n, v(n, "bat_ves"), "J2", cid),
        p("bat_for", `${cid}:bat`, n, v(n, "bat_for"), "J1", cid),
      );
    }
  }
  return { rubros, sujetos, puntajes };
}

test("P3-14: mejor carro completo por noche (72 vs 62 en D24), empate nocturno y carroza aparte", () => {
  const noches = ["n1", "n2", "n3"];
  const comparsas = [{ id: "A", categoria: "PRIMERA" }];
  const sujetos = [
    { id: "carro-a", comparsaId: "A", tipoSujeto: "CARRO" },
    { id: "carro-b", comparsaId: "A", tipoSujeto: "CARRO" },
    { id: "carroza-1", comparsaId: "A", tipoSujeto: "CARROZA_REINA" },
  ];
  const rubros = [
    { id: "carro", codigo: "carro_alegorico", tipoSujeto: "CARRO", tipoRubro: "NOMINATIVO", modalidadCalculo: "FIJO_GENERAL", sumaAComparsa: true, evaluable: false },
    { id: "car_dis", codigo: "carro_diseno", padreId: "carro", tipoSujeto: "CARRO", evaluable: true, sumaAComparsa: true },
    { id: "car_real", codigo: "carro_realizacion", padreId: "carro", tipoSujeto: "CARRO", evaluable: true, sumaAComparsa: true },
    { id: "car_imp", codigo: "carro_impacto", padreId: "carro", tipoSujeto: "CARRO", evaluable: true, sumaAComparsa: true },
    { id: "carroza", codigo: "carroza_reina", tipoSujeto: "CARROZA_REINA", tipoRubro: "NOMINATIVO", modalidadCalculo: "FIJO_GENERAL", sumaAComparsa: true, evaluable: false },
    { id: "cza_dis", codigo: "carroza_diseno", padreId: "carroza", tipoSujeto: "CARROZA_REINA", evaluable: true, sumaAComparsa: true },
  ];
  // Carro A por noche: 25, 12, 25 (acumulado 62)
  // Carro B por noche: 12, 22, 12 (acumulado 46)
  // Mejor por noche: 25 + 22 + 25 = 72
  const puntajes = [
    // Noche 1: A = 25 (5+5+5+5+5), B = 12 (3+3+2+2+2)
    p("car_dis", "carro-a", "n1", 5, "J2"), p("car_real", "carro-a", "n1", 5, "J1"), p("car_real", "carro-a", "n1", 5, "J2"), p("car_imp", "carro-a", "n1", 5, "J1"), p("car_imp", "carro-a", "n1", 5, "J3"),
    p("car_dis", "carro-b", "n1", 3, "J2"), p("car_real", "carro-b", "n1", 3, "J1"), p("car_real", "carro-b", "n1", 2, "J2"), p("car_imp", "carro-b", "n1", 2, "J1"), p("car_imp", "carro-b", "n1", 2, "J3"),
    // Noche 2: A = 12 (3+3+2+2+2), B = 22 (5+5+4+4+4)
    p("car_dis", "carro-a", "n2", 3, "J2"), p("car_real", "carro-a", "n2", 3, "J1"), p("car_real", "carro-a", "n2", 2, "J2"), p("car_imp", "carro-a", "n2", 2, "J1"), p("car_imp", "carro-a", "n2", 2, "J3"),
    p("car_dis", "carro-b", "n2", 5, "J2"), p("car_real", "carro-b", "n2", 5, "J1"), p("car_real", "carro-b", "n2", 4, "J2"), p("car_imp", "carro-b", "n2", 4, "J1"), p("car_imp", "carro-b", "n2", 4, "J3"),
    // Noche 3: A = 25, B = 12
    p("car_dis", "carro-a", "n3", 5, "J2"), p("car_real", "carro-a", "n3", 5, "J1"), p("car_real", "carro-a", "n3", 5, "J2"), p("car_imp", "carro-a", "n3", 5, "J1"), p("car_imp", "carro-a", "n3", 5, "J3"),
    p("car_dis", "carro-b", "n3", 3, "J2"), p("car_real", "carro-b", "n3", 3, "J1"), p("car_real", "carro-b", "n3", 2, "J2"), p("car_imp", "carro-b", "n3", 2, "J1"), p("car_imp", "carro-b", "n3", 2, "J3"),
    // Carroza de Reina aparte: 5 por noche = 15
    p("cza_dis", "carroza-1", "n1", 5, "J2"),
    p("cza_dis", "carroza-1", "n2", 5, "J2"),
    p("cza_dis", "carroza-1", "n3", 5, "J2"),
  ];

  const v1 = motor.calcularResultados2027({ comparsas, sujetos, rubros, noches, puntajes, penalizaciones: [], parametros: paramsV23(null) });
  assert.equal(v1.resultadosComparsa[0].puntajeCarros, 62);

  const v23 = motor.calcularResultados2027V23({ comparsas, sujetos, rubros, noches, puntajes, penalizaciones: [], parametros: paramsV23() });
  assert.equal(v23.resultadosComparsa[0].puntajeCarros, 72);
  assert.equal(v23.resultadosComparsa[0].puntajeFijos, 15);
  assert.equal(v23.resultadosComparsa[0].puntajeTotal, 87);
  assert.deepEqual(
    v23.resultadosComparsa[0].detalle.carrosPorNoche.map((x) => [x.nocheId, x.sujetoId, x.puntaje]),
    [["n1", "carro-a", 25], ["n2", "carro-b", 22], ["n3", "carro-a", 25]],
  );
  // Sin empates bloqueantes de premio de carro
  assert.equal(v23.empates.length, 0);

  // Empate nocturno entre dos carros: aporta una vez sin duplicar y sin empate bloqueante
  const puntajesEmpate = puntajes.map((x) => (x.nocheId === "n1" && x.rubroVersionId.startsWith("car_") ? { ...x, valor: 4 } : x));
  const resEmp = motor.calcularResultados2027V23({ comparsas, sujetos, rubros, noches, puntajes: puntajesEmpate, penalizaciones: [], parametros: paramsV23() });
  assert.equal(resEmp.resultadosComparsa[0].puntajeCarros, 20 + 22 + 25);
  assert.equal(resEmp.resultadosComparsa[0].detalle.carrosPorNoche[0].sujetoId, null);
  assert.deepEqual(resEmp.resultadosComparsa[0].detalle.carrosPorNoche[0].candidatosIds, ["carro-a", "carro-b"]);
  assert.equal(resEmp.empates.length, 0);

  // Dos carrozas de reina en la misma comparsa -> seleccion_pendiente
  assert.throws(() => motor.calcularResultados2027V23({
    comparsas,
    sujetos: [...sujetos, { id: "carroza-2", comparsaId: "A", tipoSujeto: "CARROZA_REINA" }],
    rubros,
    noches,
    puntajes: [...puntajes, p("cza_dis", "carroza-2", "n1", 4, "J2"), p("cza_dis", "carroza-2", "n2", 4, "J2"), p("cza_dis", "carroza-2", "n3", 4, "J2")],
    penalizaciones: [],
    parametros: paramsV23(),
  }), { codigo: "seleccion_pendiente" });
});

test("P3-15: reutiliza Comisión y notas originales del mejor Grupo (9), máximo general 180/noche", () => {
  const noches = ["n1"];
  const comparsas = [{ id: "A", categoria: "PRIMERA" }];
  const base = crearSieteGeneralesCompletos({ noches, comparsas: ["A"], nota: 5, grupoNotas: [5, 4] });
  // Agregar segundo grupo con notas menores (4, 4 => media 4, suma 8)
  base.sujetos.push({ id: "A:g2", comparsaId: "A", tipoSujeto: "GRUPO" });
  base.puntajes.push(p("mejor_grupo", "A:g2", "n1", 4, "J1", "A"), p("mejor_grupo", "A:g2", "n1", 4, "J2", "A"));

  const res = motor.calcularResultados2027V23({
    comparsas,
    sujetos: base.sujetos,
    rubros: base.rubros,
    noches,
    puntajes: base.puntajes,
    penalizaciones: [],
    parametros: paramsV23(),
  });
  const c = res.resultadosComparsa[0];
  // Coreografía: 5 (gen) + 10 (comisión J1+J2) + 9 (grupo 5+4, NO 4.5) + 5 (puesta) = 29
  // Resto de 6 generales al máximo = 150
  // Total generales = 179
  // Individual contribuyente: solo mejor_grupo (avg 4.5); comision_de_frente NO duplica (sumaAComparsa=false)
  assert.equal(c.detalle.generalesBruto, 179);
  assert.equal(c.detalle.individualesBruto, 4.5);
  assert.equal(c.puntajeTotal, 183.5);
  const coreoDetalle = c.detalle.coreografiaReutilizacion[0];
  assert.equal(coreoDetalle.comisionSuma, 10);
  assert.equal(coreoDetalle.grupoSeleccionadoId, "A:g1");
  assert.equal(coreoDetalle.grupoSumaOriginal, 9);

  // Con grupo [5, 5] => generales 180/noche (540 en 3 noches)
  const max3 = crearSieteGeneralesCompletos({ noches: ["n1", "n2", "n3"], comparsas: ["A"], nota: 5 });
  const resMax = motor.calcularResultados2027V23({
    comparsas,
    sujetos: max3.sujetos,
    rubros: max3.rubros,
    noches: ["n1", "n2", "n3"],
    puntajes: max3.puntajes,
    penalizaciones: [],
    parametros: paramsV23(),
  });
  assert.equal(resMax.resultadosComparsa[0].detalle.generalesBruto, 540);
  // Solo mejor_grupo aporta como individual en este fixture (5); comision NO duplica
  assert.equal(resMax.resultadosComparsa[0].detalle.individualesBruto, 5);
  assert.equal(resMax.resultadosComparsa[0].puntajeTotal, 545);
});

test("P3-16: promedia por jurados asignados (5/5/5 == 5/5), suma 110 max y excluye infantiles/comisión/princesas", () => {
  const noches = ["n1", "n2", "n3"];
  const comparsas = [{ id: "A", categoria: "PRIMERA" }];
  const rubros = [];
  const sujetos = [];
  const puntajes = [];

  // 11 fijos individuales que aportan + comision_de_frente (no aporta)
  for (let i = 1; i <= 11; i += 1) {
    rubros.push({ id: `f${i}`, codigo: `fijo_${i}`, tipoSujeto: "PERSONA", tipoRubro: "NOMINATIVO", modalidadCalculo: "FIJO_INDIVIDUAL", sumaAComparsa: true, evaluable: true });
    sujetos.push({ id: `sf${i}`, comparsaId: "A", tipoSujeto: "PERSONA" });
    const espList = i === 11 ? ["J1", "J2", "J3"] : ["J1", "J2"]; // Presentador con 3 jurados
    for (const n of noches) {
      for (const e of espList) puntajes.push(p(`f${i}`, `sf${i}`, n, 5, e));
    }
  }
  rubros.push({ id: "com", codigo: "comision_de_frente", tipoSujeto: "GRUPO", tipoRubro: "NOMINATIVO", modalidadCalculo: "FIJO_INDIVIDUAL", sumaAComparsa: false, evaluable: true });
  sujetos.push({ id: "scom", comparsaId: "A", tipoSujeto: "GRUPO" });
  for (const n of noches) {
    puntajes.push(p("com", "scom", n, 5, "J1"), p("com", "scom", n, 5, "J2"));
  }

  // 11 aleatorios (reina_del_carnaval con 3 postulantes y 3 puestos -> solo aporta 1, princesas derivadas = 0)
  for (let i = 1; i <= 11; i += 1) {
    const esReina = i === 1;
    const esRey = i === 2;
    rubros.push({
      id: `a${i}`,
      codigo: esReina ? "reina_del_carnaval" : esRey ? "rey_del_carnaval" : `aleat_${i}`,
      tipoSujeto: "PERSONA",
      tipoRubro: "ALEATORIO",
      modalidadCalculo: "ALEATORIO",
      sumaAComparsa: false,
      evaluable: true,
      puestosPremiados: esReina ? 3 : 1,
    });
    const espList = (esReina || esRey) ? ["J1", "J2", "J3"] : ["J1", "J2"];
    const postulantes = esReina ? ["sa1-1", "sa1-2", "sa1-3"] : [`sa${i}`];
    for (const sId of postulantes) {
      sujetos.push({ id: sId, comparsaId: "A", tipoSujeto: "PERSONA" });
      for (const n of noches) {
        for (const e of espList) {
          const val = esReina && sId === "sa1-2" ? 4 : esReina && sId === "sa1-3" ? 3 : 5;
          puntajes.push(p(`a${i}`, sId, n, val, e));
        }
      }
    }
  }

  // 11 infantiles (0 aporte a comparsa, pero rankeados en resultadosRubroSujeto)
  for (let i = 1; i <= 11; i += 1) {
    rubros.push({
      id: `inf${i}`,
      codigo: `inf_${i}`,
      tipoSujeto: "PERSONA",
      tipoRubro: "NOMINATIVO",
      modalidadCalculo: "FIJO_INDIVIDUAL",
      sumaAComparsa: false,
      categoriaEsInfantil: true,
      evaluable: true,
    });
    sujetos.push({ id: `sinf${i}`, comparsaId: "A", tipoSujeto: "PERSONA" });
    for (const n of noches) {
      puntajes.push(p(`inf${i}`, `sinf${i}`, n, 5, "J1"), p(`inf${i}`, `sinf${i}`, n, 5, "J2"));
    }
  }

  const res = motor.calcularResultados2027V23({ comparsas, sujetos, rubros, noches, puntajes, penalizaciones: [], parametros: paramsV23() });
  // (11 + 11) * 5 = 110 exactos
  assert.equal(res.resultadosComparsa[0].detalle.individualesBruto, 110);
  assert.equal(res.resultadosComparsa[0].puntajeTotal, 110);

  // Verificar que 5/5/5 y 5/5 aportan exactamente lo mismo (5)
  const resReina = res.resultadosRubroSujeto.filter((r) => r.rubroVersionId === "a1");
  assert.equal(resReina.length, 3);
  assert.equal(resReina[0].puntajeNeto, 5);
  assert.equal(resReina[0].detalle.puestoDerivado, "Reina del Carnaval");
  assert.equal(resReina[1].detalle.puestoDerivado, "Primera Princesa");
  assert.equal(resReina[2].detalle.puestoDerivado, "Segunda Princesa");
  const resBailarina = res.resultadosRubroSujeto.find((r) => r.rubroVersionId === "a3");
  assert.equal(resBailarina.puntajeNeto, 5);

  // Cero explícito cuenta como 0; fila faltante lanza filas_incompletas
  const conCero = puntajes.map((x) => (x.rubroVersionId === "f1" ? { ...x, valor: 0, noPresentado: true } : x));
  const resCero = motor.calcularResultados2027V23({ comparsas, sujetos, rubros, noches, puntajes: conCero, penalizaciones: [], parametros: paramsV23() });
  assert.equal(resCero.resultadosComparsa[0].puntajeTotal, 105);

  assert.throws(() => motor.calcularResultados2027V23({
    comparsas,
    sujetos,
    rubros,
    noches,
    puntajes: puntajes.slice(1),
    penalizaciones: [],
    parametros: paramsV23(),
  }), { codigo: "filas_incompletas" });
});

test("P3-17: escenarios C1 aislados (650 no es constante) y nominados múltiples sin mezclar personas", () => {
  const noches = ["n1", "n2", "n3"];
  const comparsas = [{ id: "A", categoria: "PRIMERA" }];
  const rubros = [
    { id: "r_aleat", codigo: "mejor_bailarina", tipoSujeto: "PERSONA", tipoRubro: "ALEATORIO", modalidadCalculo: "ALEATORIO", sumaAComparsa: false, evaluable: true },
  ];
  const sujetos = [
    { id: "pA", comparsaId: "A", tipoSujeto: "PERSONA" },
    { id: "pB", comparsaId: "A", tipoSujeto: "PERSONA" },
  ];
  // pA = [5, 1, 5] (avg 11/3 = 3.666...), pB = [1, 5, 1] (avg 7/3 = 2.333...)
  const puntajes = [
    p("r_aleat", "pA", "n1", 5, "J1"), p("r_aleat", "pA", "n1", 5, "J2"),
    p("r_aleat", "pA", "n2", 1, "J1"), p("r_aleat", "pA", "n2", 1, "J2"),
    p("r_aleat", "pA", "n3", 5, "J1"), p("r_aleat", "pA", "n3", 5, "J2"),
    p("r_aleat", "pB", "n1", 1, "J1"), p("r_aleat", "pB", "n1", 1, "J2"),
    p("r_aleat", "pB", "n2", 5, "J1"), p("r_aleat", "pB", "n2", 5, "J2"),
    p("r_aleat", "pB", "n3", 1, "J1"), p("r_aleat", "pB", "n3", 1, "J2"),
  ];

  // Sin escenarioC1 -> regla_pendiente_c1
  assert.throws(() => motor.calcularResultados2027V23({
    comparsas, sujetos, rubros, noches, puntajes, penalizaciones: [], parametros: paramsV23(null),
  }), { codigo: "regla_pendiente_c1" });

  // Provisional A: MEJOR_POR_NOCHE -> aporte comparsa = (5+5+5)/3 = 5; premios individuales NO mezclan notas
  const resA = motor.calcularResultados2027V23({ comparsas, sujetos, rubros, noches, puntajes, penalizaciones: [], parametros: paramsV23(ESCENARIO_A) });
  assert.equal(resA.resultadosComparsa[0].puntajeTotal, 5);
  assert.equal(resA.resultadosRubroSujeto.find((r) => r.sujetoId === "pA").puntajeNeto, 3.66);
  assert.equal(resA.resultadosRubroSujeto.find((r) => r.sujetoId === "pB").puntajeNeto, 2.33);

  // Alternativa B: MEJOR_PROMEDIO_FINAL -> aporte comparsa = 11/3 = 3.66
  const resB = motor.calcularResultados2027V23({ comparsas, sujetos, rubros, noches, puntajes, penalizaciones: [], parametros: paramsV23(ESCENARIO_B) });
  assert.equal(resB.resultadosComparsa[0].puntajeTotal, 3.66);

  // Alternativa SUMA_NOCHES -> 5+5+5 = 15
  const resSuma = motor.calcularResultados2027V23({ comparsas, sujetos, rubros, noches, puntajes, penalizaciones: [], parametros: paramsV23(ESCENARIO_SUMA) });
  assert.equal(resSuma.resultadosComparsa[0].puntajeTotal, 15);
});

test("C4: el excedente de Batería no reduce otros rubros y el total no baja de cero", () => {
  const noches = ["n1", "n2", "n3"];
  const rubros = [
    { id: "bateria", tipoSujeto: "BATERIA" },
    { id: "musica", tipoSujeto: "COMPARSA" },
  ].map(r => ({ ...r, codigo: r.id, tipoRubro: "NOMINATIVO", modalidadCalculo: "FIJO_GENERAL", sumaAComparsa: true, evaluable: true }));
  const calcular = ingreso => motor.calcularResultados2027V23({
    comparsas: [{ id: "A", categoria: "PRIMERA" }],
    noches, rubros, parametros: paramsV23(),
    sujetos: rubros.map(r => ({ id: r.id, comparsaId: "A", tipoSujeto: r.tipoSujeto })),
    puntajes: noches.flatMap((nocheId, i) => rubros.map(r => ({
      nocheId, rubroVersionId: r.id, sujetoId: r.id, filaId: r.id,
      valor: r.id === "bateria" ? [3, 3, 2][i] : 5,
    }))),
    penalizaciones: [
      { tipo: "EXCESO_SHOW_BATERIA", comparsaId: "A", rubroVersionId: "bateria", puntosDescuento: "10.00" },
      { tipo: "RETRASO_INGRESO", comparsaId: "A", puntosDescuento: ingreso },
    ],
  }).resultadosComparsa[0];
  const resultado = calcular("0.50");
  assert.equal(resultado.descuentoRubros, 10);
  assert.equal(resultado.detalle.rubros.find(r => r.codigo === "bateria").puntaje, 0);
  assert.equal(resultado.detalle.generalesNeto, 15);
  assert.equal(resultado.puntajeTotal, 14.5);
  const excedido = calcular("20.00");
  assert.equal(excedido.descuentoGeneral, 20);
  assert.equal(excedido.puntajeTotal, 0);
});

test("P3-18 y P3-19: truncamiento exacto sin redondear (610.456 vs 610.459), descuentos separados y desempate por generales", () => {
  assert.deepEqual(motor.truncarRacional2(610456n, 1000n), { centavos: 61045n, numero: 610.45 });
  assert.deepEqual(motor.truncarRacional2(610459n, 1000n), { centavos: 61045n, numero: 610.45 });

  // Construir escenario real de 3 noches con notas enteras 1..5 donde:
  // Comparsa A: general = 100, fraccional = 1/6 + 2/9 + 1/15 = 41/90 = 0.45555... -> total = 104.45555... -> trunca a 104.45
  // Comparsa B: general = 99,  fraccional = 11/24 = 0.45833...                  -> total = 104.45833... -> trunca a 104.45
  // Truncando ANTES de ordenar, empatan en 104.45; A gana por generales (100 > 99) aunque .45833 > .45555.
  const noches = ["n1", "n2", "n3"];
  const comparsas = [{ id: "A", categoria: "PRIMERA" }, { id: "B", categoria: "PRIMERA" }];
  const rubros = [
    { id: "bat", codigo: "bateria", tipoSujeto: "BATERIA", tipoRubro: "NOMINATIVO", modalidadCalculo: "FIJO_GENERAL", sumaAComparsa: true, evaluable: true },
    { id: "r2", codigo: "r2", tipoSujeto: "PERSONA", tipoRubro: "NOMINATIVO", modalidadCalculo: "FIJO_INDIVIDUAL", sumaAComparsa: true, evaluable: true },
    { id: "r3", codigo: "r3", tipoSujeto: "PERSONA", tipoRubro: "NOMINATIVO", modalidadCalculo: "FIJO_INDIVIDUAL", sumaAComparsa: true, evaluable: true },
    { id: "r5", codigo: "r5", tipoSujeto: "PERSONA", tipoRubro: "NOMINATIVO", modalidadCalculo: "FIJO_INDIVIDUAL", sumaAComparsa: true, evaluable: true },
    { id: "r8", codigo: "r8", tipoSujeto: "PERSONA", tipoRubro: "NOMINATIVO", modalidadCalculo: "FIJO_INDIVIDUAL", sumaAComparsa: true, evaluable: true },
  ];
  const sujetos = [];
  const puntajes = [];
  for (const cid of ["A", "B"]) {
    sujetos.push(
      { id: `${cid}:bat`, comparsaId: cid, tipoSujeto: "BATERIA" },
      { id: `${cid}:r2`, comparsaId: cid, tipoSujeto: "PERSONA" },
      { id: `${cid}:r3`, comparsaId: cid, tipoSujeto: "PERSONA" },
      { id: `${cid}:r5`, comparsaId: cid, tipoSujeto: "PERSONA" },
      { id: `${cid}:r8`, comparsaId: cid, tipoSujeto: "PERSONA" },
    );
  }
  const llenar = (cid, rId, numJ, extras) => {
    let puestos = 0;
    for (const n of noches) {
      for (let j = 1; j <= numJ; j += 1) {
        const val = puestos < extras ? 2 : 1;
        puestos += 1;
        puntajes.push(p(rId, `${cid}:${rId}`, n, val, `J${j}`, cid));
      }
    }
  };
  // General: A = 100 (100/3 no entero -> usar suma exacta con 7 jueces por noche? mejor 34+33+33 = 100 y 33+33+33 = 99)
  const genA = [34, 33, 33];
  const genB = [33, 33, 33];
  noches.forEach((n, idx) => {
    // Usar 7 jurados (max 35/noche)
    let remA = genA[idx];
    let remB = genB[idx];
    for (let j = 1; j <= 7; j += 1) {
      const vA = Math.min(5, remA - (7 - j));
      const vB = Math.min(5, remB - (7 - j));
      remA -= vA;
      remB -= vB;
      puntajes.push(p("bat", "A:bat", n, vA, `J${j}`, "A"));
      puntajes.push(p("bat", "B:bat", n, vB, `J${j}`, "B"));
    }
  });
  llenar("A", "r2", 2, 1); // 7/6 = 1 + 1/6
  llenar("A", "r3", 3, 2); // 11/9 = 1 + 2/9
  llenar("A", "r5", 5, 1); // 16/15 = 1 + 1/15
  llenar("A", "r8", 8, 0); // 24/24 = 1

  llenar("B", "r2", 2, 6); // 12/6 = 2
  llenar("B", "r3", 3, 0); // 1
  llenar("B", "r5", 5, 0); // 1
  llenar("B", "r8", 8, 11); // 35/24 = 1 + 11/24

  const res = motor.calcularResultados2027V23({ comparsas, sujetos, rubros, noches, puntajes, penalizaciones: [], parametros: paramsV23() });
  assert.deepEqual(res.resultadosComparsa.map((c) => [c.comparsaId, c.puntajeTotal, c.posicion, c.empatado]), [
    ["A", 104.45, 1, false],
    ["B", 104.45, 2, false],
  ]);
  assert.equal(res.empates.length, 0);
  assert.equal(res.resultadosComparsa[0].detalle.desempatePorGenerales.resuelto, true);

  // Descuentos separados sin doble descuento
  const resPen = motor.calcularResultados2027V23({
    comparsas: [{ id: "A", categoria: "PRIMERA" }],
    sujetos: sujetos.filter((s) => s.comparsaId === "A"),
    rubros,
    noches,
    puntajes: puntajes.filter((x) => x.comparsaId === "A"),
    penalizaciones: [
      { tipo: "EXCESO_SHOW_BATERIA", comparsaId: "A", rubroVersionId: "bat", puntosDescuento: "1.00" },
      { tipo: "RETRASO_INGRESO", comparsaId: "A", puntosDescuento: "2.00" },
    ],
    parametros: paramsV23(),
  });
  const ca = resPen.resultadosComparsa[0];
  assert.equal(ca.detalle.generalesBruto, 100);
  assert.equal(ca.descuentoRubros, 1);
  assert.equal(ca.descuentoGeneral, 2);
  assert.equal(ca.detalle.generalesNeto, 99);
  assert.equal(ca.puntajeTotal, 101.45);
});

test("P3-19 BD: GOYA_2027_V2_3 bloquea sin escenarioC1, persiste snapshot reproducible y bloquea empate total hasta resolución COC", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    const admin = "u-admin-p3";
    const escribano = "u-escribano-p3";
    const j1 = "u-j1-p3";
    const edicionId = randomUUID();
    const versionId = randomUUID();
    const espId = randomUUID();
    const compA = randomUUID();
    const compB = randomUUID();
    const sujA = randomUUID();
    const sujB = randomUUID();
    const rubroId = randomUUID();
    const filaA = randomUUID();
    const filaB = randomUUID();

    await pool.query(
      `INSERT INTO usuario (id, nombre, correo, correo_verificado) VALUES
         ($1, 'Admin', 'a-p3@test', true), ($2, 'Escribano', 'e-p3@test', true), ($3, 'J1', 'j1-p3@test', true)`,
      [admin, escribano, j1],
    );
    await pool.query(
      `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
       SELECT $1, id, NULL, true FROM rol WHERE codigo = 'ADMINISTRADOR'`,
      [admin],
    );
    for (const [u, r] of [[escribano, "ESCRIBANO"], [j1, "JURADO"]]) {
      await pool.query(
        `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
         SELECT $1, id, $3, false FROM rol WHERE codigo = $2`,
        [u, r, admin],
      );
    }
    await pool.query(
      `INSERT INTO edicion (id, nombre, anio, version_motor, version_plantilla, estado, creada_por)
       VALUES ($1, 'Goya 2027 P3', 2027, 'GOYA_2027_V2_3', 'GOYA_2027_V2_3', 'CONFIGURING', $2)`,
      [edicionId, admin],
    );
    await pool.query(
      `INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por)
       VALUES ($1, $2, 1, 'BORRADOR', 'GOYA_2027_V2_3', $3)`,
      [versionId, edicionId, admin],
    );
    await pool.query("INSERT INTO escala_puntaje_version (version_id, edicion_id, minimo, maximo) VALUES ($1, $2, 1, 5)", [versionId, edicionId]);
    await pool.query("INSERT INTO especialidad (id, edicion_id, codigo, nombre, orden) VALUES ($1, $2, 'J1', 'Baile', 1)", [espId, edicionId]);
    await pool.query(
      "INSERT INTO comparsa (id, edicion_id, categoria, nombre) VALUES ($1, $3, 'PRIMERA', 'Aramí'), ($2, $3, 'PRIMERA', 'Aymará')",
      [compA, compB, edicionId],
    );
    await pool.query(
      "INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, nombre) VALUES ($1, $3, $4, 'COMPARSA', 'Aramí'), ($2, $3, $5, 'COMPARSA', 'Aymará')",
      [sujA, sujB, edicionId, compA, compB],
    );
    await pool.query(
      `INSERT INTO rubro_version (id, edicion_id, version_id, codigo, nombre, tipo_sujeto, tipo_rubro, orden, evaluable, modalidad_calculo, suma_a_comparsa)
       VALUES ($1, $2, $3, 'coreografia_general', 'Coreografía general', 'COMPARSA', 'NOMINATIVO', 1, true, 'FIJO_GENERAL', true)`,
      [rubroId, edicionId, versionId],
    );
    await pool.query("INSERT INTO rubro_especialidad (edicion_id, rubro_version_id, especialidad_id) VALUES ($1, $2, $3)", [edicionId, rubroId, espId]);
    await pool.query(
      `INSERT INTO fila_planilla (id, edicion_id, especialidad_id, rubro_version_id, sujeto_id, orden, origen) VALUES
         ($1, $3, $4, $5, $6, 1, 'GENERADA'), ($2, $3, $4, $5, $7, 2, 'GENERADA')`,
      [filaA, filaB, edicionId, espId, rubroId, sujA, sujB],
    );

    const noches = [];
    for (const orden of [1, 2, 3]) {
      const nId = randomUUID();
      const aId = randomUUID();
      noches.push({ nId, aId });
      await pool.query("INSERT INTO noche (id, edicion_id, orden, nombre, tipo, cuenta_para_puntaje) VALUES ($1, $2, $3, $4, 'COMPETENCIA', true)", [nId, edicionId, orden, `Noche ${orden}`]);
      await pool.query("INSERT INTO orden_presentacion (edicion_id, noche_id, comparsa_id, orden_presentacion) VALUES ($1, $2, $3, 1), ($1, $2, $4, 2)", [edicionId, nId, compA, compB]);
      await pool.query("INSERT INTO configuracion_planilla_noche (edicion_id, version_id, noche_id, especialidad_id) VALUES ($1, $2, $3, $4)", [edicionId, versionId, nId, espId]);
      await pool.query(
        `INSERT INTO configuracion_planilla_noche_fila (edicion_id, version_id, noche_id, especialidad_id, fila_id, rubro_id, orden) VALUES
           ($1, $2, $3, $4, $5, $7, 1), ($1, $2, $3, $4, $6, $7, 2)`,
        [edicionId, versionId, nId, espId, filaA, filaB, rubroId],
      );
      await pool.query("INSERT INTO asignacion_jurado (id, edicion_id, jurado_id, noche_id, especialidad_id, creada_por) VALUES ($1, $2, $3, $4, $5, $6)", [aId, edicionId, j1, nId, espId, admin]);
    }
    await pool.query("UPDATE edicion SET estado = 'OPEN', abierta_por = $2, abierta_en = now() WHERE id = $1", [edicionId, admin]);
    await pool.query("UPDATE version_reglamento SET estado = 'PUBLICADA', publicada_por = $2, publicada_en = now() WHERE id = $1", [versionId, admin]);
    await pool.query("UPDATE version_reglamento SET estado = 'CONGELADA', congelada_en = now() WHERE id = $1", [versionId]);
    for (const n of noches) {
      await pool.query("UPDATE noche SET estado = 'OPEN', abierta_en = now() WHERE id = $1", [n.nId]);
      const { rows: [inst] } = await pool.query("INSERT INTO instantanea_planillas_esperadas (edicion_id, noche_id, version_id, congelada_en, filas_configuradas) VALUES ($1, $2, $3, now(), true) RETURNING id", [edicionId, n.nId, versionId]);
      await pool.query("INSERT INTO instantanea_planilla_esperada_detalle (instantanea_id, edicion_id, noche_id, asignacion_id) VALUES ($1, $2, $3, $4)", [inst.id, edicionId, n.nId, n.aId]);
      await recibirPlanilla(pool, j1, {
        operationId: randomUUID(),
        asignacionId: n.aId,
        versionId,
        puntajes: [
          { filaId: filaA, valor: 5, noPresentado: false },
          { filaId: filaB, valor: 5, noPresentado: false },
        ],
      });
      await pool.query("UPDATE noche SET estado = 'CLOSED', cerrada_por = $2 WHERE id = $1", [n.nId, escribano]);
    }
    await pool.query("UPDATE edicion SET estado = 'CLOSED', cerrada_por = $2 WHERE id = $1", [edicionId, escribano]);
    await abrirEscrutinio(pool, { edicionId, actorId: escribano });

    // Sin escenarioC1 -> sigue bloqueado con motor_no_habilitado
    await assert.rejects(
      () => calcularResultadosEdicion(pool, { edicionId, actorId: escribano, datos: {} }),
      (err) => err.codigo === "motor_no_habilitado",
    );

    // Con escenarioC1 -> calcula snapshot GOYA_2027_V2_3 con empate persistente en 1er puesto
    const reglas = [{ edicionId, versionId, motor: "GOYA_2027_V2_3", revision: "ensayo-P3", escenarioC1: ESCENARIO_A,
      autoridad: "COC simulada", fechaRatificacion: "2027-01-01", referenciaActa: "Prueba P3" }];
    const snap = await calcularResultadosEdicion(pool, {
      edicionId,
      actorId: escribano,
    }, reglas);
    assert.equal(snap.algoritmo, "GOYA_2027_V2_3");
    assert.equal(snap.comparsas.length, 2);
    assert.equal(snap.comparsas[0].puntajeTotal, 15);
    assert.equal(snap.comparsas[1].puntajeTotal, 15);
    assert.equal(snap.empates.length, 1);
    assert.equal(snap.empates[0].ambito, "COMPARSA");
    assert.equal(snap.empates[0].estado, "PENDIENTE");

    // Publicar bloqueado hasta resolución COC
    await assert.rejects(
      () => publicarResultadoEdicion(pool, { edicionId, calculoId: snap.id, actorId: escribano }, reglas),
      (err) => err.codigo === "empates_pendientes",
    );

    await resolverEmpateResultado(pool, {
      edicionId,
      calculoId: snap.id,
      empateId: snap.empates[0].id,
      actorId: escribano,
      datos: { ganadorId: compA, motivoResolucion: "Resolución COC", referenciaActa: "ACTA-COC-2027-01" },
    });
    const solicitud = { edicionId, calculoId: snap.id, actorId: escribano };
    await assert.rejects(() => publicarResultadoEdicion(pool, solicitud), { codigo: "motor_no_habilitado" });
    await assert.rejects(() => publicarResultadoEdicion(pool, solicitud, [{ ...reglas[0], revision: "otra" }]),
      { codigo: "calculo_desactualizado" });
    const publicado = await publicarResultadoEdicion(pool, solicitud, reglas);
    assert.equal(publicado.estado, "PUBLICADO");
  });
});
