import {
  calcularResultadosV1,
  calcularResultados2027,
  calcularResultados2027V23,
  ErrorCalculo,
} from "./resultados.engine.js";
export { calcularResultadosV1 } from "./resultados.engine.js";
import { ErrorDominio } from "../../shared/errores.js";
import {
  VERSION_MOTOR_2026,
  reglasDeVersion,
} from "../../shared/version-reglas.js";
import { escenarioC1Valido, resolverReglasOficiales } from "./reglas-oficiales.js";
// Motores versionados, snapshots inmutables,
// resolución manual de empates y publicación oficial (P6C).
// Invariante D15: ningún puntaje ni resultado es calculable o consultable antes
// del cierre total (edicion.estado = 'CLOSED').

import { createHash } from "node:crypto";

const patronUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const categoriasValidas = new Set(["PRIMERA", "AGRUPACION"]);

export class ErrorResultado extends ErrorDominio {}

function normalizarParametros(datos) {
  let maxCarrosComparsa = 2;
  if (datos?.maxCarrosComparsa !== undefined) {
    if (!Number.isInteger(datos.maxCarrosComparsa) || datos.maxCarrosComparsa < 1 || datos.maxCarrosComparsa > 20) {
      throw new ErrorResultado("campos_invalidos", "maxCarrosComparsa debe ser un entero entre 1 y 20.", 400);
    }
    maxCarrosComparsa = datos.maxCarrosComparsa;
  }

  let categoriasGenerales = ["PRIMERA"];
  if (datos?.categoriasGenerales !== undefined) {
    if (!Array.isArray(datos.categoriasGenerales) || datos.categoriasGenerales.length === 0
        || !datos.categoriasGenerales.every((c) => categoriasValidas.has(c))) {
      throw new ErrorResultado("campos_invalidos", "categoriasGenerales debe contener categorías válidas.", 400);
    }
    categoriasGenerales = [...new Set(datos.categoriasGenerales)].sort();
  }

  const resultado = { maxCarrosComparsa, categoriasGenerales };
  if (datos?.escenarioC1 !== undefined && datos.escenarioC1 !== null) {
    const sel = datos.escenarioC1.seleccionNominado;
    const acu = datos.escenarioC1.acumulacionIndividuales;
    if (!escenarioC1Valido(datos.escenarioC1)) {
      throw new ErrorResultado("campos_invalidos", "escenarioC1 inválido.", 400);
    }
    resultado.escenarioC1 = { seleccionNominado: sel, acumulacionIndividuales: acu };
  }
  if (datos?.criterioDesempateGenerales !== undefined && datos.criterioDesempateGenerales !== null) {
    if (!["NETO", "BRUTO"].includes(datos.criterioDesempateGenerales)) {
      throw new ErrorResultado("campos_invalidos", "criterioDesempateGenerales inválido.", 400);
    }
    resultado.criterioDesempateGenerales = datos.criterioDesempateGenerales;
  }
  if (datos?.divisorNochesSuspendidasC3 !== undefined && datos.divisorNochesSuspendidasC3 !== null) {
    if (datos.divisorNochesSuspendidasC3 !== "NOCHES_VALIDAS") {
      throw new ErrorResultado("campos_invalidos", "divisorNochesSuspendidasC3 inválido.", 400);
    }
    resultado.divisorNochesSuspendidasC3 = datos.divisorNochesSuspendidasC3;
  }
  return resultado;
}

function textoRequerido(valor, mensaje) {
  const limpio = typeof valor === "string" ? valor.trim() : "";
  if (!limpio) throw new ErrorResultado("campos_invalidos", mensaje, 400);
  return limpio;
}

function uuidRequerido(valor, mensaje) {
  if (typeof valor !== "string" || !patronUuid.test(valor.trim())) {
    throw new ErrorResultado("campos_invalidos", mensaje, 400);
  }
  return valor.trim().toLowerCase();
}

async function leerEdicionCerrada(client, edicionId, paraLectura = false) {
  const { rows: [edicion] } = await client.query(
    `SELECT id, nombre, anio, version_motor, version_plantilla, estado, cerrada_en, retirada_en
       FROM edicion WHERE id = $1 ${paraLectura ? "" : "FOR SHARE"}`,
    [edicionId],
  );
  if (!edicion || (paraLectura && edicion.retirada_en)) {
    throw new ErrorResultado("edicion_inexistente", "La edición no existe.", 404);
  }
  if (edicion.retirada_en) {
    throw new ErrorResultado("edicion_retirada", "La edición retirada es de solo lectura.", 409);
  }
  if (edicion.estado !== "CLOSED") {
    throw new ErrorResultado(
      "edicion_no_cerrada",
      "Los resultados y puntajes solo están disponibles tras el cierre total de la votación.",
      409,
    );
  }
  return edicion;
}

