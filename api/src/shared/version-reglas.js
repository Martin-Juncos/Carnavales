// Catálogo compartido de versiones de motor de cálculo y plantilla reglamentaria.
// No importa módulos de negocio para conservar la dirección de dependencias.

export const VERSION_MOTOR_2026 = "GOYA_2026_V1";
export const VERSION_MOTOR_2027_V1 = "GOYA_2027_V1";
export const VERSION_MOTOR_2027_V2_3 = "GOYA_2027_V2_3";

export const VERSIONES_MOTOR = Object.freeze([
  VERSION_MOTOR_2026,
  VERSION_MOTOR_2027_V1,
  VERSION_MOTOR_2027_V2_3,
]);

export const VERSION_PLANTILLA_BASE = "GOYA_BASE_V1";
export const VERSION_PLANTILLA_2027_V1 = "GOYA_PROYECTO_2027_V1";
export const VERSION_PLANTILLA_2027_V2_3 = "GOYA_2027_V2_3";

export const VERSIONES_PLANTILLA = Object.freeze([
  VERSION_PLANTILLA_BASE,
  VERSION_PLANTILLA_2027_V1,
  VERSION_PLANTILLA_2027_V2_3,
]);

const motoresValidos = new Set(VERSIONES_MOTOR);
const plantillasValidas = new Set(VERSIONES_PLANTILLA);

export function esVersionMotorValida(valor) {
  return typeof valor === "string" && motoresValidos.has(valor);
}

export function esVersionPlantillaValida(valor) {
  return typeof valor === "string" && plantillasValidas.has(valor);
}

export function versionMotorPorDefecto(anio) {
  return anio >= 2027 ? VERSION_MOTOR_2027_V1 : VERSION_MOTOR_2026;
}

export function versionPlantillaPorDefecto(versionMotor) {
  if (versionMotor === VERSION_MOTOR_2027_V2_3) return VERSION_PLANTILLA_2027_V2_3;
  if (versionMotor === VERSION_MOTOR_2027_V1) return VERSION_PLANTILLA_2027_V1;
  return VERSION_PLANTILLA_BASE;
}

export function reglasDeVersion(versionMotor) {
  const esModerno2027 = versionMotor !== VERSION_MOTOR_2026;
  const esV23 = versionMotor === VERSION_MOTOR_2027_V2_3;
  return {
    esModerno2027,
    esV23,
    requiereModalidad: esModerno2027,
    requiereAperturaEscrutinio: esModerno2027,
    custodiaPdfSoloCerrada: esModerno2027,
    usaNochesCompetencia: esModerno2027,
    requiereTresJornadasCompetitivas: esV23,
    permitePremiacion: !esV23,
    jornadasCompetitivasObjetivo: esV23 ? 3 : null,
  };
}
