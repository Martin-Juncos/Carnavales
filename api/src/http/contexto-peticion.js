import { AsyncLocalStorage } from "node:async_hooks";

// Cabecera interna rellenada solo por Express con request.ip (ya validado con trust proxy).
// Cualquier cabecera homónima entrante del cliente se descarta antes de pasar a Better Auth.
export const HEADER_IP_INTERNA = "x-carnavales-client-ip";

// Datos de cada petición de autenticación que Better Auth no recibe directamente:
// la IP del cliente y si la entrega de un código OTP falló.
// AsyncLocalStorage mantiene estos datos asociados a la petición actual, aunque haya
// muchas peticiones en paralelo.
export const contextoPeticion = new AsyncLocalStorage();

// Middleware de Express: abre el contexto de la petición con su IP y sin fallo de entrega,
// normaliza la cabecera interna de IP y luego sigue con la siguiente función de la cadena (next).
export function iniciarContextoPeticion(request, _response, next) {
  delete request.headers[HEADER_IP_INTERNA];
  const ipCruda = typeof request.ip === "string" ? request.ip.replace(/^::ffff:/, "").trim() : "";
  if (ipCruda) {
    request.headers[HEADER_IP_INTERNA] = ipCruda;
  }
  contextoPeticion.run({ ip: ipCruda || "desconocida", entregaFallida: false }, next);
}
