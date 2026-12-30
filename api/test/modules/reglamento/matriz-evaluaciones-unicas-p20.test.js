import assert from "node:assert/strict";
import test from "node:test";
import { aplicarPlantillaGoya, MATRIZ_GENERALES_V2_3 } from "../../../src/modules/reglamento/plantilla-goya.js";
import { generarPlanilla, registrarCandidatura } from "../../../src/modules/reglamento/planilla.js";
import { obtenerChecklistPublicacion } from "../../../src/modules/reglamento/publicacion-reglamento.js";
import { calcularResultados2027V23 } from "../../../src/modules/resultados/resultados.engine.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";

const admin = "u-admin";
const edicion = "13000000-0000-4000-8000-000000000027";
const version = "33000000-0000-4000-8000-000000000001";
const compA = "53000000-0000-4000-8000-000000000001";
const n1 = "23000000-0000-4000-8000-000000000001";
const n2 = "23000000-0000-4000-8000-000000000002";
const n3 = "23000000-0000-4000-8000-000000000003";

async function prepararEdicion(pool) {
  await pool.query(
    `INSERT INTO usuario (id, nombre, correo, correo_verificado)
     VALUES ($1, 'Admin', 'admin-p20@example.test', true)`,
    [admin],
  );
  await pool.query(
    `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
     SELECT $1, id, $1, false FROM rol WHERE codigo = 'ADMINISTRADOR'`,
    [admin],
  );
  await pool.query(
    `INSERT INTO edicion (id, nombre, anio, estado, creada_por, version_motor, version_plantilla)
     VALUES ($1, 'Goya 2027 P20', 2027, 'CONFIGURING', $2, 'GOYA_2027_V2_3', 'GOYA_2027_V2_3')`,
    [edicion, admin],
  );
  await pool.query(
    `INSERT INTO noche (id, edicion_id, orden, nombre, tipo)
     VALUES ($1, $4, 1, 'N1', 'COMPETENCIA'), ($2, $4, 2, 'N2', 'COMPETENCIA'), ($3, $4, 3, 'N3', 'COMPETENCIA')`,
    [n1, n2, n3, edicion],
  );
  await pool.query(
    `INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por)
     VALUES ($1, $2, 1, 'BORRADOR', 'MANUAL', $3)`,
    [version, edicion, admin],
  );
  await pool.query(
    `INSERT INTO comparsa (id, edicion_id, nombre, categoria)
     VALUES ($1, $2, 'Comparsa Matriz Ficticia', 'PRIMERA')`,
    [compA, edicion],
  );
  await aplicarPlantillaGoya(pool, { edicionId: edicion, versionId: version, actorId: admin });
  await pool.query(
    `INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, tipo_sujeto, nombre)
     VALUES ($1, $2, 'COMPARSA', 'Comparsa Matriz Ficticia'),
            ($1, $2, 'CARRO', 'Carro Ficticio 1'),
            ($1, $2, 'CARROZA_REINA', 'Carroza Ficticia 1'),
            ($1, $2, 'BANDA_MUSICAL', 'Banda Ficticia'),
            ($1, $2, 'TEMA_INEDITO', 'Tema Ficticio'),
            ($1, $2, 'BATERIA', 'Batería Ficticia')`,
    [edicion, compA],
  );
}

