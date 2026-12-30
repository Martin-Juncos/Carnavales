import { ErrorDominio } from "../../shared/errores.js";
import { registrarAuditoria } from "../../shared/auditoria.js";
import {
  esVersionMotorValida,
  esVersionPlantillaValida,
  reglasDeVersion,
  versionMotorPorDefecto,
  versionPlantillaPorDefecto,
} from "../../shared/version-reglas.js";

// Error de dominio para ediciones. `codigo` identifica el caso para que la ruta elija el estado HTTP.
export class ErrorEdicion extends ErrorDominio {}

// Texto de origen de la primera versión: la edición nace sin reglamento copiado de otra.
const fuenteInicial = "Edición nueva sin reglamento copiado";
// La columna `anio` es integer: el máximo representable es 2147483647.
const anioMaximo = 2147483647;
const anioPorDefecto = 2027;

// Nombre obligatorio: sin espacios sobrantes y no vacío.
function normalizarNombre(nombre) {
  const limpio = typeof nombre === "string" ? nombre.trim() : "";
  if (limpio === "") {
    throw new ErrorEdicion("nombre_invalido", "El nombre de la edición es obligatorio.");
  }
  return limpio;
}

// Año opcional (2027 por defecto): entero positivo, recibido como número o como texto de solo dígitos.
function normalizarAnio(anio) {
  if (anio === undefined || anio === null || (typeof anio === "string" && anio.trim() === "")) {
    return anioPorDefecto;
  }
  const texto = typeof anio === "number" ? String(anio) : typeof anio === "string" ? anio.trim() : "";
  const valor = /^\d+$/.test(texto) ? Number(texto) : NaN;
  if (!Number.isInteger(valor) || valor < 1 || valor > anioMaximo) {
    throw new ErrorEdicion("anio_invalido", "El año debe ser un número entero positivo.");
  }
  return valor;
}

function normalizarVersionMotor(versionMotor, anioValido) {
  if (versionMotor === undefined || versionMotor === null) {
    return versionMotorPorDefecto(anioValido);
  }
  if (!esVersionMotorValida(versionMotor)) {
    throw new ErrorEdicion("version_motor_invalida", "La versión del motor de cálculo no es válida.");
  }
  return versionMotor;
}

function normalizarVersionPlantilla(versionPlantilla, motorResuelto) {
  if (versionPlantilla === undefined || versionPlantilla === null) {
    return versionPlantillaPorDefecto(motorResuelto);
  }
  if (!esVersionPlantillaValida(versionPlantilla)) {
    throw new ErrorEdicion("version_plantilla_invalida", "La versión de plantilla reglamentaria no es válida.");
  }
  return versionPlantilla;
}

