import { registrarAuditoria } from "../../shared/auditoria.js";
import {
  ErrorConfiguracion,
  exigirEdicion,
  normalizarBooleano,
  normalizarNombre,
  normalizarOrden,
} from "../../shared/configuracion.js";
import { reglasDeVersion } from "../../shared/version-reglas.js";

export { ErrorConfiguracion, exigirEdicion, normalizarBooleano, normalizarNombre, normalizarOrden };
// Configuración administrativa de una edición: noches y especialidades.
// La API es la autoridad funcional; la base valida integridad y congelación.
// Las operaciones sensibles se registran en `auditoria` dentro de la misma transacción.

const tiposDeNoche = new Set(["COMPETENCIA", "PREMIACION"]);

function normalizarCodigo(codigo) {
  const limpio = typeof codigo === "string" ? codigo.trim() : "";
  if (limpio === "") {
    throw new ErrorConfiguracion("codigo_invalido", "El código es obligatorio.");
  }
  return limpio;
}

// Fecha de calendario en formato YYYY-MM-DD, o null para dejarla sin definir.
function normalizarFecha(fecha) {
  if (fecha === undefined || fecha === null) return null;
  if (typeof fecha !== "string") {
    throw new ErrorConfiguracion("fecha_invalida", "La fecha debe tener el formato AAAA-MM-DD.");
  }
  const texto = fecha.trim();
  if (texto === "") return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) {
    throw new ErrorConfiguracion("fecha_invalida", "La fecha debe tener el formato AAAA-MM-DD.");
  }
  const [anio, mes, dia] = texto.split("-").map(Number);
  const comprobacion = new Date(Date.UTC(anio, mes - 1, dia));
  if (
    anio < 1 ||
    comprobacion.getUTCFullYear() !== anio ||
    comprobacion.getUTCMonth() !== mes - 1 ||
    comprobacion.getUTCDate() !== dia
  ) {
    throw new ErrorConfiguracion("fecha_invalida", "La fecha no existe en el calendario.");
  }
  return texto;
}

function normalizarTipo(tipo) {
  if (!tiposDeNoche.has(tipo)) {
    throw new ErrorConfiguracion("tipo_invalido", "El tipo de noche no es válido.");
  }
  return tipo;
}

function normalizarCuentaParaPuntaje(valor) {
  if (valor === undefined) return true;
  const booleano = normalizarBooleano(valor, "cuenta_para_puntaje_invalido");
  if (!booleano) {
    throw new ErrorConfiguracion("cuenta_para_puntaje_invalido", "Todas las noches cuentan para puntaje.");
  }
  return true;
}

// Devuelve true si la edición tiene alguna noche que ya no está en DRAFT.
// El bloqueo FOR SHARE serializa la comprobación con una apertura concurrente.
async function padronCongelado(client, edicionId) {
  await client.query("SELECT 1 FROM noche WHERE edicion_id = $1 ORDER BY id FOR SHARE", [edicionId]);
  const { rows } = await client.query(
    "SELECT 1 FROM noche WHERE edicion_id = $1 AND estado <> 'DRAFT' LIMIT 1",
    [edicionId],
  );
  return rows.length > 0;
}


function filaANoche(fila) {
  return {
    id: fila.id,
    edicionId: fila.edicion_id,
    orden: fila.orden,
    nombre: fila.nombre,
    fecha: fila.fecha,
    tipo: fila.tipo,
    cuentaParaPuntaje: fila.cuenta_para_puntaje,
    estado: fila.estado,
    abiertaEn: fila.abierta_en?.toISOString() ?? null,
    cerradaEn: fila.cerrada_en?.toISOString() ?? null,
    suspendidaEn: fila.suspendida_en?.toISOString() ?? null,
    motivoSuspension: fila.motivo_suspension ?? null,
    referenciaActaSuspension: fila.referencia_acta_suspension ?? null,
  };
}

function filaAEspecialidad(fila) {
  return {
    id: fila.id,
    edicionId: fila.edicion_id,
    nombre: fila.nombre,
    codigo: fila.codigo,
    orden: fila.orden,
    activa: fila.activa,
  };
}

// ---------------------------------------------------------------------------
// Noches
// ---------------------------------------------------------------------------

export async function listarNoches(pool, edicionId) {
  await exigirEdicion(pool, edicionId);
  const { rows } = await pool.query(
    `SELECT id, edicion_id, orden, nombre, fecha::text AS fecha, tipo,
            cuenta_para_puntaje, estado, abierta_en, cerrada_en,
            suspendida_en, motivo_suspension, referencia_acta_suspension
       FROM noche
      WHERE edicion_id = $1
      ORDER BY orden`,
    [edicionId],
  );
  return { items: rows.map(filaANoche) };
}

