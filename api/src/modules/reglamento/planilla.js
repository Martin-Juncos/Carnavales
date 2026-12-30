// Filas de planilla: cada fila es sujeto × rubro × especialidad. Las nominaciones y los topes
// los controla la migración 0012; este módulo traduce esos errores y registra auditoría.
// Las filas se editan aunque la versión esté publicada, hasta la apertura de la primera noche (H11).

import {
  ErrorConfiguracion,
  exigirEdicion,
  normalizarBooleano,
  normalizarNombre,
} from "../../shared/configuracion.js";
import { registrarAuditoria } from "../../shared/auditoria.js";
import { coberturaGrupos } from "./cobertura-grupos.js";
import { VERSION_MOTOR_2027_V2_3 } from "../../shared/version-reglas.js";
import { normalizarCantidadIntegrantes, rechazarDatosPersonalesNoPermitidos } from "../padron/padron-evento.js";

const patronUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RUBROS_GRUPO_MINIMO_5 = new Set(["comision_de_frente", "evolucion_de_grupos", "mejor_grupo"]);

function traducirErrorPlanilla(error) {
  const mensaje = error.message ?? "";
  if (error.code === "23514") {
    if (mensaje.includes("RUBRO_CON_SUBITEMS_NO_RECIBE_FILA")) {
      return new ErrorConfiguracion("rubro_con_subitems", "Un rubro con subítems no recibe filas directas.");
    }
    if (mensaje.includes("PADRON_CONGELADO")) {
      return new ErrorConfiguracion("padron_congelado", "El padrón está congelado: hay una noche abierta.");
    }
    if (mensaje.includes("OBJETIVO_TIPO_INCOHERENTE")) {
      return new ErrorConfiguracion("sujeto_no_corresponde", "El sujeto no es del tipo que evalúa el rubro.");
    }
    if (mensaje.includes("NOMINADOS_COMPARSA_EXCEDIDOS")) {
      return new ErrorConfiguracion("nominados_comparsa_excedidos", "La comparsa ya alcanzó el máximo de nominados del rubro.");
    }
    if (mensaje.includes("NOMINADOS_EXCEDIDOS")) {
      return new ErrorConfiguracion("nominados_excedidos", "El rubro ya alcanzó su máximo de nominados.");
    }
    if (mensaje.includes("NOMINACIONES_PERSONA_EXCEDIDAS")) {
      return new ErrorConfiguracion(
        "nominaciones_persona_excedidas",
        "La persona ya alcanzó el máximo de 3 nominaciones en rubros distintos para esta versión.",
      );
    }
    if (mensaje.includes("CANTIDAD_INTEGRANTES_INVALIDA")
      || error.constraint === "sujeto_evaluable_cantidad_integrantes_chk") {
      return new ErrorConfiguracion(
        "cantidad_integrantes_invalida",
        "La cantidad de integrantes no es válida para el tipo de sujeto o el rubro seleccionado.",
      );
    }
  }
  if (error.code === "23505") {
    return new ErrorConfiguracion("fila_existente", "El sujeto ya está en ese rubro y especialidad.");
  }
  if (error.code === "23503") {
    return new ErrorConfiguracion("referencia_inexistente", "Alguna referencia no existe en la edición.");
  }
  return error;
}

async function transaccion(pool, operacion) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const resultado = await operacion(client);
    await client.query("COMMIT");
    return resultado;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw traducirErrorPlanilla(error);
  } finally {
    client.release();
  }
}

async function exigirVersion(client, edicionId, versionId) {
  const { rows } = await client.query(
    "SELECT id FROM version_reglamento WHERE id = $1 AND edicion_id = $2",
    [versionId, edicionId],
  );
  if (rows.length === 0) {
    throw new ErrorConfiguracion("version_inexistente", "La versión no existe en la edición.");
  }
}

// Las filas GENERADA solo cambian con la versión en borrador; una versión publicada no se edita.
async function exigirVersionBorrador(client, edicionId, versionId) {
  const { rows } = await client.query(
    "SELECT estado FROM version_reglamento WHERE id = $1 AND edicion_id = $2 FOR UPDATE",
    [versionId, edicionId],
  );
  if (rows.length === 0) {
    throw new ErrorConfiguracion("version_inexistente", "La versión no existe en la edición.");
  }
  if (rows[0].estado !== "BORRADOR") {
    throw new ErrorConfiguracion("version_no_borrador", "La versión ya no está en borrador y no admite cambios.");
  }
}

