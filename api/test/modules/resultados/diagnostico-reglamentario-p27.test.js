import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { crearRutasAdminEdiciones } from "../../../src/modules/ediciones/admin-ediciones.routes.js";
import { diagnosticarPreparacionReglamentaria, resolverReglasOficiales } from "../../../src/modules/resultados/reglas-oficiales.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";

test("P31: diagnóstico y cálculo rechazan catálogos ambiguos, incompletos o inválidos", () => {
  const edicion = { id: "e", version_motor: "GOYA_2027_V2_3" };
  const version = { id: "v", estado: "CONGELADA" };
  const noches = Array(3).fill({ tipo: "COMPETENCIA", estado: "CLOSED" });
  const sinActa = {
    edicionId: "e", versionId: "v", motor: edicion.version_motor, revision: "r1",
    escenarioC1: { seleccionNominado: "MEJOR_POR_NOCHE", acumulacionIndividuales: "PROMEDIO_NOCHES" },
  };
  const valida = { ...sinActa, autoridad: "COC", fechaRatificacion: "2027-01-02", referenciaActa: "Ensayo" };
  for (const catalogo of [
    [sinActa], [valida, valida], [{ ...valida, escenarioC1: {} }],
    [{ ...valida, fechaRatificacion: "2027-02-30" }], [{ ...valida, referenciaActa: " " }],
    [{ ...valida, criterioDesempateGenerales: "OTRO" }], [{ ...valida, divisorNochesSuspendidasC3: "OTRO" }],
    [{ ...valida, bloquearPublicacionPorIncidenciasAsistencia: "false" }],
  ]) {
    const d = diagnosticarPreparacionReglamentaria({ edicion, version, noches, catalogo });
    assert.equal(d.calculoOficialHabilitado, false);
    assert.ok(d.decisionesPendientes.every((item) => item.estado === "PENDIENTE"));
    assert.equal(resolverReglasOficiales(edicion, version.id, false, catalogo).impedimentos[0].codigo, "motor_no_habilitado");
  }
  const d = diagnosticarPreparacionReglamentaria({
    edicion, version, noches, catalogo: [{ ...valida, decisionesRatificadas: ["C2", "C6"] }],
  });
  assert.deepEqual(d.decisionesPendientes.filter((i) => i.estado === "RATIFICADA").map((i) => i.id), ["C1", "C2", "C6"]);
});

