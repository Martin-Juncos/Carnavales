// Administración del padrón de una edición: comparsas, participantes, sujetos
// evaluables y orden de presentación por noche.
// La congelación y las reglas de integridad viven en la migración 0008; este
// módulo traduce sus violaciones a códigos de dominio y registra auditoría.

import { ErrorConfiguracion, exigirEdicion, normalizarBooleano, normalizarNombre, normalizarOrden } from "../../shared/configuracion.js";
import { registrarAuditoria } from "../../shared/auditoria.js";
import { VERSION_MOTOR_2027_V2_3 } from "../../shared/version-reglas.js";
import { listarOrdenPasadaEfectivo } from "./orden-pasada.js";

const categoriasDeComparsa = new Set(["PRIMERA", "AGRUPACION"]);
export const tiposDeSujeto = new Set([
  "PERSONA",
  "PAREJA",
  "GRUPO",
  "TRAJE",
  "CARRO",
  "CARROZA_REINA",
  "BATERIA",
  "BANDA_MUSICAL",
  "TEMA_INEDITO",
  "COMPARSA",
]);

const columnasComparsa = "id, edicion_id, nombre, categoria, activa, logo_data_url, color_primario";
const columnasParticipante = "id, edicion_id, nombre_completo, es_menor, activo";
const columnasSujeto = "id, edicion_id, comparsa_id, tipo_sujeto, participante_id, nombre, activo, representacion, cantidad_integrantes";
const largoMaximoRepresentacion = 1000;
const CAMPOS_PERSONALES_NO_PERMITIDOS = ["dni", "documento", "fechaNacimiento", "fecha_nacimiento"];

export function rechazarDatosPersonalesNoPermitidos(datos) {
  if (!datos || typeof datos !== "object") return;
  for (const campo of CAMPOS_PERSONALES_NO_PERMITIDOS) {
    if (Object.hasOwn(datos, campo) && datos[campo] !== undefined) {
      throw new ErrorConfiguracion(
        "datos_personales_no_permitidos",
        "El padrón solo registra participantes evaluados, sin DNI ni fecha de nacimiento.",
      );
    }
  }
}

export function normalizarCantidadIntegrantes(tipoSujeto, valor, { obligatorio = false } = {}) {
  if (tipoSujeto !== "PAREJA" && tipoSujeto !== "GRUPO") {
    if (valor !== undefined && valor !== null) {
      throw new ErrorConfiguracion(
        "cantidad_integrantes_invalida",
        "Solo una pareja o un grupo registra cantidad de integrantes.",
      );
    }
    return null;
  }
  if (tipoSujeto === "PAREJA") {
    if (valor === undefined || valor === null) return obligatorio ? 2 : null;
    if (!Number.isInteger(valor) || valor !== 2) {
      throw new ErrorConfiguracion(
        "cantidad_integrantes_invalida",
        "Una pareja debe registrar exactamente 2 integrantes.",
      );
    }
    return 2;
  }
  if (valor === undefined || valor === null) {
    if (obligatorio) {
      throw new ErrorConfiguracion(
        "cantidad_integrantes_invalida",
        "Indicá la cantidad de integrantes del grupo (entre 2 y 500).",
      );
    }
    return null;
  }
  if (!Number.isInteger(valor) || valor < 2 || valor > 500) {
    throw new ErrorConfiguracion(
      "cantidad_integrantes_invalida",
      "La cantidad de integrantes del grupo debe ser un entero entre 2 y 500.",
    );
  }
  return valor;
}

const PATRON_LOGO_DATA_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_LOGO_DATA_URL = 400000;
const PATRON_COLOR_PRIMARIO = /^#[0-9a-fA-F]{6}$/;
const PATRON_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function uuidEnCuerpo(valor, codigo, mensaje) {
  if (typeof valor !== "string" || !PATRON_UUID.test(valor.trim())) {
    throw new ErrorConfiguracion(codigo, mensaje);
  }
  return valor.trim().toLowerCase();
}

