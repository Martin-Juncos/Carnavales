import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { crearRutasAdminPlanilla } from "../../../src/modules/reglamento/admin-planilla.routes.js";
import { obtenerChecklistPublicacion } from "../../../src/modules/reglamento/publicacion-reglamento.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

// Verifica las filas de planilla: generación, nominaciones con topes, exclusiones y congelación.
// Requiere TEST_DATABASE_URL apuntando a una base descartable.
const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";

const admin = "u-admin";
const jurado = "u-jurado";
const edicion = "10000000-0000-0000-0000-000000000027";
const version = "30000000-0000-0000-0000-000000000001";
const j1 = "40000000-0000-0000-0000-000000000001";
const j3 = "40000000-0000-0000-0000-000000000003";

async function preparar(pool) {
  await pool.query(
    `INSERT INTO usuario (id, nombre, correo, correo_verificado)
     VALUES ($1, 'Admin', 'admin@example.test', true), ($2, 'Jurado', 'jurado@example.test', true)`,
    [admin, jurado],
  );
  await pool.query(
    `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
     SELECT u.id, r.id, $1, false
       FROM (VALUES ($2::text, 'ADMINISTRADOR'), ($3::text, 'JURADO')) AS u(id, codigo)
       JOIN rol r ON r.codigo = u.codigo`,
    [admin, admin, jurado],
  );
  await pool.query(
    `INSERT INTO edicion (id, nombre, anio, estado, creada_por)
     VALUES ($1, 'Carnaval 2027', 2027, 'CONFIGURING', $2)`,
    [edicion, admin],
  );
  await pool.query(
    `INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por)
     VALUES ($1, $2, 1, 'BORRADOR', 'Borrador de prueba', $3)`,
    [version, edicion, admin],
  );
  await pool.query(
    `INSERT INTO especialidad (id, edicion_id, nombre, codigo, orden)
     VALUES ($1, $3, 'Vestuario', 'J1', 1), ($2, $3, 'Batería', 'J3', 3)`,
    [j1, j3, edicion],
  );
  await pool.query(
    `INSERT INTO noche (edicion_id, orden, nombre, tipo) VALUES ($1, 1, 'Primera', 'COMPETENCIA')`,
    [edicion],
  );
}

// Dos comparsas: C1 con un carro y dos carrozas; C2 con una carroza.
async function padron(pool) {
  const { rows: [c1] } = await pool.query(
    `INSERT INTO comparsa (edicion_id, nombre, categoria) VALUES ($1, 'Alfa', 'PRIMERA') RETURNING id`,
    [edicion],
  );
  const { rows: [c2] } = await pool.query(
    `INSERT INTO comparsa (edicion_id, nombre, categoria) VALUES ($1, 'Beta', 'PRIMERA') RETURNING id`,
    [edicion],
  );
  const { rows: [carro] } = await pool.query(
    `INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, tipo_sujeto, nombre)
     VALUES ($1, $2, 'CARRO', 'Carro alegórico') RETURNING id`,
    [edicion, c1.id],
  );
  const { rows: [reinaA] } = await pool.query(
    `INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, tipo_sujeto, nombre)
     VALUES ($1, $2, 'CARROZA_REINA', 'Reina A') RETURNING id`,
    [edicion, c1.id],
  );
  const { rows: [reinaB] } = await pool.query(
    `INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, tipo_sujeto, nombre)
     VALUES ($1, $2, 'CARROZA_REINA', 'Reina B') RETURNING id`,
    [edicion, c1.id],
  );
  const { rows: [reinaC] } = await pool.query(
    `INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, tipo_sujeto, nombre)
     VALUES ($1, $2, 'CARROZA_REINA', 'Reina C') RETURNING id`,
    [edicion, c2.id],
  );
  return { carro: carro.id, reinaA: reinaA.id, reinaB: reinaB.id, reinaC: reinaC.id };
}

// Rubros: CARRO nominativo en J1 y J3; REINA aleatorio con tope de 1 en la edición;
// REINA_COMPARSA aleatorio con tope de 5 en la edición y 1 por comparsa.
async function rubros(pool) {
  const { rows: [carro] } = await pool.query(
    `INSERT INTO rubro_version (version_id, edicion_id, codigo, nombre, tipo_sujeto, tipo_rubro, orden, modalidad_calculo)
     VALUES ($1, $2, 'CARRO', 'Impacto visual', 'CARRO', 'NOMINATIVO', 1, 'FIJO_GENERAL') RETURNING id`,
    [version, edicion],
  );
  const { rows: [reina] } = await pool.query(
    `INSERT INTO rubro_version (version_id, edicion_id, codigo, nombre, tipo_sujeto, tipo_rubro, nominados_maximos, orden, modalidad_calculo, suma_a_comparsa)
     VALUES ($1, $2, 'REINA', 'Mejor reina', 'CARROZA_REINA', 'ALEATORIO', 1, 2, 'ALEATORIO', false) RETURNING id`,
    [version, edicion],
  );
  const { rows: [reinaComparsa] } = await pool.query(
    `INSERT INTO rubro_version (version_id, edicion_id, codigo, nombre, tipo_sujeto, tipo_rubro, nominados_maximos, nominados_maximos_por_comparsa, orden, modalidad_calculo, suma_a_comparsa)
     VALUES ($1, $2, 'REINA2', 'Reina por comparsa', 'CARROZA_REINA', 'ALEATORIO', 5, 1, 3, 'ALEATORIO', false) RETURNING id`,
    [version, edicion],
  );
  for (const rubro of [carro.id, reina.id, reinaComparsa.id]) {
    await pool.query(
      `INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id)
       VALUES ($1, $2, $3), ($1, $4, $3)`,
      [rubro, j1, edicion, j3],
    );
  }
  return { carro: carro.id, reina: reina.id, reinaComparsa: reinaComparsa.id };
}

function appPlanilla(pool) {
  const app = express();
  app.use(
    "/api/admin/ediciones",
    crearRutasAdminPlanilla({
      pool,
      obtenerSesion: async (request) => {
        const usuarioId = request.headers["x-usuario-prueba"];
        return usuarioId ? { user: { id: usuarioId } } : null;
      },
    }),
  );
  return app;
}

