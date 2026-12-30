// Sustituciones justificadas de participantes por jornada y rubro (P4).
// Administración registra la sustitución en jornadas en DRAFT (C5) solo para PERSONA (C2);
// el Escribano supervisa sin modificar el padrón histórico ni desbloquear votos.

import { ErrorConfiguracion, exigirEdicion } from "../../shared/configuracion.js";

const PATRON_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function uuidObligatorio(valor, mensaje) {
  if (typeof valor !== "string" || !PATRON_UUID.test(valor.trim())) {
    throw new ErrorConfiguracion("sustitucion_invalida", mensaje);
  }
  return valor.trim().toLowerCase();
}

function uuidOpcional(valor, mensaje) {
  if (valor === undefined || valor === null || valor === "") return null;
  return uuidObligatorio(valor, mensaje);
}

function textoObligatorio(valor, maximo, mensaje) {
  if (typeof valor !== "string") {
    throw new ErrorConfiguracion("sustitucion_invalida", mensaje);
  }
  const limpio = valor.trim();
  if (!limpio || limpio.length > maximo) {
    throw new ErrorConfiguracion("sustitucion_invalida", mensaje);
  }
  return limpio;
}

function textoOpcional(valor, maximo, mensaje) {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== "string") {
    throw new ErrorConfiguracion("sustitucion_invalida", mensaje);
  }
  const limpio = valor.trim();
  if (limpio === "") return null;
  if (limpio.length > maximo) {
    throw new ErrorConfiguracion("sustitucion_invalida", mensaje);
  }
  return limpio;
}

function filaASustitucion(fila) {
  return {
    id: fila.id,
    edicionId: fila.edicion_id,
    nocheId: fila.noche_id,
    nocheNombre: fila.noche_nombre ?? null,
    nocheOrden: fila.noche_orden ?? null,
    comparsaId: fila.comparsa_id,
    comparsaNombre: fila.comparsa_nombre ?? null,
    rubroVersionId: fila.rubro_version_id,
    rubroCodigo: fila.rubro_codigo ?? null,
    rubroNombre: fila.rubro_nombre ?? null,
    titularSujetoId: fila.titular_sujeto_id,
    titularNombre: fila.titular_nombre ?? null,
    sustitutoSujetoId: fila.sustituto_sujeto_id ?? null,
    sustitutoNombre: fila.sustituto_nombre,
    motivo: fila.motivo,
    respaldo: fila.respaldo,
    registradoPor: fila.registrado_por,
    registradoEn: fila.registrado_en.toISOString(),
    supervisadoPor: fila.supervisado_por ?? null,
    supervisadoEn: fila.supervisado_en ? fila.supervisado_en.toISOString() : null,
    observacionEscribano: fila.observacion_escribano ?? null,
  };
}

function traducirErrorSustitucion(error) {
  const mensaje = error.message ?? "";
  if (error.code === "23505") {
    return new ErrorConfiguracion(
      "sustitucion_duplicada",
      "Ya existe una sustitución registrada para ese titular, rubro y jornada.",
    );
  }
  if (error.code === "23514") {
    if (mensaje.includes("SUSTITUCION_NOCHE_NO_DRAFT")) {
      return new ErrorConfiguracion(
        "sustitucion_noche_no_draft",
        "Solo se registran sustituciones en jornadas competitivas en borrador (antes de abrir la planilla; C5).",
      );
    }
    if (mensaje.includes("SUSTITUCION_SOLO_PERSONA")) {
      return new ErrorConfiguracion(
        "sustitucion_solo_persona",
        "Solo se registran sustituciones individuales sobre sujetos de tipo PERSONA (C2).",
      );
    }
    if (mensaje.includes("SUSTITUCION_NOCHE_INVALIDA")) {
      return new ErrorConfiguracion("noche_inexistente", "La jornada no existe en la edición.");
    }
    if (mensaje.includes("EDICION_CERRADA")) {
      return new ErrorConfiguracion("edicion_cerrada", "La edición ya cerró su votación.");
    }
    if (mensaje.includes("EDICION_RETIRADA")) {
      return new ErrorConfiguracion("edicion_retirada", "La edición retirada es de solo lectura.");
    }
    if (mensaje.includes("SUSTITUCION_INMODIFICABLE")) {
      return new ErrorConfiguracion("sustitucion_ya_supervisada", "La sustitución no admite modificaciones.");
    }
  }
  if (error.code === "23503") {
    return new ErrorConfiguracion("referencia_inexistente", "Alguna referencia no existe en la edición.");
  }
  return error;
}

const seleccionSustitucion = `
  sp.id, sp.edicion_id, sp.noche_id, n.nombre AS noche_nombre, n.orden AS noche_orden,
  sp.comparsa_id, c.nombre AS comparsa_nombre,
  sp.rubro_version_id, rv.codigo AS rubro_codigo, rv.nombre AS rubro_nombre,
  sp.titular_sujeto_id, COALESCE(p.nombre_completo, s.nombre) AS titular_nombre,
  sp.sustituto_sujeto_id, sp.sustituto_nombre, sp.motivo, sp.respaldo,
  sp.registrado_por, sp.registrado_en, sp.supervisado_por, sp.supervisado_en,
  sp.observacion_escribano
`;

async function leerSustitucion(client, edicionId, sustitucionId) {
  const { rows: [fila] } = await client.query(
    `SELECT ${seleccionSustitucion}
       FROM sustitucion_participante sp
       JOIN noche n ON n.id = sp.noche_id
       JOIN comparsa c ON c.id = sp.comparsa_id
       JOIN rubro_version rv ON rv.id = sp.rubro_version_id
       JOIN sujeto_evaluable s ON s.id = sp.titular_sujeto_id
       LEFT JOIN participante p ON p.id = s.participante_id
      WHERE sp.edicion_id = $1 AND sp.id = $2`,
    [edicionId, sustitucionId],
  );
  return fila ? filaASustitucion(fila) : null;
}

