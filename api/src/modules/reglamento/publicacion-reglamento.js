// Validación previa, vista de solo lectura y publicación atómica de una versión.
// No se validan reglas de cálculo por algoritmo: el resultado general ya quedó fijado en D24,
// pero el catálogo parametrizable de algoritmos sigue fuera de este alcance.

import { ErrorConfiguracion } from "../../shared/configuracion.js";
import { registrarAuditoria } from "../../shared/auditoria.js";
import { coberturaGrupos } from "./cobertura-grupos.js";
import { reglasDeVersion, VERSION_MOTOR_2027_V2_3 } from "../../shared/version-reglas.js";
import {
  CATEGORIA_REVISION,
  CODIGO_ADVERTENCIA_REVISION,
  FUENTE_GOYA,
  FUENTE_GOYA_ANTERIOR,
  FUENTE_GOYA_V2_3,
} from "./plantilla-goya.js";
import { analizarEstructuraCalculo } from "../resultados/precondiciones-calculo.js";

async function exigirVersion(pool, edicionId, versionId) {
  const { rows: [version] } = await pool.query(
    `SELECT v.id, v.estado, v.fuente, e.anio, e.version_motor AS "versionMotor", e.version_plantilla AS "versionPlantilla"
       FROM version_reglamento v
       JOIN edicion e ON e.id = v.edicion_id
      WHERE v.id = $1 AND v.edicion_id = $2`,
    [versionId, edicionId],
  );
  if (!version) {
    throw new ErrorConfiguracion("version_inexistente", "La versión no existe en la edición.");
  }
  return version;
}