async function conServidor(app, run) {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await run(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function pedir(base, ruta, { metodo = "GET", usuario = admin, cuerpo } = {}) {
  const cabeceras = {};
  if (usuario) cabeceras["x-usuario-prueba"] = usuario;
  if (cuerpo !== undefined) cabeceras["content-type"] = "application/json";
  const respuesta = await fetch(`${base}/api/admin/ediciones${ruta}`, {
    method: metodo,
    headers: cabeceras,
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const texto = await respuesta.text();
  return { status: respuesta.status, cuerpo: texto === "" ? null : JSON.parse(texto) };
}

const base0 = `/${edicion}/versiones/${version}`;

test("una candidatura crea participante, sujeto y nominaciones múltiples en una transacción", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async pool => {
    await preparar(pool);
    const { rows: [comparsa] } = await pool.query(
      "INSERT INTO comparsa (edicion_id, nombre, categoria) VALUES ($1, 'Ita Vera', 'PRIMERA') RETURNING id",
      [edicion],
    );
    const rubroIds = [];
    for (const [i, nombre] of ["Reina", "Anunciadora"].entries()) {
      const { rows: [rubro] } = await pool.query(
        `INSERT INTO rubro_version
          (version_id, edicion_id, codigo, nombre, tipo_sujeto, tipo_rubro, nominados_maximos, orden, suma_a_comparsa)
         VALUES ($1,$2,$3,$4,'PERSONA','ALEATORIO',4,$5,false) RETURNING id`,
        [version, edicion, `PREMIO_${i}`, nombre, i + 1],
      );
      rubroIds.push(rubro.id);
      await pool.query(
        "INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id) VALUES ($1,$2,$3),($1,$4,$3)",
        [rubro.id, j1, edicion, j3],
      );
    }
    await conServidor(appPlanilla(pool), async base => {
      const ruta = `${base0}/comparsas/${comparsa.id}/candidaturas`;
      const cuerpo = {
        actorId: jurado,
        sujeto: {
          tipoSujeto: "PERSONA",
          nombreCompleto: "Macarena Perrotta",
          esMenor: false,
          representacion: "Anunciadora",
        },
        rubroIds,
      };
      assert.equal((await pedir(base, ruta, { metodo: "POST", usuario: null, cuerpo })).status, 401);
      assert.equal((await pedir(base, ruta, { metodo: "POST", usuario: jurado, cuerpo })).status, 403);
      assert.equal((await pool.query("SELECT 1 FROM participante WHERE edicion_id=$1", [edicion])).rowCount, 0);
      const respuesta = await pedir(base, ruta, {
        metodo: "POST",
        cuerpo,
      });
      assert.equal(respuesta.status, 201);
      assert.equal(respuesta.cuerpo.sujeto.participanteNombre, "Macarena Perrotta");
      assert.equal(respuesta.cuerpo.nominaciones.length, 2);
      assert.equal(respuesta.cuerpo.filasCreadas, 4);
      assert.equal((await pool.query("SELECT count(*)::int AS total FROM participante WHERE edicion_id=$1", [edicion])).rows[0].total, 1);
      assert.equal((await pool.query("SELECT count(*)::int AS total FROM fila_planilla WHERE edicion_id=$1", [edicion])).rows[0].total, 4);
      const auditoria = await pool.query(
        `SELECT actor_id,operacion FROM auditoria
          WHERE edicion_id=$1 AND entidad_tipo IN ('participante','sujeto_evaluable','fila_planilla')
          ORDER BY operacion`,
        [edicion],
      );
      assert.equal(auditoria.rowCount, 6);
      assert.ok(auditoria.rows.every(fila => fila.actor_id === admin));
      const sujetoId = respuesta.cuerpo.sujeto.id;
      const agregar = rubroIds => pedir(base, ruta, { metodo: "POST", cuerpo: { sujeto: { sujetoId }, rubroIds } });
      assert.equal((await agregar([])).status, 400);
      assert.equal((await agregar([rubroIds[0], rubroIds[0]])).status, 400);
      assert.equal((await agregar(rubroIds)).status, 409);
      assert.equal((await agregar([version])).status, 409);
    });
  });
});

test("una candidatura inválida no deja participante, sujeto ni nominaciones parciales", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async pool => {
    await preparar(pool);
    const { rows: [comparsa] } = await pool.query(
      "INSERT INTO comparsa (edicion_id, nombre, categoria) VALUES ($1, 'Ita Vera', 'PRIMERA') RETURNING id",
      [edicion],
    );
    const { rows: [rubro] } = await pool.query(
      `INSERT INTO rubro_version
        (version_id, edicion_id, codigo, nombre, tipo_sujeto, tipo_rubro, nominados_maximos, orden, suma_a_comparsa)
       VALUES ($1,$2,'PREMIO','Reina','PERSONA','ALEATORIO',4,1,false) RETURNING id`,
      [version, edicion],
    );
    await pool.query(
      "INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id) VALUES ($1,$2,$3)",
      [rubro.id, j1, edicion],
    );
    await conServidor(appPlanilla(pool), async base => {
      const respuesta = await pedir(base, `${base0}/comparsas/${comparsa.id}/candidaturas`, {
        metodo: "POST",
        cuerpo: {
          sujeto: { tipoSujeto: "PERSONA", nombreCompleto: "Eva Ruiz" },
          rubroIds: [rubro.id, version],
        },
      });
      assert.equal(respuesta.status, 409);
      assert.equal(respuesta.cuerpo.error, "rubros_fuera_de_contexto");
      for (const tabla of ["participante", "sujeto_evaluable", "fila_planilla"]) {
        assert.equal((await pool.query(`SELECT 1 FROM ${tabla} WHERE edicion_id=$1`, [edicion])).rowCount, 0);
      }
    });
  });
});

test("si un tope rechaza una candidatura, revierte participante, sujeto, filas y auditoría", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async pool => {
    await preparar(pool);
    const { rows: [comparsa] } = await pool.query(
      "INSERT INTO comparsa (edicion_id, nombre, categoria) VALUES ($1, 'Ita Vera', 'PRIMERA') RETURNING id",
      [edicion],
    );
    const { rows: [rubro] } = await pool.query(
      `INSERT INTO rubro_version
        (version_id, edicion_id, codigo, nombre, tipo_sujeto, tipo_rubro, nominados_maximos_por_comparsa, orden, suma_a_comparsa)
       VALUES ($1,$2,'PREMIO','Reina','PERSONA','ALEATORIO',1,1,false) RETURNING id`,
      [version, edicion],
    );
    await pool.query(
      "INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id) VALUES ($1,$2,$3)",
      [rubro.id, j1, edicion],
    );
    const { rows: [persona] } = await pool.query(
      "INSERT INTO participante (edicion_id,nombre_completo) VALUES ($1,'Persona existente') RETURNING id",
      [edicion],
    );
    const { rows: [sujeto] } = await pool.query(
      `INSERT INTO sujeto_evaluable (edicion_id,comparsa_id,tipo_sujeto,participante_id)
       VALUES ($1,$2,'PERSONA',$3) RETURNING id`,
      [edicion, comparsa.id, persona.id],
    );
    await pool.query(
      `INSERT INTO fila_planilla (edicion_id,rubro_version_id,sujeto_id,especialidad_id,origen,orden)
       VALUES ($1,$2,$3,$4,'MANUAL',1)`,
      [edicion, rubro.id, sujeto.id, j1],
    );

    await conServidor(appPlanilla(pool), async base => {
      const respuesta = await pedir(base, `${base0}/comparsas/${comparsa.id}/candidaturas`, {
        metodo: "POST",
        cuerpo: {
          sujeto: { tipoSujeto: "PERSONA", nombreCompleto: "Nueva candidata" },
          rubroIds: [rubro.id],
        },
      });
      assert.equal(respuesta.status, 409);
      assert.equal(respuesta.cuerpo.error, "nominados_comparsa_excedidos");
      assert.equal((await pool.query("SELECT count(*)::int AS total FROM participante WHERE edicion_id=$1", [edicion])).rows[0].total, 1);
      assert.equal((await pool.query("SELECT count(*)::int AS total FROM sujeto_evaluable WHERE edicion_id=$1", [edicion])).rows[0].total, 1);
      assert.equal((await pool.query("SELECT count(*)::int AS total FROM fila_planilla WHERE edicion_id=$1", [edicion])).rows[0].total, 1);
      assert.equal((await pool.query(
        "SELECT count(*)::int AS total FROM auditoria WHERE edicion_id=$1 AND entidad_tipo IN ('participante','sujeto_evaluable','fila_planilla')",
        [edicion],
      )).rows[0].total, 0);
    });
  });
});