async function exigirRubroDeVersion(client, { edicionId, versionId, rubroId }) {
  const { rows } = await client.query(
    "SELECT tipo_rubro, tipo_sujeto FROM rubro_version WHERE id = $1 AND version_id = $2 AND edicion_id = $3",
    [rubroId, versionId, edicionId],
  );
  if (rows.length === 0) {
    throw new ErrorConfiguracion("rubro_inexistente", "El rubro no existe en la versión.");
  }
  return rows[0];
}

function filaAPlanilla(fila) {
  return {
    id: fila.id,
    rubroId: fila.rubro_version_id,
    rubroCodigo: fila.rubro_codigo,
    rubroNombre: fila.rubro_nombre,
    rubroPadreId: fila.rubro_padre_id ?? null,
    rubroPadreNombre: fila.rubro_padre_nombre ?? null,
    sujetoId: fila.sujeto_id,
    sujetoNombre: fila.sujeto_nombre ?? null,
    comparsaId: fila.comparsa_id,
    comparsaNombre: fila.comparsa_nombre,
    especialidadId: fila.especialidad_id,
    especialidadCodigo: fila.especialidad_codigo,
    origen: fila.origen,
    excluida: fila.excluida,
    evaluable: fila.evaluable,
    orden: fila.orden,
  };
}

// Las filas se leen con sus nombres para que la planilla sea legible.
const seleccionPlanilla = `o.id, o.rubro_version_id, rv.codigo AS rubro_codigo, rv.nombre AS rubro_nombre,
  rv.padre_id AS rubro_padre_id, rv_padre.nombre AS rubro_padre_nombre,
  o.sujeto_id, COALESCE(p.nombre_completo, s.nombre) AS sujeto_nombre, s.comparsa_id,
  c.nombre AS comparsa_nombre, o.especialidad_id, e.codigo AS especialidad_codigo,
  o.origen, o.excluida, rv.evaluable, o.orden`;

export async function listarPlanilla(pool, { edicionId, versionId }) {
  await exigirEdicion(pool, edicionId);
  const { rows: versiones } = await pool.query(
    "SELECT id FROM version_reglamento WHERE id = $1 AND edicion_id = $2",
    [versionId, edicionId],
  );
  if (versiones.length === 0) {
    throw new ErrorConfiguracion("version_inexistente", "La versión no existe en la edición.");
  }
  const { rows } = await pool.query(
    `SELECT ${seleccionPlanilla}
       FROM fila_planilla o
       JOIN rubro_version rv ON rv.id = o.rubro_version_id
       LEFT JOIN rubro_version rv_padre ON rv_padre.id = rv.padre_id
       JOIN sujeto_evaluable s ON s.id = o.sujeto_id
       LEFT JOIN participante p ON p.id = s.participante_id
       JOIN comparsa c ON c.id = s.comparsa_id
       JOIN especialidad e ON e.id = o.especialidad_id
      WHERE rv.version_id = $1 AND o.edicion_id = $2
      ORDER BY rv.orden, e.orden, o.orden`,
    [versionId, edicionId],
  );
  return { items: rows.map(filaAPlanilla) };
}

// Versiones de reglamento de la edición, de la más nueva a la más antigua. Sirve para elegir la versión del panel.
export async function listarVersiones(pool, { edicionId }) {
  await exigirEdicion(pool, edicionId);
  const { rows } = await pool.query(
    "SELECT id, numero, estado FROM version_reglamento WHERE edicion_id = $1 ORDER BY numero DESC",
    [edicionId],
  );
  return { items: rows };
}

