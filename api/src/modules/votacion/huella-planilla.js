import { createHash } from "node:crypto";

// Calcula la huella SHA-256 canónica sobre la asignación, la versión y los puntajes propios ordenados.
export function huellaRecepcion(asignacionId, versionId, puntajes) {
  return createHash("sha256").update(JSON.stringify([asignacionId, versionId, puntajes])).digest("hex");
}