test("una fila de grupo guarda sus integrantes y competencias en la misma transacción", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async pool => {
    await preparar(pool);
    const { rows: [comparsa] } = await pool.query(
      "INSERT INTO comparsa (edicion_id, nombre, categoria) VALUES ($1, 'Ita Vera', 'PRIMERA') RETURNING id",
      [edicion],
    );
    const { rows: [rubro] } = await pool.query(
      `INSERT INTO rubro_version
        (version_id, edicion_id, codigo, nombre, tipo_sujeto, tipo_rubro, nominados_maximos, orden, suma_a_comparsa)
       VALUES ($1,$2,'GRUPO','Grupo coreográfico','GRUPO','NOMINATIVO',4,1,false) RETURNING id`,
      [version, edicion],
    );
    await pool.query(
      "INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id) VALUES ($1,$2,$3)",
      [rubro.id, j1, edicion],
    );
    await conServidor(appPlanilla(pool), async base => {
      const respuesta = await pedir(base, `${base0}/comparsas/${comparsa.id}/candidaturas`, {
        metodo: "POST",
        cuerpo: {
          sujeto: {
            tipoSujeto: "GRUPO",
            nombre: "Cuerpo de baile",
            representacion: "Comparsa Ita Vera",
            integrantes: ["Ana Pérez", "Beto Ruiz"],
          },
          rubroIds: [rubro.id],
        },
      });
      assert.equal(respuesta.status, 201);
      assert.equal(respuesta.cuerpo.filasCreadas, 1);
      assert.equal((await pool.query("SELECT count(*)::int AS total FROM participante WHERE edicion_id=$1", [edicion])).rows[0].total, 2);
      assert.equal((await pool.query("SELECT count(*)::int AS total FROM integrante_grupo WHERE edicion_id=$1", [edicion])).rows[0].total, 2);
      assert.equal((await pool.query("SELECT count(*)::int AS total FROM fila_planilla WHERE edicion_id=$1", [edicion])).rows[0].total, 1);
    });
  });
});

test("participación en bloque: rechaza filas ajenas sin cambios y conserva exclusiones al regenerar", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await padron(pool);
    await rubros(pool);
    await conServidor(appPlanilla(pool), async base => {
      const generar = () => pedir(base, `${base0}/planilla/generar`, { metodo: "POST" });
      await generar();
      const listar = async () => (await pedir(base, `${base0}/planilla`)).cuerpo.items;
      const ids = (await listar()).map(f => f.id);
      assert.equal(ids.length, 2);
      const guardar = (filaIds, usuario = admin, excluida = true) => pedir(base, `${base0}/participacion`, {
        metodo: "PUT", usuario, cuerpo: { filaIds, excluida },
      });
      assert.equal((await guardar(ids, null)).status, 401);
      assert.equal((await guardar(ids, jurado)).status, 403);
      assert.equal((await guardar([])).status, 400);
      assert.equal((await guardar([...ids, version])).status, 409);
      assert.ok((await listar()).every(f => !f.excluida));
      assert.equal((await guardar(ids)).cuerpo.actualizadas, 2);
      assert.equal((await guardar(ids)).cuerpo.actualizadas, 0);
      await generar();
      assert.ok((await listar()).every(f => f.excluida));
      assert.equal((await guardar(ids, admin, false)).cuerpo.actualizadas, 2);
      assert.ok((await listar()).every(f => !f.excluida));
    });
  });
});

test("las parejas se nominan por rubro sin cruces automáticos ni pérdida de filas anteriores", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    const { rows: [comparsa] } = await pool.query(
      "INSERT INTO comparsa (edicion_id, nombre, categoria) VALUES ($1, 'Alfa', 'PRIMERA') RETURNING id", [edicion],
    );
    const { rows: parejas } = await pool.query(
      `INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, tipo_sujeto, nombre)
       VALUES ($1, $2, 'PAREJA', 'Ana y Lucía'), ($1, $2, 'PAREJA', 'María y Juan') RETURNING id`,
      [edicion, comparsa.id],
    );
    const { rows: rubrosPareja } = await pool.query(
      `INSERT INTO rubro_version (version_id, edicion_id, codigo, nombre, tipo_sujeto, tipo_rubro, orden)
       VALUES ($1, $2, 'CORD', 'Cordoneras', 'PAREJA', 'NOMINATIVO', 1),
              ($1, $2, 'BAILE', 'Pareja de baile', 'PAREJA', 'NOMINATIVO', 2) RETURNING id`,
      [version, edicion],
    );
    for (const rubro of rubrosPareja) {
      await pool.query(
        "INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id) VALUES ($1, $2, $3)",
        [rubro.id, j1, edicion],
      );
    }
    // Una fila antigua generada se conserva, incluso excluida por el administrador.
    await pool.query(
      `INSERT INTO fila_planilla (edicion_id, rubro_version_id, sujeto_id, especialidad_id, origen, orden, excluida)
       VALUES ($1, $2, $3, $4, 'GENERADA', 1, true)`,
      [edicion, rubrosPareja[1].id, parejas[1].id, j1],
    );
    await conServidor(appPlanilla(pool), async (base) => {
      const generada = await pedir(base, `${base0}/planilla/generar`, { metodo: "POST" });
      assert.equal(generada.status, 200);
      assert.equal(generada.cuerpo.insertadas, 0);
      const ruta = `${base0}/rubros/${rubrosPareja[0].id}/nominaciones`;
      for (const [usuario, status] of [[null, 401], [jurado, 403]]) {
        assert.equal((await pedir(base, ruta, {
          metodo: "POST", usuario, cuerpo: { sujetoId: parejas[0].id, especialidadId: j1 },
        })).status, status);
      }
      const nominacion = await pedir(base, ruta, {
        metodo: "POST", cuerpo: { sujetoId: parejas[0].id, especialidadId: j1 },
      });
      assert.equal(nominacion.status, 201);
      assert.equal(nominacion.cuerpo.sujetoNombre, "Ana y Lucía");
      assert.equal(nominacion.cuerpo.origen, "MANUAL");
      assert.equal((await pedir(base, `${base0}/planilla/generar`, { metodo: "POST" })).cuerpo.insertadas, 0);
      const listado = await pedir(base, `${base0}/planilla`);
      assert.equal(listado.cuerpo.items.length, 2);
      assert.equal(listado.cuerpo.items.filter((fila) => fila.excluida).length, 1);
      const checklist = await obtenerChecklistPublicacion(pool, { edicionId: edicion, versionId: version });
      assert.equal(checklist.bloqueantes.some((b) => b.codigo === "fila_nominativa_faltante"), false);
      assert.equal((await pedir(base, `${base0}/planilla/${nominacion.cuerpo.id}`, { metodo: "DELETE" })).status, 204);
      await pool.query("UPDATE noche SET estado = 'OPEN', abierta_en = CURRENT_TIMESTAMP WHERE edicion_id = $1", [edicion]);
      const congelada = await pedir(base, ruta, {
        metodo: "POST", cuerpo: { sujetoId: parejas[0].id, especialidadId: j1 },
      });
      assert.equal(congelada.status, 409);
      assert.equal(congelada.cuerpo.error, "padron_congelado");
    });
  });
});