function normalizarLogoDataUrl(valor) {
  if (valor === undefined || valor === null || valor === "") return null;
  if (typeof valor !== "string" || valor.length > MAX_LOGO_DATA_URL || !PATRON_LOGO_DATA_URL.test(valor)) {
    throw new ErrorConfiguracion("logo_invalido", "El logo debe ser una imagen PNG, JPG o WebP de hasta 300 KB.");
  }
  return valor;
}

function normalizarColorPrimario(valor) {
  if (valor === undefined || valor === null || valor === "") return null;
  if (typeof valor !== "string") {
    throw new ErrorConfiguracion("color_invalido", "El color debe ser un valor hexadecimal #RRGGBB.");
  }
  const limpio = valor.trim();
  if (limpio === "") return null;
  if (!PATRON_COLOR_PRIMARIO.test(limpio)) {
    throw new ErrorConfiguracion("color_invalido", "El color debe ser un valor hexadecimal #RRGGBB.");
  }
  return limpio.toLowerCase();
}

function filaAComparsa(fila) {
  return {
    id: fila.id,
    edicionId: fila.edicion_id,
    nombre: fila.nombre,
    categoria: fila.categoria,
    activa: fila.activa,
    logoDataUrl: fila.logo_data_url ?? null,
    colorPrimario: fila.color_primario ?? null,
  };
}

function filaAParticipante(fila) {
  return {
    id: fila.id,
    edicionId: fila.edicion_id,
    nombreCompleto: fila.nombre_completo,
    esMenor: fila.es_menor,
    activo: fila.activo,
  };
}

function filaASujeto(fila) {
  return {
    id: fila.id,
    edicionId: fila.edicion_id,
    comparsaId: fila.comparsa_id,
    tipoSujeto: fila.tipo_sujeto,
    participanteId: fila.participante_id,
    participanteNombre: fila.participante_nombre ?? null,
    nombre: fila.nombre,
    activo: fila.activo,
    representacion: fila.representacion ?? null,
    cantidadIntegrantes: fila.cantidad_integrantes ?? null,
  };
}

// Traduce las violaciones de la base a errores de dominio; las demás se relanzan.
function traducirErrorPadron(error, { esBorrado = false } = {}) {
  const mensaje = error.message ?? "";
  if (error.code === "23514") {
    if (mensaje.includes("PADRON_CONGELADO")) {
      return new ErrorConfiguracion("padron_congelado", "El padrón está congelado: hay una noche abierta.");
    }
    if (mensaje.includes("COMPARSA_CON_PADRON")) {
      return new ErrorConfiguracion("comparsa_con_padron", "La comparsa tiene padrón cargado y no puede desactivarse.");
    }
    if (mensaje.includes("COMPARSA_INACTIVA")) {
      return new ErrorConfiguracion("comparsa_inactiva", "La comparsa está inactiva y no entra en el padrón.");
    }
    if (mensaje.includes("ORDEN_CONGELADO")) {
      return new ErrorConfiguracion("noche_no_editable", "Solo se modifica el orden de una noche en DRAFT.");
    }
    if (mensaje.includes("SUJETO_NO_GRUPO")) {
      return new ErrorConfiguracion("sujeto_no_grupo", "Solo un grupo tiene integrantes.");
    }
    if (mensaje.includes("CANTIDAD_INTEGRANTES_INVALIDA")
      || error.constraint === "sujeto_evaluable_cantidad_integrantes_chk") {
      return new ErrorConfiguracion(
        "cantidad_integrantes_invalida",
        "La cantidad de integrantes no es válida para el tipo de sujeto.",
      );
    }
    if (error.constraint?.startsWith("sujeto_evaluable_check")) {
      return new ErrorConfiguracion("sujeto_datos_invalidos", "Los datos del sujeto no son coherentes con su tipo.");
    }
  }
  if (error.code === "23505") {
    if (error.constraint === "comparsa_edicion_id_nombre_key") {
      return new ErrorConfiguracion("nombre_existente", "Ya existe una comparsa con ese nombre en la edición.");
    }
    if (error.constraint === "sujeto_evaluable_participante_comparsa_uidx") {
      return new ErrorConfiguracion("participante_ya_en_comparsa", "El participante ya es sujeto de esa comparsa.");
    }
    if (error.constraint === "orden_presentacion_noche_posicion_uk") {
      return new ErrorConfiguracion("orden_existente", "Dos comparsas no pueden ocupar el mismo lugar de la noche.");
    }
  }
  // En ON DELETE RESTRICT, PostgreSQL 18+ devuelve 23001 y PostgreSQL <= 17 devuelve 23503.
  if (error.code === "23001" || (esBorrado && error.code === "23503")) {
    return new ErrorConfiguracion("con_dependencias", "El registro tiene historial asociado y no puede borrarse.");
  }
  if (error.code === "23503") {
    return new ErrorConfiguracion("referencia_inexistente", "Alguna referencia no existe en la edición.");
  }
  return error;
}