export async function exigirEdicionCerrada(client, edicionId, { paraLectura = false } = {}) {
  const edicion = await leerEdicionCerrada(client, edicionId, paraLectura);
  if (reglasDeVersion(edicion.version_motor).requiereAperturaEscrutinio) {
    const { rowCount } = await client.query(
      "SELECT 1 FROM auditoria WHERE edicion_id = $1 AND operacion = 'escrutinio_abierto'", [edicion.id],
    );
    if (!rowCount) {
      throw new ErrorResultado("escrutinio_no_abierto", "La votación está cerrada. El Escribano debe abrir el escrutinio para habilitar las notas y los resultados.", 409);
    }
  }
  return edicion;
}

export async function consultarNochesPuntuablesCerradas(client, edicionId) {
  const { rows } = await client.query(
    `WITH noches_ordenadas AS (
       SELECT n.id, n.edicion_id, n.orden, n.estado, n.cuenta_para_puntaje,
              e.version_motor, e.noches_puntuables,
              ROW_NUMBER() OVER (PARTITION BY n.edicion_id ORDER BY n.orden, n.id) AS posicion
         FROM noche n
         JOIN edicion e ON e.id = n.edicion_id
        WHERE n.tipo = 'COMPETENCIA'
     )
     SELECT n.id, n.orden, n.estado, n.cuenta_para_puntaje, i.version_id, v.estado AS version_estado
       FROM noches_ordenadas n
       LEFT JOIN instantanea_planillas_esperadas i ON i.noche_id = n.id
       LEFT JOIN version_reglamento v ON v.id = i.version_id AND v.edicion_id = n.edicion_id
      WHERE n.edicion_id = $1 AND n.estado = 'CLOSED'
        AND ((n.version_motor <> 'GOYA_2026_V1' AND (n.noches_puntuables IS NULL OR n.posicion <= n.noches_puntuables))
          OR (n.version_motor = 'GOYA_2026_V1' AND n.cuenta_para_puntaje))
      ORDER BY n.orden, n.id`,
    [edicionId],
  );
  return rows;
}

