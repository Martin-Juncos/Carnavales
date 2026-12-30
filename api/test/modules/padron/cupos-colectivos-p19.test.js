import assert from "node:assert/strict";
import test from "node:test";
import { aplicarPlantillaGoya } from "../../../src/modules/reglamento/plantilla-goya.js";
import {
  actualizarElemento,
  entidadesDeReglamento,
  listarElementos,
} from "../../../src/modules/reglamento/reglamento-borrador.js";
import { registrarCandidatura } from "../../../src/modules/reglamento/planilla.js";
import { crearVersionDesde } from "../../../src/modules/reglamento/versiones-edicion.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";

const admin = "u-admin";
const edicion = "12000000-0000-4000-8000-000000000027";
const version = "32000000-0000-4000-8000-000000000001";
const compA = "52000000-0000-4000-8000-000000000001";

async function prepararV23(pool) {
  await pool.query(
    `INSERT INTO usuario (id, nombre, correo, correo_verificado)
     VALUES ($1, 'Admin', 'admin-p19@example.test', true)`,
    [admin],
  );
  await pool.query(
    `INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por, es_inicial)
     SELECT $1, id, $1, false FROM rol WHERE codigo = 'ADMINISTRADOR'`,
    [admin],
  );
  await pool.query(
    `INSERT INTO edicion (id, nombre, anio, estado, creada_por, version_motor, version_plantilla)
     VALUES ($1, 'Goya 2027 P19', 2027, 'CONFIGURING', $2, 'GOYA_2027_V2_3', 'GOYA_2027_V2_3')`,
    [edicion, admin],
  );
  await pool.query(
    `INSERT INTO version_reglamento (id, edicion_id, numero, estado, fuente, creada_por)
     VALUES ($1, $2, 1, 'BORRADOR', 'MANUAL', $3)`,
    [version, edicion, admin],
  );
  await pool.query(
    `INSERT INTO comparsa (id, edicion_id, nombre, categoria)
     VALUES ($1, $2, 'Comparsa Colectivos Ficticia', 'PRIMERA')`,
    [compA, edicion],
  );
  await aplicarPlantillaGoya(pool, { edicionId: edicion, versionId: version, actorId: admin });
}

test("P19-88/89: plantilla V2.3 separa cupos personales (4) de cupos colectivos configurables", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararV23(pool);
    const { items: rubros } = await listarElementos(pool, {
      edicionId: edicion,
      versionId: version,
      entidad: entidadesDeReglamento.rubro,
    });
    const porCodigo = new Map(rubros.map((r) => [r.codigo, r]));

    // Personales aleatorios conservan nominadosMaximosPorComparsa = 4 y sin cupo colectivo.
    for (const codigo of ["reina_del_carnaval", "mejor_bailarina", "elegancia", "simpatia"]) {
      assert.equal(porCodigo.get(codigo).nominadosMaximosPorComparsa, 4, codigo);
      assert.equal(porCodigo.get(codigo).cupoColectivoPorComparsa, null, codigo);
    }

    // Colectivos aleatorios separan su cupo (valor inicial conservador 4, no ilimitado ni 12 fijo).
    for (const codigo of ["mejor_grupo", "pareja_de_baile"]) {
      assert.equal(porCodigo.get(codigo).nominadosMaximosPorComparsa, null, codigo);
      assert.equal(porCodigo.get(codigo).cupoColectivoPorComparsa, 4, codigo);
    }

    // Se puede configurar el cupo colectivo independientemente del cupo personal.
    const mejorGrupo = porCodigo.get("mejor_grupo");
    const actualizado = await actualizarElemento(pool, {
      edicionId: edicion,
      versionId: version,
      elementoId: mejorGrupo.id,
      actorId: admin,
      entidad: entidadesDeReglamento.rubro,
      datos: {
        ...mejorGrupo,
        cupoColectivoPorComparsa: 12,
      },
    });
    assert.equal(actualizado.cupoColectivoPorComparsa, 12);
    assert.equal(actualizado.nominadosMaximosPorComparsa, null);
    assert.equal(porCodigo.get("mejor_bailarina").nominadosMaximosPorComparsa, 4);
  });
});

