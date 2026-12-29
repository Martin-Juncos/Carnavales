// Solo decisiones ratificadas, una revisión por edición, motor y reglamento
// congelado. C1 y C3 siguen pendientes: no hay escenarios por defecto.
const ratificadas = Object.freeze([]);

export function resolverReglasOficiales(edicion, versionId, requiereC3, catalogo = ratificadas) {
  const coincidencias = catalogo.filter((r) => r.edicionId === edicion.id
    && r.motor === edicion.version_motor && r.versionId === versionId);
  const [regla] = coincidencias;
  const vigente = coincidencias.length === 1 && typeof regla.revision === "string" && regla.revision.trim();
  const impedimentos = [];
  if (!vigente || !regla.escenarioC1) {
    impedimentos.push({
      codigo: "motor_no_habilitado",
      mensaje: "C1: falta ratificar la selección del nominado y la acumulación de individuales.",
    });
  }
  if (requiereC3 && (!vigente || !regla.divisorNochesSuspendidasC3)) {
    impedimentos.push({
      codigo: "regla_pendiente_c3",
      mensaje: "C3: falta ratificar el divisor para jornadas suspendidas o menos de tres jornadas válidas.",
    });
  }
  return { regla, impedimentos };
}