export async function abrirEscrutinio(pool, { edicionId, actorId }) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const edicion = await leerEdicionCerrada(client, edicionId);
    if (!reglasDeVersion(edicion.version_motor).requiereAperturaEscrutinio) {
      throw new ErrorResultado("apertura_no_aplicable", "Esta edición no requiere apertura de escrutinio.", 409);
    }
    await client.query(
      `INSERT INTO auditoria (actor_id, operacion, entidad_tipo, entidad_id, edicion_id)
       VALUES ($1, 'escrutinio_abierto', 'edicion', $2::uuid::text, $2::uuid)
       ON CONFLICT (edicion_id) WHERE operacion = 'escrutinio_abierto' DO NOTHING`,
      [actorId, edicion.id],
    );
    const { rows: [acto] } = await client.query(
      "SELECT ocurrida_en FROM auditoria WHERE edicion_id = $1 AND operacion = 'escrutinio_abierto'", [edicion.id],
    );
    await client.query("COMMIT");
    return { edicionId: edicion.id, abiertoEn: acto.ocurrida_en.toISOString() };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function hidratarSnapshot(client, calculoId) {
  const { rows: [calc] } = await client.query(
    `SELECT id, edicion_id, version_reglamento_id, numero, algoritmo, parametros, hash_entradas,
            estado, calculado_en, publicado_en
       FROM calculo_resultado WHERE id = $1`,
    [calculoId],
  );
  if (!calc) return null;

  const { rows: comparsas } = await client.query(
    `SELECT rc.*, c.nombre AS comparsa_nombre
       FROM resultado_comparsa rc
       JOIN comparsa c ON c.id = rc.comparsa_id
      WHERE rc.calculo_id = $1
      ORDER BY rc.descalificada_comparsa ASC, rc.posicion ASC NULLS LAST, c.nombre ASC`,
    [calculoId],
  );

  const { rows: rubrosFilas } = await client.query(
    `SELECT rrs.*, rv.codigo AS rubro_codigo, rv.nombre AS rubro_nombre,
            rv.tipo_rubro, rv.tipo_sujeto, rv.suma_a_comparsa, rv.padre_id, rv.orden AS rubro_orden,
            rv.puestos_premiados,
            COALESCE(cat.es_infantil, false) AS categoria_es_infantil,
            s.nombre AS sujeto_nombre, p.nombre_completo AS participante_nombre,
            c.nombre AS comparsa_nombre
       FROM resultado_rubro_sujeto rrs
       JOIN rubro_version rv ON rv.id = rrs.rubro_version_id
       LEFT JOIN categoria_rubro cat ON cat.id = rv.categoria_id
       JOIN sujeto_evaluable s ON s.id = rrs.sujeto_id
       LEFT JOIN participante p ON p.id = s.participante_id
       JOIN comparsa c ON c.id = rrs.comparsa_id
      WHERE rrs.calculo_id = $1
      ORDER BY rv.orden ASC, rrs.posicion ASC, rrs.sujeto_id ASC`,
    [calculoId],
  );

  const rubrosMap = new Map();
  for (const f of rubrosFilas) {
    if (!rubrosMap.has(f.rubro_version_id)) {
      rubrosMap.set(f.rubro_version_id, {
        rubro: {
          id: f.rubro_version_id,
          codigo: f.rubro_codigo,
          nombre: f.rubro_nombre,
          tipoRubro: f.tipo_rubro,
          tipoSujeto: f.tipo_sujeto,
          sumaAComparsa: f.suma_a_comparsa,
          padreId: f.padre_id,
          puestosPremiados: f.puestos_premiados ?? 1,
          categoriaEsInfantil: Boolean(f.categoria_es_infantil),
        },
        resultados: [],
      });
    }
    rubrosMap.get(f.rubro_version_id).resultados.push({
      sujeto: { id: f.sujeto_id, nombre: f.sujeto_nombre ?? f.participante_nombre },
      comparsa: { id: f.comparsa_id, nombre: f.comparsa_nombre },
      puntajeArtistico: Number(f.puntaje_artistico),
      descuentoRubro: Number(f.descuento_rubro),
      puntajeNeto: Number(f.puntaje_neto),
      ...(f.detalle ? { detalle: f.detalle } : {}),
      posicion: f.posicion,
      empatado: f.empatado,
    });
  }

  const { rows: empatesFilas } = await client.query(
    `SELECT e.*, rv.codigo AS rubro_codigo, rv.nombre AS rubro_nombre
       FROM empate_resultado e
       LEFT JOIN rubro_version rv ON rv.id = e.rubro_version_id
      WHERE e.calculo_id = $1
      ORDER BY e.ambito ASC, rv.orden ASC NULLS FIRST, e.id ASC`,
    [calculoId],
  );

  const nombresComparsa = new Map(comparsas.map((c) => [c.comparsa_id, c.comparsa_nombre]));
  const nombresSujeto = new Map(rubrosFilas.map((f) => [
    f.sujeto_id,
    { nombre: f.sujeto_nombre ?? f.participante_nombre, comparsaNombre: f.comparsa_nombre },
  ]));

  const empates = empatesFilas.map((e) => ({
    id: e.id,
    ambito: e.ambito,
    rubro: e.rubro_version_id ? { id: e.rubro_version_id, codigo: e.rubro_codigo, nombre: e.rubro_nombre } : null,
    posicionEmpatada: e.posicion_empatada,
    puntajeEmpatado: Number(e.puntaje_empatado),
    estado: e.estado,
    candidatos: e.candidatos_ids.map((id) => (
      e.ambito === "COMPARSA"
        ? { id, nombre: nombresComparsa.get(id) ?? id }
        : {
            id,
            nombre: nombresSujeto.get(id)?.nombre ?? id,
            comparsaNombre: nombresSujeto.get(id)?.comparsaNombre ?? null,
          }
    )),
    resolucion: e.estado === "RESUELTO"
      ? {
          ganadorId: e.ambito === "COMPARSA" ? e.ganador_comparsa_id : e.ganador_sujeto_id,
          motivo: e.motivo_resolucion,
          referenciaActa: e.referencia_acta,
          resueltoEn: e.resuelto_en.toISOString(),
        }
      : null,
  }));

  return {
    id: calc.id,
    edicionId: calc.edicion_id,
    versionReglamentoId: calc.version_reglamento_id,
    numero: calc.numero,
    algoritmo: calc.algoritmo,
    parametros: calc.parametros,
    hashEntradas: calc.hash_entradas,
    estado: calc.estado,
    calculadoEn: calc.calculado_en.toISOString(),
    publicadoEn: calc.publicado_en ? calc.publicado_en.toISOString() : null,
    comparsas: comparsas.map((c) => ({
      comparsa: { id: c.comparsa_id, nombre: c.comparsa_nombre, categoria: c.categoria },
      puntajeFijos: Number(c.puntaje_fijos),
      puntajeNominativos: Number(c.puntaje_nominativos),
      puntajeCarros: Number(c.puntaje_carros),
      descuentoRubros: Number(c.descuento_rubros),
      descuentoGeneral: Number(c.descuento_general),
      puntajeTotal: Number(c.puntaje_total),
      descalificadaComparsa: c.descalificada_comparsa,
      posicion: c.posicion,
      empatado: c.empatado,
      detalle: c.detalle,
    })),
    rubros: [...rubrosMap.values()],
    empates,
  };
}