// Crea una edición vacía: estado CONFIGURING y una primera versión de reglamento en BORRADOR.
// Ambas filas se escriben en una sola transacción para que no quede nada a medias.
export async function crearEdicion(pool, {
  nombre,
  anio,
  nochesPuntuables,
  versionMotor,
  versionPlantilla,
  creadaPor,
}) {
  const nombreLimpio = normalizarNombre(nombre);
  const anioValido = normalizarAnio(anio);
  const motorResuelto = normalizarVersionMotor(versionMotor, anioValido);
  const plantillaResuelta = normalizarVersionPlantilla(versionPlantilla, motorResuelto);
  const reglas = reglasDeVersion(motorResuelto);
  if (reglas.usaNochesCompetencia && nochesPuntuables !== undefined) {
    throw new ErrorEdicion(
      "noches_puntuables_invalidas",
      "Las noches puntuables se determinan automáticamente. Omita el campo nochesPuntuables.",
    );
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [edicion] } = await client.query(
      `INSERT INTO edicion (nombre, anio, version_motor, version_plantilla, estado, creada_por)
       VALUES ($1, $2, $3, $4, 'CONFIGURING', $5)
       RETURNING id, nombre, anio, version_motor, version_plantilla, noches_puntuables, estado`,
      [nombreLimpio, anioValido, motorResuelto, plantillaResuelta, creadaPor],
    );
    const { rows: [version] } = await client.query(
      `INSERT INTO version_reglamento (edicion_id, numero, estado, fuente, creada_por)
       VALUES ($1, 1, 'BORRADOR', $2, $3)
       RETURNING numero, estado`,
      [edicion.id, fuenteInicial, creadaPor],
    );
    await registrarAuditoria(client, {
      actorId: creadaPor,
      operacion: "edicion_creada",
      entidadTipo: "edicion",
      entidadId: edicion.id,
      edicionId: edicion.id,
    });
    await client.query("COMMIT");
    return {
      id: edicion.id,
      nombre: edicion.nombre,
      anio: edicion.anio,
      versionMotor: edicion.version_motor,
      versionPlantilla: edicion.version_plantilla,
      estado: edicion.estado,
      ...(reglas.usaNochesCompetencia ? { nochesPuntuables: edicion.noches_puntuables } : {}),
      version: { numero: version.numero, estado: version.estado },
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function actualizarEdicion(pool, { edicionId, actorId, datos }) {
  const tieneMotor = Object.hasOwn(datos ?? {}, "versionMotor");
  const tienePlantilla = Object.hasOwn(datos ?? {}, "versionPlantilla");
  if (!tieneMotor && !tienePlantilla) {
    throw new ErrorEdicion("sin_cambios", "No se recibió ningún campo para actualizar.");
  }
  if (tieneMotor && !esVersionMotorValida(datos.versionMotor)) {
    throw new ErrorEdicion("version_motor_invalida", "La versión del motor de cálculo no es válida.");
  }
  if (tienePlantilla && !esVersionPlantillaValida(datos.versionPlantilla)) {
    throw new ErrorEdicion("version_plantilla_invalida", "La versión de plantilla reglamentaria no es válida.");
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [actual] } = await client.query(
      `SELECT id, nombre, anio, version_motor, version_plantilla, noches_puntuables, estado, retirada_en
         FROM edicion
        WHERE id = $1
        FOR UPDATE`,
      [edicionId],
    );
    if (!actual) {
      throw new ErrorEdicion("edicion_inexistente", "La edición no existe.");
    }
    if (actual.retirada_en) {
      throw new ErrorEdicion("edicion_retirada", "La edición retirada es de solo lectura.");
    }
    if (actual.estado !== "CONFIGURING") {
      throw new ErrorEdicion(
        "version_reglas_congelada",
        "La versión de reglas y motor ya quedó congelada al abrir la edición.",
      );
    }
    const { rowCount: nocheFueraDeDraft } = await client.query(
      "SELECT 1 FROM noche WHERE edicion_id = $1 AND estado <> 'DRAFT' LIMIT 1",
      [edicionId],
    );
    if (nocheFueraDeDraft) {
      throw new ErrorEdicion(
        "version_reglas_congelada",
        "La versión de reglas y motor no se puede cambiar con jornadas fuera de borrador.",
      );
    }

    const nuevoMotor = tieneMotor ? datos.versionMotor : actual.version_motor;
    const nuevaPlantilla = tienePlantilla
      ? datos.versionPlantilla
      : tieneMotor && datos.versionMotor !== actual.version_motor
        ? versionPlantillaPorDefecto(nuevoMotor)
        : actual.version_plantilla;

    if (reglasDeVersion(nuevoMotor).requiereTresJornadasCompetitivas) {
      const { rows: [conteo] } = await client.query(
        `SELECT count(*) FILTER (WHERE tipo = 'COMPETENCIA')::int AS competencia,
                count(*) FILTER (WHERE tipo = 'PREMIACION')::int AS premiacion
           FROM noche
          WHERE edicion_id = $1`,
        [edicionId],
      );
      if (conteo.premiacion > 0) {
        throw new ErrorEdicion(
          "premiacion_no_admitida",
          "La versión Goya 2027 V2.3 no admite jornadas de premiación.",
        );
      }
      if (conteo.competencia > 3) {
        throw new ErrorEdicion(
          "limite_noches_competitivas",
          "La versión Goya 2027 V2.3 admite como máximo 3 jornadas competitivas.",
        );
      }
    }

    const { rows: [actualizada] } = await client.query(
      `UPDATE edicion
          SET version_motor = $2,
              version_plantilla = $3
        WHERE id = $1
        RETURNING id, nombre, anio, version_motor, version_plantilla, noches_puntuables, estado`,
      [edicionId, nuevoMotor, nuevaPlantilla],
    );

    if (nuevoMotor !== actual.version_motor || nuevaPlantilla !== actual.version_plantilla) {
      await registrarAuditoria(client, {
        actorId,
        operacion: "edicion_version_reglas_actualizada",
        entidadTipo: "edicion",
        entidadId: edicionId,
        edicionId,
      });
    }

    await client.query("COMMIT");
    const reglas = reglasDeVersion(actualizada.version_motor);
    return {
      id: actualizada.id,
      nombre: actualizada.nombre,
      anio: actualizada.anio,
      versionMotor: actualizada.version_motor,
      versionPlantilla: actualizada.version_plantilla,
      estado: actualizada.estado,
      ...(reglas.usaNochesCompetencia ? { nochesPuntuables: actualizada.noches_puntuables } : {}),
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

// Lista todas las ediciones, de la más reciente a la más antigua, con la versión de reglamento más nueva.
export async function listarEdiciones(pool, { retiradas = false } = {}) {
  const { rows } = await pool.query(
    `SELECT e.id, e.nombre, e.anio, e.version_motor, e.version_plantilla, e.noches_puntuables, e.estado, e.retirada_en, e.cerrada_en,
            EXISTS (
              SELECT 1 FROM auditoria a
               WHERE a.edicion_id = e.id AND a.operacion = 'escrutinio_abierto'
            ) AS escrutinio_abierto,
            v.id AS version_id, v.numero AS version_numero, v.estado AS version_estado
       FROM edicion e
       LEFT JOIN LATERAL (
         SELECT id, numero, estado
           FROM version_reglamento
          WHERE edicion_id = e.id
          ORDER BY numero DESC
          LIMIT 1
       ) v ON true
      WHERE (e.retirada_en IS NOT NULL) = $1
      ORDER BY e.anio DESC, e.creada_en DESC, e.id`, [retiradas],
  );
  return rows.map((fila) => {
    const reglas = reglasDeVersion(fila.version_motor);
    return {
      id: fila.id,
      nombre: fila.nombre,
      anio: fila.anio,
      versionMotor: fila.version_motor,
      versionPlantilla: fila.version_plantilla,
      estado: fila.estado,
      ...(reglas.usaNochesCompetencia ? { nochesPuntuables: fila.noches_puntuables } : {}),
      escrutinioAbierto: Boolean(fila.escrutinio_abierto),
      ...(fila.cerrada_en ? { cerradaEn: fila.cerrada_en.toISOString() } : {}),
      ...(retiradas ? { retiradaEn: fila.retirada_en.toISOString() } : {}),
      version: fila.version_numero === null ? null : { id: fila.version_id, numero: fila.version_numero, estado: fila.version_estado },
    };
  });
}

export async function retirarEdicion(pool, { edicionId, actorId }) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    const { rows: [edicion] } = await client.query(
      "SELECT retirada_en FROM edicion WHERE id = $1 FOR UPDATE", [edicionId],
    );
    if (!edicion) throw new ErrorEdicion("edicion_inexistente", "La edición no existe.");
    let retiro = edicion.retirada_en;
    if (!retiro) {
      // Read night state only after acquiring the lock shared by night writes.
      const { rows: [resultado] } = await client.query(
        "UPDATE edicion SET retirada_en = now(), retirada_por = $2 WHERE id = $1 RETURNING retirada_en",
        [edicionId, actorId],
      );
      retiro = resultado.retirada_en;
    }
    await client.query("COMMIT");
    return { edicionId, retiradaEn: retiro.toISOString() };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function eliminarEdicion(pool, { edicionId, actorId }) {
  try {
    await pool.query("SELECT eliminar_edicion_completa($1::uuid, $2::text)", [edicionId, actorId]);
  } catch (error) {
    if (error.code === "23514" && error.message === "EDICION_INEXISTENTE") {
      throw new ErrorEdicion("edicion_inexistente", "La edición no existe.");
    }
    if (error.code === "23514" && error.message === "EDICION_EN_VOTACION") {
      throw new ErrorEdicion("edicion_en_votacion", "Hay una jornada competitiva en votación.");
    }
    throw error;
  }
}