test("generar filas no cruza grupos sin asociación manual, conserva legados/selecciones y nomina con validaciones", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    const { carro } = await padron(pool);
    const { rows: [comparsaActiva] } = await pool.query(
      "SELECT id FROM comparsa WHERE edicion_id = $1 ORDER BY nombre LIMIT 1",
      [edicion],
    );
    const otraEdicion = "10000000-0000-0000-0000-000000000099";
    await pool.query(
      "INSERT INTO edicion (id, nombre, anio, estado, creada_por) VALUES ($1, 'Otra', 2026, 'CONFIGURING', $2)",
      [otraEdicion, admin],
    );
    const { rows: [comparsaAjena] } = await pool.query(
      "INSERT INTO comparsa (edicion_id, nombre, categoria, activa) VALUES ($1, 'Ajena', 'PRIMERA', true) RETURNING id",
      [otraEdicion],
    );
    const { rows: [grupo] } = await pool.query(
      `INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, tipo_sujeto, nombre)
       VALUES ($1, $2, 'GRUPO', 'Pasistas') RETURNING id`,
      [edicion, comparsaActiva.id],
    );
    const { rows: [grupoAjeno] } = await pool.query(
      `INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, tipo_sujeto, nombre)
       VALUES ($1, $2, 'GRUPO', 'Ajenos') RETURNING id`,
      [otraEdicion, comparsaAjena.id],
    );
    const { rows: [noche] } = await pool.query(
      "SELECT id FROM noche WHERE edicion_id = $1 LIMIT 1",
      [edicion],
    );
    const { rows: rubrosGrupo } = await pool.query(
      `INSERT INTO rubro_version (version_id, edicion_id, codigo, nombre, tipo_sujeto, tipo_rubro, orden, modalidad_calculo)
       VALUES ($1, $2, 'GR1', 'Grupo Pasistas', 'GRUPO', 'NOMINATIVO', 10, 'FIJO_INDIVIDUAL'),
              ($1, $2, 'GR2', 'Comisión de Frente', 'GRUPO', NULL, 11, 'FIJO_INDIVIDUAL') RETURNING id`,
      [version, edicion],
    );
    await pool.query(
      `INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id)
       VALUES ($1, $3, $4), ($1, $5, $4), ($2, $3, $4)`,
      [rubrosGrupo[0].id, rubrosGrupo[1].id, j1, edicion, j3],
    );
    // Legado: una fila GENERADA previa en GR2 (excluida) y una fila GENERADA previa en GR1 preservada en noche.
    const { rows: [filaLegada] } = await pool.query(
      `INSERT INTO fila_planilla (edicion_id, rubro_version_id, sujeto_id, especialidad_id, origen, orden, excluida)
       VALUES ($1, $2, $3, $4, 'GENERADA', 1, false),
              ($1, $5, $3, $4, 'GENERADA', 1, true)
       RETURNING id`,
      [edicion, rubrosGrupo[0].id, grupo.id, j1, rubrosGrupo[1].id],
    );
    await pool.query(
      `INSERT INTO configuracion_planilla_noche (edicion_id, version_id, noche_id, especialidad_id)
       VALUES ($1, $2, $3, $4)`,
      [edicion, version, noche.id, j1],
    );
    await pool.query(
      `INSERT INTO configuracion_planilla_noche_fila (edicion_id, version_id, noche_id, especialidad_id, fila_id, rubro_id, orden)
       VALUES ($1, $2, $3, $4, $5, $6, 1)`,
      [edicion, version, noche.id, j1, filaLegada.id, rubrosGrupo[0].id],
    );

    await conServidor(appPlanilla(pool), async (base) => {
      const generar = await pedir(base, `${base0}/planilla/generar`, { metodo: "POST" });
      assert.equal(generar.status, 200);
      assert.equal(generar.cuerpo.insertadas, 0);

      const rutaGr1 = `${base0}/rubros/${rubrosGrupo[0].id}/nominaciones`;
      const rutaGr2 = `${base0}/rubros/${rubrosGrupo[1].id}/nominaciones`;

      assert.equal((await pedir(base, rutaGr2, {
        metodo: "POST", usuario: jurado, cuerpo: { sujetoId: grupo.id, especialidadId: j1 },
      })).status, 403);

      const uuidInvalido = await pedir(base, rutaGr2, {
        metodo: "POST", cuerpo: { sujetoId: "no-es-uuid", especialidadId: j1 },
      });
      assert.equal(uuidInvalido.status, 400);
      assert.equal(uuidInvalido.cuerpo.error, "nominacion_invalida");

      const espInvalida = await pedir(base, rutaGr2, {
        metodo: "POST", cuerpo: { sujetoId: grupo.id, especialidadId: j3 },
      });
      assert.equal(espInvalida.status, 409);
      assert.equal(espInvalida.cuerpo.error, "especialidad_no_corresponde");

      const sujetoAjeno = await pedir(base, rutaGr1, {
        metodo: "POST", cuerpo: { sujetoId: grupoAjeno.id, especialidadId: j1 },
      });
      assert.equal(sujetoAjeno.status, 409);
      assert.equal(sujetoAjeno.cuerpo.error, "sujeto_no_corresponde");

      const tipoInvalido = await pedir(base, rutaGr1, {
        metodo: "POST", cuerpo: { sujetoId: carro, especialidadId: j1 },
      });
      assert.equal(tipoInvalido.status, 409);
      assert.equal(tipoInvalido.cuerpo.error, "sujeto_no_corresponde");

      const nominar = await pedir(base, rutaGr1, {
        metodo: "POST", cuerpo: { sujetoId: grupo.id, especialidadId: j3 },
      });
      assert.equal(nominar.status, 201, JSON.stringify(nominar.cuerpo));
      assert.equal(nominar.cuerpo.origen, "MANUAL");

      const { rows: [auditoria] } = await pool.query(
        "SELECT operacion, entidad_id FROM auditoria WHERE entidad_id = $1 AND operacion = 'nominacion_creada'",
        [nominar.cuerpo.id],
      );
      assert.equal(auditoria?.operacion, "nominacion_creada");

      const final = await pedir(base, `${base0}/planilla`);
      assert.equal(final.cuerpo.items.filter((f) => f.sujetoId === grupo.id).length, 3);
      assert.equal(final.cuerpo.items.some((f) => f.rubroId === rubrosGrupo[1].id && f.excluida), true);

      const { rows: selNoche } = await pool.query(
        "SELECT fila_id FROM configuracion_planilla_noche_fila WHERE noche_id = $1 AND especialidad_id = $2",
        [noche.id, j1],
      );
      assert.deepEqual(selNoche.map((s) => s.fila_id), [filaLegada.id]);

      await pool.query("UPDATE noche SET estado = 'OPEN', abierta_en = CURRENT_TIMESTAMP WHERE edicion_id = $1", [edicion]);
      const congelada = await pedir(base, rutaGr2, {
        metodo: "POST", cuerpo: { sujetoId: grupo.id, especialidadId: j1 },
      });
      assert.equal(congelada.status, 409);
      assert.equal(congelada.cuerpo.error, "padron_congelado");
    });
  });
});