test("P27-129/130/131/132: diagnóstico reglamentario previo sin noches cerradas, C1/C3, metadatos completos e históricas", () => {
  const edV23 = { id: "ed-2027", version_motor: "GOYA_2027_V2_3" };
  const verBorrador = { id: "ver-1", estado: "BORRADOR" };
  const nochesTres = [
    { tipo: "COMPETENCIA", estado: "DRAFT" },
    { tipo: "COMPETENCIA", estado: "DRAFT" },
    { tipo: "COMPETENCIA", estado: "DRAFT" },
  ];

  // Sin C1: explica el impedimento incluso antes de tener noches cerradas.
  const sinC1 = diagnosticarPreparacionReglamentaria({ edicion: edV23, version: verBorrador, noches: nochesTres, catalogo: [] });
  assert.equal(sinC1.calculoOficialHabilitado, false);
  assert.ok(sinC1.impedimentosCalculo.some((i) => i.codigo === "motor_no_habilitado"));
  assert.equal(sinC1.decisionesPendientes.length, 6);
  assert.equal(sinC1.decisionesPendientes.find((d) => d.id === "C1").estado, "PENDIENTE");

  // Con metadatos incompletos (declara autoridad pero falta referenciaActa): sigue bloqueado.
  const incompleta = resolverReglasOficiales(
    edV23,
    "ver-1",
    false,
    [{
      edicionId: "ed-2027",
      motor: "GOYA_2027_V2_3",
      versionId: "ver-1",
      revision: "r1",
      autoridad: "COC",
      fechaRatificacion: "2027-01-10",
      escenarioC1: { seleccionNominado: "MEJOR_POR_NOCHE", acumulacionIndividuales: "PROMEDIO_NOCHES" },
    }],
  );
  assert.equal(incompleta.impedimentos.some((i) => i.codigo === "motor_no_habilitado"), true);

  // Con C1 completo pero una noche suspendida y sin C3: bloquea por C3.
  const nochesConSusp = [
    { tipo: "COMPETENCIA", estado: "CLOSED" },
    { tipo: "COMPETENCIA", estado: "SUSPENDED" },
    { tipo: "COMPETENCIA", estado: "OPEN" },
  ];
  const catalogoSoloC1 = [{
    edicionId: "ed-2027",
    motor: "GOYA_2027_V2_3",
    versionId: "ver-1",
    revision: "rev-2027-1",
    autoridad: "COC",
    fechaRatificacion: "2027-01-10",
    referenciaActa: "Acta COC 01/2027",
    escenarioC1: { seleccionNominado: "MEJOR_POR_NOCHE", acumulacionIndividuales: "PROMEDIO_NOCHES" },
  }];
  const conSusp = diagnosticarPreparacionReglamentaria({ edicion: edV23, version: { id: "ver-1", estado: "CONGELADA" }, noches: nochesConSusp, catalogo: catalogoSoloC1 });
  assert.equal(conSusp.calculoOficialHabilitado, false);
  assert.equal(conSusp.congelada, true);
  assert.equal(conSusp.calendario.requiereC3, true);
  assert.ok(conSusp.impedimentosCalculo.some((i) => i.codigo === "regla_pendiente_c3"));

  // Con C1 y C3 completos: habilitado.
  const catalogoCompleto = [{
    ...catalogoSoloC1[0],
    divisorNochesSuspendidasC3: "NOCHES_VALIDAS",
  }];
  const ok = diagnosticarPreparacionReglamentaria({ edicion: edV23, version: { id: "ver-1", estado: "CONGELADA" }, noches: nochesConSusp, catalogo: catalogoCompleto });
  assert.equal(ok.calculoOficialHabilitado, true);
  assert.equal(ok.impedimentosCalculo.length, 0);

  // Edición histórica conserva cálculo habilitado sin exigir C1–C6.
  const hist = diagnosticarPreparacionReglamentaria({
    edicion: { id: "ed-2026", version_motor: "GOYA_2026_V1" },
    version: { id: "ver-hist", estado: "CONGELADA" },
    noches: [],
    catalogo: [],
  });
  assert.equal(hist.esHistorica, true);
  assert.equal(hist.calculoOficialHabilitado, true);
});

test("P27-129 HTTP: GET /api/admin/ediciones/:edicionId/diagnostico-reglamentario funciona en CONFIGURING", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    const admin = "u-admin";
    const edId = "17000000-0000-4000-8000-000000000027";
    const verId = "37000000-0000-4000-8000-000000000001";
    await pool.query(
      "INSERT INTO usuario (id, nombre, correo, correo_verificado) VALUES ($1, 'Admin', 'admin-p27@example.test', true)",
      [admin],
    );
    await pool.query(
      `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
       SELECT $1, id, $1, false FROM rol WHERE codigo = 'ADMINISTRADOR'`,
      [admin],
    );
    await pool.query(
      `INSERT INTO edicion (id, nombre, anio, estado, creada_por, version_motor, version_plantilla)
       VALUES ($1, 'Goya 2027 P27', 2027, 'CONFIGURING', $2, 'GOYA_2027_V2_3', 'GOYA_2027_V2_3')`,
      [edId, admin],
    );
    await pool.query(
      `INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por)
       VALUES ($1, $2, 1, 'BORRADOR', 'GOYA_2027_V2_3', $3)`,
      [verId, edId, admin],
    );
    await pool.query(
      `INSERT INTO noche (edicion_id, orden, nombre, tipo)
       VALUES ($1, 1, 'N1', 'COMPETENCIA'), ($1, 2, 'N2', 'COMPETENCIA'), ($1, 3, 'N3', 'COMPETENCIA')`,
      [edId],
    );

    const app = express();
    app.use(crearRutasAdminEdiciones({
      pool,
      obtenerSesion: async () => ({ user: { id: admin } }),
    }));
    const srv = app.listen(0, "127.0.0.1");
    await once(srv, "listening");
    try {
      const base = `http://127.0.0.1:${srv.address().port}`;
      // Ignora escenarios arbitrarios que intente inyectar el cliente por query string.
      const res = await fetch(`${base}/${edId}/diagnostico-reglamentario?escenarioC1=MEJOR_POR_NOCHE`);
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.calculoOficialHabilitado, false);
      assert.equal(body.calendario.cerradas, 0);
      assert.ok(body.impedimentosCalculo.some((i) => i.codigo === "motor_no_habilitado"));
    } finally {
      await new Promise((resolve) => srv.close(resolve));
    }
  });
});