// Los hallazgos se obtienen de consultas independientes y se devuelven sin datos sensibles.
export async function obtenerChecklistPublicacion(pool, { edicionId, versionId }) {
  const version = await exigirVersion(pool, edicionId, versionId);
  const bloqueantes = [];
  const advertencias = [];

  const { rows: escalas } = await pool.query(
    "SELECT 1 FROM escala_puntaje_version WHERE version_id = $1 AND edicion_id = $2",
    [versionId, edicionId],
  );
  if (escalas.length === 0) {
    bloqueantes.push({
      codigo: "escala_inexistente",
      mensaje: "La versión necesita configurar su escala de puntaje.",
      enlace: `/ediciones/${edicionId}/versiones/${versionId}/escala`,
    });
  }

  if (version.estado === "BORRADOR") {
    const { rows: [reina] } = await pool.query("SELECT reina_infantil_valida($1) AS valida", [versionId]);
    if (!reina.valida) {
      bloqueantes.push({
        codigo: "reina_infantil_invalida",
        mensaje: "Configurá una sola Reina Infantil con uno o dos subrubros de persona, uno por traje, y una candidata por comparsa.",
        enlace: `/ediciones/${edicionId}/versiones/${versionId}/rubros`,
      });
    }
  }

  const reglas = reglasDeVersion(version.versionMotor);
  if (reglas.requiereTresJornadasCompetitivas) {
    const { rows: [calendario] } = await pool.query(
      `SELECT count(*) FILTER (WHERE tipo = 'COMPETENCIA')::int AS competencia,
              count(*) FILTER (WHERE tipo = 'PREMIACION')::int AS premiacion
         FROM noche
        WHERE edicion_id = $1`,
      [edicionId],
    );
    if (calendario.premiacion > 0) {
      bloqueantes.push({
        codigo: "premiacion_no_admitida",
        mensaje: "La versión Goya 2027 V2.3 no admite jornadas de premiación.",
        enlace: `/ediciones/${edicionId}/noches`,
      });
    }
    if (calendario.competencia !== 3) {
      bloqueantes.push({
        codigo: "calendario_incompleto_2027",
        mensaje: `La versión Goya 2027 V2.3 requiere exactamente 3 jornadas competitivas (actualmente ${calendario.competencia}).`,
        enlace: `/ediciones/${edicionId}/noches`,
      });
    }
  }

  if (reglas.requiereModalidad) {
    const { rows: rubros } = await pool.query(
      `SELECT rv.id, rv.nombre, rv.padre_id AS "padreId", rv.tipo_sujeto AS "tipoSujeto",
              rv.modalidad_calculo AS "modalidadCalculo", rv.suma_a_comparsa AS "sumaAComparsa",
              rv.reina_infantil AS "reinaInfantil",
              COALESCE(c.es_infantil, false) AS "categoriaEsInfantil"
         FROM rubro_version rv
         LEFT JOIN categoria_rubro c ON c.id = rv.categoria_id
        WHERE rv.version_id = $1 AND rv.edicion_id = $2
        ORDER BY rv.orden, rv.id`,
      [versionId, edicionId],
    );
    const rubroPorId = new Map(rubros.map((rubro) => [rubro.id, rubro]));
    const { hallazgos } = analizarEstructuraCalculo(rubros);
    for (const hallazgo of hallazgos) {
      const rubro = rubroPorId.get(hallazgo.rubroId);
      const faltaModalidad = rubro && !rubro.padreId && !rubro.modalidadCalculo;
      const reinaYaReportada = rubro?.reinaInfantil && hallazgo.codigo === "filas_incompletas";
      if (reinaYaReportada) continue;
      const codigo = hallazgo.codigo === "seleccion_pendiente"
        ? "estructura_modalidad_incompatible"
        : faltaModalidad ? "rubro_sin_modalidad_calculo" : "estructura_calculo_invalida";
      bloqueantes.push({
        codigo,
        elementoId: rubro?.id ?? undefined,
        mensaje: codigo === "rubro_sin_modalidad_calculo"
          ? `Elegí la modalidad de cálculo de «${rubro.nombre}» en Reglamento.`
          : codigo === "estructura_modalidad_incompatible"
            ? `«${rubro?.nombre ?? "La estructura"}» debe usar FIJO_GENERAL y mantener el tipo de sujeto en toda estructura que aporta a comparsa.`
            : `La estructura de «${rubro?.nombre ?? "un rubro"}» no cumple las precondiciones de cálculo.`,
        enlace: `/ediciones/${edicionId}/versiones/${versionId}/rubros${rubro ? `/${rubro.id}` : ""}`,
      });
    }
  }

  const { rows: rubrosSinEspecialidad } = await pool.query(
    `SELECT rv.id, rv.codigo, rv.nombre
       FROM rubro_version rv
      WHERE rv.version_id = $1 AND rv.edicion_id = $2
        AND NOT EXISTS (
          SELECT 1 FROM rubro_version hijo WHERE hijo.padre_id = rv.id
        )
        AND NOT EXISTS (
          SELECT 1 FROM rubro_especialidad re WHERE re.rubro_version_id = rv.id
        )
      ORDER BY rv.orden`,
    [versionId, edicionId],
  );
  for (const rubro of rubrosSinEspecialidad) {
    bloqueantes.push({
      codigo: "rubro_sin_especialidad",
      elementoId: rubro.id,
      mensaje: `El rubro «${rubro.nombre}» no tiene especialidades asignadas.`,
      enlace: `/ediciones/${edicionId}/versiones/${versionId}/rubros/${rubro.id}`,
    });
  }

  const { rows: padresConEspecialidad } = await pool.query(
    `SELECT rv.id, rv.codigo, rv.nombre
       FROM rubro_version rv
      WHERE rv.version_id = $1 AND rv.edicion_id = $2
        AND EXISTS (
          SELECT 1 FROM rubro_version hijo WHERE hijo.padre_id = rv.id
        )
        AND EXISTS (
          SELECT 1 FROM rubro_especialidad re WHERE re.rubro_version_id = rv.id
        )
      ORDER BY rv.orden`,
    [versionId, edicionId],
  );
  for (const rubro of padresConEspecialidad) {
    bloqueantes.push({
      codigo: "rubro_padre_con_especialidades",
      elementoId: rubro.id,
      mensaje: `El rubro «${rubro.nombre}» agrupa sub-rubros y no debe tener especialidades directas.`,
      enlace: `/ediciones/${edicionId}/versiones/${versionId}/rubros/${rubro.id}`,
    });
  }

  // No se publica un nominativo con combinaciones activas que todavía no tengan fila.
  const cobertura = await coberturaGrupos(pool, edicionId, versionId);
  bloqueantes.push(...cobertura.bloqueantes);
  const { rows: filasFaltantes } = await pool.query(
    `SELECT rv.id AS rubro_id, rv.nombre AS rubro_nombre, s.id AS sujeto_id,
            s.nombre AS sujeto_nombre, c.nombre AS comparsa_nombre, re.especialidad_id,
            ($3 AND rv.codigo = 'coreografia_comision_de_frente') AS comision_unica,
            ($3 AND rv.codigo = 'evolucion_de_grupos') AS grupo_unico
       FROM rubro_version rv
       JOIN rubro_especialidad re ON re.rubro_version_id = rv.id
       JOIN sujeto_evaluable s
         ON s.edicion_id = rv.edicion_id AND s.tipo_sujeto = rv.tipo_sujeto AND s.activo
       JOIN comparsa c ON c.id = s.comparsa_id AND c.activa
       LEFT JOIN fila_planilla o
         ON o.rubro_version_id = rv.id AND o.sujeto_id = s.id
        AND o.especialidad_id = re.especialidad_id
      WHERE rv.version_id = $1 AND rv.edicion_id = $2 AND (rv.tipo_rubro = 'NOMINATIVO' OR rv.tipo_rubro IS NULL)
           AND rv.tipo_sujeto NOT IN ('PERSONA', 'PAREJA', 'GRUPO', 'TRAJE')
          AND NOT EXISTS (SELECT 1 FROM rubro_version hijo WHERE hijo.padre_id = rv.id)
        AND CASE
          WHEN $3 AND rv.codigo = 'coreografia_comision_de_frente' THEN
            (o.id IS NOT NULL AND NOT o.excluida) OR NOT EXISTS (
              SELECT 1 FROM rubro_version premio
              JOIN fila_planilla f ON f.rubro_version_id = premio.id AND NOT f.excluida
              JOIN sujeto_evaluable grupo ON grupo.id = f.sujeto_id AND grupo.activo
              WHERE premio.version_id = rv.version_id AND premio.codigo = 'comision_de_frente'
                AND grupo.comparsa_id = c.id AND f.especialidad_id = re.especialidad_id
            )
          WHEN $3 AND rv.codigo = 'evolucion_de_grupos' THEN
            CASE WHEN c.id = ANY($4::uuid[])
            THEN (o.id IS NOT NULL AND NOT o.excluida)
            ELSE o.id IS NULL END
          ELSE o.id IS NULL
        END
      ORDER BY rv.orden, c.nombre, s.nombre`,
    [versionId, edicionId, version.versionMotor === VERSION_MOTOR_2027_V2_3, cobertura.completas],
  );
  for (const fila of filasFaltantes) {
    bloqueantes.push({
      codigo: "fila_nominativa_faltante",
      elementoId: fila.rubro_id,
      mensaje: fila.comision_unica
        ? `Revisa Comisión de Frente de ${fila.comparsa_nombre}: debe evaluarse mediante la candidatura del grupo, sin fila adicional de comparsa.`
        : fila.grupo_unico
          ? `Revisa Grupos de ${fila.comparsa_nombre}: si ya existen candidaturas en Mejor Grupo de Pasistas, no dupliques la fila de Evolución; si no existen, generá la fila correspondiente.`
          : `Falta generar «${fila.rubro_nombre}» para ${fila.sujeto_nombre ?? "sujeto"} de ${fila.comparsa_nombre}.`,
      enlace: `/ediciones/${edicionId}/versiones/${versionId}/planilla`,
    });
  }

  // Alineado con resultados.engine.js: ningún rubro que suma a comparsa (salvo CARRO) admite más de un sujeto por comparsa.
  const { rows: fijosMultiples } = await pool.query(
    `SELECT raiz.id AS rubro_id, raiz.nombre AS rubro_nombre, c.nombre AS comparsa_nombre,
            count(DISTINCT o.sujeto_id)::int AS cantidad
       FROM fila_planilla o
       JOIN rubro_version rv ON rv.id = o.rubro_version_id
       JOIN rubro_version raiz ON raiz.id = COALESCE(rv.padre_id, rv.id)
       JOIN sujeto_evaluable s ON s.id = o.sujeto_id
       JOIN comparsa c ON c.id = s.comparsa_id AND c.activa
      WHERE rv.version_id = $1 AND o.edicion_id = $2
        AND NOT o.excluida AND s.activo
        AND raiz.suma_a_comparsa AND raiz.tipo_sujeto <> 'CARRO'
      GROUP BY raiz.id, raiz.nombre, raiz.orden, c.id, c.nombre
     HAVING count(DISTINCT o.sujeto_id) > 1
      ORDER BY raiz.orden, c.nombre`,
    [versionId, edicionId],
  );
  for (const fila of fijosMultiples) {
    bloqueantes.push({
      codigo: "rubro_fijo_multiples_sujetos",
      elementoId: fila.rubro_id,
      mensaje: `«${fila.rubro_nombre}» tiene ${fila.cantidad} sujetos activos en ${fila.comparsa_nombre} y solo admite uno por comparsa.`,
      enlace: `/ediciones/${edicionId}/versiones/${versionId}/planilla`,
    });
  }

  const { rows: nochesSinOrden } = await pool.query(
    `SELECT n.id, n.nombre
       FROM noche n
      WHERE n.edicion_id = $1
        AND n.tipo = 'COMPETENCIA'
        AND NOT EXISTS (
          SELECT 1 FROM orden_presentacion op
           WHERE op.noche_id = n.id AND op.estado = 'SCHEDULED'
        )
      ORDER BY n.orden`,
    [edicionId],
  );
  for (const noche of nochesSinOrden) {
    advertencias.push({
      codigo: "noche_sin_orden",
      elementoId: noche.id,
      mensaje: `La noche de competencia «${noche.nombre}» todavía no tiene orden de pasada.`,
      enlace: `/ediciones/${edicionId}/noches/${noche.id}/orden`,
    });
  }

  const { rows: especialidadesVacias } = await pool.query(
    `SELECT e.id, e.nombre
       FROM especialidad e
      WHERE e.edicion_id = $1 AND e.activa
        AND NOT EXISTS (
          SELECT 1 FROM rubro_especialidad re
          JOIN rubro_version rv ON rv.id = re.rubro_version_id
          WHERE re.especialidad_id = e.id AND rv.version_id = $2
        )
      ORDER BY e.orden`,
    [edicionId, versionId],
  );
  for (const especialidad of especialidadesVacias) {
    advertencias.push({
      codigo: "especialidad_sin_rubros",
      elementoId: especialidad.id,
      mensaje: `La especialidad «${especialidad.nombre}» no tiene rubros asignados.`,
      enlace: `/ediciones/${edicionId}/versiones/${versionId}/rubros`,
    });
  }

  const { rows: comparsasSinNoche } = await pool.query(
    `SELECT c.id, c.nombre
       FROM comparsa c
      WHERE c.edicion_id = $1 AND c.activa
        AND NOT EXISTS (
          SELECT 1 FROM orden_presentacion op
          JOIN noche n ON n.id = op.noche_id
          WHERE op.comparsa_id = c.id AND op.estado = 'SCHEDULED' AND n.tipo = 'COMPETENCIA'
        )
      ORDER BY c.nombre`,
    [edicionId],
  );
  for (const comparsa of comparsasSinNoche) {
    advertencias.push({
      codigo: "comparsa_sin_noche",
      elementoId: comparsa.id,
      mensaje: `La comparsa activa «${comparsa.nombre}» no tiene una noche de competencia asignada.`,
      enlace: `/ediciones/${edicionId}/comparsas/${comparsa.id}`,
    });
  }

  // Advertencia no bloqueante: la plantilla Goya deja rubros pendientes de decisión del
  // administrador, que puede editarlos antes de publicar. No se autoriza ninguna adjudicación.
  if ([FUENTE_GOYA_V2_3, FUENTE_GOYA, FUENTE_GOYA_ANTERIOR].includes(version.fuente)) {
    const { rows: [pendientes] } = await pool.query(
      `SELECT count(*) FILTER (WHERE c.nombre = $2)::int AS revision,
              count(*) FILTER (WHERE rv.tipo_rubro='ALEATORIO' AND NOT EXISTS (
                SELECT 1 FROM fila_planilla f WHERE f.rubro_version_id=rv.id AND NOT f.excluida
              ))::int AS vacios
         FROM rubro_version rv LEFT JOIN categoria_rubro c ON c.id = rv.categoria_id
        WHERE rv.version_id = $1`, [versionId, CATEGORIA_REVISION],
    );
    const enlace = `/ediciones/${edicionId}/versiones/${versionId}/rubros`;
    advertencias.push({
      codigo: "plantilla_goya_configuracion",
      mensaje: version.fuente === FUENTE_GOYA_V2_3
        ? "Plantilla Goya 2027 V2.3 aplicada (60/60/60 en generales, Coreografía 20/10/0 y 11 infantiles sin aporte). Verificá especialidades y cupos antes de publicar."
        : version.fuente === FUENTE_GOYA
          ? "Verificá especialidades y cupos. Comisión de Frente figura como fijo individual y dentro de Coreografía. Revisá ambas evaluaciones antes de publicar."
        : "Verificá especialidades, modalidades y cupos de la plantilla. Son provisionales; revisá especialmente Mejor grupo.",
      enlace,
    });
    if (pendientes.vacios) advertencias.push({
      codigo: "plantilla_goya_sin_nominados",
      mensaje: `Rubros aleatorios sin nominaciones activas: ${pendientes.vacios}. Revisá Participantes y competencias.`,
      enlace,
    });
    if (version.fuente === FUENTE_GOYA_ANTERIOR && pendientes.revision) advertencias.push({
      codigo: CODIGO_ADVERTENCIA_REVISION,
      mensaje: `Hay ${pendientes.revision} rubros de plantilla pendientes de revisión en «${CATEGORIA_REVISION}». Decidí si son premios derivados o competencias separadas. El punto 33 describe un límite, no un premio.`,
      enlace,
    });
  }

  const { rows: [resumen] } = await pool.query(
    `SELECT
       (SELECT count(*)::int FROM rubro_version WHERE version_id = $1 AND edicion_id = $2) AS rubros,
       (SELECT count(*)::int FROM comparsa WHERE edicion_id = $2 AND activa) AS comparsas,
       (SELECT count(*)::int FROM fila_planilla o
          JOIN rubro_version rv ON rv.id = o.rubro_version_id
         WHERE rv.version_id = $1 AND o.edicion_id = $2 AND NOT o.excluida) AS filas_planilla`,
    [versionId, edicionId],
  );
  const { rows: filasPorEspecialidad } = await pool.query(
    `SELECT e.id, e.codigo, e.nombre, count(rv.id)::int AS filas
       FROM especialidad e
       LEFT JOIN fila_planilla o ON o.especialidad_id = e.id AND NOT o.excluida
       LEFT JOIN rubro_version rv ON rv.id = o.rubro_version_id AND rv.version_id = $2
      WHERE e.edicion_id = $1 AND e.activa
      GROUP BY e.id, e.codigo, e.nombre, e.orden
      ORDER BY e.orden`,
    [edicionId, versionId],
  );

  return {
    version: { id: version.id, estado: version.estado },
    publicable: bloqueantes.length === 0 && version.estado === "BORRADOR",
    bloqueantes,
    advertencias,
    resumen: {
      rubros: resumen.rubros,
      comparsas: resumen.comparsas,
      filasPlanilla: resumen.filas_planilla,
      filasPorEspecialidad: filasPorEspecialidad.map((fila) => ({
        especialidadId: fila.id,
        codigo: fila.codigo,
        nombre: fila.nombre,
        filas: fila.filas,
      })),
    },
  };
}