// Crea las filas GENERADA de los rubros nominativos: rubro × sujeto activo del tipo × especialidad.
// Solo se retiran duplicados automáticos de Evolución en el borrador.
export async function generarPlanilla(pool, { edicionId, versionId, actorId }) {
  return transaccion(pool, async (client) => {
    await exigirVersionBorrador(client, edicionId, versionId);
    const { completas } = await coberturaGrupos(client, edicionId, versionId);
    if (completas.length) {
      await client.query(
        `DELETE FROM fila_planilla f USING rubro_version r, sujeto_evaluable s
          WHERE f.rubro_version_id = r.id AND f.sujeto_id = s.id
            AND f.edicion_id = $1 AND r.version_id = $2 AND r.codigo = 'evolucion_de_grupos'
            AND s.comparsa_id = ANY($3::uuid[]) AND f.origen = 'GENERADA' AND NOT f.excluida
            AND NOT EXISTS (SELECT 1 FROM configuracion_planilla_noche_fila n WHERE n.fila_id = f.id)`,
        [edicionId, versionId, completas],
      );
    }
    const resultado = await client.query(
      `INSERT INTO fila_planilla (edicion_id, rubro_version_id, sujeto_id, especialidad_id, origen, orden)
       SELECT rv.edicion_id, rv.id, s.id, re.especialidad_id, 'GENERADA',
              COALESCE((SELECT max(o.orden) FROM fila_planilla o
                         WHERE o.rubro_version_id = rv.id AND o.especialidad_id = re.especialidad_id), 0)
              + row_number() OVER (PARTITION BY rv.id, re.especialidad_id ORDER BY c.nombre, s.tipo_sujeto, s.id)
         FROM rubro_version rv
         JOIN rubro_especialidad re ON re.rubro_version_id = rv.id
         JOIN sujeto_evaluable s ON s.edicion_id = rv.edicion_id AND s.tipo_sujeto = rv.tipo_sujeto AND s.activo
         JOIN comparsa c ON c.id = s.comparsa_id AND c.activa
         JOIN edicion ed ON ed.id = rv.edicion_id
        WHERE rv.version_id = $1 AND rv.edicion_id = $2 AND (rv.tipo_rubro = 'NOMINATIVO' OR rv.tipo_rubro IS NULL)
          AND (ed.version_motor IS DISTINCT FROM $3 OR rv.codigo IS DISTINCT FROM 'coreografia_comision_de_frente')
          AND (rv.codigo IS DISTINCT FROM 'evolucion_de_grupos' OR c.id <> ALL($4::uuid[]))
           AND rv.tipo_sujeto NOT IN ('PERSONA', 'PAREJA', 'GRUPO', 'TRAJE')
          AND NOT EXISTS (SELECT 1 FROM rubro_version hijo WHERE hijo.padre_id = rv.id)
          AND NOT EXISTS (
            SELECT 1 FROM fila_planilla o
             WHERE o.rubro_version_id = rv.id AND o.sujeto_id = s.id AND o.especialidad_id = re.especialidad_id
          )
       ON CONFLICT (rubro_version_id, sujeto_id, especialidad_id) DO NOTHING`,
      [versionId, edicionId, VERSION_MOTOR_2027_V2_3, completas],
    );
    await registrarAuditoria(client, {
      actorId,
      edicionId,
      operacion: "planilla_generada",
      entidadTipo: "version_reglamento",
      entidadId: versionId,
    });
    return { insertadas: resultado.rowCount };
  });
}

// Nomina a mano un sujeto en un rubro aleatorio, en una especialidad del rubro.
export async function nominarSujeto(pool, { edicionId, versionId, rubroId, actorId, datos }) {
  const sujetoId = typeof datos?.sujetoId === "string" ? datos.sujetoId.trim() : "";
  const especialidadId = typeof datos?.especialidadId === "string" ? datos.especialidadId.trim() : "";
  if (sujetoId === "" || especialidadId === "") {
    throw new ErrorConfiguracion("nominacion_invalida", "La nominación necesita un sujeto y una especialidad.");
  }
  if (!patronUuid.test(sujetoId) || !patronUuid.test(especialidadId)) {
    throw new ErrorConfiguracion("nominacion_invalida", "La nominación necesita un sujeto y una especialidad válidos.");
  }

  return transaccion(pool, async (client) => {
    await exigirVersion(client, edicionId, versionId);
    const rubro = await exigirRubroDeVersion(client, { edicionId, versionId, rubroId });
    const admiteNominacion = rubro.tipo_rubro === "ALEATORIO"
       || ((rubro.tipo_rubro === "NOMINATIVO" || rubro.tipo_rubro === null)
         && ["PERSONA", "PAREJA", "GRUPO", "TRAJE"].includes(rubro.tipo_sujeto));
    if (!admiteNominacion) {
      throw new ErrorConfiguracion("rubro_no_aleatorio", "Solo se nominan sujetos en rubros aleatorios o de tipo persona, pareja, grupo o traje.");
    }
    const { rows: [sujeto] } = await client.query(
      `SELECT s.id FROM sujeto_evaluable s JOIN comparsa c ON c.id = s.comparsa_id
        WHERE s.id = $1 AND s.edicion_id = $2 AND s.activo AND c.activa`,
      [sujetoId, edicionId],
    );
    if (!sujeto) {
      throw new ErrorConfiguracion("sujeto_no_corresponde", "El sujeto no pertenece a una comparsa activa de la edición.");
    }
    const { rowCount: especialidadValida } = await client.query(
      `SELECT 1 FROM especialidad e
         JOIN rubro_especialidad re ON re.especialidad_id = e.id AND re.rubro_version_id = $2
        WHERE e.id = $1 AND e.edicion_id = $3`,
      [especialidadId, rubroId, edicionId],
    );
    if (!especialidadValida) {
      throw new ErrorConfiguracion("especialidad_no_corresponde", "La especialidad no corresponde al rubro de la edición.");
    }
    const { rows: [fila] } = await client.query(
      `INSERT INTO fila_planilla (edicion_id, rubro_version_id, sujeto_id, especialidad_id, origen, orden)
       VALUES ($1, $2, $3, $4, 'MANUAL',
               COALESCE((SELECT max(orden) FROM fila_planilla
                          WHERE rubro_version_id = $2 AND especialidad_id = $4), 0) + 1)
       RETURNING id`,
      [edicionId, rubroId, sujetoId, especialidadId],
    );
    await registrarAuditoria(client, {
      actorId,
      edicionId,
      operacion: "nominacion_creada",
      entidadTipo: "fila_planilla",
      entidadId: fila.id,
    });
    const { rows: [creada] } = await client.query(
      `SELECT ${seleccionPlanilla} FROM fila_planilla o
         JOIN rubro_version rv ON rv.id = o.rubro_version_id
         LEFT JOIN rubro_version rv_padre ON rv_padre.id = rv.padre_id
         JOIN sujeto_evaluable s ON s.id = o.sujeto_id
         LEFT JOIN participante p ON p.id = s.participante_id
         JOIN comparsa c ON c.id = s.comparsa_id
         JOIN especialidad e ON e.id = o.especialidad_id
        WHERE o.id = $1`,
      [fila.id],
    );
    return filaAPlanilla(creada);
  });
}

