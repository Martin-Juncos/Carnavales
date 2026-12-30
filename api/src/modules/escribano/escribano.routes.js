import express from "express";
import { requerirEscribano } from "../../http/autorizacion.js";
import { codigosDeIdentificador, validarIdentificadores } from "../../http/identificadores.js";
import { crearMiddlewareLimite } from "../../http/limite-peticiones.js";
import { consultarAvancePlanillas } from "./avance-planillas.js";
import { avisosInformes } from "./informes-comisario.js";
import { consolidarIncidenciasEdicion } from "../comisario/consolidado-incidencias.js";
import { consultarSupervisionNoche, verificarCustodiaPlanilla } from "./supervision-noche.js";
import { cerrarEdicion, cerrarNoche, suspenderNoche } from "./cierres.js";
import {
  anularPenalizacion,
  listarPenalizaciones,
  obtenerContextoPenalizaciones,
  registrarPenalizacion,
} from "./penalizaciones.js";
import { listarResolucionesCoc, registrarResolucionCoc } from "./resoluciones-coc.js";
import {
  listarIncidenciasAsistencia,
  resolverIncidenciaAsistencia,
} from "../votacion/incidencias-asistencia.js";
import {
  abrirEscrutinio,
  calcularResultadosEdicion,
  publicarResultadoEdicion,
  resolverEmpateResultado,
} from "../resultados/resultados.js";
import { generarActa } from "../actas/actas.js";
import { obtenerResumenNocturno } from "../actas/resumen-nocturno.js";
import { abrirEdicion } from "../ediciones/apertura-edicion.js";
import { abrirNoche } from "../ediciones/apertura-noche.js";
import {
  listarSustitucionesParticipante,
  supervisarSustitucionParticipante,
} from "../padron/sustituciones-participante.js";
import {
  descargarActaJornada,
  generarActaPlanillaJornada,
  generarLoteActasJornada,
  listarActasJornada,
  verificarActaJornada,
} from "../actas/actas-jornada.js";