async function leerReglasEdicion(client, edicionId) {
  const { rows: [edicion] } = await client.query(
    "SELECT estado, version_motor FROM edicion WHERE id = $1 FOR KEY SHARE",
    [edicionId],
  );
  return edicion;
}

async function validarReglasCalendarioV23(client, { edicionId, tipo, excluirNocheId = null }) {
  const edicion = await leerReglasEdicion(client, edicionId);
  if (!edicion || !reglasDeVersion(edicion.version_motor).requiereTresJornadasCompetitivas) {
    return;
  }
  if (tipo === "PREMIACION") {
    throw new ErrorConfiguracion(
      "premiacion_no_admitida",
      "La versión Goya 2027 V2.3 no admite jornadas de premiación.",
    );
  }
  if (tipo === "COMPETENCIA") {
    const { rows: [{ total }] } = await client.query(
      `SELECT count(*)::int AS total
         FROM noche
        WHERE edicion_id = $1 AND tipo = 'COMPETENCIA'
          AND ($2::uuid IS NULL OR id <> $2::uuid)`,
      [edicionId, excluirNocheId],
    );
    if (total >= 3) {
      throw new ErrorConfiguracion(
        "limite_noches_competitivas",
        "La versión Goya 2027 V2.3 admite como máximo 3 jornadas competitivas.",
      );
    }
  }
}

// Crea una noche en DRAFT. Se admite tanto en CONFIGURING como en OPEN.
export async function crearNoche(pool, { edicionId, actorId, datos }) {
  const nombre = normalizarNombre(datos?.nombre);
  const orden = normalizarOrden(datos?.orden);
  const fecha = normalizarFecha(datos?.fecha);
  const tipo = normalizarTipo(datos?.tipo);
  const cuentaParaPuntaje = normalizarCuentaParaPuntaje(datos?.cuentaParaPuntaje);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await exigirEdicion(client, edicionId, { proteger: true });
    await validarReglasCalendarioV23(client, { edicionId, tipo });
    const { rows: [noche] } = await client.query(
      `INSERT INTO noche (edicion_id, orden, nombre, fecha, tipo, cuenta_para_puntaje)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, edicion_id, orden, nombre, fecha::text AS fecha, tipo,
                 cuenta_para_puntaje, estado, abierta_en, cerrada_en,
                 suspendida_en, motivo_suspension, referencia_acta_suspension`,
      [edicionId, orden, nombre, fecha, tipo, cuentaParaPuntaje],
    );
    await registrarAuditoria(client, {
      actorId,
      edicionId,
      operacion: "noche_creada",
      entidadTipo: "noche",
      entidadId: noche.id,
    });
    await client.query("COMMIT");
    return filaANoche(noche);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error.code === "23505") {
      throw new ErrorConfiguracion("orden_existente", "Ya existe una noche con ese orden en la edición.");
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function actualizarNoche(pool, { edicionId, nocheId, actorId, datos }) {
  const cambios = {};
  if (Object.hasOwn(datos ?? {}, "nombre")) cambios.nombre = normalizarNombre(datos.nombre);
  if (Object.hasOwn(datos ?? {}, "orden")) cambios.orden = normalizarOrden(datos.orden);
  if (Object.hasOwn(datos ?? {}, "fecha")) cambios.fecha = normalizarFecha(datos.fecha);
  if (Object.hasOwn(datos ?? {}, "tipo")) cambios.tipo = normalizarTipo(datos.tipo);
  if (Object.hasOwn(datos ?? {}, "cuentaParaPuntaje")) {
    cambios.cuenta_para_puntaje = normalizarCuentaParaPuntaje(datos.cuentaParaPuntaje);
  }
  if (Object.keys(cambios).length === 0) {
    throw new ErrorConfiguracion("sin_cambios", "No se recibió ningún campo para actualizar.");
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `SELECT id, estado, tipo FROM noche WHERE id = $1 AND edicion_id = $2 FOR UPDATE`,
      [nocheId, edicionId],
    );
    if (rows.length === 0) {
      throw new ErrorConfiguracion("noche_inexistente", "La noche no existe en la edición.");
    }
    if (rows[0].estado !== "DRAFT") {
      throw new ErrorConfiguracion("noche_no_editable", "Solo se modifica una noche en DRAFT.");
    }
    if (cambios.tipo && cambios.tipo !== rows[0].tipo) {
      await validarReglasCalendarioV23(client, { edicionId, tipo: cambios.tipo, excluirNocheId: nocheId });
    }

    const columnas = Object.keys(cambios);
    const asignaciones = columnas.map((columna, indice) => `${columna} = $${indice + 1}`);
    const valores = columnas.map((columna) => cambios[columna]);
    const { rows: [noche] } = await client.query(
      `UPDATE noche
          SET ${asignaciones.join(", ")}
        WHERE id = $${columnas.length + 1} AND edicion_id = $${columnas.length + 2}
        RETURNING id, edicion_id, orden, nombre, fecha::text AS fecha, tipo,
                  cuenta_para_puntaje, estado, abierta_en, cerrada_en,
                  suspendida_en, motivo_suspension, referencia_acta_suspension`,
      [...valores, nocheId, edicionId],
    );
    await registrarAuditoria(client, {
      actorId,
      edicionId,
      operacion: "noche_actualizada",
      entidadTipo: "noche",
      entidadId: nocheId,
    });
    await client.query("COMMIT");
    return filaANoche(noche);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error.code === "23505") {
      throw new ErrorConfiguracion("orden_existente", "Ya existe una noche con ese orden en la edición.");
    }
    throw error;
  } finally {
    client.release();
  }
}

