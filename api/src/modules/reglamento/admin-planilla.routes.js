import express from "express";
import { requerirAdministrador } from "../../http/autorizacion.js";
import { codigosDeIdentificador, validarIdentificadores } from "../../http/identificadores.js";
import { manejarErrores } from "../../http/manejo-errores.js";
import {
  actualizarFilaPlanilla,
  eliminarNominacion,
  generarPlanilla,
  guardarParticipacion,
  listarPlanilla,
  listarVersiones,
  nominarSujeto,
  registrarCandidatura,
} from "./planilla.js";
import {
  consultarPlanillaNoche,
  guardarPlanillaNoche,
  listarCandidatasPlanillaNoche,
} from "./planillas-noche.js";
import {
  guardarOrdenDesfileComparsa,
  listarOrdenDesfileComparsa,
} from "./orden-desfile.js";
import { crearVersionDesde } from "./versiones-edicion.js";

function ruta(manejar) {
  return async (request, response, next) => {
    try {
      await manejar(request, response);
    } catch (error) {
      next(error);
    }
  };
}

export function crearRutasAdminPlanilla({ pool, obtenerSesion, autenticar = true }) {
  const router = express.Router();
  if (autenticar) {
    router.use(requerirAdministrador({ pool, obtenerSesion }));
  }
  validarIdentificadores(router, codigosDeIdentificador);
  const json = express.json();

  const base = "/:edicionId/versiones/:versionId";
  const parametros = (request) => ({
    edicionId: request.params.edicionId,
    versionId: request.params.versionId,
    actorId: request.usuario.id,
  });

  const planillaNoche = `${base}/noches/:nocheId/planilla/:especialidadId`;
  const contextoNoche = (request) => ({
    ...parametros(request),
    nocheId: request.params.nocheId,
    especialidadId: request.params.especialidadId,
  });
  router.get("/:edicionId/versiones", ruta(async (request, response) => {
    response.json(await listarVersiones(pool, { edicionId: request.params.edicionId }));
  }));
  router.post("/:edicionId/versiones", json, ruta(async (request, response) => {
    response.status(201).json(await crearVersionDesde(pool, {
      edicionId: request.params.edicionId,
      fuenteVersionId: request.body?.fuenteVersionId,
      actorId: request.usuario.id,
    }));
  }));
  router.get(planillaNoche, ruta(async (request, response) => {
    response.json(await consultarPlanillaNoche(pool, contextoNoche(request)));
  }));
  router.get(`${planillaNoche}/candidatas`, ruta(async (request, response) => {
    response.json(await listarCandidatasPlanillaNoche(pool, contextoNoche(request)));
  }));
  router.put(planillaNoche, json, ruta(async (request, response) => {
    response.json(await guardarPlanillaNoche(pool, {
      ...contextoNoche(request), filaIds: request.body?.filaIds,
    }));
  }));

  router.get(`${base}/planilla`, ruta(async (request, response) => {
    response.status(200).json(
      await listarPlanilla(pool, { edicionId: request.params.edicionId, versionId: request.params.versionId }),
    );
  }));

  router.post(`${base}/planilla/generar`, json, ruta(async (request, response) => {
    response.status(200).json(await generarPlanilla(pool, parametros(request)));
  }));

  router.put(`${base}/participacion`, json, ruta(async (request, response) => {
    response.json(await guardarParticipacion(pool, { ...parametros(request), datos: request.body }));
  }));

  router.post(`${base}/comparsas/:comparsaId/candidaturas`, json, ruta(async (request, response) => {
    response.status(201).json(await registrarCandidatura(pool, {
      ...parametros(request),
      comparsaId: request.params.comparsaId,
      datos: request.body,
    }));
  }));

  router.get(`${base}/comparsas/:comparsaId/orden-desfile`, ruta(async (request, response) => {
    response.status(200).json(await listarOrdenDesfileComparsa(pool, {
      edicionId: request.params.edicionId,
      versionId: request.params.versionId,
      comparsaId: request.params.comparsaId,
    }));
  }));

  router.put(`${base}/comparsas/:comparsaId/orden-desfile`, json, ruta(async (request, response) => {
    response.status(200).json(await guardarOrdenDesfileComparsa(pool, {
      ...parametros(request),
      comparsaId: request.params.comparsaId,
      items: request.body?.items,
      pasadas: request.body?.pasadas,
      bloques: request.body?.bloques,
    }));
  }));

  router.post(`${base}/rubros/:rubroId/nominaciones`, json, ruta(async (request, response) => {
    response.status(201).json(
      await nominarSujeto(pool, {
        ...parametros(request),
        rubroId: request.params.rubroId,
        datos: request.body,
      }),
    );
  }));

  router.patch(`${base}/planilla/:filaId`, json, ruta(async (request, response) => {
    response.status(200).json(
      await actualizarFilaPlanilla(pool, {
        ...parametros(request),
        filaId: request.params.filaId,
        datos: request.body,
      }),
    );
  }));

  router.delete(`${base}/planilla/:filaId`, ruta(async (request, response) => {
    await eliminarNominacion(pool, { ...parametros(request), filaId: request.params.filaId });
    response.status(204).end();
  }));

  router.use(manejarErrores);
  return router;
}