export async function prepararCalculo(client, edicion, catalogo) {
  const versiones = await consultarNochesPuntuablesCerradas(client, edicion.id);
  const versionId = versiones[0]?.version_id;
  if (!versionId || versiones.some((v) => v.version_id !== versionId || v.version_estado !== "CONGELADA")) {
    throw new ErrorResultado("sin_datos_calculo", "No se encontró una única versión congelada en las noches puntuables cerradas.", 409);
  }
  const noches = versiones.map((v) => v.id);
  const { esV23, jornadasCompetitivasObjetivo } = reglasDeVersion(edicion.version_motor);
  if (!esV23) return { versionId, noches, esV23 };

  const { rows: [{ total: nochesSuspendidas }] } = await client.query(
    "SELECT count(*)::int AS total FROM noche WHERE edicion_id = $1 AND tipo = 'COMPETENCIA' AND estado = 'SUSPENDED'",
    [edicion.id],
  );
  const requiereC3 = nochesSuspendidas > 0 || noches.length < jornadasCompetitivasObjetivo;
  const { regla, impedimentos } = resolverReglasOficiales(edicion, versionId, requiereC3, catalogo);
  const oficiales = impedimentos.length ? null : {
    ...normalizarParametros(regla), maxCarrosComparsa: 1, revisionReglas: regla.revision,
  };
  return { versionId, noches, esV23, nochesSuspendidas, oficiales, impedimentos };
}

function exigirReglas({ impedimentos }) {
  if (impedimentos?.length) {
    throw new ErrorResultado(impedimentos[0].codigo, impedimentos.map((i) => i.mensaje).join(" "), 409);
  }
}

export async function cargarEntradasCalculo(client, edicionNorm, contexto, parametros) {
  const { versionId, noches, esV23, nochesSuspendidas } = contexto;
  const es2027 = contexto.es2027 ?? true;
  const { rows: comparsas } = await client.query(
    "SELECT id, nombre, categoria FROM comparsa WHERE edicion_id = $1 AND activa ORDER BY id",
    [edicionNorm],
  );
  const { rows: sujetos } = await client.query(
    `SELECT s.id, s.comparsa_id AS "comparsaId", s.tipo_sujeto AS "tipoSujeto",
            COALESCE(s.nombre, p.nombre_completo) AS nombre
       FROM sujeto_evaluable s
       LEFT JOIN participante p ON p.id = s.participante_id
      WHERE s.edicion_id = $1 AND s.activo
      ORDER BY s.id`,
    [edicionNorm],
  );
  const { rows: rubros } = await client.query(
    `SELECT rv.id, rv.codigo, rv.nombre, rv.tipo_sujeto AS "tipoSujeto", rv.tipo_rubro AS "tipoRubro",
            rv.suma_a_comparsa AS "sumaAComparsa", rv.padre_id AS "padreId", rv.evaluable, rv.orden,
            rv.puestos_premiados AS "puestosPremiados", rv.modalidad_calculo AS "modalidadCalculo",
            rv.reina_infantil AS "reinaInfantil",
            COALESCE(c.es_infantil, false) AS "categoriaEsInfantil"
       FROM rubro_version rv
       LEFT JOIN categoria_rubro c ON c.id = rv.categoria_id
      WHERE rv.edicion_id = $1 AND rv.version_id = $2
      ORDER BY rv.orden, rv.id`,
    [edicionNorm, versionId],
  );

  // Solo puntajes de planillas oficiales recibidas que satisfacen la instantánea de noches puntuables cerradas.
  const { rows: puntajes } = await client.query(
    `SELECT ${es2027 ? 'n.id AS "nocheId", d.id AS "obligacionId",' : ""}
            ${esV23 ? 'f.especialidad_id AS "especialidadId",' : ""}
            pr.id AS "planillaId", pr.hash_contenido AS "hashPlanilla",
            pu.fila_id AS "filaId", f.rubro_version_id AS "rubroVersionId",
            f.sujeto_id AS "sujetoId", s.comparsa_id AS "comparsaId",
            pu.valor, pu.no_presentado AS "noPresentado"
       FROM noche n
       JOIN instantanea_planillas_esperadas i ON i.noche_id = n.id
       JOIN instantanea_planilla_esperada_detalle d ON d.instantanea_id = i.id
       LEFT JOIN suplentes_asignacion_jurado sup ON sup.detalle_esperado_id = d.id
       JOIN planilla_recibida pr
         ON pr.asignacion_id = COALESCE(sup.asignacion_activa_id, d.asignacion_id)
        AND pr.version_id = i.version_id
       JOIN puntaje_recibido pu ON pu.planilla_id = pr.id
       JOIN fila_planilla f ON f.id = pu.fila_id
       JOIN sujeto_evaluable s ON s.id = f.sujeto_id
      WHERE n.edicion_id = $1 AND n.id = ANY($2::uuid[]) AND n.estado = 'CLOSED'
      ORDER BY pr.id, pu.fila_id`,
    [edicionNorm, noches],
  );

  const { rows: penalizaciones } = await client.query(
    `SELECT p.id, p.comparsa_id AS "comparsaId", p.rubro_version_id AS "rubroVersionId",
            p.tipo, p.puntos_descuento AS "puntosDescuento",
            p.impide_premios_comparsa AS "impidePremiosComparsa"
       FROM penalizacion p
       JOIN noche n ON n.id = p.noche_id
      WHERE p.edicion_id = $1 AND p.estado = 'ACTIVA'
        AND n.id = ANY($2::uuid[]) AND n.estado = 'CLOSED'
      ORDER BY p.id`,
    [edicionNorm, noches],
  );

  if (es2027) {
    // La obligación de la instantánea sigue siendo la misma aunque haya relevo.
    const { rows: esperadas } = await client.query(
      `SELECT d.id, f.fila_id
         FROM instantanea_planilla_esperada_detalle d
         JOIN asignacion_jurado a ON a.id = d.asignacion_id
         CROSS JOIN LATERAL filas_recepcion_planilla(d.noche_id, $2, a.especialidad_id) f
        WHERE d.noche_id = ANY($1::uuid[]) AND f.evaluable`,
      [noches, versionId],
    );
    const recibidas = new Set(puntajes.map((p) => `${p.obligacionId}:${p.filaId}`));
    if (recibidas.size !== puntajes.length || recibidas.size !== esperadas.length
        || esperadas.some((f) => !recibidas.has(`${f.id}:${f.fila_id}`))) {
      throw new ErrorResultado("filas_incompletas", "Las filas recibidas no coinciden con las esperadas.", 409);
    }
  }
  let sustituciones = [];
  if (esV23) {
    const { rows: subs } = await client.query(
      `SELECT noche_id AS "nocheId", rubro_version_id AS "rubroVersionId", titular_sujeto_id AS "titularSujetoId"
         FROM sustitucion_participante
        WHERE edicion_id = $1 AND noche_id = ANY($2::uuid[])
        ORDER BY noche_id, rubro_version_id, titular_sujeto_id`,
      [edicionNorm, noches],
    );
    sustituciones = subs;
  }
  const entradas = esV23
    ? {
        comparsas,
        sujetos,
        rubros,
        noches,
        puntajes,
        penalizaciones,
        sustituciones,
        parametros: { ...parametros, nochesSuspendidas },
      }
    : { comparsas, sujetos, rubros, noches, puntajes, penalizaciones, parametros };
  return entradas;
}

