// Rutas de consulta post-cierre de resultados y puntajes detallados (P6C / D15).
// Accesibles únicamente para ESCRIBANO y ADMINISTRADOR cuando la edición está CLOSED.

import express from "express";
import { requerirAlgunRol } from "../../http/autorizacion.js";
import { codigosDeIdentificador, validarIdentificadores } from "../../http/identificadores.js";
import { obtenerPuntajesDetalladosEdicion, obtenerResultadosEdicion } from "./resultados.js";
import { simularResultados, simulacionHabilitada } from "./simulaciones.js";

export function crearRutasResultados({ pool, obtenerSesion, autenticar = true, reglasOficiales, env = process.env }) {
  const router = express.Router();
  if (autenticar) {
    router.use(requerirAlgunRol({ pool, obtenerSesion, codigos: ["ESCRIBANO", "ADMINISTRADOR"] }));
  }
  validarIdentificadores(router, codigosDeIdentificador);

  router.get("/ediciones/:edicionId", async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    try {
      const calculoId = typeof request.query?.calculoId === "string" ? request.query.calculoId : undefined;
      const datos = await obtenerResultadosEdicion(pool, {
        edicionId: request.params.edicionId,
        calculoId,
      }, reglasOficiales);
      response.json({ ...datos, simulacionDisponible: simulacionHabilitada(env) && datos.edicion.versionMotor === "GOYA_2027_V2_3" });
    } catch (error) {
      next(error);
    }
  });

  router.get("/ediciones/:edicionId/puntajes", async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    try {
      const datos = await obtenerPuntajesDetalladosEdicion(pool, {
        edicionId: request.params.edicionId,
      });
      response.json(datos);
    } catch (error) {
      next(error);
    }
  });

  router.post("/ediciones/:edicionId/simulaciones", express.json({ limit: "1kb" }), async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    try {
      if (Object.keys(request.body ?? {}).length) {
        return response.status(400).json({ error: "campos_invalidos", mensaje: "Los escenarios de simulación los define el servidor." });
      }
      response.json(await simularResultados(pool, {
        edicionId: request.params.edicionId, actorId: request.usuario.id,
      }, env));
    } catch (error) {
      next(error);
    }
  });

  return router;
}
