/**
 * Mueve un elemento dentro de una lista sin mutar el arreglo original.
 * Si los índices son inválidos o coinciden, devuelve la misma referencia.
 */
export function moverElemento(lista, desdeIndice, hastaIndice) {
  if (!Array.isArray(lista)) return lista;
  if (
    !Number.isInteger(desdeIndice)
    || !Number.isInteger(hastaIndice)
    || desdeIndice < 0
    || hastaIndice < 0
    || desdeIndice >= lista.length
    || hastaIndice >= lista.length
    || desdeIndice === hastaIndice
  ) {
    return lista;
  }
  const copia = [...lista];
  const [movido] = copia.splice(desdeIndice, 1);
  copia.splice(hastaIndice, 0, movido);
  return copia;
}