export async function calcularResultadosEdicion(pool, { edicionId, actorId, datos }, reglasOficiales) {
  const edicionNorm = edicionId.toLowerCase();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('resultados:' || $1::text, 0))", [edicionNorm]);
    const edicion = await exigirEdicionCerrada(client, edicionNorm);

    const { rowCount: yaPublicado } = await client.query(
      "SELECT 1 FROM calculo_resultado WHERE edicion_id = $1 AND estado = 'PUBLICADO'",
      [edicionNorm],
    );
    if (yaPublicado) {
      throw new ErrorResultado("resultado_ya_publicado", "La edición ya tiene resultados oficiales publicados.", 409);
    }

    const contexto = await prepararCalculo(client, edicion, reglasOficiales);
    exigirReglas(contexto);
    const { versionId, esV23 } = contexto;
    const parametros = contexto.oficiales ?? normalizarParametros(datos);
    const algoritmo = edicion.version_motor;
    const es2027 = algoritmo !== VERSION_MOTOR_2026;
    if (es2027) parametros.maxCarrosComparsa = 1;

    const entradas = await cargarEntradasCalculo(client, edicionNorm, { ...contexto, es2027 }, parametros);
    const { puntajes, penalizaciones } = entradas;
    const huella = es2027
      ? { algoritmo, versionId, ...entradas }
      : { versionId, parametros, puntajes, penalizaciones };
    const hashEntradas = createHash("sha256").update(JSON.stringify(huella)).digest("hex");
    const calculado = esV23
      ? calcularResultados2027V23(entradas)
      : es2027
        ? calcularResultados2027(entradas)
        : calcularResultadosV1(entradas);

    const { rows: [{ siguiente }] } = await client.query(
      "SELECT COALESCE(MAX(numero), 0)::int + 1 AS siguiente FROM calculo_resultado WHERE edicion_id = $1",
      [edicionNorm],
    );

    const { rows: [cabecera] } = await client.query(
      `INSERT INTO calculo_resultado
         (edicion_id, version_reglamento_id, numero, algoritmo, parametros, hash_entradas, calculado_por)
       VALUES ($1, $2, $3, $7, $4::jsonb, $5, $6)
       RETURNING id`,
      [edicionNorm, versionId, siguiente, JSON.stringify(parametros), hashEntradas, actorId, algoritmo],
    );

    for (const rc of calculado.resultadosComparsa) {
      await client.query(
        `INSERT INTO resultado_comparsa
           (calculo_id, edicion_id, comparsa_id, categoria, puntaje_fijos, puntaje_nominativos,
            puntaje_carros, descuento_rubros, descuento_general, puntaje_total,
            descalificada_comparsa, posicion, empatado, detalle)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb)`,
        [
          cabecera.id, edicionNorm, rc.comparsaId, rc.categoria, rc.puntajeFijos, rc.puntajeNominativos,
          rc.puntajeCarros, rc.descuentoRubros, rc.descuentoGeneral, rc.puntajeTotal,
          rc.descalificadaComparsa, rc.posicion, rc.empatado, JSON.stringify(rc.detalle),
        ],
      );
    }

    for (const rrs of calculado.resultadosRubroSujeto) {
      await client.query(
        `INSERT INTO resultado_rubro_sujeto
           (calculo_id, edicion_id, rubro_version_id, sujeto_id, comparsa_id,
            puntaje_artistico, descuento_rubro, puntaje_neto, posicion, empatado, detalle)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)`,
        [
          cabecera.id, edicionNorm, rrs.rubroVersionId, rrs.sujetoId, rrs.comparsaId,
          rrs.puntajeArtistico, rrs.descuentoRubro, rrs.puntajeNeto, rrs.posicion, rrs.empatado, rrs.detalle ?? null,
        ],
      );
    }

    for (const emp of calculado.empates) {
      await client.query(
        `INSERT INTO empate_resultado
           (calculo_id, edicion_id, ambito, rubro_version_id, posicion_empatada, puntaje_empatado, candidatos_ids)
         VALUES ($1, $2, $3, $4, $5, $6, $7::uuid[])`,
        [cabecera.id, edicionNorm, emp.ambito, emp.rubroVersionId, emp.posicionEmpatada, emp.puntajeEmpatado, emp.candidatosIds],
      );
    }

    const snapshot = await hidratarSnapshot(client, cabecera.id);
    await client.query("COMMIT");
    return snapshot;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error instanceof ErrorCalculo) throw new ErrorResultado(error.codigo, error.message, 409);
    throw error;
  } finally {
    client.release();
  }
}

