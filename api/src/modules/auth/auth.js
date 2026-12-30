import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { twoFactor } from "better-auth/plugins/two-factor";
import { HEADER_IP_INTERNA, contextoPeticion } from "../../http/contexto-peticion.js";
import {
  consultarBloqueoCuenta,
  consumirLimite,
  crearStorageRateLimitAuth,
  limpiarLimite,
} from "../../http/limite-peticiones.js";
import { registrarAuditoria } from "../../shared/auditoria.js";
import { registrarEnvioOtp } from "./limite-envio-otp.js";

// Rutas internas de Better Auth usadas en hooks y auditoría.
const rutaInicioSesion = "/sign-in/email";
const rutaCierreSesion = "/sign-out";
const rutaEnvioOtp = "/two-factor/send-otp";
const rutaVerificarOtp = "/two-factor/verify-otp";
const rutaCambioContrasena = "/change-password";

// Endpoints de Better Auth deshabilitados por seguridad del dominio:
// - 2FA por correo es obligatorio (no puede deshabilitarse ni usarse TOTP/códigos de respaldo).
// - Los nombres oficiales mostrados en actas no pueden ser sobrescritos por el propio usuario.
const rutasBloqueadas = new Set([
  "/two-factor/disable",
  "/two-factor/enable",
  "/two-factor/generate-backup-codes",
  "/two-factor/get-totp-uri",
  "/two-factor/verify-totp",
  "/two-factor/verify-backup-code",
  "/update-user",
]);

// Devuelve el id del usuario al que pertenece el desafío de segundo factor.
// Lee la cookie firmada `two_factor` del mismo modo que lo hace Better Auth.
async function usuarioDelDesafio(ctx) {
  const cookie = ctx.context.createAuthCookie("two_factor");
  const firmada = await ctx.getSignedCookie(cookie.name, ctx.context.secret);
  if (!firmada) return null;
  const verificacion = await ctx.context.internalAdapter.findVerificationValue(firmada);
  return verificacion?.value ?? null;
}

// Envío por defecto del OTP: todavía no hay proveedor de correo, así que falla de forma explícita.
// Nunca se registra el código en consola.
async function sinEntregaConfigurada() {
  throw new Error("La entrega de correos no está configurada.");
}

