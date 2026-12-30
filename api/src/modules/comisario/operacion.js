export const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

export function operacionValida(datos) {
  const { version, operationId, observadaEn } = datos ?? {};
  return Number.isSafeInteger(version) && version >= 0 && version < 2147483647
    && typeof operationId === "string" && uuid.test(operationId)
    && typeof observadaEn === "string" && /^[1-9]\d{3}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(observadaEn)
    && Number.isFinite(Date.parse(observadaEn)) && new Date(observadaEn).toISOString() === observadaEn;
}
