export function ordenarFilasPorParticipante(filas, { soloPersonas = false } = {}) {
  if (!soloPersonas) {
    const grupos = new Map();

    for (const fila of filas) {
      const idParticipante = fila.sujeto.id;
      if (!grupos.has(idParticipante)) grupos.set(idParticipante, []);
      grupos.get(idParticipante).push(fila);
    }

    return [...grupos.values()].flat();
  }

  const porPersona = new Map();
  for (const fila of filas) {
    if (fila.sujeto?.tipo !== "PERSONA") continue;
    const idParticipante = fila.sujeto.id;
    if (!porPersona.has(idParticipante)) porPersona.set(idParticipante, []);
    porPersona.get(idParticipante).push(fila);
  }

  const resultado = [];
  const emitidas = new Set();
  for (const fila of filas) {
    if (fila.sujeto?.tipo !== "PERSONA") {
      resultado.push(fila);
      continue;
    }
    const idParticipante = fila.sujeto.id;
    if (emitidas.has(idParticipante)) continue;
    emitidas.add(idParticipante);
    resultado.push(...porPersona.get(idParticipante));
  }

  return resultado;
}
