import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { manejarErrores } from "../../../src/http/manejo-errores.js";
import { crearRutasJurado } from "../../../src/modules/votacion/jurado.routes.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

const url = process.env.TEST_DATABASE_URL?.trim();

test("P16: recepción V2.3 es idempotente, rechaza conflicto 409 y no duplica ante concurrencia", { skip: !url }, async () => {
  await withIsolatedSchema(url, async (pool) => {
    const edicion = randomUUID();
    const version = randomUUID();
    const noche = randomUUID();
    const esp = randomUUID();
    const comp = randomUUID();
    const sujeto = randomUUID();
    const rubro1 = randomUUID();
    const rubro2 = randomUUID();
    const fila1 = randomUUID();
    const fila2 = randomUUID();
    const asig = randomUUID();

    await pool.query(`
      INSERT INTO usuario (id, nombre, correo, correo_verificado) VALUES
        ('admin', 'Admin P16', 'admin@p16.test', true),
        ('jur1', 'Jurado P16', 'j1@p16.test', true);
      INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por)
      SELECT u.id, r.id, 'admin'
        FROM usuario u
        JOIN rol r ON r.codigo = CASE u.id WHEN 'admin' THEN 'ADMINISTRADOR' ELSE 'JURADO' END;
    `);
    await pool.query(
      `INSERT INTO edicion (id, nombre, anio, estado, creada_por, version_motor, version_plantilla)
       VALUES ($1, 'Goya 2027 P16', 2027, 'CONFIGURING', 'admin', 'GOYA_2027_V2_3', 'GOYA_2027_V2_3')`,
      [edicion],
    );
    await pool.query(
      `INSERT INTO noche (id, edicion_id, orden, nombre, tipo, estado) VALUES
         ($1, $4, 1, 'Noche 1', 'COMPETENCIA', 'DRAFT'),
         ($2, $4, 2, 'Noche 2', 'COMPETENCIA', 'DRAFT'),
         ($3, $4, 3, 'Noche 3', 'COMPETENCIA', 'DRAFT')`,
      [noche, randomUUID(), randomUUID(), edicion],
    );
    await pool.query(
      "INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por) VALUES ($1, $2, 1, 'BORRADOR', 'V2.3', 'admin')",
      [version, edicion],
    );
    await pool.query(
      "INSERT INTO especialidad (id, edicion_id, codigo, nombre, orden) VALUES ($1, $2, 'GOYA_CORE', 'Baile', 1)",
      [esp, edicion],
    );
    await pool.query(
      "INSERT INTO comparsa (id, edicion_id, categoria, nombre) VALUES ($1, $2, 'PRIMERA', 'Aramí')",
      [comp, edicion],
    );
    await pool.query(
      "INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, nombre) VALUES ($1, $2, $3, 'COMPARSA', 'Aramí')",
      [sujeto, edicion, comp],
    );
    await pool.query(
      `INSERT INTO rubro_version (id, version_id, edicion_id, codigo, nombre, orden, tipo_sujeto, tipo_rubro, evaluable, suma_a_comparsa, modalidad_calculo, permite_no_presentado) VALUES
         ($1, $3, $4, 'coreografia_general', 'Coreografía general', 1, 'COMPARSA', 'NOMINATIVO', true, true, 'FIJO_GENERAL', true),
         ($2, $3, $4, 'reina_del_carnaval', 'Reina del Carnaval', 2, 'COMPARSA', 'NOMINATIVO', true, true, 'FIJO_GENERAL', false)`,
      [rubro1, rubro2, version, edicion],
    );
    await pool.query(
      `INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id) VALUES
         ($1, $3, $4),
         ($2, $3, $4)`,
      [rubro1, rubro2, esp, edicion],
    );
    await pool.query(
      `INSERT INTO fila_planilla (id, edicion_id, especialidad_id, rubro_version_id, sujeto_id, orden, origen) VALUES
         ($1, $3, $6, $4, $7, 1, 'GENERADA'),
         ($2, $3, $6, $5, $7, 2, 'GENERADA')`,
      [fila1, fila2, edicion, rubro1, rubro2, esp, sujeto],
    );
    await pool.query(
      "INSERT INTO configuracion_planilla_noche (edicion_id, version_id, noche_id, especialidad_id) VALUES ($1, $2, $3, $4)",
      [edicion, version, noche, esp],
    );
    await pool.query(
      `INSERT INTO configuracion_planilla_noche_fila (edicion_id, version_id, noche_id, especialidad_id, fila_id, rubro_id, orden) VALUES
         ($1, $2, $3, $4, $5, $7, 1),
         ($1, $2, $3, $4, $6, $8, 2)`,
      [edicion, version, noche, esp, fila1, fila2, rubro1, rubro2],
    );
    await pool.query(
      "UPDATE version_reglamento SET estado = 'PUBLICADA', publicada_por = 'admin', publicada_en = now() WHERE id = $1",
      [version],
    );
    await pool.query(
      "UPDATE edicion SET estado = 'OPEN', abierta_en = now(), abierta_por = 'admin' WHERE id = $1",
      [edicion],
    );
    await pool.query(
      "UPDATE version_reglamento SET estado = 'CONGELADA', congelada_en = now() WHERE id = $1",
      [version],
    );
    await pool.query(
      "INSERT INTO orden_presentacion (id, edicion_id, noche_id, comparsa_id, orden_presentacion, estado) VALUES ($1, $2, $3, $4, 1, 'SCHEDULED')",
      [randomUUID(), edicion, noche, comp],
    );
    await pool.query(
      "UPDATE noche SET estado = 'OPEN', abierta_en = now() WHERE id = $1",
      [noche],
    );
    await pool.query(
      "INSERT INTO asignacion_jurado (id, edicion_id, jurado_id, noche_id, especialidad_id, creada_por) VALUES ($1, $2, 'jur1', $3, $4, 'admin')",
      [asig, edicion, noche, esp],
    );
    const instId = randomUUID();
    await pool.query(
      "INSERT INTO instantanea_planillas_esperadas (id, edicion_id, noche_id, version_id, congelada_en, filas_configuradas) VALUES ($1, $2, $3, $4, now(), true)",
      [instId, edicion, noche, version],
    );
    await pool.query(
      "INSERT INTO instantanea_planilla_esperada_detalle (instantanea_id, edicion_id, noche_id, asignacion_id) VALUES ($1, $2, $3, $4)",
      [instId, edicion, noche, asig],
    );

    const app = express();
    app.use("/api/jurado", crearRutasJurado({
      pool,
      obtenerSesion: () => ({ user: { id: "jur1" } }),
    }));
    app.use(manejarErrores);
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}`;
    const enviar = (body) => fetch(`${base}/api/jurado/planillas`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    try {
      const opId = randomUUID();
      const payload = {
        operationId: opId,
        asignacionId: asig,
        versionId: version,
        puntajes: [
          { filaId: fila1, valor: 0, noPresentado: true },
          { filaId: fila2, valor: 5, noPresentado: false },
        ],
      };

      // Reintentos concurrentes en paralelo con el mismo operationId: 1 creada (201) y resto idempotentes (200)
      const respuestas = await Promise.all([enviar(payload), enviar(payload), enviar(payload)]);
      const estados = respuestas.map((r) => r.status).sort();
      assert.deepEqual(estados, [200, 200, 201]);

      const { rows: [planillas] } = await pool.query("SELECT count(*)::int AS n FROM planilla_recibida");
      const { rows: [puntajes] } = await pool.query("SELECT count(*)::int AS n FROM puntaje_recibido");
      assert.equal(planillas.n, 1);
      assert.equal(puntajes.n, 2);

      // Reenvío idempotente secuencial exacto -> 200 sin duplicar
      const repetida = await enviar(payload);
      assert.equal(repetida.status, 200);
      assert.equal((await repetida.json()).operationId, opId);

      // Reenvío conflictivo con mismo operationId y distinto puntaje -> 409 sin alterar originales
      const conflicto = await enviar({
        ...payload,
        puntajes: [
          { filaId: fila1, valor: 4, noPresentado: false },
          { filaId: fila2, valor: 5, noPresentado: false },
        ],
      });
      assert.equal(conflicto.status, 409);

      const { rows: guardados } = await pool.query(
        "SELECT fila_id, valor, no_presentado FROM puntaje_recibido ORDER BY fila_id",
      );
      const mapa = new Map(guardados.map((g) => [g.fila_id, g]));
      assert.equal(mapa.get(fila1).valor, 0);
      assert.equal(mapa.get(fila1).no_presentado, true);
      assert.equal(mapa.get(fila2).valor, 5);
      assert.equal(mapa.get(fila2).no_presentado, false);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