export async function resolverEmpateResultado(pool, { edicionId, calculoId, empateId, actorId, datos }) {
  const edicionNorm = edicionId.toLowerCase();
  const ganadorId = uuidRequerido(datos?.ganadorId, "El ganador seleccionado debe ser un UUID válido.");
  const motivo = textoRequerido(datos?.motivoResolucion, "El motivo de resolución del empate es obligatorio.");
  const acta = textoRequerido(datos?.referenciaActa, "La referencia de acta es obligatoria.");

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('resultados:' || $1::text, 0))", [edicionNorm]);
    await exigirEdicionCerrada(client, edicionNorm);

    const { rows: [calc] } = await client.query(
      "SELECT id, estado FROM calculo_resultado WHERE id = $1 AND edicion_id = $2 FOR SHARE",
      [calculoId, edicionNorm],
    );
    if (!calc) throw new ErrorResultado("calculo_inexistente", "El cálculo indicado no existe en esta edición.", 404);

    const { rows: [emp] } = await client.query(
      "SELECT * FROM empate_resultado WHERE id = $1 AND calculo_id = $2 AND edicion_id = $3 FOR UPDATE",
      [empateId, calculoId, edicionNorm],
    );
    if (!emp) throw new ErrorResultado("empate_inexistente", "El empate indicado no existe en este cálculo.", 404);

    if (emp.estado === "RESUELTO") {
      const ganadorPrevio = emp.ambito === "COMPARSA" ? emp.ganador_comparsa_id : emp.ganador_sujeto_id;
      if (ganadorPrevio === ganadorId && emp.motivo_resolucion === motivo && emp.referencia_acta === acta) {
        const snap = await hidratarSnapshot(client, calculoId);
        await client.query("COMMIT");
        return snap.empates.find((x) => x.id === emp.id);
      }
      throw new ErrorResultado("empate_ya_resuelto", "El empate ya fue resuelto anteriormente.", 409);
    }

    if (calc.estado !== "CALCULADO") {
      throw new ErrorResultado("resultado_ya_publicado", "No se pueden modificar empates de un resultado ya publicado.", 409);
    }
    if (!emp.candidatos_ids.includes(ganadorId)) {
      throw new ErrorResultado("candidato_empate_invalido", "El ganador elegido no forma parte de los candidatos empatados.", 422);
    }

    await client.query(
      `UPDATE empate_resultado
          SET estado = 'RESUELTO',
              ganador_comparsa_id = CASE WHEN ambito = 'COMPARSA' THEN $2::uuid ELSE NULL END,
              ganador_sujeto_id   = CASE WHEN ambito = 'RUBRO'    THEN $2::uuid ELSE NULL END,
              motivo_resolucion = $3,
              referencia_acta = $4,
              resuelto_por = $5
        WHERE id = $1`,
      [emp.id, ganadorId, motivo, acta, actorId],
    );

    if (emp.ambito === "RUBRO") {
      const restantes = emp.candidatos_ids.filter((id) => id !== ganadorId);
      const { rows: [rubro] } = await client.query(
        "SELECT puestos_premiados FROM rubro_version WHERE id = $1 AND edicion_id = $2 FOR SHARE",
        [emp.rubro_version_id, edicionNorm],
      );
      const puestosPremiados = Number(rubro?.puestos_premiados ?? 1);
      if (restantes.length >= 2 && emp.posicion_empatada + 1 <= puestosPremiados) {
        await client.query(
          `INSERT INTO empate_resultado
             (calculo_id, edicion_id, ambito, rubro_version_id, posicion_empatada, puntaje_empatado, candidatos_ids, estado)
           VALUES ($1, $2, 'RUBRO', $3, $4, $5, $6::uuid[], 'PENDIENTE')`,
          [calculoId, edicionNorm, emp.rubro_version_id, emp.posicion_empatada + 1, emp.puntaje_empatado, restantes],
        );
      }
    }

    const snap = await hidratarSnapshot(client, calculoId);
    await client.query("COMMIT");
    return snap.empates.find((x) => x.id === emp.id);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function publicarResultadoEdicion(pool, { edicionId, calculoId, actorId }, reglasOficiales) {
  const edicionNorm = edicionId.toLowerCase();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('resultados:' || $1::text, 0))", [edicionNorm]);
    const edicion = await exigirEdicionCerrada(client, edicionNorm);

    const { rows: [calc] } = await client.query(
      "SELECT id, estado, algoritmo, version_reglamento_id, parametros FROM calculo_resultado WHERE id = $1 AND edicion_id = $2 FOR UPDATE",
      [calculoId, edicionNorm],
    );
    if (!calc) throw new ErrorResultado("calculo_inexistente", "El cálculo indicado no existe en esta edición.", 404);

    if (calc.estado === "PUBLICADO") {
      const snap = await hidratarSnapshot(client, calc.id);
      await client.query("COMMIT");
      return snap;
    }

    if (edicion.version_motor !== VERSION_MOTOR_2026 && calc.algoritmo !== edicion.version_motor) {
      throw new ErrorResultado("calculo_desactualizado", "Volvé a calcular con el motor de la edición antes de publicar.", 409);
    }
    if (reglasDeVersion(edicion.version_motor).esV23) {
      const contexto = await prepararCalculo(client, edicion, reglasOficiales);
      exigirReglas(contexto);
      const guardados = { ...normalizarParametros(calc.parametros), revisionReglas: calc.parametros.revisionReglas };
      if (calc.version_reglamento_id !== contexto.versionId || JSON.stringify(guardados) !== JSON.stringify(contexto.oficiales)) {
        throw new ErrorResultado("calculo_desactualizado", "Se debe recalcular con las reglas ratificadas antes de publicar.", 409);
      }
      const { regla } = resolverReglasOficiales(
        edicion,
        contexto.versionId,
        contexto.nochesSuspendidas > 0 || contexto.noches.length < 3,
        reglasOficiales,
      );
      if (regla?.bloquearPublicacionPorIncidenciasAsistencia === true) {
        const { rowCount: incPendientes } = await client.query(
          "SELECT 1 FROM incidencia_asistencia WHERE edicion_id = $1 AND estado = 'PENDIENTE' LIMIT 1",
          [edicionNorm],
        );
        if (incPendientes > 0) {
          throw new ErrorResultado(
            "incidencias_asistencia_pendientes",
            "Hay incidencias de asistencia contradictoria pendientes de resolución de la COC antes de publicar.",
            409,
          );
        }
      }
    }
    const { rowCount: otroPublicado } = await client.query(
      "SELECT 1 FROM calculo_resultado WHERE edicion_id = $1 AND estado = 'PUBLICADO'",
      [edicionNorm],
    );
    if (otroPublicado) {
      throw new ErrorResultado("resultado_ya_publicado", "La edición ya tiene otro snapshot publicado oficialmente.", 409);
    }

    const { rowCount: pendientes } = await client.query(
      "SELECT 1 FROM empate_resultado WHERE calculo_id = $1 AND estado = 'PENDIENTE'",
      [calc.id],
    );
    if (pendientes) {
      throw new ErrorResultado("empates_pendientes", "Hay empates pendientes de resolución oficial antes de publicar.", 409);
    }

    await client.query(
      "UPDATE calculo_resultado SET estado = 'PUBLICADO', publicado_por = $2 WHERE id = $1",
      [calc.id, actorId],
    );
    const snap = await hidratarSnapshot(client, calc.id);
    await client.query("COMMIT");
    return snap;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function obtenerResultadosEdicion(pool, { edicionId, calculoId }, reglasOficiales) {
  const edicionNorm = edicionId.toLowerCase();
  const edicion = await exigirEdicionCerrada(pool, edicionNorm, { paraLectura: true });

  const { rows: snapshots } = await pool.query(
    `SELECT id, numero, algoritmo, parametros, hash_entradas, estado, calculado_en, publicado_en
       FROM calculo_resultado
      WHERE edicion_id = $1
      ORDER BY numero DESC`,
    [edicionNorm],
  );

  let elegidoId = null;
  if (calculoId) {
    const solicitado = snapshots.find((s) => s.id === calculoId.toLowerCase());
    if (!solicitado) throw new ErrorResultado("calculo_inexistente", "El cálculo indicado no existe en esta edición.", 404);
    elegidoId = solicitado.id;
  } else {
    const publicado = snapshots.find((s) => s.estado === "PUBLICADO");
    elegidoId = publicado?.id ?? snapshots[0]?.id ?? null;
  }

  const activo = elegidoId ? await hidratarSnapshot(pool, elegidoId) : null;
  let impedimentosCalculo;
  if (reglasDeVersion(edicion.version_motor).esV23) {
    if (snapshots.some((s) => s.estado === "PUBLICADO")) {
      impedimentosCalculo = ["La edición ya tiene resultados oficiales publicados."];
    } else {
      try {
        const contexto = await prepararCalculo(pool, edicion, reglasOficiales);
        impedimentosCalculo = contexto.impedimentos.map((i) => i.mensaje);
      } catch (error) {
        if (!(error instanceof ErrorResultado)) throw error;
        impedimentosCalculo = [error.message];
      }
    }
  }
  return {
    ...(impedimentosCalculo && { impedimentosCalculo }),
    edicion: {
      id: edicion.id,
      nombre: edicion.nombre,
      anio: edicion.anio,
      versionMotor: edicion.version_motor,
      versionPlantilla: edicion.version_plantilla,
      estado: edicion.estado,
      cerradaEn: edicion.cerrada_en.toISOString(),
    },
    snapshots: snapshots.map((s) => ({
      id: s.id,
      numero: s.numero,
      algoritmo: s.algoritmo,
      parametros: s.parametros,
      hashEntradas: s.hash_entradas,
      estado: s.estado,
      calculadoEn: s.calculado_en.toISOString(),
      publicadoEn: s.publicado_en ? s.publicado_en.toISOString() : null,
    })),
    activo,
  };
}