function normalizarCandidatura(datos) {
  if (!datos || typeof datos !== "object" || Array.isArray(datos)) {
    throw new ErrorConfiguracion("candidatura_invalida", "La fila de candidatura no tiene un formato válido.");
  }
  const rubroIds = datos.rubroIds;
  if (!Array.isArray(rubroIds) || rubroIds.length > 100
      || rubroIds.some(id => typeof id !== "string" || !patronUuid.test(id))
      || new Set(rubroIds.map(id => id.toLowerCase())).size !== rubroIds.length) {
    throw new ErrorConfiguracion("candidatura_invalida", "Las competencias deben ser una lista válida y sin repetidos.");
  }
  const sujeto = datos?.sujeto;
  const tipos = new Set([
    "PERSONA", "PAREJA", "GRUPO", "TRAJE", "CARRO", "CARROZA_REINA",
    "BATERIA", "BANDA_MUSICAL", "TEMA_INEDITO",
  ]);
  if (sujeto?.sujetoId !== undefined) {
    if (typeof sujeto.sujetoId !== "string" || !patronUuid.test(sujeto.sujetoId)
        || Object.keys(sujeto).length !== 1 || !rubroIds.length) {
      throw new ErrorConfiguracion("candidatura_invalida", "La selección del sujeto existente no es válida.");
    }
    return {
      sujetoId: sujeto.sujetoId,
      sujetoTipo: null,
      persona: null,
      nombre: null,
      representacion: null,
      integrantes: [],
      rubroIds,
    };
  }
  if (!sujeto || !tipos.has(sujeto.tipoSujeto)) {
    throw new ErrorConfiguracion("candidatura_invalida", "Indicá un tipo de participante válido.");
  }
  rechazarDatosPersonalesNoPermitidos(sujeto);
  const representacion = sujeto.representacion == null ? null
    : typeof sujeto.representacion === "string" ? sujeto.representacion.trim() || null : undefined;
  if (representacion === undefined || (representacion && representacion.length > 1000)) {
    throw new ErrorConfiguracion("candidatura_invalida", "La representación debe ser texto de hasta 1000 caracteres.");
  }
  const cantidadIntegrantes = normalizarCantidadIntegrantes(sujeto.tipoSujeto, sujeto.cantidadIntegrantes);
  let persona = null;
  let nombre = null;
  if (sujeto.tipoSujeto === "PERSONA") {
    if (sujeto.participanteId !== undefined) {
      if (typeof sujeto.participanteId !== "string" || !patronUuid.test(sujeto.participanteId)) {
        throw new ErrorConfiguracion("candidatura_invalida", "Seleccioná una persona válida del padrón.");
      }
      persona = { id: sujeto.participanteId };
    } else {
      persona = {
        nombreCompleto: normalizarNombre(sujeto.nombreCompleto),
        esMenor: sujeto.esMenor === undefined ? false : normalizarBooleano(sujeto.esMenor, "candidatura_invalida"),
      };
    }
  } else {
    nombre = normalizarNombre(sujeto.nombre);
  }
  let integrantes = [];
  if (sujeto.tipoSujeto === "GRUPO" && sujeto.integrantes !== undefined) {
    if (!Array.isArray(sujeto.integrantes) || sujeto.integrantes.length > 100) {
      throw new ErrorConfiguracion("candidatura_invalida", "Los integrantes del grupo deben ser una lista de hasta 100 nombres.");
    }
    integrantes = sujeto.integrantes.map(normalizarNombre);
    if (integrantes.some(nombreIntegrante => !nombreIntegrante)
        || new Set(integrantes.map(n => n.toLocaleLowerCase("es"))).size !== integrantes.length) {
      throw new ErrorConfiguracion("candidatura_invalida", "Revisá los nombres de los integrantes: deben estar completos y sin repetidos.");
    }
  }
  return {
    sujetoTipo: sujeto.tipoSujeto,
    persona,
    nombre,
    representacion,
    cantidadIntegrantes,
    integrantes,
    rubroIds,
  };
}