// Ejecuta la operación en una transacción con auditoría y traduce errores de la base.
async function transaccion(pool, operacion, { esBorrado = false } = {}) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const resultado = await operacion(client);
    await client.query("COMMIT");
    return resultado;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw traducirErrorPadron(error, { esBorrado });
  } finally {
    client.release();
  }
}

// Arma un UPDATE con solo los campos recibidos. Devuelve la fila actualizada o null si no existe.
async function actualizarFila(client, { tabla, columnas, id, edicionId, cambios }) {
  const nombresColumnas = Object.keys(cambios);
  if (nombresColumnas.length === 0) {
    throw new ErrorConfiguracion("sin_cambios", "No se recibió ningún campo para actualizar.");
  }
  const asignaciones = nombresColumnas.map((columna, indice) => `${columna} = $${indice + 1}`);
  const valores = nombresColumnas.map((columna) => cambios[columna]);
  const { rows } = await client.query(
    `UPDATE ${tabla}
        SET ${asignaciones.join(", ")}
      WHERE id = $${nombresColumnas.length + 1} AND edicion_id = $${nombresColumnas.length + 2}
      RETURNING ${columnas}`,
    [...valores, id, edicionId],
  );
  return rows[0] ?? null;
}

function camposPresentes(datos, nombres) {
  return nombres.filter((nombre) => Object.hasOwn(datos ?? {}, nombre));
}

function normalizarCategoria(categoria) {
  if (!categoriasDeComparsa.has(categoria)) {
    throw new ErrorConfiguracion("categoria_invalida", "La categoría de la comparsa no es válida.");
  }
  return categoria;
}

function normalizarTipoSujeto(tipo) {
  if (!tiposDeSujeto.has(tipo)) {
    throw new ErrorConfiguracion("tipo_sujeto_invalido", "El tipo de sujeto evaluable no es válido.");
  }
  return tipo;
}

// ---------------------------------------------------------------------------
// Comparsas
// ---------------------------------------------------------------------------

export async function listarComparsas(pool, edicionId) {
  await exigirEdicion(pool, edicionId);
  const { rows } = await pool.query(
    `SELECT ${columnasComparsa} FROM comparsa WHERE edicion_id = $1 ORDER BY nombre`,
    [edicionId],
  );
  return { items: rows.map(filaAComparsa) };
}

export async function crearComparsa(pool, { edicionId, actorId, datos }) {
  const nombre = normalizarNombre(datos?.nombre);
  const categoria = normalizarCategoria(datos?.categoria);
  const activa =
    datos?.activa === undefined ? true : normalizarBooleano(datos.activa, "activa_invalida");
  const logoDataUrl = normalizarLogoDataUrl(datos?.logoDataUrl);
  const colorPrimario = normalizarColorPrimario(datos?.colorPrimario);

  return transaccion(pool, async (client) => {
    await exigirEdicion(client, edicionId, { proteger: true });
    const { rows: [fila] } = await client.query(
      `INSERT INTO comparsa (edicion_id, nombre, categoria, activa, logo_data_url, color_primario)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING ${columnasComparsa}`,
      [edicionId, nombre, categoria, activa, logoDataUrl, colorPrimario],
    );
    await registrarAuditoria(client, {
      actorId,
      edicionId,
      operacion: "comparsa_creada",
      entidadTipo: "comparsa",
      entidadId: fila.id,
    });
    return filaAComparsa(fila);
  });
}

