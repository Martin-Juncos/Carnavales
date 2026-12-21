import { Router, json } from "express";
import { consultarMarcas, registrarMarca } from "./marcas.js";
import { procesarControles } from "./controles.js";
import {
  consultarDocumento,
  consultarDocumentos,
  descargarDocumento,
  emitirDocumento,
  registrarFirma,
  verificarDocumento,
} from "./documentos.js";
import { uuid } from "./operacion.js";
import { requerirAlgunRol } from "../../http/autorizacion.js";
import { crearMiddlewareLimite } from "../../http/limite-peticiones.js";
import { ErrorDominio } from "../../shared/errores.js";

const jornada = `n.id, n.nombre, n.estado, json_build_object('id', e.id, 'nombre', e.nombre) AS edicion`;
const designaciones = `
  FROM designacion_comisario d
  JOIN noche n ON n.id = d.noche_id AND n.edicion_id = d.edicion_id
  JOIN edicion e ON e.id = d.edicion_id
  WHERE d.usuario_id = $1 AND d.revocada_en IS NULL AND e.retirada_en IS NULL`;

// Las rutas del Comisario responden JSON ya normalizado; los errores de dominio
// se traducen aquí para no filtrar detalles de PostgreSQL.
function responder(accion) {
  return async (request, response, next) => {
    try {
      const { status, cuerpo } = await accion(request);
      response.status(status).json(cuerpo);
    } catch (error) {
      if (error instanceof ErrorDominio) {
        response.status(error.status ?? 400).json({
          error: error.codigo,
          ...(error.message && error.message !== error.codigo ? { mensaje: error.message } : {}),
        });
        return;
      }
      next(error);
    }
  };
}

export function crearRutasComisario({ pool, obtenerSesion, limitarPeticiones = false }) {
  const router = Router();
  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  router.use(requerirAlgunRol({ pool, obtenerSesion, codigos: ["COMISARIO"] }));
  const limiteDocumentos = crearMiddlewareLimite({
    pool,
    prefijo: "comisario-docs",
    ventanaSegundos: 60,
    maximo: 30,
    habilitado: limitarPeticiones,
    obtenerClave: (request) => request.usuario.id,
  });
  const limiteDescargas = crearMiddlewareLimite({
    pool,
    prefijo: "comisario-descargas",
    ventanaSegundos: 60,
    maximo: 60,
    habilitado: limitarPeticiones,
    obtenerClave: (request) => request.usuario.id,
  });
  const leerJson = json({ limit: "32kb" });

  router.get("/noches", async (req, res) => {
    const { rows } = await pool.query(
      `SELECT ${jornada} ${designaciones} ORDER BY e.anio DESC, e.id, n.orden`, [req.usuario.id],
    );
    res.json({ items: rows });
  });

  router.get("/noches/:nocheId", async (req, res) => {
    const { nocheId } = req.params;
    const noDisponible = () => res.status(404).json({ error: "noche_no_disponible" });
    if (!uuid.test(nocheId)) return noDisponible();
    const { rows } = await pool.query(
      `SELECT ${jornada}, d.ayudantes, ARRAY(
         SELECT json_build_object('id', p.id, 'orden', p.orden_presentacion,
                                  'comparsa', c.nombre, 'programadoEn', p.programado_en,
                                  'ingresoEn', ingreso.observada_en)
           FROM orden_presentacion p
           JOIN comparsa c ON c.id = p.comparsa_id AND c.edicion_id = p.edicion_id
           LEFT JOIN marca_desfile ingreso ON ingreso.pasada_id = p.id AND ingreso.tipo = 'INGRESO'
          WHERE p.noche_id = n.id AND p.edicion_id = e.id AND p.estado = 'SCHEDULED' AND c.activa
          ORDER BY p.orden_presentacion
       ) AS pasadas
       ${designaciones} AND n.id = $2`, [req.usuario.id, nocheId],
    );
    if (!rows.length) return noDisponible();
    res.json(rows[0]);
  });
  const ruta = "/noches/:nocheId/pasadas/:pasadaId/marcas";
  router.param("pasadaId", (req, res, next, id) => {
    if (!uuid.test(id) || !uuid.test(req.params.nocheId)) return res.status(404).json({ error: "pasada_no_disponible" });
    next();
  });
  router.get(ruta, async (req, res) => {
    const detalle = await consultarMarcas(pool, req.usuario.id, req.params);
    if (!detalle) return res.status(404).json({ error: "pasada_no_disponible" });
    res.json(detalle);
  });
  router.post(ruta, leerJson, async (req, res) => {
    const { status, cuerpo } = await registrarMarca(pool, req.usuario.id, req.params, req.body);
    res.status(status).json(cuerpo);
  });
  const controles = ["/noches/:nocheId/controles", "/noches/:nocheId/pasadas/:pasadaId/controles"];
  async function atender(req, res) {
    if (!uuid.test(req.params.nocheId)) return res.status(404).json({ error: "noche_no_disponible" });
    const { status, cuerpo } = await procesarControles(pool, req.usuario.id, req.params,
      req.method === "POST" ? req.body ?? {} : null);
    res.status(status).json(cuerpo);
  }
  router.get(controles, atender);
  router.post(controles, leerJson, atender);

  // Documentos: planilla de control por pasada e informe nocturno.
  const documentosPasada = "/noches/:nocheId/pasadas/:pasadaId/documentos";
  const documentosNoche = "/noches/:nocheId/documentos";
  const documento = "/noches/:nocheId/documentos/:documentoId";

  router.get(documentosPasada, responder((req) =>
    consultarDocumentos(pool, req.usuario.id, { nocheId: req.params.nocheId, pasadaId: req.params.pasadaId })));
  router.post(documentosPasada, limiteDocumentos, leerJson, responder((req) =>
    emitirDocumento(pool, req.usuario.id, { nocheId: req.params.nocheId, pasadaId: req.params.pasadaId }, req.body)));
  router.get(documentosNoche, responder((req) =>
    consultarDocumentos(pool, req.usuario.id, { nocheId: req.params.nocheId })));
  router.post(documentosNoche, limiteDocumentos, leerJson, responder((req) =>
    emitirDocumento(pool, req.usuario.id, { nocheId: req.params.nocheId }, req.body)));

  router.get(`${documento}/descargar`, limiteDescargas, async (req, res, next) => {
    try {
      const archivo = await descargarDocumento(pool, req.usuario.id, req.params);
      res
        .set("Content-Type", archivo.contentType)
        .set("Content-Disposition", `attachment; filename="${archivo.filename}"`)
        .set("X-Documento-SHA256", archivo.sha256)
        .set("X-Documento-Version", String(archivo.version))
        .set("X-Documento-Muestra", "true")
        .send(archivo.contenido);
    } catch (error) {
      if (error instanceof ErrorDominio) {
        res.status(error.status ?? 400).json({ error: error.codigo });
        return;
      }
      next(error);
    }
  });
  router.get(`${documento}/verificar`, responder((req) =>
    verificarDocumento(pool, req.usuario.id, req.params)));
  router.get(documento, responder((req) =>
    consultarDocumento(pool, req.usuario.id, req.params)));
  router.post(`${documento}/firmas`, leerJson, responder((req) =>
    registrarFirma(pool, req.usuario.id, req.params, req.body)));
  return router;
}