// Reutiliza un participante existente de la misma comparsa (p. ej. cargado antes como integrante de grupo)
// para evitar duplicar identidades dentro de la comparsa.
async function buscarParticipanteEnComparsa(
  client,
  { edicionId, comparsaId, nombreCompleto, soloSinSujetoPersona = false },
) {
  const { rows: [existente] } = await client.query(
    `SELECT p.id
       FROM participante p
      WHERE p.edicion_id = $1
        AND p.activo
        AND lower(btrim(p.nombre_completo)) = lower(btrim($3))
        AND (
          EXISTS (
            SELECT 1 FROM sujeto_evaluable s
             WHERE s.edicion_id = p.edicion_id AND s.comparsa_id = $2 AND s.participante_id = p.id
          )
          OR EXISTS (
            SELECT 1
              FROM integrante_grupo ig
              JOIN sujeto_evaluable sg ON sg.id = ig.sujeto_id AND sg.edicion_id = ig.edicion_id
             WHERE ig.edicion_id = p.edicion_id AND sg.comparsa_id = $2 AND ig.participante_id = p.id
          )
        )
        AND (
          NOT $4::boolean
          OR NOT EXISTS (
            SELECT 1 FROM sujeto_evaluable sp
             WHERE sp.edicion_id = p.edicion_id AND sp.comparsa_id = $2 AND sp.participante_id = p.id
          )
        )
      ORDER BY p.id
      LIMIT 1`,
    [edicionId, comparsaId, nombreCompleto, soloSinSujetoPersona],
  );
  return existente?.id ?? null;
}

