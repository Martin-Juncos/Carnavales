import express from "express";
import { abrirEdicion } from "./apertura-edicion.js";
import { abrirNoche } from "./apertura-noche.js";
import { requerirAdministrador } from "../../http/autorizacion.js";
import { codigosDeIdentificador, validarIdentificadores } from "../../http/identificadores.js";
import { manejarErrores } from "../../http/manejo-errores.js";

// Rutas de apertura de edición y noches sobre la conexión principal de la API.
export function crearRutasAdminApertura({ pool, obtenerSesion, autenticar = true }) {
  const router = express.Router();
  if (autenticar) {
    router.use(requerirAdministrador({ pool, obtenerSesion }));
  }
  validarIdentificadores(router, codigosDeIdentificador);
  const json = express.json();

  // POST /:edicionId/apertura — abre la edición. Repetir la misma claveOperacion es seguro.
  router.post("/:edicionId/apertura", json, async (request, response, next) => {
    try {
      const resultado = await abrirEdicion(pool, {
        edicionId: request.params.edicionId,
        claveOperacion: request.body?.claveOperacion,
        actorId: request.usuario.id,
      });
      response.status(200).json(resultado);
    } catch (error) {
      next(error);
    }
  });

  // POST /:edicionId/noches/:nocheId/apertura — abre una noche de forma idempotente.
  router.post("/:edicionId/noches/:nocheId/apertura", json, async (request, response, next) => {
    try {
      const resultado = await abrirNoche(pool, {
        edicionId: request.params.edicionId,
        nocheId: request.params.nocheId,
        claveOperacion: request.body?.claveOperacion,
        versionId: request.body?.versionId,
        actorId: request.usuario.id,
      });
      response.status(200).json(resultado);
    } catch (error) {
      next(error);
    }
  });

  router.use(manejarErrores);
  return router;
}
