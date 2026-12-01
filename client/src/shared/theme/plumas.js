/*
 * Recursos oficiales de las plumas decorativas según el tema global.
 * Se usan los dos WebP provistos tal cual, sin recolorear ni sustituir.
 * Ninguna pantalla debe elegir el archivo por su cuenta.
 */
import plumaClara from "../../assets/icons/pluma_rojo_salmon_ff5252.webp";
import plumaOscura from "../../assets/icons/pluma_verde_8bc34a.webp";
import { TEMA_OSCURO } from "./tema.js";

export const PLUMA_CLARA = plumaClara;
export const PLUMA_OSCURA = plumaOscura;

export function plumaPorTema(tema) {
  return tema === TEMA_OSCURO ? PLUMA_OSCURA : PLUMA_CLARA;
}