test("P19-90/91: 12 grupos adultos distintos con cupo aislado 12, J1/J2 cuentan 1 cupo, parejas de 2 y grupo infantil separado", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    await prepararV23(pool);
    const { items: rubros } = await listarElementos(pool, {
      edicionId: edicion,
      versionId: version,
      entidad: entidadesDeReglamento.rubro,
    });
    const porCodigo = new Map(rubros.map((r) => [r.codigo, r]));
    const mejorGrupo = porCodigo.get("mejor_grupo");
    const grupoInfantil = porCodigo.get("grupo_infantil");
    const comision = porCodigo.get("comision_de_frente");
    const pareja = porCodigo.get("pareja_de_baile");

    await actualizarElemento(pool, {
      edicionId: edicion,
      versionId: version,
      elementoId: mejorGrupo.id,
      actorId: admin,
      entidad: entidadesDeReglamento.rubro,
      datos: { ...mejorGrupo, cupoColectivoPorComparsa: 12 },
    });

    // 12 grupos adultos ficticios (equivalentes a las filas 63,65,71,74,79,84,87,90,96,125,132,138)
    for (let i = 1; i <= 12; i += 1) {
      const res = await registrarCandidatura(pool, {
        edicionId: edicion,
        versionId: version,
        comparsaId: compA,
        actorId: admin,
        datos: {
          sujeto: { tipoSujeto: "GRUPO", nombre: `Grupo Adulto Ficticio ${String(i).padStart(2, "0")}`, cantidadIntegrantes: 6 },
          rubroIds: [mejorGrupo.id],
        },
      });
      // J1 y J2 crean 2 filas, pero cuentan como 1 único cupo colectivo.
      assert.equal(res.filasCreadas, 2);
    }

    // El 13.º grupo adulto supera el cupo configurado de 12.
    await assert.rejects(
      () => registrarCandidatura(pool, {
        edicionId: edicion,
        versionId: version,
        comparsaId: compA,
        actorId: admin,
        datos: {
          sujeto: { tipoSujeto: "GRUPO", nombre: "Grupo Adulto Ficticio 13", cantidadIntegrantes: 6 },
          rubroIds: [mejorGrupo.id],
        },
      }),
      (err) => err.codigo === "nominados_comparsa_excedidos",
    );

    // Grupo infantil separado: acepta < 5 integrantes y NO consume cupo adulto.
    const inf = await registrarCandidatura(pool, {
      edicionId: edicion,
      versionId: version,
      comparsaId: compA,
      actorId: admin,
      datos: {
        sujeto: { tipoSujeto: "GRUPO", nombre: "Grupo Infantil Ficticio", cantidadIntegrantes: 4 },
        rubroIds: [grupoInfantil.id],
      },
    });
    assert.equal(inf.filasCreadas, 2);

    // Comisión de Frente exige >= 5 integrantes.
    await assert.rejects(
      () => registrarCandidatura(pool, {
        edicionId: edicion,
        versionId: version,
        comparsaId: compA,
        actorId: admin,
        datos: {
          sujeto: { tipoSujeto: "GRUPO", nombre: "Comisión Corta Ficticia", cantidadIntegrantes: 4 },
          rubroIds: [comision.id],
        },
      }),
      (err) => err.codigo === "cantidad_integrantes_invalida",
    );

    // Pareja exige exactamente 2 integrantes sin nómina individual.
    await assert.rejects(
      () => registrarCandidatura(pool, {
        edicionId: edicion,
        versionId: version,
        comparsaId: compA,
        actorId: admin,
        datos: {
          sujeto: { tipoSujeto: "PAREJA", nombre: "Pareja Tres", cantidadIntegrantes: 3 },
          rubroIds: [pareja.id],
        },
      }),
      (err) => err.codigo === "cantidad_integrantes_invalida",
    );
    const parOk = await registrarCandidatura(pool, {
      edicionId: edicion,
      versionId: version,
      comparsaId: compA,
      actorId: admin,
      datos: {
        sujeto: { tipoSujeto: "PAREJA", nombre: "Pareja Ficticia Dos", cantidadIntegrantes: 2 },
        rubroIds: [pareja.id],
      },
    });
    assert.equal(parOk.filasCreadas, 2);

    // Publicar y copiar versión conserva cupoColectivoPorComparsa.
    await pool.query(
      "UPDATE version_reglamento SET estado = 'PUBLICADA', publicada_por = $2, publicada_en = CURRENT_TIMESTAMP WHERE id = $1",
      [version, admin],
    );
    const copia = await crearVersionDesde(pool, { edicionId: edicion, fuenteVersionId: version, actorId: admin });
    const { items: rubrosCopia } = await listarElementos(pool, {
      edicionId: edicion,
      versionId: copia.id,
      entidad: entidadesDeReglamento.rubro,
    });
    assert.equal(rubrosCopia.find((r) => r.codigo === "mejor_grupo").cupoColectivoPorComparsa, 12);
  });
});
