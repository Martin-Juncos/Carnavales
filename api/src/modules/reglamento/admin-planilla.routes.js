import express from "express";
import { requerirAdministrador } from "../../http/autorizacion.js";
import { ErrorConfiguracion } from "../../shared/configuracion.js";
import { codigosDeIdentificador, validarIdentificadores } from "../../http/identificadores.js";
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

// Traduce los códigos de la planilla a estados HTTP. Los no listados responden 400.
const estadosDeError = {
  rubro_con_subitems: 409,
  edicion_inexistente: 404,
  version_inexistente: 404,
  comparsa_inexistente: 404,
  participante_inexistente: 404,
  rubro_inexistente: 404,
  fila_inexistente: 404,
  noche_inexistente: 404,
  especialidad_inexistente: 404,
  noche_no_editable: 409,
  filas_fuera_de_contexto: 409,
  referencia_inexistente: 404,
  padron_congelado: 409,
  version_no_borrador: 409,
  candidatura_invalida: 400,
  rubros_fuera_de_contexto: 409,
  rubro_no_nominable: 409,
  rubro_sin_especialidad: 409,
  sujeto_no_corresponde: 409,
  especialidad_no_corresponde: 409,
  nominados_excedidos: 409,
  nominados_comparsa_excedidos: 409,
  fila_existente: 409,
  rubro_no_aleatorio: 409,
  solo_manual_se_borra: 409,
  fuente_invalida: 400,
  borrador_existente: 409,
  noche_abierta: 409,
  edicion_cerrada: 409,
  edicion_retirada: 409,
  orden_desfile_invalido: 400,
  orden_desfile_congelado: 409,
  orden_desfile_fuera_de_contexto: 409,
  orden_desfile_incompleto: 409,
};

function responderError(response, error, next) {
  if (error instanceof ErrorConfiguracion) {
    response
      .status(estadosDeError[error.codigo] ?? 400)
      .json({ error: error.codigo, mensaje: error.message });
    return;
  }
  next(error);
}

function ruta(manejar) {
  return async (request, response, next) => {
    try {
      await manejar(request, response);
    } catch (error) {
      responderError(response, error, next);
    }
  };
}

export function crearRutasAdminPlanilla({ pool, obtenerSesion, autenticar = true }) {
  const router = express.Router();
  validarIdentificadores(router, codigosDeIdentificador);
  if (autenticar) {
    router.use(requerirAdministrador({ pool, obtenerSesion }));
  }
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

  return router;
}