export async function actualizarComparsa(pool, { edicionId, comparsaId, actorId, datos }) {
  const cambios = {};
  if (camposPresentes(datos, ["nombre"]).length) cambios.nombre = normalizarNombre(datos.nombre);
  if (camposPresentes(datos, ["categoria"]).length) cambios.categoria = normalizarCategoria(datos.categoria);
  if (camposPresentes(datos, ["activa"]).length) {
    cambios.activa = normalizarBooleano(datos.activa, "activa_invalida");
  }
  if (camposPresentes(datos, ["logoDataUrl"]).length) {
    cambios.logo_data_url = normalizarLogoDataUrl(datos.logoDataUrl);
  }
  if (camposPresentes(datos, ["colorPrimario"]).length) {
    cambios.color_primario = normalizarColorPrimario(datos.colorPrimario);
  }

  return transaccion(pool, async (client) => {
    const fila = await actualizarFila(client, {
      tabla: "comparsa",
      columnas: columnasComparsa,
      id: comparsaId,
      edicionId,
      cambios,
    });
    if (!fila) {
      throw new ErrorConfiguracion("comparsa_inexistente", "La comparsa no existe en la edición.");
    }
    await registrarAuditoria(client, {
      actorId,
      edicionId,
      operacion: "comparsa_actualizada",
      entidadTipo: "comparsa",
      entidadId: comparsaId,
    });
    return filaAComparsa(fila);
  });
}

export async function eliminarComparsa(pool, { edicionId, comparsaId, actorId }) {
  await transaccion(pool, async (client) => {
    const { rowCount } = await client.query(
      "DELETE FROM comparsa WHERE id = $1 AND edicion_id = $2",
      [comparsaId, edicionId],
    );
    if (rowCount === 0) {
      throw new ErrorConfiguracion("comparsa_inexistente", "La comparsa no existe en la edición.");
    }
    await registrarAuditoria(client, {
      actorId,
      operacion: "comparsa_eliminada",
      edicionId,
      entidadTipo: "comparsa",
      entidadId: comparsaId,
    });
  }, { esBorrado: true });
}

// ---------------------------------------------------------------------------
// Participantes
// ---------------------------------------------------------------------------

export async function listarParticipantes(pool, edicionId, { comparsaId } = {}) {
  await exigirEdicion(pool, edicionId);
  if (comparsaId !== undefined) {
    const comparsaNorm = uuidEnCuerpo(
      comparsaId,
      "comparsa_invalida",
      "La comparsa debe ser un identificador válido.",
    );
    const { rows } = await pool.query(
      `SELECT ${columnasParticipante.split(", ").map((c) => `p.${c}`).join(", ")}
         FROM participante p
        WHERE p.edicion_id = $1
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
            OR (
              NOT EXISTS (
                SELECT 1 FROM sujeto_evaluable s
                 WHERE s.edicion_id = p.edicion_id AND s.participante_id = p.id
              )
              AND NOT EXISTS (
                SELECT 1 FROM integrante_grupo ig
                 WHERE ig.edicion_id = p.edicion_id AND ig.participante_id = p.id
              )
            )
          )
        ORDER BY p.nombre_completo`,
      [edicionId, comparsaNorm],
    );
    return { items: rows.map(filaAParticipante) };
  }
  const { rows } = await pool.query(
    `SELECT ${columnasParticipante} FROM participante WHERE edicion_id = $1 ORDER BY nombre_completo`,
    [edicionId],
  );
  return { items: rows.map(filaAParticipante) };
}

