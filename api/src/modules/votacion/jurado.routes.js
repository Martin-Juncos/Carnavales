import express from "express";
import { requerirJurado } from "../../http/autorizacion.js";
import { crearMiddlewareLimite } from "../../http/limite-peticiones.js";
import { manejarErrores } from "../../http/manejo-errores.js";
import { listarContextosJurado, obtenerPlanillaJurado } from "./planillas-jurado.js";
import { registrarAvancePlanillaJurado } from "./avance-jurado.js";
import { confirmarAcuseTraspaso, congelarBorradorTraspaso, recibirPlanilla } from "./recepcion-planillas.js";
import {
  consultarOrdenPasadaJurado,
  consultarReglamentoJurado,
  registrarReporteProblema,
} from "./consulta-jurado.js";

// Rutas del Jurado. La identidad y el rol se derivan de la sesión en
// cada petición; ninguna ruta acepta un jurado o un rol enviado por el cliente.
export function crearRutasJurado({ pool, obtenerSesion, limitarPeticiones = false }) {
  const router = express.Router();
  router.use(requerirJurado({ pool, obtenerSesion }));
  const limiteReportes = crearMiddlewareLimite({
    pool,
    prefijo: "jurado-reportes",
    ventanaSegundos: 60,
    maximo: 10,
    habilitado: limitarPeticiones,
    obtenerClave: (request) => request.usuario.id,
  });

  // GET /contextos — noches y especialidades con asignación activa del jurado.
  router.get("/contextos", async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    try {
      response.status(200).json(await listarContextosJurado(pool, { juradoId: request.usuario.id }));
    } catch (error) {
      next(error);
    }
  });

  // GET /orden-pasada/:nocheId — comparsas en orden efectivo (incluye orden por defecto).
  router.get("/orden-pasada/:nocheId", async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    try {
      response.status(200).json(await consultarOrdenPasadaJurado(pool, {
        juradoId: request.usuario.id,
        nocheId: request.params.nocheId,
      }));
    } catch (error) {
      next(error);
    }
  });

  // GET /reglamento/:edicionId — reglamento publicado/congelado en solo lectura.
  router.get("/reglamento/:edicionId", async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    try {
      response.status(200).json(await consultarReglamentoJurado(pool, {
        juradoId: request.usuario.id,
        edicionId: request.params.edicionId,
      }));
    } catch (error) {
      next(error);
    }
  });

  // POST /reportes-problema — reporte simple de un problema operativo.
  router.post("/reportes-problema", limiteReportes, express.json({ limit: "16kb" }), async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    try {
      const reporte = await registrarReporteProblema(pool, {
        juradoId: request.usuario.id,
        datos: request.body,
      });
      response.status(201).json(reporte);
    } catch (error) {
      next(error);
    }
  });

  // GET /planillas/:asignacionId — filas esperadas, sin puntajes numéricos.
  router.get("/planillas/:asignacionId", async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    try {
      const planilla = await obtenerPlanillaJurado(pool, {
        asignacionId: request.params.asignacionId,
        juradoId: request.usuario.id,
      });
      response.status(200).json(planilla);
    } catch (error) {
      next(error);
    }
  });

  router.post("/planillas/:asignacionId/abrir-edicion", express.json({ limit: "1kb" }), async (request, response, next) => {
    try {
      const planilla = await obtenerPlanillaJurado(pool, {
        asignacionId: request.params.asignacionId,
        juradoId: request.usuario.id,
        dispositivoId: request.body?.dispositivoId ?? null,
      });
      response.set("Cache-Control", "no-store").status(200).json(planilla);
    } catch (error) {
      next(error);
    }
  });

  router.post("/planillas/:asignacionId/borrador-traspaso", express.json({ limit: "256kb" }), async (request, response, next) => {
    try {
      const { repetida, acuse } = await congelarBorradorTraspaso(
        pool, request.usuario.id, request.params.asignacionId, request.body,
      );
      response.set("Cache-Control", "no-store").status(repetida ? 200 : 201).json(acuse);
    } catch (error) {
      next(error);
    }
  });

  router.post("/planillas/:asignacionId/confirmar-traspaso", express.json({ limit: "1kb" }), async (request, response, next) => {
    try {
      const acuse = await confirmarAcuseTraspaso(pool, request.usuario.id, request.params.asignacionId, request.body);
      response.set("Cache-Control", "no-store").status(200).json(acuse);
    } catch (error) {
      next(error);
    }
  });

  router.post("/planillas", express.json({ limit: "256kb" }), async (request, response, next) => {
    try {
      const { repetida, acuse } = await recibirPlanilla(pool, request.usuario.id, request.body);
      response.set("Cache-Control", "no-store").status(repetida ? 200 : 201).json(acuse);
    } catch (error) {
      next(error);
    }
  });

  // PUT /planillas/:asignacionId/avance — telemetría no bloqueante de filas resueltas, sin puntajes (D15).
  router.put("/planillas/:asignacionId/avance", express.json({ limit: "64kb" }), async (request, response, next) => {
    try {
      const avance = await registrarAvancePlanillaJurado(
        pool, request.usuario.id, request.params.asignacionId, request.body,
      );
      response.set("Cache-Control", "no-store").status(200).json(avance);
    } catch (error) {
      next(error);
    }
  });

  router.use(manejarErrores);
  return router;
}