export function crearRutasEscribano({ pool, obtenerSesion, limitarPeticiones = false, reglasOficiales }) {
  const router = express.Router();
  router.use(requerirEscribano({ pool, obtenerSesion }));
  validarIdentificadores(router, codigosDeIdentificador);
  const limitePesado = crearMiddlewareLimite({
    pool,
    prefijo: "pesado",
    ventanaSegundos: 60,
    maximo: 20,
    habilitado: limitarPeticiones,
    obtenerClave: (request) => request.usuario.id,
  });
  const limiteDescargas = crearMiddlewareLimite({
    pool,
    prefijo: "escribano-descargas",
    ventanaSegundos: 60,
    maximo: 60,
    habilitado: limitarPeticiones,
    obtenerClave: (request) => request.usuario.id,
  });

  router.get("/ediciones", async (_request, response, next) => {
    try {
      const { rows } = await pool.query(
        `SELECT e.id, e.nombre, e.anio, e.version_motor, e.version_plantilla, e.estado, e.cerrada_en,
                EXISTS (
                  SELECT 1 FROM auditoria a
                   WHERE a.edicion_id = e.id AND a.operacion = 'escrutinio_abierto'
                ) AS escrutinio_abierto
           FROM edicion e
          WHERE e.retirada_en IS NULL
          ORDER BY e.anio DESC, e.id`,
      );
      response.set("Cache-Control", "no-store").json({
        items: rows.map((e) => ({
          id: e.id,
          nombre: e.nombre,
          anio: e.anio,
          versionMotor: e.version_motor,
          versionPlantilla: e.version_plantilla,
          estado: e.estado,
          cerradaEn: e.cerrada_en ? e.cerrada_en.toISOString() : null,
          escrutinioAbierto: Boolean(e.escrutinio_abierto),
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/ediciones/:edicionId/apertura", express.json({ limit: "1kb" }), async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    if (request.body?.confirmar !== true) return response.status(400).json({ error: "confirmacion_requerida" });
    try {
      response.json(await abrirEdicion(pool, {
        edicionId: request.params.edicionId, claveOperacion: request.body.claveOperacion, actorId: request.usuario.id,
      }));
    } catch (error) { next(error); }
  });

  router.post("/ediciones/:edicionId/noches/:nocheId/apertura", express.json({ limit: "1kb" }), async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    if (request.body?.confirmar !== true) return response.status(400).json({ error: "confirmacion_requerida" });
    try {
      response.json(await abrirNoche(pool, {
        edicionId: request.params.edicionId, nocheId: request.params.nocheId,
        claveOperacion: request.body.claveOperacion, actorId: request.usuario.id,
      }));
    } catch (error) { next(error); }
  });

  router.get("/ediciones/:edicionId/incidencias-desfile", async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    try {
      response.json(await consolidarIncidenciasEdicion(pool, { edicionId: request.params.edicionId }));
    } catch (error) {
      next(error);
    }
  });

  router.get("/ediciones/:edicionId/cierre", async (request, response, next) => {
    try {
      const { edicionId } = request.params;
      const { rows: [edicion] } = await pool.query(
        `SELECT id, estado, cerrada_en, motivo_bloqueo_cierre_total(id) AS motivo
           FROM edicion
          WHERE id = $1 AND retirada_en IS NULL`,
        [edicionId],
      );
      response.set("Cache-Control", "no-store");
      if (!edicion) {
        response.status(404).json({ error: "edicion_inexistente", mensaje: "La edición no existe." });
        return;
      }
      const avisos = await avisosInformes(pool, edicionId);
      response.json({
        ...(avisos.length ? { avisosInformes: avisos } : {}),
        edicionId: edicion.id,
        estado: edicion.estado,
        puedeCerrar: edicion.motivo === null,
        motivo: edicion.motivo,
        cerradaEn: edicion.cerrada_en ? edicion.cerrada_en.toISOString() : null,
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/ediciones/:edicionId/cierre", express.json({ limit: "1kb" }), async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    if (!request.is("application/json") || request.body?.confirmar !== true) {
      return response.status(400).json({ error: "confirmacion_cierre_requerida" });
    }
    try {
      const resultado = await cerrarEdicion(pool, {
        edicionId: request.params.edicionId,
        actorId: request.usuario.id,
      });
      if (resultado.estado === "inexistente") {
        return response.status(404).json({ error: "edicion_inexistente", mensaje: "La edición no existe." });
      }
      if (resultado.estado === "retirada") {
        return response.status(409).json({ error: "edicion_retirada", mensaje: "La edición retirada es de solo lectura." });
      }
      if (resultado.estado === "bloqueada") {
        return response.status(409).json({ error: resultado.motivo });
      }
      return response.json({
        edicionId: resultado.edicionId,
        estado: "CLOSED",
        cerradaEn: resultado.cerradaEn.toISOString(),
      });
    } catch (error) {
      if (error.code === "23514" && error.message === "CIERRE_REQUIERE_ESCRIBANO") {
        return response.status(403).json({ error: "sin_permiso" });
      }
      next(error);
    }
  });

  router.get("/ediciones/:edicionId/penalizaciones/contexto", async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    try {
      const resultado = await obtenerContextoPenalizaciones(pool, { edicionId: request.params.edicionId });
      response.json(resultado);
    } catch (error) {
      next(error);
    }
  });

  router.get("/ediciones/:edicionId/penalizaciones", async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    try {
      const resultado = await listarPenalizaciones(pool, { edicionId: request.params.edicionId });
      response.json(resultado);
    } catch (error) {
      next(error);
    }
  });

  router.post("/ediciones/:edicionId/penalizaciones", express.json({ limit: "4kb" }), async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    if (!request.is("application/json") || request.body?.confirmar !== true) {
      return response.status(400).json({ error: "confirmacion_requerida", mensaje: "La operación requiere confirmación explícita." });
    }
    try {
      const { repetida, penalizacion } = await registrarPenalizacion(pool, {
        edicionId: request.params.edicionId,
        actorId: request.usuario.id,
        datos: request.body,
      });
      response.status(repetida ? 200 : 201).json(penalizacion);
    } catch (error) {
      next(error);
    }
  });

  router.post(
    "/ediciones/:edicionId/penalizaciones/:penalizacionId/anular",
    express.json({ limit: "4kb" }),
    async (request, response, next) => {
      response.set("Cache-Control", "no-store");
      if (!request.is("application/json") || request.body?.confirmar !== true) {
        return response.status(400).json({ error: "confirmacion_requerida", mensaje: "La anulación requiere confirmación explícita." });
      }
      try {
        const penalizacion = await anularPenalizacion(pool, {
          edicionId: request.params.edicionId,
          penalizacionId: request.params.penalizacionId,
          actorId: request.usuario.id,
          datos: request.body,
        });
        response.status(200).json(penalizacion);
      } catch (error) {
        next(error);
      }
    },
  );

  router.post("/ediciones/:edicionId/escrutinio", express.json({ limit: "1kb" }), async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    if (!request.is("application/json") || request.body?.confirmar !== true) {
      return response.status(400).json({ error: "confirmacion_requerida", mensaje: "Confirmá la apertura del escrutinio." });
    }
    try {
      response.json(await abrirEscrutinio(pool, { edicionId: request.params.edicionId, actorId: request.usuario.id }));
    } catch (error) {
      next(error);
    }
  });

  router.post(
    "/ediciones/:edicionId/resultados/calcular",
    limitePesado,
    express.json({ limit: "2kb" }),
    async (request, response, next) => {
      response.set("Cache-Control", "no-store");
      if (!request.is("application/json") || request.body?.confirmar !== true) {
        return response.status(400).json({ error: "confirmacion_requerida", mensaje: "El cálculo requiere confirmación explícita." });
      }
      try {
        const snapshot = await calcularResultadosEdicion(pool, {
          edicionId: request.params.edicionId,
          actorId: request.usuario.id,
          datos: request.body,
        }, reglasOficiales);
        response.status(201).json(snapshot);
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    "/ediciones/:edicionId/resultados/:calculoId/empates/:empateId/resolver",
    express.json({ limit: "4kb" }),
    async (request, response, next) => {
      response.set("Cache-Control", "no-store");
      if (!request.is("application/json") || request.body?.confirmar !== true) {
        return response.status(400).json({ error: "confirmacion_requerida", mensaje: "La resolución requiere confirmación explícita." });
      }
      try {
        const empate = await resolverEmpateResultado(pool, {
          edicionId: request.params.edicionId,
          calculoId: request.params.calculoId,
          empateId: request.params.empateId,
          actorId: request.usuario.id,
          datos: request.body,
        });
        response.status(200).json(empate);
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    "/ediciones/:edicionId/resultados/:calculoId/publicar",
    express.json({ limit: "1kb" }),
    async (request, response, next) => {
      response.set("Cache-Control", "no-store");
      if (!request.is("application/json") || request.body?.confirmar !== true) {
        return response.status(400).json({ error: "confirmacion_requerida", mensaje: "La publicación requiere confirmación explícita." });
      }
      try {
        const snapshot = await publicarResultadoEdicion(pool, {
          edicionId: request.params.edicionId,
          calculoId: request.params.calculoId,
          actorId: request.usuario.id,
        }, reglasOficiales);
        response.status(200).json(snapshot);
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    "/ediciones/:edicionId/resultados/:calculoId/actas",
    limitePesado,
    express.json({ limit: "1kb" }),
    async (request, response, next) => {
      response.set("Cache-Control", "no-store");
      if (!request.is("application/json") || request.body?.confirmar !== true) {
        return response.status(400).json({
          error: "confirmacion_requerida",
          mensaje: "La emisión del acta requiere confirmación explícita.",
        });
      }
      try {
        const { repetida, acta } = await generarActa(pool, {
          edicionId: request.params.edicionId,
          calculoId: request.params.calculoId,
          actorId: request.usuario.id,
          datos: request.body,
        });
        response.status(repetida ? 200 : 201).json(acta);
      } catch (error) {
        next(error);
      }
    },
  );

  router.get("/noches", async (_request, response, next) => {
    try {
      const { rows } = await pool.query(
        `SELECT n.id, n.nombre, n.estado, e.id AS edicion_id, e.nombre AS edicion_nombre
           FROM noche n JOIN edicion e ON e.id = n.edicion_id
          WHERE n.tipo = 'COMPETENCIA' AND (e.retirada_en IS NULL OR n.estado IN ('CLOSED', 'SUSPENDED'))
          ORDER BY e.anio DESC, n.orden, n.id`,
      );
      response.set("Cache-Control", "no-store").json({ items: rows.map((n) => ({
        id: n.id, nombre: n.nombre, estado: n.estado, edicion: { id: n.edicion_id, nombre: n.edicion_nombre },
      })) });
    } catch (error) {
      next(error);
    }
  });

  router.get("/ediciones/:edicionId/noches/:nocheId/supervision", async (request, response, next) => {
    try {
      const { edicionId, nocheId } = request.params;
      const supervision = await consultarSupervisionNoche(pool, { edicionId, nocheId });
      response.set("Cache-Control", "no-store");
      if (!supervision) {
        response.status(404).json({ error: "noche_inexistente", mensaje: "La noche competitiva no existe en la edición." });
        return;
      }
      response.json(supervision);
    } catch (error) {
      next(error);
    }
  });

  router.get("/ediciones/:edicionId/noches/:nocheId/planillas/:planillaId/verificar", async (request, response, next) => {
    try {
      const { edicionId, nocheId, planillaId } = request.params;
      const verificacion = await verificarCustodiaPlanilla(pool, { edicionId, nocheId, planillaId });
      response.set("Cache-Control", "no-store");
      if (!verificacion) {
        response.status(404).json({ error: "planilla_inexistente", mensaje: "La planilla recibida no existe en esa noche." });
        return;
      }
      response.json(verificacion);
    } catch (error) {
      next(error);
    }
  });

  router.get("/ediciones/:edicionId/noches/:nocheId/actas", async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    try {
      const { edicionId, nocheId } = request.params;
      response.json(await listarActasJornada(pool, { edicionId, nocheId }));
    } catch (error) {
      next(error);
    }
  });

  router.get("/ediciones/:edicionId/noches/:nocheId/resumen/descargar", limiteDescargas, async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    try {
      const archivo = await obtenerResumenNocturno(pool, {
        edicionId: request.params.edicionId,
        nocheId: request.params.nocheId,
        actorId: request.usuario.id,
      });
      response.set("Content-Type", "application/pdf")
        .set("Content-Disposition", `attachment; filename="${archivo.filename}"`)
        .set("X-Acta-SHA256", archivo.sha256)
        .send(archivo.contenido);
    } catch (error) {
      next(error);
    }
  });

  router.post(
    "/ediciones/:edicionId/noches/:nocheId/planillas/:planillaId/actas",
    limitePesado,
    express.json({ limit: "1kb" }),
    async (request, response, next) => {
      response.set("Cache-Control", "no-store");
      if (!request.is("application/json") || request.body?.confirmar !== true) {
        return response.status(400).json({
          error: "confirmacion_requerida",
          mensaje: "La emisión del acta requiere confirmación explícita.",
        });
      }
      try {
        const { repetida, acta } = await generarActaPlanillaJornada(pool, {
          edicionId: request.params.edicionId,
          nocheId: request.params.nocheId,
          planillaId: request.params.planillaId,
          actorId: request.usuario.id,
          datos: request.body,
        });
        response.status(repetida ? 200 : 201).json(acta);
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    "/ediciones/:edicionId/noches/:nocheId/actas/lote",
    limitePesado,
    express.json({ limit: "1kb" }),
    async (request, response, next) => {
      response.set("Cache-Control", "no-store");
      if (!request.is("application/json") || request.body?.confirmar !== true) {
        return response.status(400).json({
          error: "confirmacion_requerida",
          mensaje: "La emisión del lote requiere confirmación explícita.",
        });
      }
      try {
        const lote = await generarLoteActasJornada(pool, {
          edicionId: request.params.edicionId,
          nocheId: request.params.nocheId,
          actorId: request.usuario.id,
          datos: request.body,
        });
        response
          .set("Content-Type", "application/pdf")
          .set("Content-Disposition", `attachment; filename="${lote.filename}"`)
          .set("X-Actas-Cantidad", String(lote.cantidad))
          .set("X-Actas-Numeros", lote.numeros.join(","))
          .send(lote.contenido);
      } catch (error) {
        next(error);
      }
    },
  );

  router.get("/ediciones/:edicionId/noches/:nocheId/actas/:actaId/descargar", limiteDescargas, async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    try {
      const archivo = await descargarActaJornada(pool, {
        actorId: request.usuario.id,
        edicionId: request.params.edicionId,
        nocheId: request.params.nocheId,
        actaId: request.params.actaId,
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

  router.get("/ediciones/:edicionId/noches/:nocheId/actas/:actaId/verificar", async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    try {
      const verificacion = await verificarActaJornada(pool, {
        edicionId: request.params.edicionId,
        nocheId: request.params.nocheId,
        actaId: request.params.actaId,
      });
      response.json(verificacion);
    } catch (error) {
      next(error);
    }
  });

  router.get("/ediciones/:edicionId/noches/:nocheId/cierre", async (request, response, next) => {
    try {
      const { edicionId, nocheId } = request.params;
      const { rows: [noche] } = await pool.query(
        `SELECT n.id, n.cerrada_en, e.retirada_en, motivo_bloqueo_cierre_noche(n.id, n.estado) AS motivo
           FROM noche n JOIN edicion e ON e.id = n.edicion_id
          WHERE n.id = $1 AND n.edicion_id = $2 AND n.tipo = 'COMPETENCIA'
            AND (e.retirada_en IS NULL OR n.estado IN ('CLOSED', 'SUSPENDED'))`,
        [nocheId, edicionId],
      );
      response.set("Cache-Control", "no-store");
      if (!noche) {
        response.status(404).json({ error: "noche_inexistente", mensaje: "La noche competitiva no existe en la edición." });
        return;
      }
      const avance = await consultarAvancePlanillas(pool, noche.id);
      response.json({ nocheId: noche.id, puedeCerrar: noche.motivo === null, motivo: noche.motivo,
        ...(noche.retirada_en && noche.cerrada_en ? { cerradaEn: noche.cerrada_en.toISOString() } : {}),
        ...(avance ? { avance } : {}),
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/ediciones/:edicionId/noches/:nocheId/cierre", express.json({ limit: "1kb" }), async (request, response, next) => {
    if (!request.is("application/json") || request.body?.confirmar !== true) {
      return response.status(400).json({ error: "confirmacion_cierre_requerida" });
    }
    try {
      const { edicionId, nocheId } = request.params;
      const resultado = await cerrarNoche(pool, { edicionId, nocheId, actorId: request.usuario.id });
      response.set("Cache-Control", "no-store");
      if (resultado.estado === "inexistente") {
        return response.status(404).json({ error: "noche_inexistente", mensaje: "La noche competitiva no existe en la edición." });
      }
      if (resultado.estado === "bloqueada") {
        return response.status(409).json({ error: resultado.motivo });
      }
      return response.json({
        nocheId: resultado.nocheId,
        estado: "CLOSED",
        cerradaEn: resultado.cerradaEn.toISOString(),
      });
    } catch (error) {
      if (error.code === "23514" && error.message === "CIERRE_REQUIERE_ESCRIBANO") {
        return response.status(403).json({ error: "sin_permiso" });
      }
      next(error);
    }
  });

  router.post(
    "/ediciones/:edicionId/noches/:nocheId/suspender",
    express.json({ limit: "4kb" }),
    async (request, response, next) => {
      response.set("Cache-Control", "no-store");
      if (!request.is("application/json") || request.body?.confirmar !== true) {
        return response.status(400).json({
          error: "confirmacion_requerida",
          mensaje: "La suspensión requiere confirmación explícita.",
        });
      }
      try {
        const { edicionId, nocheId } = request.params;
        const resultado = await suspenderNoche(pool, {
          edicionId,
          nocheId,
          actorId: request.usuario.id,
          motivo: request.body?.motivo,
          referenciaActa: request.body?.referenciaActa,
        });
        if (resultado.estado === "campos_invalidos") {
          return response.status(400).json({ error: "campos_invalidos", mensaje: resultado.mensaje });
        }
        if (resultado.estado === "inexistente") {
          return response.status(404).json({ error: "noche_inexistente", mensaje: "La noche competitiva no existe en la edición." });
        }
        if (resultado.estado === "bloqueada") {
          return response.status(409).json({ error: resultado.motivo });
        }
        return response.status(200).json({
          nocheId: resultado.nocheId,
          estado: "SUSPENDED",
          suspendidaEn: resultado.suspendidaEn.toISOString(),
          motivoSuspension: resultado.motivoSuspension,
          referenciaActaSuspension: resultado.referenciaActaSuspension,
        });
      } catch (error) {
        if (error.code === "23514" && error.message === "SUSPENSION_REQUIERE_ESCRIBANO") {
          return response.status(403).json({ error: "sin_permiso" });
        }
        if (error.code === "23514" && error.message === "EDICION_NO_ABIERTA") {
          return response.status(409).json({ error: "edicion_no_abierta", mensaje: "La edición no está abierta." });
        }
        next(error);
      }
    },
  );

  router.get("/ediciones/:edicionId/incidencias-asistencia", async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    try {
      response.json(await listarIncidenciasAsistencia(pool, { edicionId: request.params.edicionId }));
    } catch (error) {
      next(error);
    }
  });

  router.post(
    "/ediciones/:edicionId/incidencias-asistencia/:incidenciaId/resolver",
    express.json({ limit: "4kb" }),
    async (request, response, next) => {
      response.set("Cache-Control", "no-store");
      if (!request.is("application/json") || request.body?.confirmar !== true) {
        return response.status(400).json({
          error: "confirmacion_requerida",
          mensaje: "La resolución requiere confirmación explícita.",
        });
      }
      try {
        const resuelta = await resolverIncidenciaAsistencia(pool, {
          edicionId: request.params.edicionId,
          incidenciaId: request.params.incidenciaId,
          actorId: request.usuario.id,
          datos: request.body,
        });
        response.status(200).json(resuelta);
      } catch (error) {
        next(error);
      }
    },
  );

  router.get("/ediciones/:edicionId/resoluciones-coc", async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    try {
      response.json(await listarResolucionesCoc(pool, { edicionId: request.params.edicionId }));
    } catch (error) {
      next(error);
    }
  });

  router.post(
    "/ediciones/:edicionId/resoluciones-coc",
    express.json({ limit: "8kb" }),
    async (request, response, next) => {
      response.set("Cache-Control", "no-store");
      if (!request.is("application/json") || request.body?.confirmar !== true) {
        return response.status(400).json({
          error: "confirmacion_requerida",
          mensaje: "La resolución requiere confirmación explícita.",
        });
      }
      try {
        const { repetida, resolucion } = await registrarResolucionCoc(pool, {
          edicionId: request.params.edicionId,
          actorId: request.usuario.id,
          datos: request.body,
        });
        response.status(repetida ? 200 : 201).json(resolucion);
      } catch (error) {
        next(error);
      }
    },
  );

  router.get("/ediciones/:edicionId/sustituciones", async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    try {
      const nocheId = typeof request.query.nocheId === "string" && request.query.nocheId !== ""
        ? request.query.nocheId
        : undefined;
      response.json(await listarSustitucionesParticipante(pool, {
        edicionId: request.params.edicionId,
        nocheId,
      }));
    } catch (error) {
      next(error);
    }
  });

  router.post(
    "/ediciones/:edicionId/sustituciones/:sustitucionId/supervisar",
    express.json({ limit: "4kb" }),
    async (request, response, next) => {
      response.set("Cache-Control", "no-store");
      if (!request.is("application/json") || request.body?.confirmar !== true) {
        return response.status(400).json({
          error: "confirmacion_requerida",
          mensaje: "La supervisión requiere confirmación explícita.",
        });
      }
      try {
        response.json(await supervisarSustitucionParticipante(pool, {
          edicionId: request.params.edicionId,
          sustitucionId: request.params.sustitucionId,
          actorId: request.usuario.id,
          datos: request.body,
        }));
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
