import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { readFile, readdir, mkdtemp, copyFile, rm, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import test from "node:test";
import pg from "pg";
import { migrate } from "../../src/cli/migrate.js";

// Estas pruebas necesitan una base PostgreSQL descartable:
//   TEST_DATABASE_URL=postgres://... node --test test/migrations.test.js
// Cada ejecución crea un esquema temporal propio y lo elimina al terminar,
// así que no toca ningún dato existente en la base.
const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";

const migrationsDirectory = fileURLToPath(new URL("../../migrations/", import.meta.url));
const verificationFile = fileURLToPath(
  new URL("../../migrations/tests/verify-0002-0004.sql", import.meta.url),
);
const verificacion0006 = fileURLToPath(
  new URL("../../migrations/tests/verify-0006.sql", import.meta.url),
);

// Rol de base de datos sin privilegios de superusuario: los superusuarios pertenecen implícitamente
// a cualquier rol, así que la pertenencia al servicio de apertura se prueba con este rol.
// Nombre único por proceso: dos corridas sobre el mismo clúster no se borran el rol entre sí.
const ROL_PRUEBA = `carnavales_rol_prueba_${randomBytes(6).toString("hex")}`;

async function _prepararRolPrueba(pool) {
  await pool.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${ROL_PRUEBA}') THEN
        CREATE ROLE ${ROL_PRUEBA} NOLOGIN;
      END IF;
    END
    $$;
    DO $$
    BEGIN
      EXECUTE format('GRANT USAGE ON SCHEMA %I TO ${ROL_PRUEBA}', current_schema());
      EXECUTE format('GRANT ALL ON ALL TABLES IN SCHEMA %I TO ${ROL_PRUEBA}', current_schema());
      EXECUTE format('GRANT ALL ON ALL SEQUENCES IN SCHEMA %I TO ${ROL_PRUEBA}', current_schema());
    END
    $$;
  `);
}

async function withIsolatedSchema(run) {
  const schema = `migr_test_${randomBytes(6).toString("hex")}`;
  const admin = new pg.Pool({ connectionString: databaseUrl });
  await admin.query(`CREATE SCHEMA ${schema}`);

  // Cada conexión del pool usa el esquema temporal como search_path.
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    options: `-c search_path=${schema}`,
  });

  try {
    await run(pool);
  } finally {
    await pool.end();
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    // El rol de prueba es a nivel de clúster: se elimina al terminar para no dejar residuos en la base.
    await admin.query(`DROP ROLE IF EXISTS ${ROL_PRUEBA}`);
    await admin.end();
  }
}

test("migrate aplica las migraciones en orden y es idempotente", { skip }, async () => {
  await withIsolatedSchema(async (pool) => {
    const primera = await migrate(pool, migrationsDirectory);
    assert.deepEqual(primera, [
      "0001-better-auth-1.7.22.sql",
      "0002-endurecer-tablas-better-auth.sql",
      "0003-roles.sql",
      "0004-invitaciones.sql",
      "0005-limites-envio-otp.sql",
      "0006-evento-configuracion.sql",
      "0007-asignaciones-jurado.sql",
      "0008-padron-evento.sql",
      "0009-operacion-apertura.sql",
      "0010-rubros-escalas-premios.sql",
      "0011-orden-rubros-unico.sql",
      "0012-filas-planilla.sql",
      "0013-apertura-noches.sql",
      "0014-catalogo-jurado.sql",
      "0015-planillas-por-noche.sql",
      "0016-confirmacion-planilla-vacia.sql",
      "0017-recepcion-planillas.sql",
      "0018-suplentes-jurado.sql",
      "0019-borrador-traspaso-jurado.sql",
      "0020-estado-cierre-noche.sql",
      "0021-cierre-noche.sql",
      "0022-auditoria-edicion.sql",
      "0023-retiro-edicion.sql",
      "0024-retirar-enmienda-reglamento.sql",
      "0025-eliminacion-completa-edicion.sql",
      "0026-cierre-total-edicion.sql",
      "0027-penalizaciones.sql",
      "0028-resultados-publicacion.sql",
      "0029-eliminar-edicion-sin-cuenta-dedicada.sql",
      "0030-nominados-maximos-por-comparsa.sql",
      "0031-apertura-sin-cuenta-dedicada.sql",
      "0032-logo-comparsa.sql",
      "0033-categorias-rubro.sql",
      "0034-integrantes-grupo-y-representacion.sql",
      "0035-actas-oficiales.sql",
      "0036-avance-planilla-jurado.sql",
      "0037-color-comparsa.sql",
      "0038-orden-presentacion-por-noche.sql",
      "0039-actas-planilla-jornada.sql",
      "0040-proteger-revocacion-noche-abierta.sql",
      "0041-auditoria-y-proteccion-edicion-retirada.sql",
      "0042-endurecimiento-autenticacion.sql",
      "0043-suspension-noche-competitiva.sql",
      "0044-puestos-premiados-rubro.sql",
      "0045-modalidad-calculo-rubro.sql",
      "0046-resultados-2027.sql",
      "0047-apertura-escrutinio.sql",
      "0048-designacion-comisario.sql",
      "0049-marcas-desfile.sql",
      "0050-controles-desfile.sql",
      "0051-documentos-comisario.sql",
      "0052-penalizacion-informe.sql",
      "0053-reportes-problema-jurado.sql",
      "0054-endurecimiento-auditoria-bd.sql",
      "0055-rubros-individuales-sin-aporte.sql",
      "0056-edicion-sin-anio-unico.sql",
      "0057-orden-desfile-comparsa.sql",
      "0058-endurecer-integridad-auditoria-p0.sql",
      "0059-endurecer-seguridad-y-reglas-p1.sql",
      "0060-cantidad-noches-puntuables.sql",
      "0061-categoria-infantil.sql",
      "0062-noches-automaticas.sql",
      "0063-version-reglas-edicion.sql",
      "0064-padron-colectivos-y-cupos-2027.sql",
      "0065-sustituciones-participantes-2027.sql",
      "0066-control-dimensiones-comisario-2027.sql",
      "0067-penalizaciones-goya-2027-v2-3.sql",
      "0068-resoluciones-coc-y-expediente-2027.sql",
      "0069-pasadas-y-bloques-desfile.sql",
      "0069-resumen-nocturno.sql",
      "0070-cupos-colectivos-e-incidencias-asistencia.sql",
      "0071-recorrido-por-noche.sql",
      "0072-ampliar-limite-logo-comparsa.sql",
    ]);

    const segunda = await migrate(pool, migrationsDirectory);
    assert.deepEqual(segunda, [], "una segunda ejecución no debe aplicar nada");
  });
});

test("ejecuciones concurrentes aplican cada migración una sola vez", { skip }, async () => {
  await withIsolatedSchema(async (pool) => {
    const directory = await mkdtemp(join(tmpdir(), "carnavales-migrate-concurrent-"));
    try {
      const filename = "0001-concurrente.sql";
      await writeFile(join(directory, filename),
        "CREATE TABLE marca_migracion (valor integer NOT NULL); INSERT INTO marca_migracion VALUES (1); SELECT pg_sleep(0.05);");
      const resultados = await Promise.all([migrate(pool, directory), migrate(pool, directory)]);
      assert.deepEqual(resultados.flat().sort(), [filename]);
      assert.equal((await pool.query("SELECT valor FROM marca_migracion")).rowCount, 1);
      assert.deepEqual((await pool.query("SELECT nombre_archivo FROM migracion")).rows, [
        { nombre_archivo: filename },
      ]);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});

test("migración fallida revierte sus cambios y puede aplicarse al corregir el archivo", { skip }, async () => {
  await withIsolatedSchema(async (pool) => {
    const directory = await mkdtemp(join(tmpdir(), "carnavales-migrate-restart-"));
    const filename = "0001-reintentable.sql";
    try {
      const path = join(directory, filename);
      await writeFile(path, "CREATE TABLE marca_migracion (valor integer NOT NULL); SELECT 1 / 0;");
      await assert.rejects(migrate(pool, directory), { message: `Migration ${filename} failed.` });
      assert.equal((await pool.query("SELECT to_regclass('marca_migracion') AS tabla")).rows[0].tabla, null);
      assert.deepEqual((await pool.query("SELECT nombre_archivo FROM migracion")).rows, []);
      await writeFile(path, "CREATE TABLE marca_migracion (valor integer NOT NULL); INSERT INTO marca_migracion VALUES (7);");
      assert.deepEqual(await migrate(pool, directory), [filename]);
      assert.deepEqual((await pool.query("SELECT valor FROM marca_migracion")).rows, [{ valor: 7 }]);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});

test("las restricciones de 0002–0004 cumplen la prueba SQL de verificación", { skip }, async () => {
  await withIsolatedSchema(async (pool) => {
    await migrate(pool, migrationsDirectory);

    const sql = await readFile(verificationFile, "utf8");
    // La prueba termina con ROLLBACK y deja la base sin datos.
    // Si una restricción no se cumple, el helper lanza un error y la prueba falla.
    await pool.query(sql);

    const { rows } = await pool.query("SELECT count(*)::int AS n FROM usuario");
    assert.equal(rows[0].n, 0, "la prueba SQL debe revertir sus datos");
  });
});

test("las reglas del agregado de edición (0006) cumplen la prueba SQL de verificación", { skip }, async () => {
  await withIsolatedSchema(async (pool) => {
    // Verifica el contrato historico 0006, anterior al cambio de apertura 0031.
    const directory = await mkdtemp(join(tmpdir(), "carnavales-0006-"));
    try {
      for (const filename of await readdir(migrationsDirectory)) {
        if (/^000[1-6]-.+\.sql$/.test(filename)) {
          await copyFile(join(migrationsDirectory, filename), join(directory, filename));
        }
      }
      await migrate(pool, directory);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }

    // El script usa el nombre de rol de prueba fijo; aquí se sustituye por el único de esta corrida.
    const sql = (await readFile(verificacion0006, "utf8")).replaceAll("carnavales_rol_prueba", ROL_PRUEBA);
    // La prueba termina con ROLLBACK y deja la base sin datos. Si falla a mitad de camino,
    // la transacción abierta se revierte antes de liberar la conexión al pool.
    const client = await pool.connect();
    try {
      await client.query(sql);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }

    const { rows } = await pool.query("SELECT count(*)::int AS n FROM usuario");
    assert.equal(rows[0].n, 0, "la prueba SQL debe revertir sus datos");
  });
});

test("0054 protege contra TRUNCATE en Comisario/reportes y crea los 15 índices prioritarios", { skip }, async () => {
  await withIsolatedSchema(async (pool) => {
    await migrate(pool, migrationsDirectory);

    for (const tabla of [
      "designacion_comisario",
      "marca_desfile",
      "control_desfile",
      "reporte_problema_jurado",
    ]) {
      await assert.rejects(
        pool.query(`TRUNCATE TABLE ${tabla} CASCADE`),
        { code: "23514" },
      );
    }

    const { rows: triggers } = await pool.query(
      `SELECT c.relname AS tabla, t.tgname AS trigger
         FROM pg_trigger t
         JOIN pg_class c ON c.oid = t.tgrelid
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = current_schema()
          AND NOT t.tgisinternal
          AND t.tgname = c.relname || '_impedir_truncate_trg'
          AND c.relname = ANY($1::text[])`,
      [["designacion_comisario", "marca_desfile", "control_desfile", "reporte_problema_jurado"]],
    );
    assert.equal(triggers.length, 4);

    const esperados = [
      "puntaje_recibido_fila_id_idx",
      "penalizacion_incidente_id_idx",
      "penalizacion_informe_id_idx",
      "rubro_version_padre_version_idx",
      "rubro_version_categoria_version_edicion_idx",
      "acta_resultado_calculo_edicion_idx",
      "acta_representacion_acta_edicion_idx",
      "empate_resultado_calculo_edicion_idx",
      "documento_comisario_pasada_noche_idx",
      "documento_comisario_reemplaza_id_idx",
      "firma_documento_comisario_doc_edicion_idx",
      "reporte_problema_jurado_noche_edicion_idx",
      "reporte_problema_jurado_edicion_creado_idx",
      "auditoria_actor_id_idx",
      "auditoria_entidad_idx",
    ];
    const { rows } = await pool.query(
      `SELECT indexname FROM pg_indexes
        WHERE schemaname = current_schema() AND indexname = ANY($1::text[])`,
      [esperados],
    );
    assert.deepEqual(rows.map((r) => r.indexname).sort(), [...esperados].sort());
  });
});

test("0056 permite múltiples ediciones en el mismo año conservando CHECK (anio > 0)", { skip }, async () => {
  await withIsolatedSchema(async (pool) => {
    await migrate(pool, migrationsDirectory);
    await pool.query(
      "INSERT INTO usuario (id, nombre, correo, correo_verificado) VALUES ('u1', 'Admin', 'admin@prueba.test', true)",
    );
    await pool.query(
      `INSERT INTO edicion (nombre, anio, estado, creada_por)
       VALUES ('Carnaval A', 2027, 'CONFIGURING', 'u1'),
              ('Carnaval B', 2027, 'CONFIGURING', 'u1')`,
    );
    const { rows } = await pool.query("SELECT nombre, anio FROM edicion ORDER BY nombre");
    assert.deepEqual(rows, [
      { nombre: "Carnaval A", anio: 2027 },
      { nombre: "Carnaval B", anio: 2027 },
    ]);
    await assert.rejects(
      pool.query("INSERT INTO edicion (nombre, anio, estado, creada_por) VALUES ('Inválida', 0, 'CONFIGURING', 'u1')"),
      { code: "23514" },
    );
  });
});

test("0058 agrega índice único de posición en empate_resultado y aplica idempotentemente", { skip }, async () => {
  await withIsolatedSchema(async (pool) => {
    await migrate(pool, migrationsDirectory);
    await migrate(pool, migrationsDirectory);
    const { rows } = await pool.query(
      `SELECT indexname FROM pg_indexes
        WHERE schemaname = current_schema() AND indexname = 'empate_resultado_posicion_unica_uidx'`,
    );
    assert.equal(rows.length, 1);
  });
});

test("0059 extiende reglas a 2028+, endurece validar_entrega_acta y triggers de Comisario", { skip }, async () => {
  await withIsolatedSchema(async (pool) => {
    await migrate(pool, migrationsDirectory);
    await pool.query(
      `INSERT INTO usuario (id, nombre, correo, correo_verificado) VALUES
         ('a1', 'Admin', 'a1@prueba.test', true),
         ('c1', 'Comisario', 'c1@prueba.test', true),
         ('x1', 'Ajeno', 'x1@prueba.test', true)`,
    );
    await pool.query(
      `INSERT INTO edicion (id, nombre, anio, estado, creada_por)
       VALUES ('e0000000-0000-4000-8000-000000000028', 'Carnaval 2028', 2028, 'CONFIGURING', 'a1')`,
    );
    await pool.query(
      `INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por)
       VALUES ('f0000000-0000-4000-8000-000000000028', 'e0000000-0000-4000-8000-000000000028', 1, 'BORRADOR', 'Base', 'a1')`,
    );
    await pool.query(
      `INSERT INTO rubro_version (edicion_id, version_id, codigo, nombre, tipo_sujeto, orden, modalidad_calculo)
       VALUES ('e0000000-0000-4000-8000-000000000028', 'f0000000-0000-4000-8000-000000000028', 'R1', 'Rubro', 'COMPARSA', 1, NULL)`,
    );
    await assert.rejects(
      pool.query(
        `UPDATE version_reglamento SET estado = 'PUBLICADA', publicada_por = 'a1', publicada_en = now()
          WHERE id = 'f0000000-0000-4000-8000-000000000028'`,
      ),
      { code: "23514" },
    );

    // validar_entrega_acta cubre documento_comisario_descargado.
    await assert.rejects(
      pool.query(
        `INSERT INTO auditoria (actor_id, edicion_id, operacion, entidad_tipo, entidad_id)
         VALUES ('c1', 'e0000000-0000-4000-8000-000000000099', 'documento_comisario_descargado', 'documento_comisario', 'd1')`,
      ),
      { code: "23514", message: "EDICION_INEXISTENTE" },
    );

    // Triggers de marca_desfile y control_desfile exigen designación activa y noche operativa.
    const ed = "e0000000-0000-4000-8000-000000000028";
    const noche = "10000000-0000-4000-8000-000000000028";
    const comp = "20000000-0000-4000-8000-000000000028";
    const pas = "30000000-0000-4000-8000-000000000028";
    await pool.query("INSERT INTO noche (id, edicion_id, orden, nombre, tipo) VALUES ($1, $2, 1, 'N1', 'COMPETENCIA')", [noche, ed]);
    await pool.query("INSERT INTO comparsa (id, edicion_id, categoria, nombre) VALUES ($1, $2, 'PRIMERA', 'Alfa')", [comp, ed]);
    await pool.query("INSERT INTO orden_presentacion (id, edicion_id, noche_id, comparsa_id, orden_presentacion) VALUES ($1, $2, $3, $4, 1)", [pas, ed, noche, comp]);
    await pool.query("INSERT INTO designacion_comisario (edicion_id, noche_id, usuario_id, ayudantes) VALUES ($1, $2, 'c1', ARRAY['A','B','C'])", [ed, noche]);

    await assert.rejects(
      pool.query(
        `INSERT INTO marca_desfile (operacion_id, edicion_id, pasada_id, comparsa_id, actor_id, version, tipo, observada_en)
         VALUES ('40000000-0000-4000-8000-000000000001', $1, $2, $3, 'x1', 1, 'PRESENCIA', now())`,
        [ed, pas, comp],
      ),
      { code: "23514", message: "MARCA_REQUIERE_COMISARIO" },
    );
    await assert.rejects(
      pool.query(
        `INSERT INTO control_desfile (operacion_id, edicion_id, noche_id, pasada_id, actor_id, version, tipo, observada_en, datos)
         VALUES ('40000000-0000-4000-8000-000000000002', $1, $2, $3, 'x1', 1, 'INCIDENTE', now(), '{"descripcion":"Prueba"}')`,
        [ed, noche, pas],
      ),
      { code: "23514", message: "CONTROL_REQUIERE_COMISARIO" },
    );

    const { rows: idxs } = await pool.query(
      `SELECT indexname FROM pg_indexes
        WHERE schemaname = current_schema()
          AND indexname IN ('limite_envio_otp_ventana_idx', 'limite_envio_otp_ultimo_envio_idx')`,
    );
    assert.equal(idxs.length, 2);
  });
});

test("0061 protege es_infantil en categorias y rubros incluyendo descendientes", { skip }, async () => {
  await withIsolatedSchema(async (pool) => {
    await migrate(pool, migrationsDirectory);
    const ed = "e0000000-0000-4000-8000-000000000061";
    const ver = "10000000-0000-4000-8000-000000000061";
    const catInf = "20000000-0000-4000-8000-000000000061";
    const catGen = "20000000-0000-4000-8000-000000000062";
    const padre = "30000000-0000-4000-8000-000000000061";
    const hijo = "30000000-0000-4000-8000-000000000062";

    await pool.query("INSERT INTO usuario (id, nombre, correo, correo_verificado) VALUES ('u61', 'Admin', 'u61@test', true)");
    await pool.query("INSERT INTO edicion (id, nombre, anio, estado, creada_por) VALUES ($1, 'E61', 2027, 'CONFIGURING', 'u61')", [ed]);
    await pool.query("INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por) VALUES ($1, $2, 1, 'BORRADOR', 'T', 'u61')", [ver, ed]);
    await pool.query(
      "INSERT INTO categoria_rubro (id, version_id, edicion_id, nombre, orden, es_infantil) VALUES ($1, $2, $3, 'Menores', 1, true), ($4, $2, $3, 'Mayores', 2, false)",
      [catInf, ver, ed, catGen],
    );

    await assert.rejects(
      pool.query(
        `INSERT INTO rubro_version (id, version_id, edicion_id, codigo, nombre, tipo_sujeto, suma_a_comparsa, orden, categoria_id, modalidad_calculo)
         VALUES ($1, $2, $3, 'INF_SUMA', 'Infantil', 'PERSONA', true, 1, $4, 'FIJO_INDIVIDUAL')`,
        [padre, ver, ed, catInf],
      ),
      { code: "23514", message: "RUBRO_INFANTIL_NO_SUMA_A_COMPARSA" },
    );

    await pool.query(
      `INSERT INTO rubro_version (id, version_id, edicion_id, codigo, nombre, tipo_sujeto, suma_a_comparsa, orden, categoria_id, modalidad_calculo)
       VALUES ($1, $2, $3, 'INF_OK', 'Infantil OK', 'PERSONA', false, 1, $4, 'FIJO_INDIVIDUAL')`,
      [padre, ver, ed, catInf],
    );

    await assert.rejects(
      pool.query(
        `INSERT INTO rubro_version (id, version_id, edicion_id, codigo, nombre, tipo_sujeto, suma_a_comparsa, orden, categoria_id, padre_id)
         VALUES ($1, $2, $3, 'INF_HIJO', 'Subrubro', 'PERSONA', true, 2, $4, $5)`,
        [hijo, ver, ed, catGen, padre],
      ),
      { code: "23514", message: "RUBRO_INFANTIL_NO_SUMA_A_COMPARSA" },
    );

    const padreGen = "30000000-0000-4000-8000-000000000063";
    await pool.query(
      `INSERT INTO rubro_version (id, version_id, edicion_id, codigo, nombre, tipo_sujeto, suma_a_comparsa, orden, categoria_id, modalidad_calculo)
       VALUES ($1, $2, $3, 'GEN_OK', 'General', 'COMPARSA', true, 3, $4, 'FIJO_GENERAL')`,
      [padreGen, ver, ed, catGen],
    );
    await assert.rejects(
      pool.query("UPDATE categoria_rubro SET es_infantil = true WHERE id = $1", [catGen]),
      { code: "23514", message: "CATEGORIA_INFANTIL_CON_RUBROS_INCOMPATIBLES" },
    );
  });
});
