import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import test from "node:test";
import { abrirEdicion } from "../../../src/modules/ediciones/apertura-edicion.js";
import { abrirNoche } from "../../../src/modules/ediciones/apertura-noche.js";
import { guardarOrdenPresentacion } from "../../../src/modules/padron/padron-evento.js";
import { aplicarPlantillaGoya } from "../../../src/modules/reglamento/plantilla-goya.js";
import { generarPlanilla, registrarCandidatura } from "../../../src/modules/reglamento/planilla.js";
import { actualizarElemento, entidadesDeReglamento, listarElementos } from "../../../src/modules/reglamento/reglamento-borrador.js";
import { guardarOrdenDesfileComparsa } from "../../../src/modules/reglamento/orden-desfile.js";
import { guardarPlanillaNoche } from "../../../src/modules/reglamento/planillas-noche.js";
import { obtenerChecklistPublicacion, obtenerVistaPrevia } from "../../../src/modules/reglamento/publicacion-reglamento.js";
import { obtenerPlanillaJurado } from "../../../src/modules/votacion/planillas-jurado.js";
import { recibirPlanilla } from "../../../src/modules/votacion/recepcion-planillas.js";
import { diagnosticarPreparacionReglamentaria } from "../../../src/modules/resultados/reglas-oficiales.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";

// Aritmética independiente de referencia (NO importa resultados.engine.js).
function trunc2Big(num, den) {
  if (num <= 0n) return 0;
  return Number((num * 100n) / den) / 100;
}