test("generar filas crea cada combinación de nominativo, sin duplicar ni tocar las excluidas", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    const sujetos = await padron(pool);
    const r = await rubros(pool);
    await conServidor(appPlanilla(pool), async (base) => {
      const primera = await pedir(base, `${base0}/planilla/generar`, { metodo: "POST" });
      assert.equal(primera.status, 200);
      assert.equal(primera.cuerpo.insertadas, 2, "carro en J1 y en J3");

      const excluida = await pool.query(
        "SELECT id FROM fila_planilla WHERE rubro_version_id = $1 AND especialidad_id = $2",
        [r.carro, j1],
      );
      await pedir(base, `${base0}/planilla/${excluida.rows[0].id}`, {
        metodo: "PATCH",
        cuerpo: { excluida: true },
      });

      const segunda = await pedir(base, `${base0}/planilla/generar`, { metodo: "POST" });
      assert.equal(segunda.cuerpo.insertadas, 0, "la regeneración no vuelve a crear ni duplica");

      const listado = await pedir(base, `${base0}/planilla`);
      assert.equal(listado.cuerpo.items.length, 2);
      assert.ok(listado.cuerpo.items.every((fila) => fila.origen === "GENERADA"));
      assert.ok(listado.cuerpo.items.some((fila) => fila.sujetoId === sujetos.carro && fila.excluida));
    });
  });
});

test("el mismo sujeto nominado en dos especialidades cuenta una vez para el tope", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    const sujetos = await padron(pool);
    const r = await rubros(pool);
    await conServidor(appPlanilla(pool), async (base) => {
      const enJ1 = await pedir(base, `${base0}/rubros/${r.reina}/nominaciones`, {
        metodo: "POST",
        cuerpo: { sujetoId: sujetos.reinaA, especialidadId: j1 },
      });
      assert.equal(enJ1.status, 201);
      assert.equal(enJ1.cuerpo.origen, "MANUAL");

      const enJ3 = await pedir(base, `${base0}/rubros/${r.reina}/nominaciones`, {
        metodo: "POST",
        cuerpo: { sujetoId: sujetos.reinaA, especialidadId: j3 },
      });
      assert.equal(enJ3.status, 201, "el mismo sujeto puede estar en dos especialidades dentro del tope");

      const otra = await pedir(base, `${base0}/rubros/${r.reina}/nominaciones`, {
        metodo: "POST",
        cuerpo: { sujetoId: sujetos.reinaB, especialidadId: j1 },
      });
      assert.equal(otra.status, 409);
      assert.equal(otra.cuerpo.error, "nominados_excedidos");
    });
  });
});

test("el tope por comparsa se aplica a nominaciones manuales de esa comparsa", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    const sujetos = await padron(pool);
    const r = await rubros(pool);
    await conServidor(appPlanilla(pool), async (base) => {
      const primera = await pedir(base, `${base0}/rubros/${r.reinaComparsa}/nominaciones`, {
        metodo: "POST",
        cuerpo: { sujetoId: sujetos.reinaA, especialidadId: j1 },
      });
      assert.equal(primera.status, 201);

      const segundaMismaComparsa = await pedir(base, `${base0}/rubros/${r.reinaComparsa}/nominaciones`, {
        metodo: "POST",
        cuerpo: { sujetoId: sujetos.reinaB, especialidadId: j1 },
      });
      assert.equal(segundaMismaComparsa.status, 409);
      assert.equal(segundaMismaComparsa.cuerpo.error, "nominados_comparsa_excedidos");

      const otraComparsa = await pedir(base, `${base0}/rubros/${r.reinaComparsa}/nominaciones`, {
        metodo: "POST",
        cuerpo: { sujetoId: sujetos.reinaC, especialidadId: j1 },
      });
      assert.equal(otraComparsa.status, 201);
    });
  });
});

test("excluir una nominación libera su lugar en el tope", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    const sujetos = await padron(pool);
    const r = await rubros(pool);
    await conServidor(appPlanilla(pool), async (base) => {
      const nominada = await pedir(base, `${base0}/rubros/${r.reina}/nominaciones`, {
        metodo: "POST",
        cuerpo: { sujetoId: sujetos.reinaA, especialidadId: j1 },
      });
      await pedir(base, `${base0}/planilla/${nominada.cuerpo.id}`, {
        metodo: "PATCH",
        cuerpo: { excluida: true },
      });

      const reemplazo = await pedir(base, `${base0}/rubros/${r.reina}/nominaciones`, {
        metodo: "POST",
        cuerpo: { sujetoId: sujetos.reinaB, especialidadId: j1 },
      });
      assert.equal(reemplazo.status, 201);
    });
  });
});

test("una nominación solo se hace en rubros aleatorios y con un sujeto del tipo del rubro", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    const sujetos = await padron(pool);
    const r = await rubros(pool);
    await conServidor(appPlanilla(pool), async (base) => {
      const noAleatorio = await pedir(base, `${base0}/rubros/${r.carro}/nominaciones`, {
        metodo: "POST",
        cuerpo: { sujetoId: sujetos.carro, especialidadId: j1 },
      });
      assert.equal(noAleatorio.status, 409);
      assert.equal(noAleatorio.cuerpo.error, "rubro_no_aleatorio");

      const tipoIncorrecto = await pedir(base, `${base0}/rubros/${r.reina}/nominaciones`, {
        metodo: "POST",
        cuerpo: { sujetoId: sujetos.carro, especialidadId: j1 },
      });
      assert.equal(tipoIncorrecto.status, 409);
      assert.equal(tipoIncorrecto.cuerpo.error, "sujeto_no_corresponde");
    });
  });
});