test("P20-92/93/94/96: matriz exacta 24 subrubros (60/60/60 = 180/noche), sin fila extra de evolucion_de_grupos con mejor_grupo y comisión única tras regenerar", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararEdicion(pool);

    const { rows: rubros } = await pool.query(
      "SELECT id, codigo FROM rubro_version WHERE version_id = $1",
      [version],
    );
    const idPorCodigo = new Map(rubros.map((r) => [r.codigo, r.id]));

    // Sin candidaturas de mejor_grupo: generarPlanilla SÍ crea evolucion_de_grupos (no retira evaluación necesaria).
    await generarPlanilla(pool, { edicionId: edicion, versionId: version, actorId: admin });
    const { rows: evolSinMejor } = await pool.query(
      `SELECT f.id FROM fila_planilla f
         JOIN rubro_version r ON r.id = f.rubro_version_id
        WHERE r.version_id = $1 AND r.codigo = 'evolucion_de_grupos' AND NOT f.excluida`,
      [version],
    );
    assert.equal(evolSinMejor.length, 2, "Sin mejor_grupo debe conservarse evolucion_de_grupos para J1 y J2");

    // Registrar Comisión de Frente y un Mejor Grupo de Pasistas.
    await registrarCandidatura(pool, {
      edicionId: edicion,
      versionId: version,
      comparsaId: compA,
      actorId: admin,
      datos: {
        sujeto: { tipoSujeto: "GRUPO", nombre: "Comisión Frente Ficticia", cantidadIntegrantes: 8 },
        rubroIds: [idPorCodigo.get("comision_de_frente")],
      },
    });
    await registrarCandidatura(pool, {
      edicionId: edicion,
      versionId: version,
      comparsaId: compA,
      actorId: admin,
      datos: {
        sujeto: { tipoSujeto: "GRUPO", nombre: "Grupo Pasistas Ficticio", cantidadIntegrantes: 6 },
        rubroIds: [idPorCodigo.get("mejor_grupo")],
      },
    });

    // Regenerar el borrador real, sin retirar las filas anteriores desde la prueba.
    await generarPlanilla(pool, { edicionId: edicion, versionId: version, actorId: admin });
    await generarPlanilla(pool, { edicionId: edicion, versionId: version, actorId: admin });

    const { rows: evolConMejor } = await pool.query(
      `SELECT f.id FROM fila_planilla f
         JOIN rubro_version r ON r.id = f.rubro_version_id
        WHERE r.version_id = $1 AND r.codigo = 'evolucion_de_grupos' AND NOT f.excluida`,
      [version],
    );
    assert.equal(evolConMejor.length, 0, "Con mejor_grupo cubierto no debe generarse fila extra de evolucion_de_grupos");

    // Checklist acepta la cobertura vía mejor_grupo sin exigir fila adicional de evolucion_de_grupos.
    const checklist = await obtenerChecklistPublicacion(pool, { edicionId: edicion, versionId: version });
    const bloqEvol = checklist.bloqueantes.filter((b) =>
      String(b.mensaje ?? "").includes("Grupos") || String(b.mensaje ?? "").includes("Evolución"),
    );
    assert.equal(bloqEvol.length, 0, `No debe bloquear evolucion_de_grupos: ${JSON.stringify(bloqEvol)}`);

    const excluir = (excluida) => pool.query(
      `UPDATE fila_planilla SET excluida = $1 WHERE id = (
         SELECT id FROM fila_planilla WHERE rubro_version_id = $2 ORDER BY id LIMIT 1
       )`, [excluida, idPorCodigo.get("mejor_grupo")],
    );
    await excluir(true);
    await generarPlanilla(pool, { edicionId: edicion, versionId: version, actorId: admin });
    const parcial = await obtenerChecklistPublicacion(pool, { edicionId: edicion, versionId: version });
    assert.ok(parcial.bloqueantes.some((b) => b.codigo === "cobertura_grupos_incompleta"));
    await excluir(false);
    await generarPlanilla(pool, { edicionId: edicion, versionId: version, actorId: admin });

    // Verificar Comisión de Frente única por especialidad (J1 y J2) y sin coreografia_comision_de_frente.
    const { rows: comFilas } = await pool.query(
      `SELECT r.codigo, e.nombre AS especialidad
         FROM fila_planilla f
         JOIN rubro_version r ON r.id = f.rubro_version_id
         JOIN especialidad e ON e.id = f.especialidad_id
        WHERE r.version_id = $1 AND r.codigo IN ('comision_de_frente', 'coreografia_comision_de_frente') AND NOT f.excluida
        ORDER BY r.codigo, e.orden`,
      [version],
    );
    assert.deepEqual(
      comFilas,
      [
        { codigo: "comision_de_frente", especialidad: "Baile" },
        { codigo: "comision_de_frente", especialidad: "Vestuario" },
      ],
    );

    // Verificar matriz exacta de códigos efectivos de los 24 subrubros generales.
    const { rows: filasGen } = await pool.query(
      `SELECT r.codigo, e.nombre AS especialidad
         FROM fila_planilla f
         JOIN rubro_version r ON r.id = f.rubro_version_id
         JOIN especialidad e ON e.id = f.especialidad_id
         JOIN rubro_version p ON p.id = r.padre_id
        WHERE r.version_id = $1 AND NOT f.excluida`,
      [version],
    );
    const porCodigo = new Map();
    for (const row of filasGen) {
      if (!porCodigo.has(row.codigo)) porCodigo.set(row.codigo, []);
      porCodigo.get(row.codigo).push(row.especialidad);
    }
    // Sustituir las filas reutilizadas de comisión y grupo por sus equivalentes efectivos para contrastar la matriz.
    porCodigo.set("coreografia_comision_de_frente", ["Baile", "Vestuario"]);
    porCodigo.set("evolucion_de_grupos", ["Baile", "Vestuario"]);

    const maxPorJurado = { Baile: 0, Vestuario: 0, Batería: 0 };
    for (const [codigo, esperadas] of Object.entries(MATRIZ_GENERALES_V2_3)) {
      const reales = [...new Set(porCodigo.get(codigo) ?? [])].sort();
      assert.deepEqual(reales, [...esperadas].sort(), `Subrubro ${codigo}`);
      for (const esp of reales) maxPorJurado[esp] += 5;
    }
    assert.deepEqual(maxPorJurado, { Baile: 60, Vestuario: 60, Batería: 60 });
    assert.equal(maxPorJurado.Baile + maxPorJurado.Vestuario + maxPorJurado.Batería, 180);
  });
});