export async function crearParticipante(pool, { edicionId, actorId, datos }) {
  rechazarDatosPersonalesNoPermitidos(datos);
  const nombreCompleto = normalizarNombre(datos?.nombreCompleto);
  const esMenor =
    datos?.esMenor === undefined ? false : normalizarBooleano(datos.esMenor, "es_menor_invalido");
  const activo = datos?.activo === undefined ? true : normalizarBooleano(datos.activo, "activo_invalido");

  return transaccion(pool, async (client) => {
    await exigirEdicion(client, edicionId, { proteger: true });
    const { rows: [fila] } = await client.query(
      `INSERT INTO participante (edicion_id, nombre_completo, es_menor, activo)
       VALUES ($1, $2, $3, $4)
       RETURNING ${columnasParticipante}`,
      [edicionId, nombreCompleto, esMenor, activo],
    );
    await registrarAuditoria(client, {
      actorId,
      edicionId,
      operacion: "participante_creado",
      entidadTipo: "participante",
      entidadId: fila.id,
    });
    return filaAParticipante(fila);
  });
}

export async function actualizarParticipante(pool, { edicionId, participanteId, actorId, datos }) {
  rechazarDatosPersonalesNoPermitidos(datos);
  const cambios = {};
  if (camposPresentes(datos, ["nombreCompleto"]).length) {
    cambios.nombre_completo = normalizarNombre(datos.nombreCompleto);
  }
  if (camposPresentes(datos, ["esMenor"]).length) {
    cambios.es_menor = normalizarBooleano(datos.esMenor, "es_menor_invalido");
  }
  if (camposPresentes(datos, ["activo"]).length) {
    cambios.activo = normalizarBooleano(datos.activo, "activo_invalido");
  }

  return transaccion(pool, async (client) => {
    const fila = await actualizarFila(client, {
      tabla: "participante",
      columnas: columnasParticipante,
      id: participanteId,
      edicionId,
      cambios,
    });
    if (!fila) {
      throw new ErrorConfiguracion("participante_inexistente", "El participante no existe en la edición.");
    }
    await registrarAuditoria(client, {
      actorId,
      edicionId,
      operacion: "participante_actualizado",
      entidadTipo: "participante",
      entidadId: participanteId,
    });
    return filaAParticipante(fila);
  });
}

// ---------------------------------------------------------------------------
// Sujetos evaluables
// ---------------------------------------------------------------------------

export async function listarSujetos(pool, { edicionId, comparsaId }) {
  await exigirEdicion(pool, edicionId);
  const { rows: comparsas } = await pool.query(
    "SELECT 1 FROM comparsa WHERE id = $1 AND edicion_id = $2",
    [comparsaId, edicionId],
  );
  if (comparsas.length === 0) {
    throw new ErrorConfiguracion("comparsa_inexistente", "La comparsa no existe en la edición.");
  }
  const { rows } = await pool.query(
    `SELECT s.${columnasSujeto.split(", ").join(", s.")},
            p.nombre_completo AS participante_nombre
       FROM sujeto_evaluable s
       LEFT JOIN participante p ON p.id = s.participante_id AND p.edicion_id = s.edicion_id
       WHERE s.edicion_id = $1 AND s.comparsa_id = $2
       ORDER BY s.tipo_sujeto, COALESCE(p.nombre_completo, s.nombre)`,
    [edicionId, comparsaId],
  );
  return { items: rows.map(filaASujeto) };
}

// Una PERSONA referencia a un participante; los demás tipos llevan un nombre propio.
function normalizarSujeto(datos) {
  const tipoSujeto = normalizarTipoSujeto(datos?.tipoSujeto);
  if (tipoSujeto === "PERSONA") {
    return {
      tipoSujeto,
      participanteId: uuidEnCuerpo(
        datos?.participanteId,
        "sujeto_datos_invalidos",
        "Una persona requiere un participante válido.",
      ),
      nombre: null,
    };
  }
  if (datos?.participanteId !== undefined && datos.participanteId !== null) {
    throw new ErrorConfiguracion("sujeto_datos_invalidos", "Solo una persona referencia a un participante.");
  }
  return { tipoSujeto, participanteId: null, nombre: normalizarNombre(datos?.nombre) };
}

// Un sujeto no se desactiva. Con puntajes no puede salir del concurso sin dejar rastro;
// un error de carga se corrige borrándolo mientras no tenga historial.
function rechazarActivo(datos) {
  if (camposPresentes(datos, ["activo"]).length) {
    throw new ErrorConfiguracion(
      "sujeto_activo_no_editable",
      "Un sujeto no se desactiva. Si fue un error de carga, bórralo mientras no tenga puntajes.",
    );
  }
}