// Vista de planilla sin campos de puntaje ni datos de votos.
export async function obtenerVistaPrevia(pool, { edicionId, versionId }) {
  await exigirVersion(pool, edicionId, versionId);
  const { rows } = await pool.query(
    `SELECT e.id AS especialidad_id, e.codigo AS especialidad_codigo, e.nombre AS especialidad_nombre,
            c.id AS comparsa_id, c.nombre AS comparsa_nombre,
            o.id AS fila_id, o.sujeto_id, COALESCE(p.nombre_completo, s.nombre) AS sujeto_nombre, s.tipo_sujeto,
            rv.codigo AS rubro_codigo, rv.nombre AS rubro_nombre, rv_padre.nombre AS rubro_padre_nombre,
            rv.evaluable, o.orden
       FROM fila_planilla o
       JOIN rubro_version rv ON rv.id = o.rubro_version_id
       LEFT JOIN rubro_version rv_padre ON rv_padre.id = rv.padre_id
       JOIN sujeto_evaluable s ON s.id = o.sujeto_id
       LEFT JOIN participante p ON p.id = s.participante_id
       JOIN comparsa c ON c.id = s.comparsa_id
       JOIN especialidad e ON e.id = o.especialidad_id
       LEFT JOIN orden_desfile_comparsa odc
         ON odc.version_id = $1
        AND odc.comparsa_id = c.id
        AND odc.sujeto_id = o.sujeto_id
        AND odc.rubro_version_id = o.rubro_version_id
       LEFT JOIN LATERAL (
         SELECT EXISTS (
           SELECT 1 FROM pasada_desfile_comparsa p0
            WHERE p0.version_id = $1 AND p0.comparsa_id = c.id
         ) AS usa_pasadas
       ) cfg ON true
      WHERE rv.version_id = $1 AND o.edicion_id = $2 AND NOT o.excluida
      ORDER BY e.orden, c.nombre,
               CASE WHEN cfg.usa_pasadas THEN COALESCE(odc.orden, 2147483647)
                    ELSE COALESCE(CASE WHEN s.participante_id IS NOT NULL THEN MIN(odc.orden) OVER (PARTITION BY o.sujeto_id) ELSE odc.orden END, 2147483647)
               END,
               CASE WHEN cfg.usa_pasadas THEN rv.orden
                    WHEN s.participante_id IS NOT NULL THEN MIN(rv.orden) OVER (PARTITION BY o.sujeto_id)
                    ELSE rv.orden END,
               CASE WHEN cfg.usa_pasadas THEN o.orden
                    WHEN s.participante_id IS NOT NULL THEN MIN(o.orden) OVER (PARTITION BY o.sujeto_id)
                    ELSE o.orden END,
               o.sujeto_id, COALESCE(odc.orden, 2147483647), rv.orden, o.orden`,
    [versionId, edicionId],
  );

  const grupos = new Map();
  for (const fila of rows) {
    const clave = `${fila.especialidad_id}:${fila.comparsa_id}`;
    if (!grupos.has(clave)) {
      grupos.set(clave, {
        especialidad: {
          id: fila.especialidad_id,
          codigo: fila.especialidad_codigo,
          nombre: fila.especialidad_nombre,
        },
        comparsa: { id: fila.comparsa_id, nombre: fila.comparsa_nombre },
        filas: [],
      });
    }
    grupos.get(clave).filas.push({
      id: fila.fila_id,
      sujeto: fila.sujeto_nombre ?? fila.tipo_sujeto,
      rubro: fila.rubro_nombre,
      rubroPadre: fila.rubro_padre_nombre ?? null,
      evaluable: fila.evaluable,
      orden: fila.orden,
    });
  }
  return { grupos: [...grupos.values()] };
}

