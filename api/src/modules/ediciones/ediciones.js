import { ErrorDominio } from "../../shared/errores.js";
import { registrarAuditoria } from "../../shared/auditoria.js";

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

function normalizarNochesPuntuables(valor, anio) {
  if (anio < 2027 || valor === undefined) return 3;
  if (typeof valor !== "number" || !Number.isInteger(valor) || valor < 1 || valor > 3) {
    throw new ErrorEdicion(
      "noches_puntuables_invalidas",
      "La cantidad de noches puntuables debe ser un número entero entre 1 y 3.",
    );
  }
  return valor;
}

// Crea una edición vacía: estado CONFIGURING y una primera versión de reglamento en BORRADOR.
// Ambas filas se escriben en una sola transacción para que no quede nada a medias.
export async function crearEdicion(pool, { nombre, anio, nochesPuntuables: nochesSolicitadas, creadaPor }) {
  const nombreLimpio = normalizarNombre(nombre);
  const anioValido = normalizarAnio(anio);
  const nochesPuntuables = normalizarNochesPuntuables(nochesSolicitadas, anioValido);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [edicion] } = await client.query(
      `INSERT INTO edicion (nombre, anio, noches_puntuables, estado, creada_por)
       VALUES ($1, $2, $3, 'CONFIGURING', $4)
       RETURNING id, nombre, anio, noches_puntuables, estado`,
      [nombreLimpio, anioValido, nochesPuntuables, creadaPor],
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
      estado: edicion.estado,
      ...(edicion.anio >= 2027 ? { nochesPuntuables: edicion.noches_puntuables } : {}),
      version: { numero: version.numero, estado: version.estado },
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
    `SELECT e.id, e.nombre, e.anio, e.noches_puntuables, e.estado, e.retirada_en, e.cerrada_en,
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
  return rows.map((fila) => ({
    id: fila.id,
    nombre: fila.nombre,
    anio: fila.anio,
    estado: fila.estado,
    ...(fila.anio >= 2027 ? { nochesPuntuables: fila.noches_puntuables } : {}),
    escrutinioAbierto: Boolean(fila.escrutinio_abierto),
    ...(fila.cerrada_en ? { cerradaEn: fila.cerrada_en.toISOString() } : {}),
    ...(retiradas ? { retiradaEn: fila.retirada_en.toISOString() } : {}),
    version: fila.version_numero === null ? null : { id: fila.version_id, numero: fila.version_numero, estado: fila.version_estado },
  }));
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