export async function crearSujeto(pool, { edicionId, comparsaId, actorId, datos }) {
  rechazarActivo(datos);
  const sujeto = normalizarSujeto(datos);
  const representacion = normalizarRepresentacion(datos?.representacion);

  return transaccion(pool, async (client) => {
    await exigirEdicion(client, edicionId, { proteger: true });
    const { rows: [edicion] } = await client.query(
      "SELECT version_motor FROM edicion WHERE id = $1",
      [edicionId],
    );
    const cantidadIntegrantes = normalizarCantidadIntegrantes(
      sujeto.tipoSujeto,
      datos?.cantidadIntegrantes,
      { obligatorio: edicion?.version_motor === VERSION_MOTOR_2027_V2_3 && sujeto.tipoSujeto === "PAREJA" },
    );
    const { rows: [fila] } = await client.query(
      `INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, tipo_sujeto, participante_id, nombre, representacion, cantidad_integrantes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING ${columnasSujeto}`,
      [edicionId, comparsaId, sujeto.tipoSujeto, sujeto.participanteId, sujeto.nombre,
        representacion, cantidadIntegrantes],
    );
    await registrarAuditoria(client, {
      actorId,
      edicionId,
      operacion: "sujeto_creado",
      entidadTipo: "sujeto_evaluable",
      entidadId: fila.id,
    });
    return filaASujeto(fila);
  });
}

// Representación de un sujeto: texto opcional, sin espacios sobrantes. Vacío equivale a nulo.
export function normalizarRepresentacion(valor) {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== "string") {
    throw new ErrorConfiguracion("representacion_invalida", "La representación debe ser un texto.");
  }
  const limpia = valor.trim();
  if (limpia.length > largoMaximoRepresentacion) {
    throw new ErrorConfiguracion(
      "representacion_invalida",
      `La representación no puede superar ${largoMaximoRepresentacion} caracteres.`,
    );
  }
  return limpia === "" ? null : limpia;
}

// Integrantes de un sujeto GRUPO. Son información de la planilla: el puntaje lo recibe el grupo.
async function exigirSujetoGrupo(cliente, edicionId, sujetoId) {
  const { rows: [sujeto] } = await cliente.query(
    "SELECT tipo_sujeto FROM sujeto_evaluable WHERE id = $1 AND edicion_id = $2",
    [sujetoId, edicionId],
  );
  if (!sujeto) {
    throw new ErrorConfiguracion("sujeto_inexistente", "El sujeto evaluable no existe en la edición.");
  }
  if (sujeto.tipo_sujeto !== "GRUPO") {
    throw new ErrorConfiguracion("sujeto_no_grupo", "Solo un grupo tiene integrantes.");
  }
}

export async function listarIntegrantesGrupo(pool, { edicionId, sujetoId }) {
  await exigirEdicion(pool, edicionId);
  await exigirSujetoGrupo(pool, edicionId, sujetoId);
  const { rows } = await pool.query(
    `SELECT p.id, p.nombre_completo
       FROM integrante_grupo ig
       JOIN participante p ON p.id = ig.participante_id AND p.edicion_id = ig.edicion_id
      WHERE ig.sujeto_id = $1 AND ig.edicion_id = $2
      ORDER BY p.nombre_completo`,
    [sujetoId, edicionId],
  );
  return { items: rows.map((fila) => ({ participanteId: fila.id, nombreCompleto: fila.nombre_completo })) };
}