test("las filas generadas no se borran; solo las nominaciones manuales", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await padron(pool);
    await rubros(pool);
    await conServidor(appPlanilla(pool), async (base) => {
      await pedir(base, `${base0}/planilla/generar`, { metodo: "POST" });
      const { rows: [generada] } = await pool.query("SELECT id FROM fila_planilla LIMIT 1");

      const borrarGenerada = await pedir(base, `${base0}/planilla/${generada.id}`, { metodo: "DELETE" });
      assert.equal(borrarGenerada.status, 409);
      assert.equal(borrarGenerada.cuerpo.error, "solo_manual_se_borra");
    });
  });
});

test("al regenerar, las filas nuevas continúan el orden y no repiten posiciones", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await padron(pool);
    await rubros(pool);
    await conServidor(appPlanilla(pool), async (base) => {
      await pedir(base, `${base0}/planilla/generar`, { metodo: "POST" });
      await pool.query(
        `INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, tipo_sujeto, nombre)
         SELECT $1, id, 'CARRO', 'Carro nuevo' FROM comparsa WHERE nombre = 'Beta'`,
        [edicion],
      );
      const segunda = await pedir(base, `${base0}/planilla/generar`, { metodo: "POST" });
      assert.equal(segunda.cuerpo.insertadas, 2);

      const listado = await pedir(base, `${base0}/planilla`);
      const ordenesJ1 = listado.cuerpo.items
        .filter((fila) => fila.especialidadCodigo === "J1" && fila.rubroCodigo === "CARRO")
        .map((fila) => fila.orden);
      assert.deepEqual(ordenesJ1, [1, 2], "el nuevo carro ocupa la posición siguiente");
    });
  });
});

test("con la versión publicada solo se nominan manuales; las filas generadas no cambian", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    const sujetos = await padron(pool);
    const r = await rubros(pool);
    await conServidor(appPlanilla(pool), async (base) => {
      await pedir(base, `${base0}/planilla/generar`, { metodo: "POST" });
      const nominada = await pedir(base, `${base0}/rubros/${r.reina}/nominaciones`, {
        metodo: "POST",
        cuerpo: { sujetoId: sujetos.reinaA, especialidadId: j1 },
      });
      const { rows: [generada] } = await pool.query("SELECT id FROM fila_planilla WHERE origen = 'GENERADA' LIMIT 1");

      await pool.query(
        `UPDATE version_reglamento SET estado = 'PUBLICADA', publicada_por = $2, publicada_en = CURRENT_TIMESTAMP WHERE id = $1`,
        [version, admin],
      );

      const generar = await pedir(base, `${base0}/planilla/generar`, { metodo: "POST" });
      assert.equal(generar.status, 409);
      assert.equal(generar.cuerpo.error, "version_no_borrador");

      const excluirGenerada = await pedir(base, `${base0}/planilla/${generada.id}`, {
        metodo: "PATCH",
        cuerpo: { excluida: true },
      });
      assert.equal(excluirGenerada.status, 409);
      assert.equal(excluirGenerada.cuerpo.error, "version_no_borrador");

      const excluirNominada = await pedir(base, `${base0}/planilla/${nominada.cuerpo.id}`, {
        metodo: "PATCH",
        cuerpo: { excluida: true },
      });
      assert.equal(excluirNominada.status, 200, "la nominación manual sí se puede cambiar (H11)");
    });
  });
});

test("un identificador mal formado responde 404 y no un error interno", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    await conServidor(appPlanilla(pool), async (base) => {
      const version = await pedir(base, `/${edicion}/versiones/no-es-uuid/planilla`);
      assert.equal(version.status, 404);
      assert.equal(version.cuerpo.error, "version_inexistente");

      const fila = await pedir(base, `${base0}/planilla/abc`, { metodo: "PATCH", cuerpo: { excluida: true } });
      assert.equal(fila.status, 404);
      assert.equal(fila.cuerpo.error, "fila_inexistente");
    });
  });
});

test("con una noche abierta el padrón de planilla queda congelado", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    const sujetos = await padron(pool);
    const r = await rubros(pool);
    await pool.query("UPDATE noche SET estado = 'OPEN', abierta_en = CURRENT_TIMESTAMP WHERE edicion_id = $1", [edicion]);
    await conServidor(appPlanilla(pool), async (base) => {
      const nominacion = await pedir(base, `${base0}/rubros/${r.reina}/nominaciones`, {
        metodo: "POST",
        cuerpo: { sujetoId: sujetos.reinaA, especialidadId: j1 },
      });
      assert.equal(nominacion.status, 409);
      assert.equal(nominacion.cuerpo.error, "padron_congelado");
    });
  });
});

test("un rubro nominativo de tipo PERSONA admite nominación directa sin cruces automáticos al generar", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    const { rows: [comparsa] } = await pool.query(
      `INSERT INTO comparsa (edicion_id, nombre, categoria) VALUES ($1, 'Aramí', 'PRIMERA') RETURNING id`,
      [edicion],
    );
    const { rows: [p1] } = await pool.query(
      `INSERT INTO participante (edicion_id, nombre_completo) VALUES ($1, 'Sofía Pérez') RETURNING id`,
      [edicion],
    );
    const { rows: [p2] } = await pool.query(
      `INSERT INTO participante (edicion_id, nombre_completo) VALUES ($1, 'Camila Gómez') RETURNING id`,
      [edicion],
    );
    const { rows: [s1] } = await pool.query(
      `INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, tipo_sujeto, participante_id)
       VALUES ($1, $2, 'PERSONA', $3) RETURNING id`,
      [edicion, comparsa.id, p1.id],
    );
    await pool.query(
      `INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, tipo_sujeto, participante_id)
       VALUES ($1, $2, 'PERSONA', $3)`,
      [edicion, comparsa.id, p2.id],
    );
    const { rows: [rubroReina] } = await pool.query(
      `INSERT INTO rubro_version (version_id, edicion_id, codigo, nombre, tipo_sujeto, tipo_rubro, orden)
       VALUES ($1, $2, 'REINA_COMP', 'Reina de Comparsa', 'PERSONA', 'NOMINATIVO', 1) RETURNING id`,
      [version, edicion],
    );
    await pool.query(
      `INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id) VALUES ($1, $2, $3)`,
      [rubroReina.id, j1, edicion],
    );

    await conServidor(appPlanilla(pool), async (base) => {
      const gen = await pedir(base, `${base0}/planilla/generar`, { metodo: "POST" });
      assert.equal(gen.status, 200);
      assert.equal(gen.cuerpo.insertadas, 0, "no cruza personas automáticamente");

      const nom = await pedir(base, `${base0}/rubros/${rubroReina.id}/nominaciones`, {
        metodo: "POST",
        cuerpo: { sujetoId: s1.id, especialidadId: j1 },
      });
      assert.equal(nom.status, 201);
      assert.equal(nom.cuerpo.comparsaId, comparsa.id);
      assert.equal(nom.cuerpo.sujetoNombre, "Sofía Pérez");
    });
  });
});

