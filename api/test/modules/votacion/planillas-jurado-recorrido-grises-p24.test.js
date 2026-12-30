import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { abrirEdicion } from "../../../src/modules/ediciones/apertura-edicion.js";
import { abrirNoche } from "../../../src/modules/ediciones/apertura-noche.js";
import { guardarOrdenPresentacion } from "../../../src/modules/padron/padron-evento.js";
import { guardarOrdenDesfileComparsa } from "../../../src/modules/reglamento/orden-desfile.js";
import { guardarPlanillaNoche } from "../../../src/modules/reglamento/planillas-noche.js";
import { obtenerPlanillaJurado } from "../../../src/modules/votacion/planillas-jurado.js";
import { recibirPlanilla } from "../../../src/modules/votacion/recepcion-planillas.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";

test("P24-114/118: recorrido común de Carro Alegórico (J1=2, J2=2, J3=1) oculta filaId ajenos, incluye bloques y rechaza filas manipuladas", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    const admin = "u-admin";
    const com = "u-com";
    const j1 = "u-j1";
    const j2 = "u-j2";
    const j3 = "u-j3";
    const ed = "14000000-0000-4000-8000-000000000027";
    const ver = "34000000-0000-4000-8000-000000000001";
    const n1 = "24000000-0000-4000-8000-000000000001";
    const n2 = "24000000-0000-4000-8000-000000000002";
    const n3 = "24000000-0000-4000-8000-000000000003";
    const e1 = "44000000-0000-4000-8000-000000000001";
    const e2 = "44000000-0000-4000-8000-000000000002";
    const e3 = "44000000-0000-4000-8000-000000000003";
    const comp = "54000000-0000-4000-8000-000000000001";
    const rPadre = "74000000-0000-4000-8000-000000000001";
    const rDis = "74000000-0000-4000-8000-000000000002";
    const rReal = "74000000-0000-4000-8000-000000000003";
    const rImp = "74000000-0000-4000-8000-000000000004";
    const sCarro = "64000000-0000-4000-8000-000000000001";
    const a1 = "84000000-0000-4000-8000-000000000001";
    const a2 = "84000000-0000-4000-8000-000000000002";
    const a3 = "84000000-0000-4000-8000-000000000003";

    await pool.query(
      `INSERT INTO usuario (id, nombre, correo, correo_verificado)
       VALUES ($1,'Admin','a-p24@example.test',true),($2,'Com','c-p24@example.test',true),
              ($3,'J1','j1-p24@example.test',true),($4,'J2','j2-p24@example.test',true),($5,'J3','j3-p24@example.test',true)`,
      [admin, com, j1, j2, j3],
    );
    await pool.query(
      `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
       SELECT u.id, r.id, $1, false
         FROM (VALUES ($1,'ADMINISTRADOR'),($2,'COMISARIO'),($3,'JURADO'),($4,'JURADO'),($5,'JURADO')) AS u(id, codigo)
         JOIN rol r ON r.codigo = u.codigo`,
      [admin, com, j1, j2, j3],
    );
    await pool.query(
      `INSERT INTO edicion (id, nombre, anio, estado, creada_por, version_motor, version_plantilla)
       VALUES ($1, 'P24 Grises', 2027, 'CONFIGURING', $2, 'GOYA_2027_V2_3', 'GOYA_2027_V2_3')`,
      [ed, admin],
    );
    await pool.query(
      `INSERT INTO noche (id, edicion_id, orden, nombre, tipo)
       VALUES ($1,$4,1,'N1','COMPETENCIA'),($2,$4,2,'N2','COMPETENCIA'),($3,$4,3,'N3','COMPETENCIA')`,
      [n1, n2, n3, ed],
    );
    await abrirEdicion(pool, { edicionId: ed, claveOperacion: randomUUID(), actorId: admin });
    await pool.query(
      `INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por)
       VALUES ($1, $2, 1, 'BORRADOR', 'GOYA_2027_V2_3', $3)`,
      [ver, ed, admin],
    );
    await pool.query(
      "INSERT INTO escala_puntaje_version (version_id, edicion_id, minimo, maximo) VALUES ($1, $2, 1, 5)",
      [ver, ed],
    );
    await pool.query(
      `INSERT INTO especialidad (id, edicion_id, nombre, codigo, orden)
       VALUES ($1,$4,'Baile','J1',1),($2,$4,'Vestuario','J2',2),($3,$4,'Batería','J3',3)`,
      [e1, e2, e3, ed],
    );
    await pool.query(
      `INSERT INTO rubro_version (id, version_id, edicion_id, codigo, nombre, tipo_sujeto, tipo_rubro, orden, modalidad_calculo, suma_a_comparsa, padre_id)
       VALUES ($1,$5,$6,'carro_alegorico','Carro Alegórico','CARRO','NOMINATIVO',1,'FIJO_GENERAL',true,NULL),
              ($2,$5,$6,'carro_alegorico_diseno_creatividad','Diseño y creatividad','CARRO','NOMINATIVO',2,NULL,true,$1),
              ($3,$5,$6,'carro_alegorico_realizacion_acabados','Realización y acabados','CARRO','NOMINATIVO',3,NULL,true,$1),
              ($4,$5,$6,'carro_alegorico_impacto_visual','Impacto visual','CARRO','NOMINATIVO',4,NULL,true,$1)`,
      [rPadre, rDis, rReal, rImp, ver, ed],
    );
    // Caso de prueba: Diseño(J2), Realización(J1,J2), Impacto(J1,J3).
    await pool.query(
      `INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id)
       VALUES ($1,$5,$7),($2,$4,$7),($2,$5,$7),($3,$4,$7),($3,$6,$7)`,
      [rDis, rReal, rImp, e1, e2, e3, ed],
    );
    await pool.query("INSERT INTO comparsa (id, edicion_id, nombre, categoria) VALUES ($1,$2,'Aramí Ficticia','PRIMERA')", [comp, ed]);
    await pool.query("INSERT INTO sujeto_evaluable (id, edicion_id, comparsa_id, tipo_sujeto, nombre) VALUES ($1,$2,$3,'CARRO','Carro Ficticio')", [sCarro, ed, comp]);

    const fDisJ2 = randomUUID();
    const fRealJ1 = randomUUID();
    const fRealJ2 = randomUUID();
    const fImpJ1 = randomUUID();
    const fImpJ3 = randomUUID();
    await pool.query(
      `INSERT INTO fila_planilla (id, edicion_id, rubro_version_id, sujeto_id, especialidad_id, origen, orden)
       VALUES ($1,$6,$7,$10,$12,'GENERADA',1),
              ($2,$6,$8,$10,$11,'GENERADA',1),
              ($3,$6,$8,$10,$12,'GENERADA',2),
              ($4,$6,$9,$10,$11,'GENERADA',1),
              ($5,$6,$9,$10,$13,'GENERADA',1)`,
      [fDisJ2, fRealJ1, fRealJ2, fImpJ1, fImpJ3, ed, rDis, rReal, rImp, sCarro, e1, e2, e3],
    );
    await pool.query("UPDATE version_reglamento SET estado = 'PUBLICADA', publicada_por = $2, publicada_en = CURRENT_TIMESTAMP WHERE id = $1", [ver, admin]);

    const desfile = {
      edicionId: ed,
      versionId: ver,
      comparsaId: comp,
      actorId: admin,
      bloques: [{ id: "b1", titulo: "Bloque alegórico", descripcion: "Ejemplo carro", tipo: "BLOQUE", posicionDesfile: 1 }],
      pasadas: [{
        orden: 1,
        posicionDesfile: 2,
        sujetoId: sCarro,
        bloqueId: "b1",
        criterios: [
          { rubroId: rDis, esObligacion: true, orden: 1 },
          { rubroId: rReal, esObligacion: true, orden: 2 },
          { rubroId: rImp, esObligacion: true, orden: 3 },
        ],
      }],
    };
    await guardarOrdenDesfileComparsa(pool, desfile);

    await pool.query("INSERT INTO designacion_comisario (edicion_id, noche_id, usuario_id, ayudantes) VALUES ($1,$2,$3,ARRAY['A1','A2','A3'])", [ed, n1, com]);
    await guardarOrdenPresentacion(pool, { edicionId: ed, nocheId: n1, actorId: admin, datos: { items: [{ comparsaId: comp, orden: 1 }] } });

    for (const [aId, esp, user, fids] of [
      [a1, e1, j1, [fRealJ1, fImpJ1]],
      [a2, e2, j2, [fDisJ2, fRealJ2]],
      [a3, e3, j3, [fImpJ3]],
    ]) {
      await pool.query("INSERT INTO asignacion_jurado (id, edicion_id, noche_id, especialidad_id, jurado_id, creada_por) VALUES ($1,$2,$3,$4,$5,$6)", [aId, ed, n1, esp, user, admin]);
      await guardarPlanillaNoche(pool, { edicionId: ed, versionId: ver, nocheId: n1, especialidadId: esp, actorId: admin, filaIds: fids });
    }
    await abrirNoche(pool, { edicionId: ed, nocheId: n1, claveOperacion: randomUUID(), actorId: admin });

    const pJ1 = await obtenerPlanillaJurado(pool, { asignacionId: a1, juradoId: j1 });
    const pJ2 = await obtenerPlanillaJurado(pool, { asignacionId: a2, juradoId: j2 });
    const pJ3 = await obtenerPlanillaJurado(pool, { asignacionId: a3, juradoId: j3 });

    // Obligaciones estrictamente filtradas por especialidad.
    assert.deepEqual(pJ1.filas.map((f) => f.id).sort(), [fRealJ1, fImpJ1].sort());
    assert.deepEqual(pJ2.filas.map((f) => f.id).sort(), [fDisJ2, fRealJ2].sort());
    assert.deepEqual(pJ3.filas.map((f) => f.id), [fImpJ3]);

    // Recorrido común presente con bloque + pasada de 3 criterios; grises con filaId = null.
    for (const [planilla, esperadas] of [
      [pJ1, { [rDis]: false, [rReal]: true, [rImp]: true }],
      [pJ2, { [rDis]: true, [rReal]: true, [rImp]: false }],
      [pJ3, { [rDis]: false, [rReal]: false, [rImp]: true }],
    ]) {
      assert.equal(planilla.recorrido.length, 1);
      const elems = planilla.recorrido[0].elementos;
      assert.equal(elems[0].tipo, "BLOQUE");
      assert.equal(elems[0].titulo, "Bloque alegórico");
      assert.equal(elems[1].tipo, "PASADA");
      assert.equal(elems[1].criterios.length, 3);
      for (const crit of elems[1].criterios) {
        assert.equal(crit.corresponde, esperadas[crit.rubro.id]);
        if (!crit.corresponde) assert.equal(crit.filaId, null, "Una celda gris nunca debe exponer filaId ajeno");
        else assert.ok(crit.filaId);
      }
    }

    await guardarOrdenDesfileComparsa(pool, {
      ...desfile, bloques: [{ ...desfile.bloques[0], titulo: "Segunda noche" }],
    });
    const recargada = await obtenerPlanillaJurado(pool, { asignacionId: a1, juradoId: j1 });
    assert.deepEqual(recargada.recorrido, pJ1.recorrido);

    // La API rechaza recibir una fila ajena (fDisJ2 dentro del envío de J3).
    await assert.rejects(
      () => recibirPlanilla(pool, j3, {
        operationId: randomUUID(),
        asignacionId: a3,
        versionId: ver,
        puntajes: [
          { filaId: fImpJ3, valor: 4, noPresentado: false },
          { filaId: fDisJ2, valor: 5, noPresentado: false },
        ],
      }),
      (err) => err.codigo === "puntajes_invalidos",
    );
  });
});