export async function agregarIntegranteGrupo(pool, { edicionId, sujetoId, participanteId, actorId }) {
  const participanteIdNorm = uuidEnCuerpo(
    participanteId,
    "campos_invalidos",
    "El participante debe ser un identificador válido.",
  );
  return transaccion(pool, async (client) => {
    await exigirEdicion(client, edicionId, { proteger: true });
    await exigirSujetoGrupo(client, edicionId, sujetoId);
    const { rows: [participante] } = await client.query(
      "SELECT id FROM participante WHERE id = $1 AND edicion_id = $2",
      [participanteIdNorm, edicionId],
    );
    if (!participante) {
      throw new ErrorConfiguracion("participante_inexistente", "El participante no existe en la edición.");
    }
    const { rowCount } = await client.query(
      "SELECT 1 FROM integrante_grupo WHERE sujeto_id = $1 AND participante_id = $2",
      [sujetoId, participanteIdNorm],
    );
    if (rowCount > 0) {
      throw new ErrorConfiguracion("integrante_ya_en_grupo", "La persona ya es integrante de este grupo.");
    }
    await client.query(
      "INSERT INTO integrante_grupo (edicion_id, sujeto_id, participante_id) VALUES ($1, $2, $3)",
      [edicionId, sujetoId, participanteIdNorm],
    );
    await registrarAuditoria(client, {
      actorId,
      edicionId,
      operacion: "integrante_grupo_agregado",
      entidadTipo: "sujeto_evaluable",
      entidadId: sujetoId,
    });
    return { participanteId: participanteIdNorm, sujetoId };
  });
}

export async function quitarIntegranteGrupo(pool, { edicionId, sujetoId, participanteId, actorId }) {
  return transaccion(pool, async (client) => {
    await exigirEdicion(client, edicionId, { proteger: true });
    await exigirSujetoGrupo(client, edicionId, sujetoId);
    const { rowCount } = await client.query(
      "DELETE FROM integrante_grupo WHERE sujeto_id = $1 AND participante_id = $2 AND edicion_id = $3",
      [sujetoId, participanteId, edicionId],
    );
    if (rowCount === 0) {
      throw new ErrorConfiguracion("integrante_inexistente", "La persona no es integrante de este grupo.");
    }
    await registrarAuditoria(client, {
      actorId,
      edicionId,
      operacion: "integrante_grupo_quitado",
      entidadTipo: "sujeto_evaluable",
      entidadId: sujetoId,
    });
  });
}

// Solo se cambian el nombre, la representación y la cantidad de integrantes. Tipo, participante y estado se fijan al crear.
export async function actualizarSujeto(pool, { edicionId, sujetoId, actorId, datos }) {
  rechazarActivo(datos);
  const cambios = {};
  if (camposPresentes(datos, ["nombre"]).length) cambios.nombre = normalizarNombre(datos.nombre);
  if (camposPresentes(datos, ["representacion"]).length) {
    cambios.representacion = normalizarRepresentacion(datos.representacion);
  }
  const actualizaCantidad = camposPresentes(datos, ["cantidadIntegrantes"]).length > 0;

  return transaccion(pool, async (client) => {
    const { rows: [actual] } = await client.query(
      "SELECT tipo_sujeto FROM sujeto_evaluable WHERE id = $1 AND edicion_id = $2",
      [sujetoId, edicionId],
    );
    if (!actual) {
      throw new ErrorConfiguracion("sujeto_inexistente", "El sujeto evaluable no existe en la edición.");
    }
    if (actual.tipo_sujeto === "PERSONA" && cambios.nombre !== undefined) {
      throw new ErrorConfiguracion("sujeto_datos_invalidos", "El nombre de una persona sale de su participante.");
    }
    if (actualizaCantidad) {
      cambios.cantidad_integrantes = normalizarCantidadIntegrantes(actual.tipo_sujeto, datos.cantidadIntegrantes);
    }
    const fila = await actualizarFila(client, {
      tabla: "sujeto_evaluable",
      columnas: columnasSujeto,
      id: sujetoId,
      edicionId,
      cambios,
    });
    await registrarAuditoria(client, {
      actorId,
      edicionId,
      operacion: "sujeto_actualizado",
      entidadTipo: "sujeto_evaluable",
      entidadId: sujetoId,
    });
    return filaASujeto(fila);
  });
}