// Borra físicamente solo una noche en DRAFT sin asignaciones: son evidencia.
export async function eliminarNoche(pool, { edicionId, nocheId, actorId }) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `SELECT id, estado, tipo FROM noche WHERE id = $1 AND edicion_id = $2 FOR UPDATE`,
      [nocheId, edicionId],
    );
    if (rows.length === 0) {
      throw new ErrorConfiguracion("noche_inexistente", "La noche no existe en la edición.");
    }
    if (rows[0].estado !== "DRAFT") {
      throw new ErrorConfiguracion("noche_no_editable", "Solo se borra una noche en DRAFT.");
    }
    const edicion = await leerReglasEdicion(client, edicionId);
    if (edicion && reglasDeVersion(edicion.version_motor).requiereTresJornadasCompetitivas
        && rows[0].tipo === "COMPETENCIA" && edicion.estado === "OPEN") {
      throw new ErrorConfiguracion(
        "calendario_incompleto_2027",
        "La edición Goya 2027 V2.3 abierta requiere conservar sus 3 jornadas competitivas.",
      );
    }
    const { rows: dependencias } = await client.query(
      `SELECT 1 FROM asignacion_jurado WHERE noche_id = $1
       UNION ALL
       SELECT 1 FROM designacion_comisario WHERE noche_id = $1
       UNION ALL
       SELECT 1 FROM orden_presentacion WHERE noche_id = $1
       UNION ALL
       SELECT 1 FROM reporte_problema_jurado WHERE noche_id = $1
       LIMIT 1`,
      [nocheId],
    );
    if (dependencias.length > 0) {
      throw new ErrorConfiguracion(
        "noche_con_dependencias",
        "La noche tiene asignaciones, designaciones, orden de presentación o reportes asociados y no puede borrarse.",
      );
    }
    await client.query("DELETE FROM configuracion_planilla_noche_fila WHERE noche_id = $1", [nocheId]);
    await client.query("DELETE FROM configuracion_planilla_noche WHERE noche_id = $1", [nocheId]);
    await client.query("DELETE FROM noche WHERE id = $1 AND edicion_id = $2", [nocheId, edicionId]);
    await registrarAuditoria(client, {
      actorId,
      operacion: "noche_eliminada",
      edicionId,
      entidadTipo: "noche",
      entidadId: nocheId,
    });
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error.code === "23001" || error.code === "23503") {
      throw new ErrorConfiguracion(
        "noche_con_dependencias",
        "La noche tiene dependencias asociadas y no puede borrarse.",
      );
    }
    throw error;
  } finally {
    client.release();
  }
}

// ---------------------------------------------------------------------------
// Especialidades
// ---------------------------------------------------------------------------

export async function listarEspecialidades(pool, edicionId) {
  await exigirEdicion(pool, edicionId);
  const { rows } = await pool.query(
    `SELECT id, edicion_id, nombre, codigo, orden, activa
       FROM especialidad
      WHERE edicion_id = $1
      ORDER BY orden`,
    [edicionId],
  );
  return { items: rows.map(filaAEspecialidad) };
}