test("un rubro aleatorio con tope solo por comparsa permite el máximo en cada comparsa", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    const { rows: [aymara] } = await pool.query(
      "INSERT INTO comparsa (edicion_id, nombre, categoria) VALUES ($1, 'Aymara', 'PRIMERA') RETURNING id",
      [edicion],
    );
    const { rows: [itaVera] } = await pool.query(
      "INSERT INTO comparsa (edicion_id, nombre, categoria) VALUES ($1, 'Ita Vera', 'PRIMERA') RETURNING id",
      [edicion],
    );
    const crearPersona = async (comparsaId, nombre) => {
      const { rows: [p] } = await pool.query(
        "INSERT INTO participante (edicion_id, nombre_completo) VALUES ($1, $2) RETURNING id",
        [edicion, nombre],
      );
      const { rows: [s] } = await pool.query(
        "INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, tipo_sujeto, participante_id) VALUES ($1, $2, 'PERSONA', $3) RETURNING id",
        [edicion, comparsaId, p.id],
      );
      return s.id;
    };
    const aymara1 = await crearPersona(aymara.id, "Ana Aymara");
    const aymara2 = await crearPersona(aymara.id, "Lucía Aymara");
    const itaVera1 = await crearPersona(itaVera.id, "Juliana Ita Vera");

    const { rows: [rubroTraje] } = await pool.query(
      `INSERT INTO rubro_version (version_id, edicion_id, codigo, nombre, tipo_sujeto, tipo_rubro, nominados_maximos_por_comparsa, orden)
       VALUES ($1, $2, 'TRAJE_FEM', 'Mejor Traje femenino', 'PERSONA', 'ALEATORIO', 1, 1) RETURNING id`,
      [version, edicion],
    );
    await pool.query(
      "INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id) VALUES ($1, $2, $3)",
      [rubroTraje.id, j1, edicion],
    );

    await conServidor(appPlanilla(pool), async (base) => {
      const primeraAymara = await pedir(base, `${base0}/rubros/${rubroTraje.id}/nominaciones`, {
        metodo: "POST",
        cuerpo: { sujetoId: aymara1, especialidadId: j1 },
      });
      assert.equal(primeraAymara.status, 201);

      const primeraItaVera = await pedir(base, `${base0}/rubros/${rubroTraje.id}/nominaciones`, {
        metodo: "POST",
        cuerpo: { sujetoId: itaVera1, especialidadId: j1 },
      });
      assert.equal(primeraItaVera.status, 201);

      const segundaAymara = await pedir(base, `${base0}/rubros/${rubroTraje.id}/nominaciones`, {
        metodo: "POST",
        cuerpo: { sujetoId: aymara2, especialidadId: j1 },
      });
      assert.equal(segundaAymara.status, 409);
      assert.equal(segundaAymara.cuerpo.error, "nominados_comparsa_excedidos");
    });
  });
});

test("generarPlanilla genera filas para sub-rubros hoja con tipoRubro null (Fijo), omite padres y expone rubroPadreNombre", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    const { rows: [c1] } = await pool.query(
      "INSERT INTO comparsa (edicion_id, nombre, categoria) VALUES ($1, 'Alfa', 'PRIMERA') RETURNING id",
      [edicion],
    );
    await pool.query(
      "INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, tipo_sujeto, nombre) VALUES ($1, $2, 'COMPARSA', 'Alfa')",
      [edicion, c1.id],
    );
    const { rows: [padre] } = await pool.query(
      `INSERT INTO rubro_version (version_id, edicion_id, codigo, nombre, tipo_sujeto, tipo_rubro, evaluable, orden)
       VALUES ($1, $2, 'PAD_COMP', 'Comparsa General', 'COMPARSA', NULL, false, 1) RETURNING id`,
      [version, edicion],
    );
    const { rows: [hijo] } = await pool.query(
      `INSERT INTO rubro_version (version_id, edicion_id, padre_id, codigo, nombre, tipo_sujeto, tipo_rubro, evaluable, orden)
       VALUES ($1, $2, $3, 'SUB_EST', 'Estandarte', 'COMPARSA', NULL, true, 2) RETURNING id`,
      [version, edicion, padre.id],
    );
    await pool.query(
      "INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id) VALUES ($1, $2, $3)",
      [hijo.id, j1, edicion],
    );

    await conServidor(appPlanilla(pool), async (base) => {
      const gen = await pedir(base, `${base0}/planilla/generar`, { metodo: "POST" });
      assert.equal(gen.status, 200);
      assert.equal(gen.cuerpo.insertadas, 1);

      const filas = await pedir(base, `${base0}/planilla`);
      assert.equal(filas.status, 200);
      assert.equal(filas.cuerpo.items.length, 1);
      assert.equal(filas.cuerpo.items[0].rubroId, hijo.id);
      assert.equal(filas.cuerpo.items[0].rubroPadreId, padre.id);
      assert.equal(filas.cuerpo.items[0].rubroPadreNombre, "Comparsa General");
    });
  });
});