export async function eliminarSujeto(pool, { edicionId, sujetoId, actorId }) {
  await transaccion(pool, async (client) => {
    const { rowCount } = await client.query(
      "DELETE FROM sujeto_evaluable WHERE id = $1 AND edicion_id = $2",
      [sujetoId, edicionId],
    );
    if (rowCount === 0) {
      throw new ErrorConfiguracion("sujeto_inexistente", "El sujeto evaluable no existe en la edición.");
    }
    await registrarAuditoria(client, {
      actorId,
      operacion: "sujeto_eliminado",
      edicionId,
      entidadTipo: "sujeto_evaluable",
      entidadId: sujetoId,
    });
  }, { esBorrado: true });
}

// ---------------------------------------------------------------------------
// Orden de presentación por noche
// ---------------------------------------------------------------------------

export async function listarOrdenPresentacion(pool, { edicionId, nocheId }) {
  await exigirEdicion(pool, edicionId);
  const { rows: noches } = await pool.query(
    "SELECT 1 FROM noche WHERE id = $1 AND edicion_id = $2",
    [nocheId, edicionId],
  );
  if (noches.length === 0) {
    throw new ErrorConfiguracion("noche_inexistente", "La noche no existe en la edición.");
  }
  const efectivo = await listarOrdenPasadaEfectivo(pool, { edicionId, nocheId });
  return {
    items: efectivo.map((item) => ({
      comparsaId: item.comparsaId,
      orden: item.orden,
      estado: "SCHEDULED",
    })),
  };
}

// Reemplaza el orden completo de la noche. La noche debe estar en DRAFT; la
// restricción de posición se difiere para permitir el intercambio de lugares.
export async function guardarOrdenPresentacion(pool, { edicionId, nocheId, actorId, datos }) {
  const items = datos?.items;
  if (!Array.isArray(items)) {
    throw new ErrorConfiguracion("orden_invalido", "El orden debe enviarse como lista de comparsas.");
  }
  const normalizados = items.map((item) => ({
    comparsaId: uuidEnCuerpo(item?.comparsaId, "orden_invalido", "Cada posición necesita una comparsa válida."),
    orden: normalizarOrden(item?.orden),
  }));
  if (new Set(normalizados.map((item) => item.comparsaId)).size !== normalizados.length) {
    throw new ErrorConfiguracion("orden_existente", "Una comparsa aparece más de una vez en el orden.");
  }
  if (new Set(normalizados.map((item) => item.orden)).size !== normalizados.length) {
    throw new ErrorConfiguracion("orden_existente", "Dos comparsas no pueden ocupar el mismo lugar de la noche.");
  }

  return transaccion(pool, async (client) => {
    await exigirEdicion(client, edicionId);
    const { rows: noches } = await client.query(
      "SELECT estado FROM noche WHERE id = $1 AND edicion_id = $2 FOR UPDATE",
      [nocheId, edicionId],
    );
    if (noches.length === 0) {
      throw new ErrorConfiguracion("noche_inexistente", "La noche no existe en la edición.");
    }
    if (noches[0].estado !== "DRAFT") {
      throw new ErrorConfiguracion("noche_no_editable", "Solo se modifica el orden de una noche en DRAFT.");
    }

    await client.query("SET CONSTRAINTS orden_presentacion_noche_posicion_uk DEFERRED");
    await client.query(
      `DELETE FROM orden_presentacion
        WHERE noche_id = $1 AND edicion_id = $2 AND NOT (comparsa_id = ANY($3::uuid[]))`,
      [nocheId, edicionId, normalizados.map((item) => item.comparsaId)],
    );
    for (const item of normalizados) {
      await client.query(
        `INSERT INTO orden_presentacion (edicion_id, noche_id, comparsa_id, orden_presentacion)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (noche_id, comparsa_id) DO UPDATE SET orden_presentacion = EXCLUDED.orden_presentacion`,
        [edicionId, nocheId, item.comparsaId, item.orden],
      );
    }
    await registrarAuditoria(client, {
      actorId,
      edicionId,
      operacion: "orden_presentacion_guardado",
      entidadTipo: "noche",
      entidadId: nocheId,
    });
    return { items: normalizados.sort((a, b) => a.orden - b.orden) };
  });
}
