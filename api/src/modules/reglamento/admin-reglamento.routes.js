import express from "express";
import { requerirAdministrador } from "../../http/autorizacion.js";
import { ErrorConfiguracion } from "../../shared/configuracion.js";
import { codigosDeIdentificador, validarIdentificadores } from "../../http/identificadores.js";
import {
  obtenerChecklistPublicacion,
  obtenerVistaPrevia,
  publicarVersion,
} from "./publicacion-reglamento.js";
import {
  actualizarElemento,
  crearElemento,
  eliminarElemento,
  entidadesDeReglamento,
  guardarEscala,
  guardarEspecialidadesDeRubro,
  leerEscala,
  listarElementos,
  reordenarRubros,
} from "./reglamento-borrador.js";
import { aplicarPlantillaGoya } from "./plantilla-goya.js";

// Traduce los códigos del reglamento a estados HTTP. Los no listados responden 400.
const estadosDeError = {
  edicion_inexistente: 404,
  version_inexistente: 404,
  rubro_inexistente: 404,
  requisito_inexistente: 404,
  premio_inexistente: 404,
  categoria_inexistente: 404,
  referencia_inexistente: 404,
  version_no_borrador: 409,
  plantilla_no_vacia: 409,
  codigo_existente: 409,
  nombre_existente: 409,
  orden_existente: 409,
  publicacion_con_bloqueantes: 409,
  con_dependencias: 409,
  categoria_con_rubros: 409,
  categoria_invalida: 400,
  rubro_padre_invalido: 400,
  rubro_con_filas: 409,
  rubro_jerarquia_ciclica: 409,
  rubro_con_subitems: 409,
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

// Rutas de una colección de la versión: listar, crear, modificar y borrar.
function rutasDeColeccion(router, { pool, ruta: segmento, entidad, json }) {
  const base = `/:edicionId/versiones/:versionId/${segmento}`;
  const parametros = (request) => ({
    edicionId: request.params.edicionId,
    versionId: request.params.versionId,
    actorId: request.usuario.id,
  });

  router.get(base, ruta(async (request, response) => {
    response.status(200).json(
      await listarElementos(pool, { ...parametros(request), entidad }),
    );
  }));
  router.post(base, json, ruta(async (request, response) => {
    response.status(201).json(
      await crearElemento(pool, { ...parametros(request), entidad, datos: request.body }),
    );
  }));
  router.patch(`${base}/:elementoId`, json, ruta(async (request, response) => {
    response.status(200).json(
      await actualizarElemento(pool, {
        ...parametros(request),
        elementoId: request.params.elementoId,
        entidad,
        datos: request.body,
      }),
    );
  }));
  router.delete(`${base}/:elementoId`, ruta(async (request, response) => {
    await eliminarElemento(pool, {
      ...parametros(request),
      elementoId: request.params.elementoId,
      entidad,
    });
    response.status(204).end();
  }));
}

// Contenido del reglamento en borrador. Toda escritura exige la versión en BORRADOR.
export function crearRutasAdminReglamento({ pool, obtenerSesion, autenticar = true }) {
  const router = express.Router();
  validarIdentificadores(router, codigosDeIdentificador);
  if (autenticar) {
    router.use(requerirAdministrador({ pool, obtenerSesion }));
  }
  const json = express.json();

  rutasDeColeccion(router, { pool, ruta: "rubros", entidad: entidadesDeReglamento.rubro, json });
  rutasDeColeccion(router, { pool, ruta: "requisitos", entidad: entidadesDeReglamento.requisito, json });
  rutasDeColeccion(router, { pool, ruta: "premios", entidad: entidadesDeReglamento.premio, json });
  rutasDeColeccion(router, { pool, ruta: "categorias", entidad: entidadesDeReglamento.categoria, json });

  // Reordenamiento completo de los rubros de la versión.
  router.put("/:edicionId/versiones/:versionId/rubros/orden", json, ruta(async (request, response) => {
    response.status(200).json(
      await reordenarRubros(pool, {
        edicionId: request.params.edicionId,
        versionId: request.params.versionId,
        actorId: request.usuario.id,
        items: request.body?.items,
      }),
    );
  }));

  // Especialidades que evalúan un rubro (reemplazo completo).
  router.put("/:edicionId/versiones/:versionId/rubros/:rubroId/especialidades", json, ruta(async (request, response) => {
    response.status(200).json(
      await guardarEspecialidadesDeRubro(pool, {
        edicionId: request.params.edicionId,
        versionId: request.params.versionId,
        rubroId: request.params.rubroId,
        actorId: request.usuario.id,
        especialidadIds: request.body?.especialidadIds,
      }),
    );
  }));

  // Escala de puntaje: una sola por versión.
  router.get("/:edicionId/versiones/:versionId/escala", ruta(async (request, response) => {
    response.status(200).json(
      await leerEscala(pool, {
        edicionId: request.params.edicionId,
        versionId: request.params.versionId,
      }),
    );
  }));
  router.put("/:edicionId/versiones/:versionId/escala", json, ruta(async (request, response) => {
    response.status(200).json(
      await guardarEscala(pool, {
        edicionId: request.params.edicionId,
        versionId: request.params.versionId,
        actorId: request.usuario.id,
        datos: request.body,
      }),
    );
  }));

  // Plantilla editable Goya: precarga el catálogo en una versión en borrador. Idempotente por fuente.
  router.post("/:edicionId/versiones/:versionId/plantilla-goya", json, ruta(async (request, response) => {
    response.status(200).json(
      await aplicarPlantillaGoya(pool, {
        edicionId: request.params.edicionId,
        versionId: request.params.versionId,
        actorId: request.usuario.id,
      }),
    );
  }));

  // Checklist de bloqueantes y advertencias antes de publicar.
  router.get("/:edicionId/versiones/:versionId/checklist-publicacion", ruta(async (request, response) => {
    response.status(200).json(
      await obtenerChecklistPublicacion(pool, {
        edicionId: request.params.edicionId,
        versionId: request.params.versionId,
      }),
    );
  }));

  // Vista previa de las filas, sin puntajes ni votos.
  router.get("/:edicionId/versiones/:versionId/vista-previa", ruta(async (request, response) => {
    response.status(200).json(
      await obtenerVistaPrevia(pool, {
        edicionId: request.params.edicionId,
        versionId: request.params.versionId,
      }),
    );
  }));

  // Publica transaccionalmente; la anterior versión activa pasa a SUPERSEDIDA.
  router.post("/:edicionId/versiones/:versionId/publicar", json, ruta(async (request, response) => {
    response.status(200).json(
      await publicarVersion(pool, {
        edicionId: request.params.edicionId,
        versionId: request.params.versionId,
        actorId: request.usuario.id,
      }),
    );
  }));

  return router;
}
