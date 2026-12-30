import { join } from "node:path";
import express from "express";
import { fromNodeHeaders, toNodeHandler } from "better-auth/node";
import { crearRutasAdminAsignaciones } from "./modules/votacion/admin-asignaciones.routes.js";
import { crearRutasAdminEdiciones } from "./modules/ediciones/admin-ediciones.routes.js";
import { crearRutasAdminPadron } from "./modules/padron/admin-padron.routes.js";
import { crearRutasAdminApertura } from "./modules/ediciones/admin-apertura.routes.js";
import { crearRutasAdminReglamento } from "./modules/reglamento/admin-reglamento.routes.js";
import { crearRutasAdminPlanilla } from "./modules/reglamento/admin-planilla.routes.js";
import { crearRutasAdminInvitaciones } from "./modules/usuarios/admin-invitaciones.routes.js";
import { crearRutasMiCuenta } from "./modules/auth/mi-cuenta.routes.js";
import { crearRutasRecuperacion } from "./modules/auth/recuperacion.routes.js";
import { crearRutasAdminUsuarios } from "./modules/usuarios/admin-usuarios.routes.js";
import { crearRutaAceptarInvitacion } from "./modules/usuarios/invitaciones-publicas.routes.js";
import { iniciarContextoPeticion } from "./http/contexto-peticion.js";
import { crearMiddlewareLimite } from "./http/limite-peticiones.js";
import { crearRutasJurado } from "./modules/votacion/jurado.routes.js";
import { crearRutasEscribano } from "./modules/escribano/escribano.routes.js";
import { crearRutasComisario } from "./modules/comisario/comisario.routes.js";
import { crearRutasAdminComisarios } from "./modules/comisario/designaciones.js";
import { crearRutasResultados } from "./modules/resultados/resultados.routes.js";
import { crearRutasConsultaActas } from "./modules/actas/actas-resultados.routes.js";
import { requerirAdministrador, requerirAlgunRol } from "./http/autorizacion.js";
import { manejarErrores } from "./http/manejo-errores.js";