export async function crearEspecialidad(pool, { edicionId, actorId, datos }) {
  const nombre = normalizarNombre(datos?.nombre);
  const codigo = normalizarCodigo(datos?.codigo);
  const orden = normalizarOrden(datos?.orden);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Orden canónico de bloqueos: verificar existencia sin lock, luego noche FOR SHARE -> edición FOR KEY SHARE.
    await exigirEdicion(client, edicionId);
    if (await padronCongelado(client, edicionId)) {
      throw new ErrorConfiguracion("padron_congelado", "El padrón está congelado: hay una noche abierta.");
    }
    await exigirEdicion(client, edicionId, { proteger: true });
    const { rows: [especialidad] } = await client.query(
      `INSERT INTO especialidad (edicion_id, nombre, codigo, orden)
       VALUES ($1, $2, $3, $4)
       RETURNING id, edicion_id, nombre, codigo, orden, activa`,
      [edicionId, nombre, codigo, orden],
    );
    await registrarAuditoria(client, {
      actorId,
      edicionId,
      operacion: "especialidad_creada",
      entidadTipo: "especialidad",
      entidadId: especialidad.id,
    });
    await client.query("COMMIT");
    return filaAEspecialidad(especialidad);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error.code === "23505") {
      const campo = error.constraint?.includes("codigo") ? "codigo_existente" : "orden_existente";
      const mensaje =
        campo === "codigo_existente"
          ? "Ya existe una especialidad con ese código en la edición."
          : "Ya existe una especialidad con ese orden en la edición.";
      throw new ErrorConfiguracion(campo, mensaje);
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function actualizarEspecialidad(pool, { edicionId, especialidadId, actorId, datos }) {
  const cambios = {};
  if (Object.hasOwn(datos ?? {}, "nombre")) cambios.nombre = normalizarNombre(datos.nombre);
  if (Object.hasOwn(datos ?? {}, "codigo")) cambios.codigo = normalizarCodigo(datos.codigo);
  if (Object.hasOwn(datos ?? {}, "orden")) cambios.orden = normalizarOrden(datos.orden);
  if (Object.hasOwn(datos ?? {}, "activa")) cambios.activa = normalizarBooleano(datos.activa, "activa_invalida");
  if (Object.keys(cambios).length === 0) {
    throw new ErrorConfiguracion("sin_cambios", "No se recibió ningún campo para actualizar.");
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      "SELECT id FROM especialidad WHERE id = $1 AND edicion_id = $2 FOR UPDATE",
      [especialidadId, edicionId],
    );
    if (rows.length === 0) {
      throw new ErrorConfiguracion("especialidad_inexistente", "La especialidad no existe en la edición.");
    }
    if (await padronCongelado(client, edicionId)) {
      throw new ErrorConfiguracion("padron_congelado", "El padrón está congelado: hay una noche abierta.");
    }

    const columnas = Object.keys(cambios);
    const asignaciones = columnas.map((columna, indice) => `${columna} = $${indice + 1}`);
    const valores = columnas.map((columna) => cambios[columna]);
    const { rows: [especialidad] } = await client.query(
      `UPDATE especialidad
          SET ${asignaciones.join(", ")}
        WHERE id = $${columnas.length + 1} AND edicion_id = $${columnas.length + 2}
        RETURNING id, edicion_id, nombre, codigo, orden, activa`,
      [...valores, especialidadId, edicionId],
    );
    await registrarAuditoria(client, {
      actorId,
      edicionId,
      operacion: "especialidad_actualizada",
      entidadTipo: "especialidad",
      entidadId: especialidadId,
    });
    await client.query("COMMIT");
    return filaAEspecialidad(especialidad);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error.code === "23505") {
      const campo = error.constraint?.includes("codigo") ? "codigo_existente" : "orden_existente";
      const mensaje =
        campo === "codigo_existente"
          ? "Ya existe una especialidad con ese código en la edición."
          : "Ya existe una especialidad con ese orden en la edición.";
      throw new ErrorConfiguracion(campo, mensaje);
    }
    throw error;
  } finally {
    client.release();
  }
}

// Borra físicamente solo una especialidad sin asignaciones y con el padrón editable.
export async function eliminarEspecialidad(pool, { edicionId, especialidadId, actorId }) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      "SELECT id FROM especialidad WHERE id = $1 AND edicion_id = $2 FOR UPDATE",
      [especialidadId, edicionId],
    );
    if (rows.length === 0) {
      throw new ErrorConfiguracion("especialidad_inexistente", "La especialidad no existe en la edición.");
    }
    if (await padronCongelado(client, edicionId)) {
      throw new ErrorConfiguracion("padron_congelado", "El padrón está congelado: hay una noche abierta.");
    }
    const { rows: dependencias } = await client.query(
      "SELECT 1 FROM asignacion_jurado WHERE especialidad_id = $1 LIMIT 1",
      [especialidadId],
    );
    if (dependencias.length > 0) {
      throw new ErrorConfiguracion(
        "especialidad_con_dependencias",
        "La especialidad tiene asignaciones de jurado y no puede borrarse.",
      );
    }
    await client.query("DELETE FROM especialidad WHERE id = $1 AND edicion_id = $2", [
      especialidadId,
      edicionId,
    ]);
    await registrarAuditoria(client, {
      actorId,
      operacion: "especialidad_eliminada",
      edicionId,
      entidadTipo: "especialidad",
      entidadId: especialidadId,
    });
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error.code === "23001" || error.code === "23503") {
      throw new ErrorConfiguracion(
        "especialidad_con_dependencias",
        "La especialidad tiene dependencias y no puede borrarse.",
      );
    }
    throw error;
  } finally {
    client.release();
  }
}