test("TRAJE se nomina explícitamente (sin autogenerar ni cruzar rubros) y GRUPO admite alta sin integrantes", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    const { rows: [c1] } = await pool.query(
      "INSERT INTO comparsa (edicion_id, nombre, categoria) VALUES ($1, 'Ita Vera', 'PRIMERA') RETURNING id",
      [edicion],
    );
    const { rows: [c2] } = await pool.query(
      "INSERT INTO comparsa (edicion_id, nombre, categoria) VALUES ($1, 'Porambá', 'PRIMERA') RETURNING id",
      [edicion],
    );
    const { rows: [trajeFemInf] } = await pool.query(
      `INSERT INTO rubro_version (version_id, edicion_id, codigo, nombre, tipo_sujeto, tipo_rubro, orden, modalidad_calculo, suma_a_comparsa)
       VALUES ($1, $2, 'TRAJE_FEM_INF', 'Traje Femenino Infantil', 'TRAJE', 'NOMINATIVO', 1, 'FIJO_INDIVIDUAL', false) RETURNING id`,
      [version, edicion],
    );
    const { rows: [trajeMascInf] } = await pool.query(
      `INSERT INTO rubro_version (version_id, edicion_id, codigo, nombre, tipo_sujeto, tipo_rubro, orden, modalidad_calculo, suma_a_comparsa)
       VALUES ($1, $2, 'TRAJE_MASC_INF', 'Traje Masculino Infantil', 'TRAJE', 'NOMINATIVO', 2, 'FIJO_INDIVIDUAL', false) RETURNING id`,
      [version, edicion],
    );
    const { rows: [rubroGrupo] } = await pool.query(
      `INSERT INTO rubro_version (version_id, edicion_id, codigo, nombre, tipo_sujeto, tipo_rubro, orden, modalidad_calculo, suma_a_comparsa)
       VALUES ($1, $2, 'COM_FRENTE', 'Comisión de Frente', 'GRUPO', 'NOMINATIVO', 3, 'FIJO_INDIVIDUAL', true) RETURNING id`,
      [version, edicion],
    );
    const { rows: [rubroBailarin] } = await pool.query(
      `INSERT INTO rubro_version (version_id, edicion_id, codigo, nombre, tipo_sujeto, tipo_rubro, orden, modalidad_calculo, suma_a_comparsa, nominados_maximos_por_comparsa)
       VALUES ($1, $2, 'BAILARIN', 'Mejor bailarín', 'PERSONA', 'ALEATORIO', 4, 'ALEATORIO', false, 3) RETURNING id`,
      [version, edicion],
    );
    for (const rId of [trajeFemInf.id, trajeMascInf.id, rubroGrupo.id, rubroBailarin.id]) {
      await pool.query(
        "INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id) VALUES ($1, $2, $3)",
        [rId, j1, edicion],
      );
    }

    await conServidor(appPlanilla(pool), async (base) => {
      // Cargar un TRAJE solo en Traje Femenino Infantil (no se cruza a Traje Masculino Infantil).
      const traje = await pedir(base, `${base0}/comparsas/${c1.id}/candidaturas`, {
        metodo: "POST",
        cuerpo: {
          sujeto: { tipoSujeto: "TRAJE", nombre: "Luisana Varela", representacion: "Emperador Jade" },
          rubroIds: [trajeFemInf.id],
        },
      });
      assert.equal(traje.status, 201);
      assert.equal(traje.cuerpo.filasCreadas, 1);

      // En c2 existe otro sujeto TRAJE sin nominación en infantiles: generarPlanilla no debe generarle filas automáticas.
      await pool.query(
        "INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, tipo_sujeto, nombre) VALUES ($1, $2, 'TRAJE', 'Traje Adulto c2')",
        [edicion, c2.id],
      );
      const gen = await pedir(base, `${base0}/planilla/generar`, { metodo: "POST" });
      assert.equal(gen.status, 200);
      assert.equal(gen.cuerpo.insertadas, 0);

      // Grupo sin integrantes explícitos se permite.
      const grupoVacio = await pedir(base, `${base0}/comparsas/${c1.id}/candidaturas`, {
        metodo: "POST",
        cuerpo: {
          sujeto: { tipoSujeto: "GRUPO", nombre: "Grupo Sin Lista", integrantes: [] },
          rubroIds: [rubroGrupo.id],
        },
      });
      assert.equal(grupoVacio.status, 201);

      // Integrante de grupo en c2 + alta como PERSONA en c2 con el mismo nombre reutiliza participante_id.
      const grupoConPersona = await pedir(base, `${base0}/comparsas/${c2.id}/candidaturas`, {
        metodo: "POST",
        cuerpo: {
          sujeto: { tipoSujeto: "GRUPO", nombre: "Comisión c2", integrantes: ["Juan Perrotta"] },
          rubroIds: [rubroGrupo.id],
        },
      });
      assert.equal(grupoConPersona.status, 201);

      const personaIgual = await pedir(base, `${base0}/comparsas/${c2.id}/candidaturas`, {
        metodo: "POST",
        cuerpo: {
          sujeto: { tipoSujeto: "PERSONA", nombreCompleto: "  juan perrotta ", esMenor: false },
          rubroIds: [rubroBailarin.id],
        },
      });
      assert.equal(personaIgual.status, 201);
      const { rows: [conteoJuan] } = await pool.query(
        "SELECT count(*)::int AS total FROM participante WHERE edicion_id = $1 AND lower(nombre_completo) = 'juan perrotta'",
        [edicion],
      );
      assert.equal(conteoJuan.total, 1);

      const checklist = await obtenerChecklistPublicacion(pool, { edicionId: edicion, versionId: version });
      assert.equal(checklist.bloqueantes.some((b) => b.codigo === "fila_nominativa_faltante"), false);
    });
  });
});

test("obtenerChecklistPublicacion bloquea varios sujetos en rubros que suman a comparsa salvo CARRO", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await preparar(pool);
    const { rows: [c1] } = await pool.query(
      "INSERT INTO comparsa (edicion_id, nombre, categoria) VALUES ($1, 'Ita Vera', 'PRIMERA') RETURNING id",
      [edicion],
    );
    const { rows: [rubroFijo] } = await pool.query(
      `INSERT INTO rubro_version (version_id, edicion_id, codigo, nombre, tipo_sujeto, tipo_rubro, orden, modalidad_calculo, suma_a_comparsa)
       VALUES ($1, $2, 'MEJOR_GRUPO', 'Mejor Grupo de Pasistas', 'GRUPO', 'NOMINATIVO', 1, 'FIJO_INDIVIDUAL', true) RETURNING id`,
      [version, edicion],
    );
    const { rows: [rubroCarro] } = await pool.query(
      `INSERT INTO rubro_version (version_id, edicion_id, codigo, nombre, tipo_sujeto, orden, modalidad_calculo, suma_a_comparsa)
       VALUES ($1, $2, 'CARRO', 'Carro Alegórico', 'CARRO', 2, 'FIJO_GENERAL', true) RETURNING id`,
      [version, edicion],
    );
    for (const rId of [rubroFijo.id, rubroCarro.id]) {
      await pool.query(
        "INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id) VALUES ($1, $2, $3)",
        [rId, j1, edicion],
      );
    }
    const { rows: [g1] } = await pool.query(
      "INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, tipo_sujeto, nombre) VALUES ($1, $2, 'GRUPO', 'Gladiadores') RETURNING id",
      [edicion, c1.id],
    );
    const { rows: [g2] } = await pool.query(
      "INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, tipo_sujeto, nombre) VALUES ($1, $2, 'GRUPO', 'Diosas') RETURNING id",
      [edicion, c1.id],
    );
    const { rows: [ca1] } = await pool.query(
      "INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, tipo_sujeto, nombre) VALUES ($1, $2, 'CARRO', 'Templo') RETURNING id",
      [edicion, c1.id],
    );
    const { rows: [ca2] } = await pool.query(
      "INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, tipo_sujeto, nombre) VALUES ($1, $2, 'CARRO', 'Búho') RETURNING id",
      [edicion, c1.id],
    );
    await pool.query(
      `INSERT INTO fila_planilla (edicion_id, rubro_version_id, sujeto_id, especialidad_id, origen, orden)
       VALUES ($1, $2, $3, $6, 'MANUAL', 1),
              ($1, $2, $4, $6, 'MANUAL', 2),
              ($1, $5, $7, $6, 'GENERADA', 1),
              ($1, $5, $8, $6, 'GENERADA', 2)`,
      [edicion, rubroFijo.id, g1.id, g2.id, rubroCarro.id, j1, ca1.id, ca2.id],
    );

    const checklist = await obtenerChecklistPublicacion(pool, { edicionId: edicion, versionId: version });
    const multiples = checklist.bloqueantes.filter((b) => b.codigo === "rubro_fijo_multiples_sujetos");
    assert.equal(multiples.length, 1);
    assert.match(multiples[0].mensaje, /Mejor Grupo de Pasistas/);
    assert.match(multiples[0].mensaje, /Ita Vera/);
  });
});