// Crea la aplicación Express con todas sus rutas.
// auth es opcional: sin él solo quedan /health y, si hay clienteDir, el cliente web.
export function createApp({
  pool,
  auth,
  appUrl,
  enviarInvitacion,
  secret,
  baseUrl,
  clienteDir,
  trustProxy = false,
  env = process.env,
  limitarPeticiones = process.env.NODE_ENV === "production",
  reglasOficiales,
}) {
  const app = express();
  app.disable("x-powered-by");
  // Con un proxy delante, request.ip sale de X-Forwarded-For solo si el número de saltos es confiable.
  // Sin esto, todos los usuarios detrás del proxy compartirían la IP y el límite por IP sería injusto.
  app.set("trust proxy", trustProxy);

  const usaHttps = typeof baseUrl === "string" && baseUrl.startsWith("https://");
  const origenesPermitidos = new Set();
  for (const candidato of [appUrl, baseUrl]) {
    if (typeof candidato !== "string" || !candidato) continue;
    try {
      origenesPermitidos.add(new URL(candidato).origin);
    } catch {
      // Se ignoran URLs malformadas aquí; config.js las rechaza al arrancar.
    }
  }
  const metodosSinCuerpo = new Set(["GET", "HEAD", "OPTIONS"]);

  app.use((request, response, next) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("X-Frame-Options", "DENY");
    response.setHeader("Referrer-Policy", "no-referrer");
    response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    response.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    );
    if (request.secure || usaHttps) {
      response.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
  });

  // Las respuestas de la API nunca deben almacenarse en cachés compartidos ni locales,
  // y las rutas mutadoras de Express validan Origin/Sec-Fetch-Site frente a CSRF.
  app.use("/api", (request, response, next) => {
    response.setHeader("Cache-Control", "no-store");
    if (
      metodosSinCuerpo.has(request.method)
      || request.path === "/auth"
      || request.path.startsWith("/auth/")
    ) {
      next();
      return;
    }

    const secFetchSite = typeof request.headers["sec-fetch-site"] === "string"
      ? request.headers["sec-fetch-site"].toLowerCase()
      : "";
    if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
      response.status(403).json({
        error: "origen_no_permitido",
        mensaje: "Origen de la petición no permitido.",
      });
      return;
    }

    const permitidos = new Set(origenesPermitidos);
    if (permitidos.size === 0 && typeof request.headers.host === "string" && request.headers.host) {
      permitidos.add(`http://${request.headers.host}`);
      permitidos.add(`https://${request.headers.host}`);
    }

    const origin = typeof request.headers.origin === "string" ? request.headers.origin : "";
    if (origin) {
      if (!permitidos.has(origin)) {
        response.status(403).json({
          error: "origen_no_permitido",
          mensaje: "Origen de la petición no permitido.",
        });
        return;
      }
      next();
      return;
    }

    const referer = typeof request.headers.referer === "string" ? request.headers.referer : "";
    if (request.headers.cookie) {
      if (referer) {
        let origenReferer = "";
        try {
          origenReferer = new URL(referer).origin;
        } catch {
          origenReferer = "";
        }
        if (!origenReferer || !permitidos.has(origenReferer)) {
          response.status(403).json({
            error: "origen_no_permitido",
            mensaje: "Origen de la petición no permitido.",
          });
          return;
        }
        next();
        return;
      }
      if (secFetchSite !== "same-origin") {
        response.status(403).json({
          error: "origen_no_permitido",
          mensaje: "Origen de la petición no permitido.",
        });
        return;
      }
    }

    next();
  });

  const limitePublico = crearMiddlewareLimite({
    pool,
    prefijo: "publico",
    ventanaSegundos: 60,
    maximo: 20,
    habilitado: limitarPeticiones,
  });
  const limiteHealth = crearMiddlewareLimite({
    pool,
    prefijo: "health",
    ventanaSegundos: 60,
    maximo: 60,
    habilitado: limitarPeticiones,
  });

  // Better Auth gestiona sus propias rutas. Se monta antes de cualquier middleware de cuerpo.
  if (auth) {
    // Una sola fuente de la sesión para todos los routers: la identidad siempre
    // se deriva de las cabeceras de la petición, nunca de datos enviados por el cliente.
    const obtenerSesion = (request) => auth.api.getSession({ headers: fromNodeHeaders(request.headers) });

    // Abre el contexto (IP, fallo de entrega) para cada petición de autenticación.
    app.use("/api/auth", iniciarContextoPeticion);
    // Todas las rutas /api/auth/* las responde Better Auth.
    app.all("/api/auth/*splat", toNodeHandler(auth));

    // Ruta pública para aceptar invitaciones.
    app.use("/api/invitaciones", limitePublico, crearRutaAceptarInvitacion({ pool, secret, baseUrl }));

    // Verificación previa del enlace de recuperación (público con token).
    app.use("/api/recuperacion", limitePublico, crearRutasRecuperacion({ pool }));

    // Datos propios de la persona con sesión (sus roles), para el selector de rol.
    app.use(
      "/api/mi-cuenta",
      crearRutasMiCuenta({
        pool,
        obtenerSesion,
      }),
    );

    // Lectura del Jurado: contextos y planilla esperada, sin puntajes.
    app.use(
      "/api/jurado",
      crearRutasJurado({
        pool,
        obtenerSesion,
        limitarPeticiones,
      }),
    );

    app.use("/api/escribano", crearRutasEscribano({ pool, obtenerSesion, limitarPeticiones, reglasOficiales }));
    app.use("/api/comisario", crearRutasComisario({ pool, obtenerSesion, limitarPeticiones }));
    app.use(
      "/api/resultados",
      requerirAlgunRol({ pool, obtenerSesion, codigos: ["ESCRIBANO", "ADMINISTRADOR"] }),
      crearRutasResultados({ pool, autenticar: false, env, reglasOficiales }),
      crearRutasConsultaActas({ pool, autenticar: false, limitarPeticiones }),
    );

    // Administración de usuarios. La sesión se lee con las cabeceras de la petición.
    app.use(
      "/api/admin/usuarios",
      crearRutasAdminUsuarios({
        pool,
        obtenerSesion,
      }),
    );

    // Administración de ediciones: una única comprobación de ADMINISTRADOR por petición.
    app.use(
      "/api/admin/ediciones",
      requerirAdministrador({ pool, obtenerSesion }),
      crearRutasAdminEdiciones({ pool, autenticar: false, reglasOficiales }),
      crearRutasAdminComisarios({ pool, autenticar: false }),
      crearRutasAdminPadron({ pool, autenticar: false }),
      crearRutasAdminReglamento({ pool, autenticar: false }),
      crearRutasAdminPlanilla({ pool, autenticar: false }),
      crearRutasAdminApertura({ pool, autenticar: false }),
    );

    // Consulta de asignaciones de jurados y de jurados disponibles.
    app.use(
      "/api/admin",
      crearRutasAdminAsignaciones({
        pool,
        obtenerSesion,
      }),
    );

    // Administración de invitaciones.
    app.use(
      "/api/admin/invitaciones",
      crearRutasAdminInvitaciones({
        pool,
        appUrl,
        enviar: enviarInvitacion,
        obtenerSesion,
        limitarPeticiones,
      }),
    );
  }

  // Comprobación de salud: responde 200 si la base contesta y 503 si no.
  app.get("/health", limiteHealth, async (_request, response) => {
    try {
      await pool.query("SELECT 1");
      response.status(200).json({ status: "ok", database: "ok" });
    } catch {
      response.status(503).json({
        status: "error",
        database: "unavailable",
      });
    }
  });

  // Mismo origen en producción: Express sirve el cliente compilado y su fallback de aplicación.
  // Las rutas /api que no existen responden 404 y nunca reciben index.html.
  if (clienteDir) {
    // Sirve los archivos estáticos (JS, CSS, imágenes) del cliente compilado.
    app.use(
      express.static(clienteDir, {
        setHeaders: (response, rutaArchivo) => {
          if (/[\\/](?:sw\.js|index\.html)$/.test(rutaArchivo)) {
            response.setHeader("Cache-Control", "no-cache");
          } else if (/[\\/]assets[\\/]/.test(rutaArchivo)) {
            response.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          }
        },
      }),
    );
    // Cualquier otra ruta devuelve index.html, para que el cliente resuelva su propio ruteo.
    app.get("/*splat", (request, response, next) => {
      if (request.path.startsWith("/api/") || request.path === "/api") {
        next();
        return;
      }
      response.setHeader("Cache-Control", "no-cache");
      response.sendFile(join(clienteDir, "index.html"));
    });
  }

  // Último middleware: cualquier error no manejado responde JSON controlado,
  // sin stack traces ni detalles de infraestructura.
  app.use(manejarErrores);

  return app;
}
