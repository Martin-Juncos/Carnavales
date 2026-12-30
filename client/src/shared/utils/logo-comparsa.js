export const PATRON_LOGO_SEGURO = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i;

export function esLogoDataUrlSeguro(valor) {
  return typeof valor === "string" && PATRON_LOGO_SEGURO.test(valor);
}
