// Límite de peticiones compartido entre instancias en PostgreSQL,
// reutilizando la tabla `limite_envio_otp` con claves prefijadas.

function ipDePeticion(request) {
  const cruda = typeof request.ip === "string" ? request.ip.replace(/^::ffff:/, "").trim() : "";
  return cruda || "desconocida";
}

/**
 * Elimina filas expiradas de `limite_envio_otp` para evitar crecimiento ilimitado.
 */
export async function purgarLimitesExpirados(pool, { maxAntiguedadSegundos = 7200, ahora = new Date() } = {}) {
  const corte = new Date(ahora.getTime() - maxAntiguedadSegundos * 1000);
  const { rowCount } = await pool.query(
    `DELETE FROM limite_envio_otp
      WHERE (ventana_inicio IS NOT NULL AND ventana_inicio < $1)
         OR (ventana_inicio IS NULL AND ultimo_envio IS NOT NULL AND ultimo_envio < $1)`,
    [corte],
  );
  return rowCount ?? 0;
}

/**
 * Consulta si una clave de cuenta ya alcanzó el máximo de intentos fallidos dentro de la ventana,
 * sin consumir un nuevo cupo.
 */
export async function consultarBloqueoCuenta(pool, { clave, ventanaSegundos, maximo, ahora = new Date() }) {
  const { rows: [fila] } = await pool.query(
    "SELECT ventana_inicio, envios FROM limite_envio_otp WHERE clave = $1",
    [clave],
  );
  if (!fila?.ventana_inicio) return { bloqueado: false, retryAfter: null };
  const expiraMs = fila.ventana_inicio.getTime() + ventanaSegundos * 1000;
  if (expiraMs <= ahora.getTime() || fila.envios < maximo) {
    return { bloqueado: false, retryAfter: null };
  }
  return {
    bloqueado: true,
    retryAfter: Math.max(1, Math.ceil((expiraMs - ahora.getTime()) / 1000)),
  };
}

export async function limpiarLimite(pool, clave) {
  await pool.query("DELETE FROM limite_envio_otp WHERE clave = $1", [clave]);
}

/**
 * Consume un cupo dentro de una ventana deslizante fija en PostgreSQL.
 * Devuelve `{ permitido: true, retryAfter: null }` o `{ permitido: false, retryAfter }`.
 */
export async function consumirLimite(pool, { clave, ventanaSegundos, maximo, ahora = new Date() }) {
  if (Math.random() < 0.02) {
    void purgarLimitesExpirados(pool, { ahora }).catch(() => {});
  }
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