export async function listarSustitucionesParticipante(pool, { edicionId, nocheId }) {
  await exigirEdicion(pool, edicionId);
  const nocheFiltro = nocheId !== undefined && nocheId !== null && nocheId !== ""
    ? uuidObligatorio(nocheId, "La jornada indicada no es válida.")
    : null;
  const params = nocheFiltro ? [edicionId, nocheFiltro] : [edicionId];
  const { rows } = await pool.query(
    `SELECT ${seleccionSustitucion}
       FROM sustitucion_participante sp
       JOIN noche n ON n.id = sp.noche_id
       JOIN comparsa c ON c.id = sp.comparsa_id
       JOIN rubro_version rv ON rv.id = sp.rubro_version_id
       JOIN sujeto_evaluable s ON s.id = sp.titular_sujeto_id
       LEFT JOIN participante p ON p.id = s.participante_id
      WHERE sp.edicion_id = $1
        ${nocheFiltro ? "AND sp.noche_id = $2" : ""}
      ORDER BY n.orden ASC, c.nombre ASC, rv.orden ASC, sp.registrado_en ASC`,
    params,
  );
  return { items: rows.map(filaASustitucion) };
}

export async function registrarSustitucionParticipante(pool, { edicionId, actorId, datos }) {
  const nocheId = uuidObligatorio(datos?.nocheId, "La jornada es obligatoria.");
  const comparsaId = uuidObligatorio(datos?.comparsaId, "La comparsa es obligatoria.");
  const rubroVersionId = uuidObligatorio(datos?.rubroVersionId, "El rubro es obligatorio.");
  const titularSujetoId = uuidObligatorio(datos?.titularSujetoId, "El titular es obligatorio.");
  const sustitutoSujetoId = uuidOpcional(datos?.sustitutoSujetoId, "El sustituto debe ser un identificador válido.");
  const sustitutoNombre = textoObligatorio(datos?.sustitutoNombre, 200, "El nombre del sustituto es obligatorio (máximo 200 caracteres).");
  const motivo = textoObligatorio(datos?.motivo, 1000, "El motivo es obligatorio (máximo 1000 caracteres).");
  const respaldo = textoObligatorio(datos?.respaldo, 500, "La referencia de respaldo es obligatoria (máximo 500 caracteres).");

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [titular] } = await client.query(
      "SELECT tipo_sujeto FROM sujeto_evaluable WHERE id = $1 AND edicion_id = $2 AND comparsa_id = $3",
      [titularSujetoId, edicionId, comparsaId],
    );
    if (!titular) {
      throw new ErrorConfiguracion("sujeto_inexistente", "El titular no existe en la comparsa indicada.");
    }
    if (titular.tipo_sujeto !== "PERSONA") {
      throw new ErrorConfiguracion(
        "sustitucion_solo_persona",
        "Solo se registran sustituciones individuales sobre sujetos de tipo PERSONA (C2).",
      );
    }
    const { rowCount: nominado } = await client.query(
      `SELECT 1 FROM fila_planilla
        WHERE edicion_id = $1 AND rubro_version_id = $2 AND sujeto_id = $3 AND NOT excluida
        LIMIT 1`,
      [edicionId, rubroVersionId, titularSujetoId],
    );
    if (!nominado) {
      throw new ErrorConfiguracion(
        "sustitucion_titular_no_nominado",
        "El titular no tiene una fila activa en ese rubro para la edición.",
      );
    }

    const { rows: [creada] } = await client.query(
      `INSERT INTO sustitucion_participante
         (edicion_id, noche_id, comparsa_id, rubro_version_id, titular_sujeto_id,
          sustituto_sujeto_id, sustituto_nombre, motivo, respaldo, registrado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [edicionId, nocheId, comparsaId, rubroVersionId, titularSujetoId,
        sustitutoSujetoId, sustitutoNombre, motivo, respaldo, actorId],
    );
    const hidratada = await leerSustitucion(client, edicionId, creada.id);
    await client.query("COMMIT");
    return hidratada;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw traducirErrorSustitucion(error);
  } finally {
    client.release();
  }
}

export async function supervisarSustitucionParticipante(pool, { edicionId, sustitucionId, actorId, datos }) {
  const observacionEscribano = textoOpcional(
    datos?.observacionEscribano,
    1000,
    "La observación del Escribano no puede superar 1000 caracteres.",
  );

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [actual] } = await client.query(
      `SELECT id, supervisado_por, observacion_escribano
         FROM sustitucion_participante
        WHERE id = $1 AND edicion_id = $2
        FOR UPDATE`,
      [sustitucionId, edicionId],
    );
    if (!actual) {
      throw new ErrorConfiguracion("sustitucion_inexistente", "La sustitución no existe en la edición.");
    }
    if (actual.supervisado_por !== null) {
      if ((actual.observacion_escribano ?? null) === observacionEscribano) {
        const hidratada = await leerSustitucion(client, edicionId, sustitucionId);
        await client.query("COMMIT");
        return hidratada;
      }
      throw new ErrorConfiguracion(
        "sustitucion_ya_supervisada",
        "La sustitución ya fue supervisada anteriormente.",
      );
    }

    await client.query(
      `UPDATE sustitucion_participante
          SET supervisado_por = $2,
              observacion_escribano = $3
        WHERE id = $1`,
      [sustitucionId, actorId, observacionEscribano],
    );
    const hidratada = await leerSustitucion(client, edicionId, sustitucionId);
    await client.query("COMMIT");
    return hidratada;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw traducirErrorSustitucion(error);
  } finally {
    client.release();
  }
}
