// Catálogo compartido de versiones de motor de cálculo y plantilla reglamentaria (cliente).

export const VERSION_MOTOR_2026 = "GOYA_2026_V1";
export const VERSION_MOTOR_2027_V1 = "GOYA_2027_V1";
export const VERSION_MOTOR_2027_V2_3 = "GOYA_2027_V2_3";

export const OPCIONES_VERSION_MOTOR = Object.freeze([
  { valor: VERSION_MOTOR_2027_V2_3, etiqueta: "Goya 2027 V2.3 (3 jornadas competitivas)" },
  { valor: VERSION_MOTOR_2027_V1, etiqueta: "Goya 2027 V1 (proyecto anterior)" },
  { valor: VERSION_MOTOR_2026, etiqueta: "Goya 2026 V1 (histórico)" },
]);

const ETIQUETA_MOTOR = {
  [VERSION_MOTOR_2026]: "Goya 2026 V1",
  [VERSION_MOTOR_2027_V1]: "Goya 2027 V1",
  [VERSION_MOTOR_2027_V2_3]: "Goya 2027 V2.3",
};

const ETIQUETA_PLANTILLA = {
  GOYA_BASE_V1: "Plantilla base V1",
  GOYA_PROYECTO_2027_V1: "Plantilla proyecto 2027 V1",
  GOYA_2027_V2_3: "Plantilla Goya 2027 V2.3",
};

export function esReglamentoModerno(edicion) {
  if (typeof edicion?.versionMotor === "string") {
    return edicion.versionMotor !== VERSION_MOTOR_2026;
  }
  return Number(edicion?.anio) >= 2027;
}

export function esGoyaV23(edicion) {
  return edicion?.versionMotor === VERSION_MOTOR_2027_V2_3;
}

export function etiquetaVersionMotor(versionMotor, anio) {
  if (versionMotor && ETIQUETA_MOTOR[versionMotor]) return ETIQUETA_MOTOR[versionMotor];
  return Number(anio) >= 2027 ? ETIQUETA_MOTOR[VERSION_MOTOR_2027_V1] : ETIQUETA_MOTOR[VERSION_MOTOR_2026];
}

export function etiquetaVersionPlantilla(versionPlantilla) {
  return (versionPlantilla && ETIQUETA_PLANTILLA[versionPlantilla]) || versionPlantilla || "Sin definir";
}