// Crea la instancia de Better Auth del proyecto, con las tablas en español y las reglas del diseño.
// allowSignUp solo lo usa el comando de bootstrap y la aceptación de invitaciones; en la aplicación el registro público queda cerrado.
export function createAuth({
  pool,
  secret,
  baseUrl,
  allowSignUp = false,
  sendOTP = sinEntregaConfigurada,
  // Orígenes desde los que el navegador puede llamar a la autenticación (el cliente web en desarrollo).
  origenesConfiables = [],
  // Envía el enlace de recuperación de contraseña. Recibe { user, token }.
  enviarRecuperacion = sinEntregaConfigurada,
  // Tope de envíos OTP por IP dentro de la ventana (configurable para Wi-Fi NAT del evento).
  maximoOtpPorIp,
  // Rate limiting de Better Auth respaldado por PostgreSQL (activo en producción por defecto).
  habilitarRateLimit = process.env.NODE_ENV === "production",
  // En producción despacha el correo de recuperación en segundo plano para evitar enumeración temporal.
  recuperacionAsincrona = false,
}) {
  const topeNat = Math.max(30, maximoOtpPorIp ?? 30);
  return betterAuth({
    // Better Auth rechaza con 403 cualquier petición cuyo origen no esté aquí (además de baseUrl).
    trustedOrigins: origenesConfiables,
    rateLimit: {
      enabled: habilitarRateLimit,
      window: 60,
      max: Math.max(120, topeNat * 4),
      customStorage: crearStorageRateLimitAuth(pool),
      customRules: {
        // Umbrales compatibles con Wi-Fi NAT del evento (anulan el límite global de 3/10s).
        "/sign-in/email": { window: 60, max: topeNat },
        "/two-factor/send-otp": { window: 60, max: topeNat },
        "/two-factor/verify-otp": { window: 60, max: topeNat * 2 },
        "/request-password-reset": { window: 60, max: 10 },
        "/reset-password": { window: 60, max: 10 },
        "/change-password": { window: 60, max: 10 },
      },
    },
    // La IP del cliente se toma únicamente de la cabecera interna validada por Express trust proxy.
    advanced: {
      ipAddress: {
        ipAddressHeaders: [HEADER_IP_INTERNA],
      },
    },
    hooks: {
      // Se ejecuta antes de cada petición. Bloquea rutas prohibidas, trustDevice y aplica límites OTP.
      before: createAuthMiddleware(async (ctx) => {
        if (rutasBloqueadas.has(ctx.path)) {
          throw APIError.from("FORBIDDEN", {
            message: "Operación no permitida.",
            code: "OPERACION_NO_PERMITIDA",
          });
        }
        const peticion = contextoPeticion.getStore();
        if (ctx.path === rutaInicioSesion) {
          if (habilitarRateLimit) {
            const correo = typeof ctx.body?.email === "string" ? ctx.body.email.trim().toLowerCase() : "";
            if (peticion && correo) peticion.correoLogin = correo;
            if (correo) {
              const bloqueo = await consultarBloqueoCuenta(pool, {
                clave: `rl:login-fallo:${correo}`,
                ventanaSegundos: 900,
                maximo: 5,
              });
              if (bloqueo.bloqueado) {
                throw APIError.from("TOO_MANY_REQUESTS", {
                  message: "Demasiados intentos fallidos para esta cuenta. Intentá nuevamente en unos minutos.",
                  code: "CUENTA_BLOQUEADA_TEMPORALMENTE",
                });
              }
            }
          }
          return;
        }
        if (ctx.path === rutaVerificarOtp) {
          if (ctx.body?.trustDevice) {
            throw APIError.from("BAD_REQUEST", {
              message: "No se permite omitir el segundo factor en este dispositivo.",
              code: "TRUST_DEVICE_NO_PERMITIDO",
            });
          }
          const usuarioId = await usuarioDelDesafio(ctx);
          if (peticion && usuarioId) peticion.usuarioOtpId = usuarioId;
          return;
        }
        if (ctx.path === rutaCierreSesion) {
          const tokenSesion = await ctx.getSignedCookie(
            ctx.context.authCookies.sessionToken.name,
            ctx.context.secret,
          );
          if (tokenSesion) {
            const sesionActual = await ctx.context.internalAdapter
              .findSession(tokenSesion)
              .catch(() => null);
            if (sesionActual?.session && peticion) {
              peticion.sesionCerrada = {
                usuarioId: sesionActual.session.userId,
                sesionId: sesionActual.session.id,
              };
            }
          }
          return;
        }
        if (ctx.path !== rutaEnvioOtp) return;
        const usuarioId = await usuarioDelDesafio(ctx);
        if (!usuarioId) {
          throw APIError.from("UNAUTHORIZED", {
            message: "Desafío de segundo factor inválido o vencido.",
            code: "DESAFIO_2FA_REQUERIDO",
          });
        }

        // Aplica la espera por cuenta y el límite por IP. Si no se cumplen, no se envía nada.
        const ip = peticion?.ip ?? "desconocida";
        if (peticion) peticion.usuarioOtpId = usuarioId;
        const resultado = await registrarEnvioOtp(pool, {
          usuarioId,
          ip,
          ...(maximoOtpPorIp !== undefined ? { maximoPorIp: maximoOtpPorIp } : {}),
        });
        if (!resultado.permitido) {
          throw APIError.from("TOO_MANY_REQUESTS", {
            message:
              resultado.motivo === "cuenta"
                ? "Esperá 30 segundos antes de pedir otro código."
                : "Demasiadas solicitudes desde esta conexión. Intentá más tarde.",
            code: "LIMITE_ENVIO_OTP",
          });
        }
      }),
      // Se ejecuta después de cada petición. Si la entrega del OTP falló, responde un error genérico.
      // El detalle del fallo queda fuera de la respuesta.
      after: createAuthMiddleware(async (ctx) => {
        const peticion = contextoPeticion.getStore();
        const fallo = ctx.context.returned instanceof APIError || ctx.context.returned instanceof Error;

        if (ctx.path === rutaInicioSesion && habilitarRateLimit) {
          const correo = peticion?.correoLogin
            ?? (typeof ctx.body?.email === "string" ? ctx.body.email.trim().toLowerCase() : "");
          if (correo) {
            const codigoRetorno = ctx.context.returned?.body?.code;
            const statusRetorno = ctx.context.returned?.statusCode;
            if (fallo && statusRetorno !== 429 && codigoRetorno !== "CUENTA_BLOQUEADA_TEMPORALMENTE") {
              await consumirLimite(pool, {
                clave: `rl:login-fallo:${correo}`,
                ventanaSegundos: 900,
                maximo: 5,
              });
            } else if (!fallo) {
              await limpiarLimite(pool, `rl:login-fallo:${correo}`);
            }
          }
        }
        if (ctx.path === rutaEnvioOtp) {
          if (peticion?.entregaFallida) {
            throw APIError.from("SERVICE_UNAVAILABLE", {
              message: "No se pudo enviar el código. Intentá de nuevo más tarde.",
              code: "ENTREGA_OTP_FALLIDA",
            });
          }
          if (!fallo && peticion?.usuarioOtpId) {
            await registrarAuditoria(pool, {
              actorId: peticion.usuarioOtpId,
              operacion: "otp_enviado",
              entidadTipo: "autenticacion",
              entidadId: peticion.usuarioOtpId,
            });
          }
          return;
        }

        if (ctx.path === rutaVerificarOtp) {
          if (!fallo && ctx.context.newSession?.session?.id) {
            // Una sola sesión activa por cuenta, aplicada únicamente después de superar el 2FA.
            await pool.query("DELETE FROM sesion WHERE usuario_id = $1 AND id <> $2", [
              ctx.context.newSession.user.id,
              ctx.context.newSession.session.id,
            ]);
            await registrarAuditoria(pool, {
              actorId: ctx.context.newSession.user.id,
              operacion: "sesion_iniciada",
              entidadTipo: "sesion",
              entidadId: ctx.context.newSession.session.id,
            });
          } else if (fallo && peticion?.usuarioOtpId) {
            const { rows: [existe] } = await pool.query(
              "SELECT id FROM usuario WHERE id = $1",
              [peticion.usuarioOtpId],
            );
            if (existe) {
              await registrarAuditoria(pool, {
                actorId: existe.id,
                operacion: "otp_fallido",
                entidadTipo: "autenticacion",
                entidadId: existe.id,
              });
            }
          }
          return;
        }

        if (ctx.path === rutaInicioSesion) {
          if (fallo && typeof ctx.body?.email === "string" && ctx.body.email.trim()) {
            const { rows: [usuario] } = await pool.query(
              "SELECT id FROM usuario WHERE lower(correo) = lower($1)",
              [ctx.body.email.trim()],
            );
            if (usuario) {
              await registrarAuditoria(pool, {
                actorId: usuario.id,
                operacion: "login_fallido",
                entidadTipo: "autenticacion",
                entidadId: usuario.id,
              });
            }
          }
          return;
        }

        if (ctx.path === rutaCierreSesion) {
          if (!fallo && peticion?.sesionCerrada) {
            await registrarAuditoria(pool, {
              actorId: peticion.sesionCerrada.usuarioId,
              operacion: "sesion_cerrada",
              entidadTipo: "sesion",
              entidadId: peticion.sesionCerrada.sesionId,
            });
          }
          return;
        }

        if (ctx.path === rutaCambioContrasena) {
          const actorId = ctx.context.session?.user?.id;
          if (!fallo && actorId) {
            await registrarAuditoria(pool, {
              actorId,
              operacion: "contrasena_cambiada",
              entidadTipo: "autenticacion",
              entidadId: actorId,
            });
          }
        }
      }),
    },

    baseURL: baseUrl,
    secret,
    database: pool,

    // Mapeo de la tabla de usuarios: los nombres de Better Auth se traducen a columnas en español.
    user: {
      modelName: "usuario",
      fields: {
        name: "nombre",
        email: "correo",
        emailVerified: "correo_verificado",
        image: "imagen_perfil",
        createdAt: "creado_en",
        updatedAt: "actualizado_en",
      },
    },
    // Mapeo de cuentas (credenciales e identidades de proveedor).
    account: {
      modelName: "cuenta",
      fields: {
        accountId: "id_cuenta",
        providerId: "id_proveedor",
        userId: "usuario_id",
        accessToken: "token_acceso",
        refreshToken: "token_actualizacion",
        idToken: "id_token",
        accessTokenExpiresAt: "token_acceso_vence_en",
        refreshTokenExpiresAt: "token_actualizacion_vence_en",
        scope: "alcance",
        password: "hash_contrasena",
        createdAt: "creado_en",
        updatedAt: "actualizado_en",
      },
    },
    // Mapeo de sesiones y duración de cada sesión.
    session: {
      modelName: "sesion",
      fields: {
        expiresAt: "vence_en",
        token: "token",
        createdAt: "creado_en",
        updatedAt: "actualizado_en",
        ipAddress: "direccion_ip",
        userAgent: "agente_usuario",
        userId: "usuario_id",
      },
      // Criterio del diseño: 12 horas sin actividad (expiresIn) y renovación de la fecha cada 10 minutos (updateAge).
      expiresIn: 60 * 60 * 12,
      updateAge: 60 * 10,
    },
    // Mapeo de la tabla de verificaciones temporales (por ejemplo, desafíos del segundo factor).
    verification: {
      modelName: "verificacion",
      fields: {
        identifier: "identificador",
        value: "valor",
        expiresAt: "vence_en",
        createdAt: "creado_en",
        updatedAt: "actualizado_en",
      },
    },

    // Acceso con correo y contraseña.
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 10,
      // Con allowSignUp en false, nadie puede registrarse por su cuenta.
      disableSignUp: !allowSignUp,
      // La aceptación de una invitación no inicia sesión: primero viene el segundo factor.
      autoSignIn: false,
      // Al cambiar la contraseña por recuperación, se cierran todas las sesiones abiertas.
      revokeSessionsOnPasswordReset: true,
      // El enlace de recuperación vence a los 60 minutos.
      resetPasswordTokenExpiresIn: 60 * 60,
      sendResetPassword: async ({ user, token }) => {
        const tarea = async () => {
          await enviarRecuperacion({ user, token });
          if (user?.id) {
            await registrarAuditoria(pool, {
              actorId: user.id,
              operacion: "recuperacion_solicitada",
              entidadTipo: "autenticacion",
              entidadId: user.id,
            });
          }
        };
        if (recuperacionAsincrona) {
          Promise.resolve().then(tarea).catch(() => {
            console.error("[error] No se pudo despachar el correo de recuperación.");
          });
          return;
        }
        await tarea();
      },
      onPasswordReset: async ({ user }) => {
        if (user?.id) {
          await registrarAuditoria(pool, {
            actorId: user.id,
            operacion: "contrasena_restablecida",
            entidadTipo: "autenticacion",
            entidadId: user.id,
          });
        }
      },
    },

    databaseHooks: {
      user: {
        create: {
          // Toda cuenta nace con el segundo factor obligatorio activado.
          before: async (user) => ({
            data: {
              ...user,
              twoFactorEnabled: true,
            },
          }),
        },
      },
    },

    plugins: [
      // Segundo factor por código OTP enviado al correo.
      twoFactor({
        // Tabla física donde se guardan los datos del segundo factor.
        twoFactorTable: "doble_factor",
        totpOptions: {
          disable: true,
        },
        otpOptions: {
          // El código se guarda cifrado, no en texto claro.
          storeOTP: "encrypted",
          digits: 6,
          // Vence a los 3 minutos (Better Auth recibe el período en minutos).
          period: 3,
          // Después de 5 intentos fallidos el código deja de servir.
          allowedAttempts: 5,
          // Envía el código usando la función recibida; si falla, marca la petición para responder error.
          sendOTP: async ({ user, otp }) => {
            try {
              await sendOTP({ user, otp });
            } catch (error) {
              // Better Auth registra el error y responde éxito; la marca permite responder error después.
              const peticion = contextoPeticion.getStore();
              if (peticion) peticion.entregaFallida = true;
              throw error;
            }
          },
        },
        // Nombres de columnas en español para los campos del segundo factor y del usuario.
        schema: {
          user: {
            fields: { twoFactorEnabled: "doble_factor_habilitado" },
          },
          twoFactor: {
            fields: {
              secret: "secreto",
              backupCodes: "codigos_respaldo",
              userId: "usuario_id",
              verified: "verificado",
              failedVerificationCount: "intentos_fallidos",
              lockedUntil: "bloqueado_hasta",
            },
          },
        },
      }),
    ],
  });
}
