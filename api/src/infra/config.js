// Lee la configuración general (base de datos, puerto y host) desde las variables de entorno.
// Lanza error si DATABASE_URL falta o no es una URL de PostgreSQL válida, o si PORT está fuera de rango.
export function loadConfig(env = process.env) {
  // La URL de conexión es obligatoria.
  const databaseUrl = env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required.");
  }

  validarUrlDePostgres(databaseUrl, "DATABASE_URL");

  // Si PORT no viene, se usa 3000. Si viene, debe ser un número entre 1 y 65535.
  const port = env.PORT === undefined || env.PORT === "" ? 3000 : Number(env.PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }

  // TRUST_PROXY indica cuántos proxies delante de la API se confían para leer la IP real del cliente.
  // Por defecto false: no se confía en cabeceras X-Forwarded-For de cualquiera.
  const trustProxy = parseTrustProxy(env.TRUST_PROXY);

  return {
    databaseUrl,
    port,
    // Por defecto solo escucha en la propia máquina.
    host: env.HOST?.trim() || "127.0.0.1",
    trustProxy,
  };
}

// Debe ser una URL con protocolo postgres:// o postgresql://, con host y nombre de base.
function validarUrlDePostgres(valor, nombreVariable) {
  let parsed;
  try {
    parsed = new URL(valor);
  } catch {
    throw new Error(`${nombreVariable} must be a valid PostgreSQL connection URL.`);
  }
  if (
    !["postgres:", "postgresql:"].includes(parsed.protocol) ||
    !parsed.hostname ||
    parsed.pathname.length < 2
  ) {
    throw new Error(`${nombreVariable} must be a valid PostgreSQL connection URL.`);
  }
}

function parseTrustProxy(valor) {
  const limpio = valor?.trim();
  if (limpio === undefined || limpio === "" || limpio === "false") return false;
  if (!/^\d+$/.test(limpio)) {
    throw new Error("TRUST_PROXY must be false or a non-negative integer.");
  }
  return Number(limpio);
}

// Valores de desarrollo que nunca deben usarse como secreto real.
const developmentPlaceholderSecrets = new Set([
  "spike-only-secret-change-me-0123456789",
]);

// Lee la configuración de autenticación: el secreto de Better Auth y las URLs públicas.
// Valida que el secreto sea fuerte y que las URLs sean válidas antes de arrancar.
export function loadAuthConfig(env = process.env, { port = 3000, host = "127.0.0.1" } = {}) {
  // El secreto firma cookies y tokens: es obligatorio, de al menos 32 caracteres y no puede ser el de ejemplo.
  const secret = env.BETTER_AUTH_SECRET?.trim();
  if (!secret) {
    throw new Error("BETTER_AUTH_SECRET is required.");
  }
  if (secret.length < 32) {
    throw new Error("BETTER_AUTH_SECRET must be at least 32 characters.");
  }
  if (developmentPlaceholderSecrets.has(secret)) {
    throw new Error("BETTER_AUTH_SECRET must not use a development placeholder.");
  }

  const esProduccion = env.NODE_ENV === "production";
  if (esProduccion && new Set(secret).size < 10) {
    throw new Error("BETTER_AUTH_SECRET must have sufficient entropy in production.");
  }

  // Si no se indica BETTER_AUTH_URL, se arma con el host y el puerto del servidor (solo fuera de producción).
  // APP_URL es la dirección del cliente web (para los enlaces de invitación).
  const rawBaseUrl = env.BETTER_AUTH_URL?.trim();
  const rawAppUrl = env.APP_URL?.trim();
  if (esProduccion && !rawBaseUrl) {
    throw new Error("BETTER_AUTH_URL must be an https:// URL in production.");
  }
  if (esProduccion && !rawAppUrl) {
    throw new Error("APP_URL must be an https:// URL in production.");
  }

  const baseUrl = rawBaseUrl || `http://${host}:${port}`;
  const appUrl = rawAppUrl || "http://127.0.0.1:5173";
  let parsedBaseUrl;
  let parsedAppUrl;
  try {
    parsedBaseUrl = new URL(baseUrl);
  } catch {
    throw new Error("BETTER_AUTH_URL must be a valid URL.");
  }
  try {
    parsedAppUrl = new URL(appUrl);
  } catch {
    throw new Error("APP_URL must be a valid URL.");
  }

  if (esProduccion && parsedBaseUrl.protocol !== "https:") {
    throw new Error("BETTER_AUTH_URL must be an https:// URL in production.");
  }
  if (esProduccion && parsedAppUrl.protocol !== "https:") {
    throw new Error("APP_URL must be an https:// URL in production.");
  }

  return { secret, baseUrl, appUrl };
}

// Tope de envíos OTP por IP dentro de la ventana de 10 minutos.
// Por defecto 30 para contemplar múltiples jurados detrás del Wi-Fi/NAT del predio.
export function loadOtpRateLimitConfig(env = process.env) {
  const limpio = env.OTP_MAX_PER_IP?.trim();
  if (limpio === undefined || limpio === "") {
    return { maximoPorIp: 30 };
  }
  if (!/^\d+$/.test(limpio)) {
    throw new Error("OTP_MAX_PER_IP must be an integer between 1 and 1000.");
  }
  const maximoPorIp = Number(limpio);
  if (!Number.isInteger(maximoPorIp) || maximoPorIp < 1 || maximoPorIp > 1000) {
    throw new Error("OTP_MAX_PER_IP must be an integer between 1 and 1000.");
  }
  return { maximoPorIp };
}
