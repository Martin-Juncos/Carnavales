// Utilidades y error compartido de configuración de edición, padrón y reglamento.
// Vive en shared/ para evitar ciclos entre ediciones/, padron/ y reglamento/.
import { ErrorDominio } from "./errores.js";

export class ErrorConfiguracion extends ErrorDominio {
  constructor(codigo, mensaje = codigo, detalles) {
    super(codigo, mensaje, undefined, detalles);
  }
}

const ordenMaximo = 2147483647;

export function normalizarNombre(nombre) {
  const limpio = typeof nombre === "string" ? nombre.trim() : "";
  if (limpio === "") {
    throw new ErrorConfiguracion("nombre_invalido", "El nombre es obligatorio.");
  }
  return limpio;
}

export function normalizarOrden(orden) {
  const texto = typeof orden === "number" ? String(orden) : typeof orden === "string" ? orden.trim() : "";
  const valor = /^\d+$/.test(texto) ? Number(texto) : NaN;
  if (!Number.isInteger(valor) || valor < 1 || valor > ordenMaximo) {
    throw new ErrorConfiguracion("orden_invalido", "El orden debe ser un número entero positivo.");
  }
  return valor;
}

export function normalizarBooleano(valor, codigo) {
  if (typeof valor !== "boolean") {
    throw new ErrorConfiguracion(codigo, "El valor debe ser booleano.");
  }
  return valor;
}

export async function exigirEdicion(client, edicionId, { proteger = false } = {}) {
  const { rows } = await client.query(
    proteger ? "SELECT 1 FROM edicion WHERE id = $1 FOR KEY SHARE" : "SELECT 1 FROM edicion WHERE id = $1",
    [edicionId],
  );
  if (rows.length === 0) {
    throw new ErrorConfiguracion("edicion_inexistente", "La edición no existe.");
  }
}