export async function obtenerPuntajesDetalladosEdicion(pool, { edicionId }) {
  const edicionNorm = edicionId.toLowerCase();
  const edicion = await exigirEdicionCerrada(pool, edicionNorm, { paraLectura: true });
  const noches = await consultarNochesPuntuablesCerradas(pool, edicionNorm);

  const { rows } = await pool.query(
    `SELECT n.id AS noche_id, n.orden AS noche_orden, n.nombre AS noche_nombre,
            e.id AS especialidad_id, e.codigo AS especialidad_codigo, e.nombre AS especialidad_nombre,
            u.id AS autor_id, u.nombre AS autor_nombre,
            c.id AS comparsa_id, c.nombre AS comparsa_nombre,
            s.id AS sujeto_id, COALESCE(s.nombre, pa.nombre_completo) AS sujeto_nombre,
            rv.id AS rubro_id, rv.codigo AS rubro_codigo, rv.nombre AS rubro_nombre,
            pu.valor, pu.no_presentado, pr.id AS planilla_id, pr.recibida_en
       FROM noche n
       JOIN instantanea_planillas_esperadas i ON i.noche_id = n.id
       JOIN instantanea_planilla_esperada_detalle d ON d.instantanea_id = i.id
       LEFT JOIN suplentes_asignacion_jurado sup ON sup.detalle_esperado_id = d.id
       JOIN planilla_recibida pr
         ON pr.asignacion_id = COALESCE(sup.asignacion_activa_id, d.asignacion_id)
        AND pr.version_id = i.version_id
       JOIN asignacion_jurado a ON a.id = pr.asignacion_id
       JOIN especialidad e ON e.id = a.especialidad_id
       JOIN puntaje_recibido pu ON pu.planilla_id = pr.id
       JOIN usuario u ON u.id = pu.autor_id
       JOIN fila_planilla f ON f.id = pu.fila_id
       JOIN rubro_version rv ON rv.id = f.rubro_version_id
       JOIN sujeto_evaluable s ON s.id = f.sujeto_id
       LEFT JOIN participante pa ON pa.id = s.participante_id
       JOIN comparsa c ON c.id = s.comparsa_id
      WHERE n.edicion_id = $1 AND n.id = ANY($2::uuid[])
      ORDER BY n.orden, e.orden, c.nombre, rv.orden, s.id`,
    [edicionNorm, noches.map(({ id }) => id)],
  );

  return {
    edicion: {
      id: edicion.id,
      nombre: edicion.nombre,
      anio: edicion.anio,
      versionMotor: edicion.version_motor,
      versionPlantilla: edicion.version_plantilla,
      estado: edicion.estado,
      cerradaEn: edicion.cerrada_en.toISOString(),
    },
    items: rows.map((r) => ({
      noche: { id: r.noche_id, orden: r.noche_orden, nombre: r.noche_nombre },
      especialidad: { id: r.especialidad_id, codigo: r.especialidad_codigo, nombre: r.especialidad_nombre },
      autor: { id: r.autor_id, nombre: r.autor_nombre },
      comparsa: { id: r.comparsa_id, nombre: r.comparsa_nombre },
      sujeto: { id: r.sujeto_id, nombre: r.sujeto_nombre },
      rubro: { id: r.rubro_id, codigo: r.rubro_codigo, nombre: r.rubro_nombre },
      valor: r.valor,
      noPresentado: r.no_presentado,
      planillaId: r.planilla_id,
      recibidaEn: r.recibida_en.toISOString(),
    })),
  };
}