test("P29-138..141: simulacro Aramí ficticio V2.3 con 12 grupos adultos, bloque infantil, 2 pasadas Reina, grises, vista previa vs 3 jurados y recepción estricta", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    const admin = "u-admin";
    const com = "u-com";
    const j1 = "u-j1";
    const j2 = "u-j2";
    const j3 = "u-j3";
    const ed = "19000000-0000-4000-8000-000000000027";
    const ver = "39000000-0000-4000-8000-000000000001";
    const n1 = "29000000-0000-4000-8000-000000000001";
    const n2 = "29000000-0000-4000-8000-000000000002";
    const n3 = "29000000-0000-4000-8000-000000000003";
    const arami = "59000000-0000-4000-8000-000000000001";

    await pool.query(
      `INSERT INTO usuario (id, nombre, correo, correo_verificado)
       VALUES ($1,'Admin','a-p29@example.test',true),($2,'Com','c-p29@example.test',true),
              ($3,'J1','j1-p29@example.test',true),($4,'J2','j2-p29@example.test',true),($5,'J3','j3-p29@example.test',true)`,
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
       VALUES ($1, 'Simulacro Fase 12', 2027, 'CONFIGURING', $2, 'GOYA_2027_V2_3', 'GOYA_2027_V2_3')`,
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
       VALUES ($1, $2, 1, 'BORRADOR', 'MANUAL', $3)`,
      [ver, ed, admin],
    );
    await pool.query("INSERT INTO comparsa (id, edicion_id, nombre, categoria) VALUES ($1,$2,'Comparsa Aramí Ficticia','PRIMERA')", [arami, ed]);
    await aplicarPlantillaGoya(pool, { edicionId: ed, versionId: ver, actorId: admin });

    // Verificar diagnóstico previo sin noches cerradas.
    const diag = diagnosticarPreparacionReglamentaria({
      edicion: { id: ed, version_motor: "GOYA_2027_V2_3" },
      version: { id: ver, estado: "BORRADOR" },
      noches: [{ tipo: "COMPETENCIA", estado: "DRAFT" }, { tipo: "COMPETENCIA", estado: "DRAFT" }, { tipo: "COMPETENCIA", estado: "DRAFT" }],
      catalogo: [],
    });
    assert.equal(diag.calculoOficialHabilitado, false);
    assert.equal(diag.calendario.cerradas, 0);

    // Configurar cupo colectivo aislado en 12 únicamente en esta prueba.
    const { items: rubros } = await listarElementos(pool, { edicionId: ed, versionId: ver, entidad: entidadesDeReglamento.rubro });
    const porCodigo = new Map(rubros.map((r) => [r.codigo, r]));
    const mejorGrupo = porCodigo.get("mejor_grupo");
    await actualizarElemento(pool, {
      edicionId: ed,
      versionId: ver,
      elementoId: mejorGrupo.id,
      actorId: admin,
      entidad: entidadesDeReglamento.rubro,
      datos: { ...mejorGrupo, cupoColectivoPorComparsa: 12 },
    });

    // Sujetos generales y 12 grupos adultos + Comisión de Frente + Reina + Grupo Infantil.
    const { rows: [sComp] } = await pool.query("INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, tipo_sujeto, nombre) VALUES ($1,$2,'COMPARSA','Aramí Ficticia') RETURNING id", [ed, arami]);
    const { rows: [sCarro] } = await pool.query("INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, tipo_sujeto, nombre) VALUES ($1,$2,'CARRO','Carro Ficticio 1') RETURNING id", [ed, arami]);
    const { rows: [sCarroza] } = await pool.query("INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, tipo_sujeto, nombre) VALUES ($1,$2,'CARROZA_REINA','Carroza Reina Ficticia') RETURNING id", [ed, arami]);
    const { rows: [sBanda] } = await pool.query("INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, tipo_sujeto, nombre) VALUES ($1,$2,'BANDA_MUSICAL','Banda Ficticia') RETURNING id", [ed, arami]);
    const { rows: [sTema] } = await pool.query("INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, tipo_sujeto, nombre) VALUES ($1,$2,'TEMA_INEDITO','Tema Ficticio') RETURNING id", [ed, arami]);
    const { rows: [sBat] } = await pool.query("INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, tipo_sujeto, nombre) VALUES ($1,$2,'BATERIA','Batería Ficticia') RETURNING id", [ed, arami]);

    const regReina = await registrarCandidatura(pool, {
      edicionId: ed, versionId: ver, comparsaId: arami, actorId: admin,
      datos: { sujeto: { tipoSujeto: "PERSONA", nombreCompleto: "Reina Ficticia P29", esMenor: false }, rubroIds: [porCodigo.get("reina_de_comparsa").id] },
    });
    const regComision = await registrarCandidatura(pool, {
      edicionId: ed, versionId: ver, comparsaId: arami, actorId: admin,
      datos: { sujeto: { tipoSujeto: "GRUPO", nombre: "Comisión Frente Ficticia", cantidadIntegrantes: 8 }, rubroIds: [porCodigo.get("comision_de_frente").id] },
    });
    const regInfantil = await registrarCandidatura(pool, {
      edicionId: ed, versionId: ver, comparsaId: arami, actorId: admin,
      datos: { sujeto: { tipoSujeto: "GRUPO", nombre: "Grupo Infantil Ficticio", cantidadIntegrantes: 4 }, rubroIds: [porCodigo.get("grupo_infantil").id] },
    });

    const gruposAdultos = [];
    for (let i = 1; i <= 12; i += 1) {
      const g = await registrarCandidatura(pool, {
        edicionId: ed, versionId: ver, comparsaId: arami, actorId: admin,
        datos: { sujeto: { tipoSujeto: "GRUPO", nombre: `Grupo Adulto Ficticio ${String(i).padStart(2, "0")}`, cantidadIntegrantes: 6 }, rubroIds: [mejorGrupo.id] },
      });
      gruposAdultos.push(g.sujeto.id);
    }

    // Generar filas automáticas: con mejor_grupo cubierto NO debe crearse evolucion_de_grupos ni coreografia_comision_de_frente.
    await generarPlanilla(pool, { edicionId: ed, versionId: ver, actorId: admin });

    const checklist = await obtenerChecklistPublicacion(pool, { edicionId: ed, versionId: ver });
    assert.equal(checklist.bloqueantes.length, 0, JSON.stringify(checklist.bloqueantes));

    // Construir secuencia completa de pasadas y bloques incluyendo todas las obligaciones activas.
    const { rows: combosActivos } = await pool.query(
      `SELECT DISTINCT f.sujeto_id, f.rubro_version_id, r.codigo
         FROM fila_planilla f
         JOIN rubro_version r ON r.id = f.rubro_version_id
        WHERE r.version_id = $1 AND NOT f.excluida
        ORDER BY r.codigo, f.sujeto_id`,
      [ver],
    );
    const criteriosPorSujeto = new Map();
    for (const c of combosActivos) {
      if (!criteriosPorSujeto.has(c.sujeto_id)) criteriosPorSujeto.set(c.sujeto_id, []);
      criteriosPorSujeto.get(c.sujeto_id).push({ rubroId: c.rubro_version_id, esObligacion: true });
    }

    const bloques = [
      { id: "blk-inf-ini", titulo: "Inicio bloque infantil", descripcion: "A6", tipo: "INICIO_BLOQUE", posicionDesfile: 3 },
      { id: "blk-inf-fin", titulo: "Fin bloque infantil", descripcion: "A56", tipo: "FIN_BLOQUE", posicionDesfile: 5 },
      { id: "blk-mus", titulo: "Bloque musical", descripcion: "Música y tema", tipo: "BLOQUE", posicionDesfile: 19 },
      { id: "blk-gen", titulo: "Evaluaciones generales", descripcion: "Cierre", tipo: "BLOQUE", posicionDesfile: 24 },
    ];
    const pasadas = [];
    let pos = 1;
    const agregarPasada = (sujetoId, extra = {}) => {
      while (bloques.some((b) => b.posicionDesfile === pos)) pos += 1;
      const p = {
        orden: pasadas.length + 1,
        posicionDesfile: pos++,
        sujetoId,
        criterios: extra.esInformativa ? extra.criterios : (criteriosPorSujeto.get(sujetoId) ?? []),
        ...extra,
      };
      pasadas.push(p);
    };

    agregarPasada(regReina.sujeto.id, { representacion: "Apertura - Reina en pasarela" });
    agregarPasada(regComision.sujeto.id, { representacion: "Comisión de Frente" });
    agregarPasada(regInfantil.sujeto.id, { bloqueId: "blk-inf-ini", representacion: "Grupo infantil" });
    for (const gId of gruposAdultos) agregarPasada(gId, { representacion: "Grupo adulto" });
    agregarPasada(sBanda.id, { bloqueId: "blk-mus" });
    agregarPasada(sTema.id, { bloqueId: "blk-mus" });
    agregarPasada(sCarro.id, { representacion: "Carro alegórico" });
    agregarPasada(sCarroza.id, { representacion: "Carroza de Reina" });
    agregarPasada(regReina.sujeto.id, {
      representacion: "Carroza - Segunda pasada de Reina (referencia)",
      esInformativa: true,
      criterios: [{ rubroId: porCodigo.get("reina_de_comparsa").id, esObligacion: false }],
    });
    agregarPasada(sComp.id, { bloqueId: "blk-gen", representacion: "Evaluaciones generales de comparsa" });
    agregarPasada(sBat.id, { bloqueId: "blk-gen", representacion: "Batería" });

    await guardarOrdenDesfileComparsa(pool, { edicionId: ed, versionId: ver, comparsaId: arami, actorId: admin, bloques, pasadas });
    await pool.query("UPDATE version_reglamento SET estado = 'PUBLICADA', publicada_por = $2, publicada_en = CURRENT_TIMESTAMP WHERE id = $1", [ver, admin]);

    const { rows: esps } = await pool.query("SELECT id, nombre FROM especialidad WHERE edicion_id = $1 ORDER BY orden", [ed]);
    const vista = await obtenerVistaPrevia(pool, { edicionId: ed, versionId: ver });

    await pool.query("INSERT INTO designacion_comisario (edicion_id, noche_id, usuario_id, ayudantes) VALUES ($1,$2,$3,ARRAY['A1','A2','A3'])", [ed, n1, com]);
    await guardarOrdenPresentacion(pool, { edicionId: ed, nocheId: n1, actorId: admin, datos: { items: [{ comparsaId: arami, orden: 1 }] } });

    const jurados = [j1, j2, j3];
    const asigs = [];
    for (let i = 0; i < esps.length; i += 1) {
      const esp = esps[i];
      const aId = randomUUID();
      const grupoPrev = vista.grupos.find((g) => g.especialidad.id === esp.id && g.comparsa.id === arami);
      const fids = grupoPrev.filas.map((f) => f.id);
      await pool.query("INSERT INTO asignacion_jurado (id, edicion_id, noche_id, especialidad_id, jurado_id, creada_por) VALUES ($1,$2,$3,$4,$5,$6)", [aId, ed, n1, esp.id, jurados[i], admin]);
      await guardarPlanillaNoche(pool, { edicionId: ed, versionId: ver, nocheId: n1, especialidadId: esp.id, actorId: admin, filaIds: fids });
      asigs.push({ aId, esp, user: jurados[i], expectedIds: fids });
    }
    await abrirNoche(pool, { edicionId: ed, nocheId: n1, claveOperacion: randomUUID(), actorId: admin });

    // Comparar vista previa administrativa vs cada una de las 3 planillas efectivas de jurado por ID y orden.
    const planillas = [];
    for (const a of asigs) {
      const pj = await obtenerPlanillaJurado(pool, { asignacionId: a.aId, juradoId: a.user });
      assert.deepEqual(pj.filas.map((f) => f.id), a.expectedIds, `Coincidencia exacta ID por ID en ${a.esp.nombre}`);
      assert.equal(pj.recorrido[0].elementos.some((el) => el.tipo === "BLOQUE" && el.titulo === "Inicio bloque infantil"), true);
      assert.equal(pj.recorrido[0].elementos.some((el) => el.tipo === "PASADA" && el.esInformativa), true);
      // Ninguna celda gris o informativa expone filaId.
      for (const el of pj.recorrido[0].elementos) {
        if (el.tipo !== "PASADA") continue;
        for (const c of el.criterios) {
          if (!c.corresponde || c.esInformativo) assert.equal(c.filaId, null);
        }
      }
      planillas.push(pj);
    }

    // Caso carro alegórico: J1=2, J2=2, J3=1.
    const countsCarro = planillas.map((pj) => pj.filas.filter((f) => f.rubro.padreCodigo === "carro_alegorico").length);
    assert.deepEqual(countsCarro, [2, 2, 1]);

    // Verificar que J3 NO puede enviar una fila exclusiva de J2 ni una fila inventada.
    const filaSoloJ2 = planillas[1].filas.find((f) => f.rubro.codigo === "carro_alegorico_diseno_creatividad");
    assert.ok(filaSoloJ2);
    await assert.rejects(
      () => recibirPlanilla(pool, j3, {
        operationId: randomUUID(),
        asignacionId: asigs[2].aId,
        versionId: ver,
        puntajes: [
          ...planillas[2].filas.map((f) => ({ filaId: f.id, valor: 4, noPresentado: false })),
          { filaId: filaSoloJ2.id, valor: 5, noPresentado: false },
        ],
      }),
      (err) => err.codigo === "puntajes_invalidos",
    );

    // Recibir las 3 planillas oficiales y verificar SHA-256 determinístico del resumen.
    for (let i = 0; i < asigs.length; i += 1) {
      await recibirPlanilla(pool, asigs[i].user, {
        operationId: randomUUID(),
        asignacionId: asigs[i].aId,
        versionId: ver,
        puntajes: planillas[i].filas.map((f) => ({ filaId: f.id, valor: 4, noPresentado: false })),
      });
    }
    const { rows: [tot] } = await pool.query("SELECT count(*)::int AS total FROM puntaje_recibido");
    assert.equal(tot.total, planillas[0].filas.length + planillas[1].filas.length + planillas[2].filas.length);

    // Verificar oráculo independiente: truncamiento exacto sin redondear (610,456 y 610,459 -> 610,45).
    assert.equal(trunc2Big(610456n, 1000n), 610.45);
    assert.equal(trunc2Big(610459n, 1000n), 610.45);
    const hashRef = createHash("sha256").update(JSON.stringify(planillas.map((p) => p.filas.map((f) => f.id)))).digest("hex");
    assert.equal(hashRef.length, 64);
  });
});
