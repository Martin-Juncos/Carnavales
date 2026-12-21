// Rutas de consulta, descarga y verificación de actas oficiales de resultados (P6D).
// Viven en actas/ para evitar el ciclo resultados <-> actas.

import express from "express";
import { requerirAlgunRol } from "../../http/autorizacion.js";
import { codigosDeIdentificador, validarIdentificadores } from "../../http/identificadores.js";
import { descargarActa, listarActas, normalizarFormato, verificarActa } from "./actas.js";

export function crearRutasConsultaActas({ pool, obtenerSesion, autenticar = true }) {
  const router = express.Router();
  if (autenticar) {
    router.use(requerirAlgunRol({ pool, obtenerSesion, codigos: ["ESCRIBANO", "ADMINISTRADOR"] }));
  }
  validarIdentificadores(router, codigosDeIdentificador);

  router.get("/ediciones/:edicionId/actas", async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    try {
      response.json(await listarActas(pool, { edicionId: request.params.edicionId }));
    } catch (error) {
      next(error);
    }
  });

  router.get("/ediciones/:edicionId/actas/:actaId/:formato/descargar", async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    try {
      const archivo = await descargarActa(pool, {
        actorId: request.usuario.id,
        edicionId: request.params.edicionId,
        actaId: request.params.actaId,
        formato: normalizarFormato(request.params.formato),
      });
      response
        .set("Content-Type", archivo.contentType)
        .set("Content-Disposition", `attachment; filename="${archivo.filename}"`)
        .set("X-Acta-SHA256", archivo.sha256)
        .send(archivo.contenido);
    } catch (error) {
      next(error);
    }
  });

  router.get("/ediciones/:edicionId/actas/:actaId/:formato/verificar", async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    try {
      const verificacion = await verificarActa(pool, {
        edicionId: request.params.edicionId,
        actaId: request.params.actaId,
        formato: normalizarFormato(request.params.formato),
      });
      response.json(verificacion);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