// Registra una fila del formulario tipo planilla de forma atómica:
// persona/sujeto, integrantes de grupo y nominaciones a varias competencias.
export async function registrarCandidatura(pool, { edicionId, versionId, comparsaId, actorId, datos }) {
  const candidatura = normalizarCandidatura(datos);
  return transaccion(pool, async client => {
    await exigirEdicion(client, edicionId, { proteger: true });
    const { rows: [edicion] } = await client.query(
      "SELECT version_motor FROM edicion WHERE id = $1",
      [edicionId],
    );
    const v23 = edicion?.version_motor === VERSION_MOTOR_2027_V2_3;
    await client.query(
      "SELECT id FROM version_reglamento WHERE id=$1 AND edicion_id=$2 FOR UPDATE",
      [versionId, edicionId],
    );
    await exigirVersionBorrador(client, edicionId, versionId);
    const { rows: [comparsa] } = await client.query(
      "SELECT id FROM comparsa WHERE id=$1 AND edicion_id=$2 AND activa FOR UPDATE",
      [comparsaId, edicionId],
    );
    if (!comparsa) throw new ErrorConfiguracion("comparsa_inexistente", "La comparsa no existe o está inactiva.");

    let sujetoExistente = null;
    if (candidatura.sujetoId) {
      const { rows: [existente] } = await client.query(
        `SELECT id,tipo_sujeto,participante_id,nombre,representacion
           FROM sujeto_evaluable
          WHERE id=$1 AND edicion_id=$2 AND comparsa_id=$3 AND activo FOR UPDATE`,
        [candidatura.sujetoId, edicionId, comparsaId],
      );
      if (!existente) {
        throw new ErrorConfiguracion("sujeto_no_corresponde", "El sujeto no pertenece a la comparsa seleccionada.");
      }
      sujetoExistente = existente;
      candidatura.sujetoTipo = existente.tipo_sujeto;
    }
    let rubros = [];
    if (!candidatura.rubroIds.length && !candidatura.sujetoId) {
      const { rowCount } = await client.query(
        `SELECT 1 FROM rubro_version rv
          WHERE rv.version_id=$1 AND rv.edicion_id=$2 AND rv.tipo_sujeto=$3
            AND (rv.tipo_rubro='NOMINATIVO' OR rv.tipo_rubro IS NULL)
            AND rv.tipo_sujeto NOT IN ('PERSONA','PAREJA','GRUPO','TRAJE')
            AND NOT EXISTS (SELECT 1 FROM rubro_version h WHERE h.padre_id=rv.id)
          LIMIT 1`,
        [versionId, edicionId, candidatura.sujetoTipo],
      );
      if (!rowCount) {
        throw new ErrorConfiguracion("candidatura_invalida", "Seleccioná al menos una competencia para esta fila.");
      }
    }
    if (candidatura.rubroIds.length) {
      const { rows } = await client.query(
        `SELECT rv.id, rv.codigo, rv.tipo_sujeto, rv.tipo_rubro,
                array_remove(array_agg(DISTINCT re.especialidad_id), NULL) AS especialidad_ids,
                EXISTS (SELECT 1 FROM rubro_version h WHERE h.padre_id=rv.id) AS tiene_hijos
           FROM rubro_version rv
           LEFT JOIN rubro_especialidad re ON re.rubro_version_id=rv.id
          WHERE rv.id=ANY($1::uuid[]) AND rv.version_id=$2 AND rv.edicion_id=$3
          GROUP BY rv.id ORDER BY rv.orden`,
        [candidatura.rubroIds, versionId, edicionId],
      );
      if (rows.length !== candidatura.rubroIds.length) {
        throw new ErrorConfiguracion("rubros_fuera_de_contexto", "Una o más competencias no pertenecen al borrador actual.");
      }
      rubros = rows;
      const admiteNominacion = candidatura.sujetoTipo === "PERSONA"
        || candidatura.sujetoTipo === "PAREJA"
        || candidatura.sujetoTipo === "GRUPO"
        || candidatura.sujetoTipo === "TRAJE";
      for (const rubro of rows) {
        if (rubro.tipo_sujeto !== candidatura.sujetoTipo || rubro.tiene_hijos
            || !(rubro.tipo_rubro === "ALEATORIO"
              || (admiteNominacion && ["NOMINATIVO", null].includes(rubro.tipo_rubro)))) {
          throw new ErrorConfiguracion("rubro_no_nominable", "Una competencia seleccionada no admite este tipo de nominación.");
        }
        if (!rubro.especialidad_ids.length) {
          throw new ErrorConfiguracion("rubro_sin_especialidad", "Asigná una especialidad a cada competencia antes de cargar participantes.");
        }
      }
    }

    let participanteId = sujetoExistente?.participante_id ?? candidatura.persona?.id ?? null;
    if (candidatura.persona && !participanteId) {
      participanteId = await buscarParticipanteEnComparsa(client, {
        edicionId,
        comparsaId,
        nombreCompleto: candidatura.persona.nombreCompleto,
        soloSinSujetoPersona: true,
      });
    }
    if (candidatura.persona && !participanteId) {
      const { rows: [participante] } = await client.query(
        `INSERT INTO participante (edicion_id,nombre_completo,es_menor)
         VALUES ($1,$2,$3) RETURNING id`,
        [edicionId, candidatura.persona.nombreCompleto, candidatura.persona.esMenor],
      );
      participanteId = participante.id;
      await registrarAuditoria(client, {
        actorId, edicionId, operacion: "participante_creado",
        entidadTipo: "participante", entidadId: participanteId,
      });
    } else if (participanteId) {
      const { rowCount } = await client.query(
        "SELECT 1 FROM participante WHERE id=$1 AND edicion_id=$2 AND activo FOR SHARE",
        [participanteId, edicionId],
      );
      if (!rowCount) throw new ErrorConfiguracion("participante_inexistente", "La persona seleccionada no está activa en el padrón.");
    }

    let cantidadIntegrantesFinal = candidatura.cantidadIntegrantes ?? null;
    if (v23 && !sujetoExistente) {
      if (candidatura.sujetoTipo === "PAREJA") {
        cantidadIntegrantesFinal = normalizarCantidadIntegrantes("PAREJA", candidatura.cantidadIntegrantes, { obligatorio: true });
      } else if (candidatura.sujetoTipo === "GRUPO") {
        cantidadIntegrantesFinal = normalizarCantidadIntegrantes("GRUPO", candidatura.cantidadIntegrantes, { obligatorio: true });
        if (rubros.some((r) => RUBROS_GRUPO_MINIMO_5.has(r.codigo)) && cantidadIntegrantesFinal < 5) {
          throw new ErrorConfiguracion(
            "cantidad_integrantes_invalida",
            "Comisión de Frente y los grupos de pasistas requieren al menos 5 integrantes.",
          );
        }
      }
    }

    const sujeto = sujetoExistente ?? (await client.query(
      `INSERT INTO sujeto_evaluable
        (edicion_id,comparsa_id,tipo_sujeto,participante_id,nombre,representacion,cantidad_integrantes)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       RETURNING id,tipo_sujeto,participante_id,nombre,representacion,cantidad_integrantes`,
      [edicionId, comparsaId, candidatura.sujetoTipo, participanteId, candidatura.nombre,
        candidatura.representacion, cantidadIntegrantesFinal],
    )).rows[0];
    let participanteNombre = null;
    if (participanteId) {
      const { rows: [participante] } = await client.query(
        "SELECT nombre_completo FROM participante WHERE id=$1 AND edicion_id=$2",
        [participanteId, edicionId],
      );
      participanteNombre = participante.nombre_completo;
    }
    if (!sujetoExistente) {
      await registrarAuditoria(client, {
        actorId, edicionId, operacion: "sujeto_creado",
        entidadTipo: "sujeto_evaluable", entidadId: sujeto.id,
      });
    }
    for (const nombreIntegrante of candidatura.integrantes) {
      let integranteId = await buscarParticipanteEnComparsa(client, {
        edicionId,
        comparsaId,
        nombreCompleto: nombreIntegrante,
        soloSinSujetoPersona: false,
      });
      if (!integranteId) {
        const { rows: [integrante] } = await client.query(
          `INSERT INTO participante (edicion_id,nombre_completo) VALUES ($1,$2) RETURNING id`,
          [edicionId, nombreIntegrante],
        );
        integranteId = integrante.id;
        await registrarAuditoria(client, {
          actorId, edicionId, operacion: "participante_creado",
          entidadTipo: "participante", entidadId: integranteId,
        });
      }
      await client.query(
        "INSERT INTO integrante_grupo (edicion_id,sujeto_id,participante_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",
        [edicionId, sujeto.id, integranteId],
      );
      await registrarAuditoria(client, {
        actorId, edicionId, operacion: "integrante_grupo_agregado",
        entidadTipo: "sujeto_evaluable", entidadId: sujeto.id,
      });
    }

    let filasCreadas = 0;
    for (const rubro of rubros) {
      for (const especialidadId of rubro.especialidad_ids) {
        const { rows: [fila] } = await client.query(
          `INSERT INTO fila_planilla (edicion_id,rubro_version_id,sujeto_id,especialidad_id,origen,orden)
           VALUES ($1,$2,$3,$4,'MANUAL',
             COALESCE((SELECT max(orden) FROM fila_planilla WHERE rubro_version_id=$2 AND especialidad_id=$4),0)+1)
           RETURNING id`,
          [edicionId, rubro.id, sujeto.id, especialidadId],
        );
        await registrarAuditoria(client, {
          actorId, edicionId, operacion: "nominacion_creada",
          entidadTipo: "fila_planilla", entidadId: fila.id,
        });
        filasCreadas += 1;
      }
    }
    return {
      sujeto: {
        id: sujeto.id, tipoSujeto: sujeto.tipo_sujeto,
        participanteId: sujeto.participante_id, participanteNombre, nombre: sujeto.nombre,
        representacion: sujeto.representacion,
        cantidadIntegrantes: sujeto.cantidad_integrantes ?? null,
      },
      nominaciones: rubros.map(r => r.id),
      filasCreadas,
    };
  });
}

