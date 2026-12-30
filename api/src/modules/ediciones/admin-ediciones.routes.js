import express from "express";
import { requerirAdministrador } from "../../http/autorizacion.js";
import { actualizarEdicion, crearEdicion, eliminarEdicion, listarEdiciones, retirarEdicion } from "./ediciones.js";
import { manejarErrores } from "../../http/manejo-errores.js";
import {
  actualizarEspecialidad,
  actualizarNoche,
  crearEspecialidad,
  crearNoche,
  eliminarEspecialidad,
  eliminarNoche,
  listarEspecialidades,
  listarNoches,
} from "./configuracion-edicion.js";
import { codigosDeIdentificador, validarIdentificadores } from "../../http/identificadores.js";
import { diagnosticarPreparacionReglamentaria } from "../resultados/reglas-oficiales.js";

// Rutas de administración de ediciones. Todas exigen un administrador en cada petición.
export function crearRutasAdminEdiciones({ pool, obtenerSesion, autenticar = true, reglasOficiales }) {
  const router = express.Router();
  // Antes de cada ruta: verifica sesión y rol ADMINISTRADOR.
  if (autenticar) {
    router.use(requerirAdministrador({ pool, obtenerSesion }));
  }
  validarIdentificadores(router, codigosDeIdentificador);

  // GET / — listado de ediciones con su estado y la versión de reglamento vigente.
  router.get("/", async (_request, response, next) => {
    try {
      response.status(200).json({ items: await listarEdiciones(pool) });
    } catch (error) {
      next(error);
    }
  });

  router.get("/retiradas", async (_request, response, next) => {
    try {
      response.set("Cache-Control", "no-store").json({ items: await listarEdiciones(pool, { retiradas: true }) });
    } catch (error) {
      next(error);
    }
  });

  router.post("/:edicionId/retiro", express.json(), async (request, response, next) => {
    if (!request.is("application/json") || request.body?.confirmar !== true) {
      return response.status(400).json({ error: "confirmacion_retiro_requerida" });
    }
    try {
      response.json(await retirarEdicion(pool, { edicionId: request.params.edicionId, actorId: request.usuario.id }));
    } catch (error) {
      next(error);
    }
  });

  // POST / — crea una edición vacía con versión explícita de motor y plantilla.
  router.post("/", express.json(), async (request, response, next) => {
    try {
      const edicion = await crearEdicion(pool, {
        nombre: request.body?.nombre,
        anio: request.body?.anio,
        nochesPuntuables: request.body?.nochesPuntuables,
        versionMotor: request.body?.versionMotor,
        versionPlantilla: request.body?.versionPlantilla,
        creadaPor: request.usuario.id,
      });
      response.status(201).json(edicion);
    } catch (error) {
      next(error);
    }
  });

  // PATCH /:edicionId — actualiza versión de motor/plantilla mientras está en CONFIGURING.
  router.patch("/:edicionId", express.json(), async (request, response, next) => {
    try {
      const edicion = await actualizarEdicion(pool, {
        edicionId: request.params.edicionId,
        actorId: request.usuario.id,
        datos: request.body,
      });
      response.status(200).json(edicion);
    } catch (error) {
      next(error);
    }
  });

  router.delete("/:edicionId", express.json(), async (request, response, next) => {
    if (!request.is("application/json") || request.body?.confirmar !== true) {
      return response.status(400).json({ error: "confirmacion_eliminacion_requerida" });
    }
    try {
      await eliminarEdicion(pool, { edicionId: request.params.edicionId, actorId: request.usuario.id });
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  // GET /:edicionId/diagnostico-reglamentario — estado de reglas vigentes, acuerdos y bloqueos C1–C6.
  router.get("/:edicionId/diagnostico-reglamentario", async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    try {
      const { edicionId } = request.params;
      const { rows: [edicion] } = await pool.query(
        "SELECT id, nombre, anio, estado, version_motor, version_plantilla FROM edicion WHERE id = $1 AND retirada_en IS NULL",
        [edicionId],
      );
      if (!edicion) {
        response.status(404).json({ error: "edicion_inexistente", mensaje: "La edición no existe." });
        return;
      }
      const { rows: [version] } = await pool.query(
        `SELECT id, numero, estado, fuente FROM version_reglamento
          WHERE edicion_id = $1 ORDER BY (estado = 'CONGELADA') DESC, (estado = 'PUBLICADA') DESC, numero DESC LIMIT 1`,
        [edicionId],
      );
      const { rows: noches } = await pool.query(
        "SELECT id, nombre, orden, tipo, estado FROM noche WHERE edicion_id = $1 ORDER BY orden, id",
        [edicionId],
      );
      response.json(diagnosticarPreparacionReglamentaria({
        edicion,
        version: version ?? null,
        noches,
        catalogo: reglasOficiales,
      }));
    } catch (error) {
      next(error);
    }
  });

  // GET /:edicionId/noches — calendario de la edición, ordenado.
  router.get("/:edicionId/noches", async (request, response, next) => {
    try {
      response.status(200).json(await listarNoches(pool, request.params.edicionId));
    } catch (error) {
      next(error);
    }
  });

  // POST /:edicionId/noches — crea una noche en DRAFT.
  router.post("/:edicionId/noches", express.json(), async (request, response, next) => {
    try {
      const noche = await crearNoche(pool, {
        edicionId: request.params.edicionId,
        actorId: request.usuario.id,
        datos: request.body,
      });
      response.status(201).json(noche);
    } catch (error) {
      next(error);
    }
  });

  // PATCH /:edicionId/noches/:nocheId — modifica una noche en DRAFT.
  router.patch("/:edicionId/noches/:nocheId", express.json(), async (request, response, next) => {
    try {
      const noche = await actualizarNoche(pool, {
        edicionId: request.params.edicionId,
        nocheId: request.params.nocheId,
        actorId: request.usuario.id,
        datos: request.body,
      });
      response.status(200).json(noche);
    } catch (error) {
      next(error);
    }
  });

  // DELETE /:edicionId/noches/:nocheId — borra una noche en DRAFT sin dependencias.
  router.delete("/:edicionId/noches/:nocheId", async (request, response, next) => {
    try {
      await eliminarNoche(pool, {
        edicionId: request.params.edicionId,
        nocheId: request.params.nocheId,
        actorId: request.usuario.id,
      });
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  // GET /:edicionId/especialidades — juradurías de la edición, ordenadas.
  router.get("/:edicionId/especialidades", async (request, response, next) => {
    try {
      response.status(200).json(await listarEspecialidades(pool, request.params.edicionId));
    } catch (error) {
      next(error);
    }
  });

  // POST /:edicionId/especialidades — crea una especialidad con el padrón editable.
  router.post("/:edicionId/especialidades", express.json(), async (request, response, next) => {
    try {
      const especialidad = await crearEspecialidad(pool, {
        edicionId: request.params.edicionId,
        actorId: request.usuario.id,
        datos: request.body,
      });
      response.status(201).json(especialidad);
    } catch (error) {
      next(error);
    }
  });

  // PATCH /:edicionId/especialidades/:especialidadId — modifica una especialidad.
  router.patch("/:edicionId/especialidades/:especialidadId", express.json(), async (request, response, next) => {
    try {
      const especialidad = await actualizarEspecialidad(pool, {
        edicionId: request.params.edicionId,
        especialidadId: request.params.especialidadId,
        actorId: request.usuario.id,
        datos: request.body,
      });
      response.status(200).json(especialidad);
    } catch (error) {
      next(error);
    }
  });

  // DELETE /:edicionId/especialidades/:especialidadId — borra sin dependencias.
  router.delete("/:edicionId/especialidades/:especialidadId", async (request, response, next) => {
    try {
      await eliminarEspecialidad(pool, {
        edicionId: request.params.edicionId,
        especialidadId: request.params.especialidadId,
        actorId: request.usuario.id,
      });
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  router.use(manejarErrores);
  return router;
}