// La edición serializa publicaciones concurrentes. La versión anterior se supersede
// antes de publicar la nueva para respetar el índice de una versión activa por edición.
export async function publicarVersion(pool, { edicionId, versionId, actorId }) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [edicion] } = await client.query(
      "SELECT id FROM edicion WHERE id = $1 FOR UPDATE",
      [edicionId],
    );
    if (!edicion) {
      throw new ErrorConfiguracion("edicion_inexistente", "La edición no existe.");
    }
    const { rows: [version] } = await client.query(
      "SELECT id, estado FROM version_reglamento WHERE id = $1 AND edicion_id = $2 FOR UPDATE",
      [versionId, edicionId],
    );
    if (!version) {
      throw new ErrorConfiguracion("version_inexistente", "La versión no existe en la edición.");
    }
    if (version.estado !== "BORRADOR") {
      throw new ErrorConfiguracion("version_no_borrador", "Solo se puede publicar una versión en borrador.");
    }

    // Evalúa bloqueos usando la misma conexión y transacción de publicación.
    const checklist = await obtenerChecklistPublicacion(client, { edicionId, versionId });
    if (checklist.bloqueantes.length > 0) {
      throw new ErrorConfiguracion(
        "publicacion_con_bloqueantes",
        "La versión tiene errores bloqueantes y no se puede publicar.",
      );
    }

    await client.query(
      `UPDATE version_reglamento
          SET estado = 'SUPERSEDIDA'
        WHERE edicion_id = $1 AND estado = 'PUBLICADA'`,
      [edicionId],
    );
    const { rows: [publicada] } = await client.query(
      `UPDATE version_reglamento
          SET estado = 'PUBLICADA', publicada_por = $1, publicada_en = CURRENT_TIMESTAMP
        WHERE id = $2 AND edicion_id = $3
        RETURNING id, estado, publicada_en`,
      [actorId, versionId, edicionId],
    );
    await registrarAuditoria(client, {
      actorId,
      edicionId,
      operacion: "version_reglamento_publicada",
      entidadTipo: "version_reglamento",
      entidadId: versionId,
    });
    await client.query("COMMIT");
    return {
      id: publicada.id,
      estado: publicada.estado,
      publicadaEn: publicada.publicada_en.toISOString(),
      resumen: checklist.resumen,
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