// Una casilla puede abarcar varios subrubros y especialidades. Se guardan juntos.
export async function guardarParticipacion(pool, { edicionId, versionId, actorId, datos }) {
  const { filaIds, excluida } = datos ?? {};
  if (!Array.isArray(filaIds) || !filaIds.length || filaIds.length > 1000
      || filaIds.some(id => typeof id !== "string" || !patronUuid.test(id))
      || typeof excluida !== "boolean") {
    throw new ErrorConfiguracion("participacion_invalida", "Indicá filas válidas y si deben excluirse.");
  }
  return transaccion(pool, async client => {
    await client.query("SELECT id FROM version_reglamento WHERE id=$1 AND edicion_id=$2 FOR UPDATE", [versionId, edicionId]);
    await exigirVersionBorrador(client, edicionId, versionId);
    const { rows } = await client.query(
      `SELECT f.id FROM fila_planilla f JOIN rubro_version r ON r.id=f.rubro_version_id
        WHERE r.version_id=$1 AND f.edicion_id=$2 AND f.id=ANY($3::uuid[])
        ORDER BY f.id FOR UPDATE OF f`, [versionId, edicionId, filaIds],
    );
    if (rows.length !== filaIds.length) {
      throw new ErrorConfiguracion("filas_fuera_de_contexto", "La planilla cambió. Volvé a cargar la participación.");
    }
    const cambios = await client.query(
      `UPDATE fila_planilla SET excluida=$1 WHERE id=ANY($2::uuid[]) AND excluida<>$1 RETURNING id`,
      [excluida, filaIds],
    );
    for (const fila of cambios.rows) {
      await registrarAuditoria(client, {
        actorId, edicionId, operacion: "fila_planilla_actualizada", entidadTipo: "fila_planilla", entidadId: fila.id,
      });
    }
    return { actualizadas: cambios.rowCount };
  });
}