test("P20-95: cambiar todas las notas infantiles no altera el campeonato ni la selección del grupo adulto (5 y 4 → 4,5 y aporte 9)", () => {
  const rubros = [
    { id: "r-coreo", codigo: "coreografia", padreId: null, modalidadCalculo: "FIJO_GENERAL", sumaAComparsa: true, evaluable: true, tipoSujeto: "COMPARSA" },
    { id: "r-coreo-g", codigo: "coreografia_general", padreId: "r-coreo", evaluable: true, tipoSujeto: "COMPARSA" },
    { id: "r-coreo-p", codigo: "puesta_en_escena", padreId: "r-coreo", evaluable: true, tipoSujeto: "COMPARSA" },
    { id: "r-comision", codigo: "comision_de_frente", padreId: null, modalidadCalculo: "FIJO_INDIVIDUAL", sumaAComparsa: false, evaluable: true, tipoSujeto: "GRUPO" },
    { id: "r-grupo", codigo: "mejor_grupo", padreId: null, modalidadCalculo: "ALEATORIO", sumaAComparsa: false, evaluable: true, tipoSujeto: "GRUPO", puestosPremiados: 1 },
    { id: "r-grupo-inf", codigo: "grupo_infantil", padreId: null, modalidadCalculo: "FIJO_INDIVIDUAL", sumaAComparsa: false, categoriaEsInfantil: true, evaluable: true, tipoSujeto: "GRUPO", puestosPremiados: 1 },
  ];
  const comparsas = [{ id: "c1", categoria: "PRIMERA" }];
  const sujetos = [
    { id: "s-comp", comparsaId: "c1", tipoSujeto: "COMPARSA" },
    { id: "s-com", comparsaId: "c1", tipoSujeto: "GRUPO" },
    { id: "s-g1", comparsaId: "c1", tipoSujeto: "GRUPO" },
    { id: "s-g2", comparsaId: "c1", tipoSujeto: "GRUPO" },
    { id: "s-inf", comparsaId: "c1", tipoSujeto: "GRUPO" },
  ];
  const noches = [n1, n2, n3];
  const armarPuntajes = (notaInfantil) => {
    const out = [];
    for (const nocheId of noches) {
      out.push(
        { filaId: "f-cg", nocheId, rubroVersionId: "r-coreo-g", sujetoId: "s-comp", valor: 5, noPresentado: false },
        { filaId: "f-cp", nocheId, rubroVersionId: "r-coreo-p", sujetoId: "s-comp", valor: 5, noPresentado: false },
        { filaId: "f-com1", nocheId, rubroVersionId: "r-comision", sujetoId: "s-com", valor: 5, noPresentado: false },
        { filaId: "f-com2", nocheId, rubroVersionId: "r-comision", sujetoId: "s-com", valor: 5, noPresentado: false },
        // Grupo 1: 5 (J1) y 4 (J2) -> media 4,5, aporte general = 9.
        { filaId: "f-g1-j1", nocheId, rubroVersionId: "r-grupo", sujetoId: "s-g1", valor: 5, noPresentado: false },
        { filaId: "f-g1-j2", nocheId, rubroVersionId: "r-grupo", sujetoId: "s-g1", valor: 4, noPresentado: false },
        // Grupo 2: 3 y 3 -> media 3.
        { filaId: "f-g2-j1", nocheId, rubroVersionId: "r-grupo", sujetoId: "s-g2", valor: 3, noPresentado: false },
        { filaId: "f-g2-j2", nocheId, rubroVersionId: "r-grupo", sujetoId: "s-g2", valor: 3, noPresentado: false },
        // Grupo infantil (no debe afectar ni campeonato ni mejor_grupo).
        { filaId: "f-inf-j1", nocheId, rubroVersionId: "r-grupo-inf", sujetoId: "s-inf", valor: notaInfantil, noPresentado: false },
        { filaId: "f-inf-j2", nocheId, rubroVersionId: "r-grupo-inf", sujetoId: "s-inf", valor: notaInfantil, noPresentado: false },
      );
    }
    return out;
  };
  const parametros = {
    categoriasGenerales: ["PRIMERA"],
    escenarioC1: { seleccionNominado: "MEJOR_POR_NOCHE", acumulacionIndividuales: "PROMEDIO_NOCHES" },
  };
  const res1 = calcularResultados2027V23({ comparsas, sujetos, rubros, puntajes: armarPuntajes(1), noches, parametros });
  const res5 = calcularResultados2027V23({ comparsas, sujetos, rubros, puntajes: armarPuntajes(5), noches, parametros });

  assert.equal(res1.resultadosComparsa[0].puntajeTotal, res5.resultadosComparsa[0].puntajeTotal);
  assert.equal(res1.resultadosComparsa[0].puntajeFijos, res5.resultadosComparsa[0].puntajeFijos);
  assert.equal(res1.resultadosComparsa[0].puntajeFijos, 87); // (5 + 5 + 10 + 9) * 3 = 87
  assert.equal(res1.resultadosComparsa[0].detalle.coreografiaReutilizacion[0].grupoSeleccionadoId, "s-g1");
  assert.equal(res1.resultadosComparsa[0].detalle.coreografiaReutilizacion[0].grupoSumaOriginal, 9);
});
