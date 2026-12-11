// Límite de peticiones compartido entre instancias en PostgreSQL,
// reutilizando la tabla `limite_envio_otp` con claves prefijadas.

function ipDePeticion(request) {
  const cruda = typeof request.ip === "string" ? request.ip.replace(/^::ffff:/, "").trim() : "";
  return cruda || "desconocida";
}

/**
 * Consume un cupo dentro de una ventana deslizante fija en PostgreSQL.
 * Devuelve `{ permitido: true, retryAfter: null }` o `{ permitido: false, retryAfter }`.
 */
export async function consumirLimite(pool, { clave, ventanaSegundos, maximo, ahora = new Date() }) {
  const { rowCount } = await pool.query(
    `INSERT INTO limite_envio_otp (clave, ventana_inicio, envios)
          VALUES ($1, $2, 1)
     ON CONFLICT (clave) DO UPDATE
            SET ventana_inicio = CASE
                  WHEN limite_envio_otp.ventana_inicio IS NULL
                    OR limite_envio_otp.ventana_inicio <= EXCLUDED.ventana_inicio - make_interval(secs => $3)
                  THEN EXCLUDED.ventana_inicio
                  ELSE limite_envio_otp.ventana_inicio END,
                envios = CASE
                  WHEN limite_envio_otp.ventana_inicio IS NULL
                    OR limite_envio_otp.ventana_inicio <= EXCLUDED.ventana_inicio - make_interval(secs => $3)
                  THEN 1
                  ELSE limite_envio_otp.envios + 1 END
          WHERE limite_envio_otp.ventana_inicio IS NULL
             OR limite_envio_otp.ventana_inicio <= EXCLUDED.ventana_inicio - make_interval(secs => $3)
             OR limite_envio_otp.envios < $4
      RETURNING ventana_inicio, envios`,
    [clave, ahora, ventanaSegundos, maximo],
  );
  if (rowCount > 0) {
    return { permitido: true, retryAfter: null };
  }

  const { rows: [fila] } = await pool.query(
    "SELECT ventana_inicio FROM limite_envio_otp WHERE clave = $1",
    [clave],
  );
  const retryAfter = fila?.ventana_inicio
    ? Math.max(1, Math.ceil((fila.ventana_inicio.getTime() + ventanaSegundos * 1000 - ahora.getTime()) / 1000))
    : ventanaSegundos;
  return { permitido: false, retryAfter };
}

/**
 * Adaptador de almacenamiento para `rateLimit.customStorage` de Better Auth 1.7.22.
 */
export function crearStorageRateLimitAuth(pool) {
  return {
    async consume(key, rule) {
      const resultado = await consumirLimite(pool, {
        clave: `rl:auth:${key}`,
        ventanaSegundos: rule.window,
        maximo: rule.max,
      });
      return {
        allowed: resultado.permitido,
        retryAfter: resultado.retryAfter,
      };
    },
  };
}

/**
 * Middleware Express de rate limiting respaldado por PostgreSQL.
 */
export function crearMiddlewareLimite({
  pool,
  prefijo,
  ventanaSegundos,
  maximo,
  habilitado = true,
  obtenerClave,
}) {
  return async (request, response, next) => {
    if (!habilitado) {
      next();
      return;
    }
    try {
      const claveSufijo = obtenerClave ? obtenerClave(request) : ipDePeticion(request);
      const resultado = await consumirLimite(pool, {
        clave: `rl:http:${prefijo}:${claveSufijo}`,
        ventanaSegundos,
        maximo,
      });
      if (!resultado.permitido) {
        response.setHeader("Retry-After", String(resultado.retryAfter));
        response.status(429).json({
          error: "demasiadas_peticiones",
          mensaje: "Demasiadas solicitudes. Intentá nuevamente más tarde.",
        });
        return;
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