// Nunca se borra una fila generada: se excluye. La condición evaluable se hereda del rubro.
export async function actualizarFilaPlanilla(pool, { edicionId, versionId, filaId, actorId, datos }) {
  const cambios = {};
  if (datos?.excluida !== undefined) cambios.excluida = normalizarBooleano(datos.excluida, "excluida_invalida");
  if (datos?.evaluable !== undefined) throw new ErrorConfiguracion("evaluable_por_rubro", "La condición evaluable se configura en el rubro.");
  if (Object.keys(cambios).length === 0) {
    throw new ErrorConfiguracion("sin_cambios", "No se recibió ningún campo para actualizar.");
  }

  return transaccion(pool, async (client) => {
    await exigirVersion(client, edicionId, versionId);
    const { rows: [fila] } = await client.query(
      `SELECT o.origen, v.estado FROM fila_planilla o
         JOIN rubro_version rv ON rv.id = o.rubro_version_id
         JOIN version_reglamento v ON v.id = rv.version_id
        WHERE o.id = $1 AND o.edicion_id = $2 AND v.id = $3`,
      [filaId, edicionId, versionId],
    );
    if (!fila) {
      throw new ErrorConfiguracion("fila_inexistente", "La fila de planilla no existe en la versión.");
    }
    // H11: con la versión publicada solo cambian las nominaciones manuales, no las filas generadas.
    if (fila.origen === "GENERADA" && fila.estado !== "BORRADOR") {
      throw new ErrorConfiguracion("version_no_borrador", "La versión ya no está en borrador y no admite cambios.");
    }
    const columnas = Object.keys(cambios);
    const asignaciones = columnas.map((columna, indice) => `${columna} = $${indice + 1}`);
    const valores = columnas.map((columna) => cambios[columna]);
    const { rowCount } = await client.query(
      `UPDATE fila_planilla o SET ${asignaciones.join(", ")}
         FROM rubro_version rv
        WHERE o.id = $${columnas.length + 1} AND o.edicion_id = $${columnas.length + 2}
          AND rv.id = o.rubro_version_id AND rv.version_id = $${columnas.length + 3}`,
      [...valores, filaId, edicionId, versionId],
    );
    if (rowCount === 0) {
      throw new ErrorConfiguracion("fila_inexistente", "La fila de planilla no existe en la versión.");
    }
    await registrarAuditoria(client, {
      actorId,
      edicionId,
      operacion: "fila_planilla_actualizada",
      entidadTipo: "fila_planilla",
      entidadId: filaId,
    });
    const { rows: [actualizada] } = await client.query(
      `SELECT ${seleccionPlanilla} FROM fila_planilla o
         JOIN rubro_version rv ON rv.id = o.rubro_version_id
         LEFT JOIN rubro_version rv_padre ON rv_padre.id = rv.padre_id
         JOIN sujeto_evaluable s ON s.id = o.sujeto_id
         LEFT JOIN participante p ON p.id = s.participante_id
         JOIN comparsa c ON c.id = s.comparsa_id
         JOIN especialidad e ON e.id = o.especialidad_id
        WHERE o.id = $1`,
      [filaId],
    );
    return filaAPlanilla(actualizada);
  });
}

// Borra una nominación manual. Las filas generadas no se borran: se excluyen.
export async function eliminarNominacion(pool, { edicionId, versionId, filaId, actorId }) {
  await transaccion(pool, async (client) => {
    await exigirVersion(client, edicionId, versionId);
    const { rows } = await client.query(
      `SELECT o.origen FROM fila_planilla o
         JOIN rubro_version rv ON rv.id = o.rubro_version_id
        WHERE o.id = $1 AND o.edicion_id = $2 AND rv.version_id = $3`,
      [filaId, edicionId, versionId],
    );
    if (rows.length === 0) {
      throw new ErrorConfiguracion("fila_inexistente", "La fila de planilla no existe en la versión.");
    }
    if (rows[0].origen !== "MANUAL") {
      throw new ErrorConfiguracion("solo_manual_se_borra", "Una fila generada se excluye, no se borra.");
    }
    await client.query("DELETE FROM fila_planilla WHERE id = $1", [filaId]);
    await registrarAuditoria(client, {
      actorId,
      operacion: "nominacion_eliminada",
      edicionId,
      entidadTipo: "fila_planilla",
      entidadId: filaId,
    });
  });
}
