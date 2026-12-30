import assert from "node:assert/strict";
import net from "node:net";
import test from "node:test";
import { createApp } from "../../../src/app.js";
import { createAuth } from "../../../src/modules/auth/auth.js";
import { bootstrapFirstAdmin } from "../../../src/modules/auth/bootstrap.js";
import { withIsolatedSchema } from "../../helpers/isolated-schema.js";

// Prueba de punta a punta: contraseña, código OTP y sesión, por HTTP.
// Necesita TEST_DATABASE_URL, igual que las demás pruebas de base de datos.
const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
const skip = databaseUrl ? false : "TEST_DATABASE_URL no está definido";

const secret = "c".repeat(48);
const datos = {
  name: "Admin inicial",
  email: "admin@example.test",
  password: "contraseña-de-prueba",
};

// Extrae las cookies de una respuesta como texto "nombre=valor; ..." para reenviarlas.
function cookiesDe(response) {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

// Reserva un puerto libre para usarlo como URL base de Better Auth y como puerto del servidor.
async function puertoLibre() {
  const reserva = net.createServer();
  await new Promise((resolve) => reserva.listen(0, "127.0.0.1", resolve));
  const { port } = reserva.address();
  await new Promise((resolve) => reserva.close(resolve));
  return port;
}

async function conServidor(app, port, run) {
  const server = app.listen(port, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

test("inicio de sesión: contraseña, código OTP y sesión autenticada", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    const port = await puertoLibre();
    const baseUrl = `http://127.0.0.1:${port}`;
    await bootstrapFirstAdmin({ pool, secret, baseUrl, ...datos });

    const codigos = [];
    const auth = createAuth({
      pool,
      secret,
      baseUrl,
      sendOTP: async ({ otp }) => {
        codigos.push(otp);
      },
    });
    const app = createApp({ pool, auth });

    await conServidor(app, port, async (url) => {
      // 1. Contraseña correcta: no hay sesión todavía, solo un desafío de segundo factor.
      const login = await fetch(`${url}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: url },
        body: JSON.stringify({ email: datos.email, password: datos.password }),
      });
      assert.equal(login.status, 200);
      assert.equal((await login.json()).twoFactorRedirect, true);
      const desafio = cookiesDe(login);
      assert.ok(desafio, "el desafío de segundo factor debe llegar en una cookie");

      // 2. Se envía el código por el canal configurado.
      const envio = await fetch(`${url}/api/auth/two-factor/send-otp`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: url, cookie: desafio },
        body: JSON.stringify({}),
      });
      assert.equal(envio.status, 200);
      assert.equal(codigos.length, 1);
      assert.match(codigos[0], /^\d{6}$/);

      // 3. Código correcto: se crea la sesión autenticada.
      const verificacion = await fetch(`${url}/api/auth/two-factor/verify-otp`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: url, cookie: desafio },
        body: JSON.stringify({ code: codigos[0] }),
      });
      assert.equal(verificacion.status, 200);
      const sesion = cookiesDe(verificacion);
      assert.ok(sesion, "la sesión autenticada debe llegar en una cookie");

      // 4. La sesión identifica al administrador.
      const yo = await fetch(`${url}/api/auth/get-session`, {
        headers: { cookie: sesion },
      });
      const cuerpo = await yo.json();
      assert.equal(cuerpo.user.email, datos.email);
    });
  });
});

test("una contraseña incorrecta no inicia sesión ni pide código", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    const port = await puertoLibre();
    const baseUrl = `http://127.0.0.1:${port}`;
    await bootstrapFirstAdmin({ pool, secret, baseUrl, ...datos });
    const auth = createAuth({ pool, secret, baseUrl, sendOTP: async () => {} });
    const app = createApp({ pool, auth });

    await conServidor(app, port, async (url) => {
      const login = await fetch(`${url}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: url },
        body: JSON.stringify({ email: datos.email, password: "contraseña-equivocada" }),
      });
      assert.equal(login.status, 401);
      assert.equal(cookiesDe(login), "");
    });
  });
});

async function iniciarDesafio(url, email, password) {
  const login = await fetch(`${url}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: url },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200);
  return cookiesDe(login);
}

async function pedirCodigo(url, cookie) {
  return fetch(`${url}/api/auth/two-factor/send-otp`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: url, cookie },
    body: JSON.stringify({}),
  });
}

test("un segundo código dentro de 30 segundos responde 429", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    const port = await puertoLibre();
    const baseUrl = `http://127.0.0.1:${port}`;
    await bootstrapFirstAdmin({ pool, secret, baseUrl, ...datos });
    const auth = createAuth({ pool, secret, baseUrl, sendOTP: async () => {} });
    const app = createApp({ pool, auth });

    await conServidor(app, port, async (url) => {
      const desafio = await iniciarDesafio(url, datos.email, datos.password);
      assert.equal((await pedirCodigo(url, desafio)).status, 200);

      const repetido = await pedirCodigo(url, desafio);
      assert.equal(repetido.status, 429);
    });
  });
});

test("si la entrega del código falla, la respuesta es error y no hay sesión", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    const port = await puertoLibre();
    const baseUrl = `http://127.0.0.1:${port}`;
    await bootstrapFirstAdmin({ pool, secret, baseUrl, ...datos });
    const auth = createAuth({
      pool,
      secret,
      baseUrl,
      sendOTP: async () => {
        throw new Error("SMTP caído");
      },
    });
    const app = createApp({ pool, auth });

    await conServidor(app, port, async (url) => {
      const desafio = await iniciarDesafio(url, datos.email, datos.password);
      const envio = await fetch(`${url}/api/auth/two-factor/send-otp`, { method: "POST", headers: { "content-type": "application/json", origin: url }, body: "{}" });
      assert.equal(envio.status, 401);
      const envio1 = await pedirCodigo(url, desafio);
      assert.equal(envio1.status, 503);
      const cuerpo = await envio1.text();
      assert.doesNotMatch(cuerpo, /SMTP caído/, "el detalle técnico no debe llegar al cliente");
    });
  });
});

test("endurecimiento 2FA: bloquea desactivar 2FA, update-user, trustDevice, send-otp sin desafío y expira OTP en 3 min", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    const port = await puertoLibre();
    const baseUrl = `http://127.0.0.1:${port}`;
    await bootstrapFirstAdmin({ pool, secret, baseUrl, ...datos });

    const codigos = [];
    const auth = createAuth({
      pool,
      secret,
      baseUrl,
      sendOTP: async ({ otp }) => {
        codigos.push(otp);
      },
    });
    const app = createApp({ pool, auth, baseUrl });

    await conServidor(app, port, async (url) => {
      const desafio = await iniciarDesafio(url, datos.email, datos.password);

      // El envío OTP crea una verificación con vencimiento a ~3 minutos (no 180 minutos).
      const antes = Date.now();
      const envio = await pedirCodigo(url, desafio);
      assert.equal(envio.status, 200);
      assert.equal(codigos.length, 1);

      const { rows: [verif] } = await pool.query(
        "SELECT vence_en FROM verificacion WHERE identificador LIKE '2fa-otp-%' ORDER BY creado_en DESC LIMIT 1",
      );
      assert.ok(verif);
      const ttlMs = verif.vence_en.getTime() - antes;
      assert.ok(ttlMs > 120_000 && ttlMs <= 210_000, `TTL esperado ~3 min, recibido ${ttlMs} ms`);

      // Cabeceras de seguridad HTTP activas y sin X-Powered-By.
      assert.equal(envio.headers.get("x-powered-by"), null);
      assert.equal(envio.headers.get("x-content-type-options"), "nosniff");
      assert.equal(envio.headers.get("x-frame-options"), "DENY");
      assert.equal(envio.headers.get("referrer-policy"), "no-referrer");
      assert.ok(envio.headers.get("content-security-policy"));

      // trustDevice: true se rechaza explícitamente sin iniciar sesión ni emitir cookie de confianza.
      const conTrust = await fetch(`${url}/api/auth/two-factor/verify-otp`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: url, cookie: desafio },
        body: JSON.stringify({ code: codigos[0], trustDevice: true }),
      });
      assert.equal(conTrust.status, 400);
      assert.equal(cookiesDe(conTrust), "");

      // Verificación normal completa el inicio de sesión.
      const verificacion = await fetch(`${url}/api/auth/two-factor/verify-otp`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: url, cookie: desafio },
        body: JSON.stringify({ code: codigos[0] }),
      });
      assert.equal(verificacion.status, 200);
      const sesion = cookiesDe(verificacion);

      // send-otp con sesión autenticada pero sin cookie de desafío se rechaza (401) y no envía correos.
      const sendConSesion = await fetch(`${url}/api/auth/two-factor/send-otp`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: url, cookie: sesion },
        body: JSON.stringify({}),
      });
      assert.equal(sendConSesion.status, 401);
      assert.equal(codigos.length, 1);

      // Desactivar 2FA o renombrarse por cuenta propia están prohibidos (403).
      const desactivar = await fetch(`${url}/api/auth/two-factor/disable`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: url, cookie: sesion },
        body: JSON.stringify({ password: datos.password }),
      });
      assert.equal(desactivar.status, 403);

      const renombrar = await fetch(`${url}/api/auth/update-user`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: url, cookie: sesion },
        body: JSON.stringify({ name: "Nombre Falsificado" }),
      });
      assert.equal(renombrar.status, 403);

      const { rows: eventos } = await pool.query(
        "SELECT operacion, entidad_tipo, entidad_id FROM auditoria ORDER BY ocurrida_en, id",
      );
      assert.deepEqual(eventos.map((e) => e.operacion), ["otp_enviado", "sesion_iniciada"]);
      assert.ok(eventos.every((e) => !e.entidad_id.includes(codigos[0]) && !e.entidad_id.includes(datos.password)));
    });
  });
});

test("inicio de sesión ajeno sin completar 2FA no cierra la sesión activa; al verificar OTP sí la reemplaza", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    const port = await puertoLibre();
    const baseUrl = `http://127.0.0.1:${port}`;
    await bootstrapFirstAdmin({ pool, secret, baseUrl, ...datos });

    const codigos = [];
    const auth = createAuth({ pool, secret, baseUrl, sendOTP: async ({ otp }) => codigos.push(otp) });
    const app = createApp({ pool, auth, baseUrl });

    await conServidor(app, port, async (url) => {
      // Sesión 1 autenticada.
      const desafio1 = await iniciarDesafio(url, datos.email, datos.password);
      assert.equal((await pedirCodigo(url, desafio1)).status, 200);
      const v1 = await fetch(`${url}/api/auth/two-factor/verify-otp`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: url, cookie: desafio1 },
        body: JSON.stringify({ code: codigos[0] }),
      });
      assert.equal(v1.status, 200);
      const sesion1 = cookiesDe(v1);

      // Segundo inicio con contraseña sin pasar OTP (ataque DoS previo a 2FA): la sesión 1 sigue viva.
      const desafio2 = await iniciarDesafio(url, datos.email, datos.password);
      const check1 = await fetch(`${url}/api/auth/get-session`, { headers: { cookie: sesion1 } });
      assert.equal((await check1.json())?.user?.email, datos.email);

      // Al completar 2FA en la segunda sesión, recién ahí se revoca la sesión 1.
      await pool.query("DELETE FROM limite_envio_otp WHERE clave LIKE 'cuenta:%'");
      assert.equal((await pedirCodigo(url, desafio2)).status, 200);
      const v2 = await fetch(`${url}/api/auth/two-factor/verify-otp`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: url, cookie: desafio2 },
        body: JSON.stringify({ code: codigos[1] }),
      });
      assert.equal(v2.status, 200);
      const sesion2 = cookiesDe(v2);

      assert.equal(await (await fetch(`${url}/api/auth/get-session`, { headers: { cookie: sesion1 } })).json(), null);
      assert.equal((await (await fetch(`${url}/api/auth/get-session`, { headers: { cookie: sesion2 } })).json())?.user?.email, datos.email);
    });
  });
});

test("bloqueo real de cuenta tras 10 intentos fallidos de OTP, TOTP URI bloqueado y auditoría completa", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    const port = await puertoLibre();
    const baseUrl = `http://127.0.0.1:${port}`;
    const adminId = await bootstrapFirstAdmin({ pool, secret, baseUrl, ...datos });

    const codigos = [];
    const auth = createAuth({ pool, secret, baseUrl, sendOTP: async ({ otp }) => codigos.push(otp) });
    const app = createApp({ pool, auth, baseUrl });

    await conServidor(app, port, async (url) => {
      // 10 intentos fallidos acumulados en dos desafíos (5 + 5).
      for (let ronda = 0; ronda < 2; ronda++) {
        await pool.query("DELETE FROM limite_envio_otp WHERE clave LIKE 'cuenta:%'");
        const desafio = await iniciarDesafio(url, datos.email, datos.password);
        assert.equal((await pedirCodigo(url, desafio)).status, 200);
        const equivocado = codigos.at(-1) === "000000" ? "111111" : "000000";
        for (let intento = 0; intento < 5; intento++) {
          const r = await fetch(`${url}/api/auth/two-factor/verify-otp`, {
            method: "POST",
            headers: { "content-type": "application/json", origin: url, cookie: desafio },
            body: JSON.stringify({ code: equivocado }),
          });
          assert.equal(r.status, 401);
        }
      }

      // Un nuevo desafío queda bloqueado (429 ACCOUNT_TEMPORARILY_LOCKED).
      await pool.query("DELETE FROM limite_envio_otp WHERE clave LIKE 'cuenta:%'");
      const desafioBloqueado = await iniciarDesafio(url, datos.email, datos.password);
      assert.equal((await pedirCodigo(url, desafioBloqueado)).status, 200);
      const intentoBloqueado = await fetch(`${url}/api/auth/two-factor/verify-otp`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: url, cookie: desafioBloqueado },
        body: JSON.stringify({ code: codigos.at(-1) }),
      });
      assert.equal(intentoBloqueado.status, 429);

      // Desbloquea para verificar cambio de contraseña, cierre de sesión, get-totp-uri y auditoría.
      await pool.query("UPDATE doble_factor SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE usuario_id = $1", [adminId]);
      const verificacion = await fetch(`${url}/api/auth/two-factor/verify-otp`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: url, cookie: desafioBloqueado },
        body: JSON.stringify({ code: codigos.at(-1) }),
      });
      assert.equal(verificacion.status, 200);
      const sesion = cookiesDe(verificacion);

      const totpUri = await fetch(`${url}/api/auth/two-factor/get-totp-uri`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: url, cookie: sesion },
        body: JSON.stringify({ password: datos.password }),
      });
      assert.equal(totpUri.status, 403);

      const cambio = await fetch(`${url}/api/auth/change-password`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: url, cookie: sesion },
        body: JSON.stringify({ currentPassword: datos.password, newPassword: "nueva-contraseña-segura" }),
      });
      assert.equal(cambio.status, 200);

      const salida = await fetch(`${url}/api/auth/sign-out`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: url, cookie: sesion },
        body: "{}",
      });
      assert.equal(salida.status, 200);

      const { rows: ops } = await pool.query("SELECT operacion FROM auditoria ORDER BY ocurrida_en, id");
      const lista = ops.map((r) => r.operacion);
      assert.ok(lista.includes("otp_fallido"));
      assert.ok(lista.includes("contrasena_cambiada"));
      assert.ok(lista.includes("sesion_cerrada"));
    });
  });
});

test("rate limit compatible con NAT, CSRF en rutas Express, Cache-Control no-store y bloqueo de usuario no verificado", { skip }, async () => {
  await withIsolatedSchema(databaseUrl, async (pool) => {
    const port = await puertoLibre();
    const baseUrl = `http://127.0.0.1:${port}`;
    await bootstrapFirstAdmin({ pool, secret, baseUrl, ...datos });

    // Usuario huérfano sin correo verificado: no debe poder iniciar sesión (requireEmailVerification: true).
    const authAlta = createAuth({ pool, secret, baseUrl, allowSignUp: true });
    await authAlta.api.signUpEmail({
      body: { name: "Sin Verif", email: "sinverif@example.test", password: "contraseña-sin-verif" },
    });

    const codigos = [];
    const auth = createAuth({
      pool,
      secret,
      baseUrl,
      maximoOtpPorIp: 5,
      habilitarRateLimit: true,
      sendOTP: async ({ otp }) => codigos.push(otp),
    });
    const app = createApp({ pool, auth, baseUrl, limitarPeticiones: true });

    await conServidor(app, port, async (url) => {
      // Cache-Control: no-store presente en rutas /api/*.
      const rolesSinSesion = await fetch(`${url}/api/mi-cuenta/roles`);
      assert.equal(rolesSinSesion.status, 401);
      assert.equal(rolesSinSesion.headers.get("cache-control"), "no-store");

      // Usuario con correo_verificado = false no puede iniciar sesión aunque tenga contraseña válida.
      const sinVerif = await fetch(`${url}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: url },
        body: JSON.stringify({ email: "sinverif@example.test", password: "contraseña-sin-verif" }),
      });
      assert.equal(sinVerif.status, 403);

      // CSRF en rutas Express mutadoras: Origin ajeno o Sec-Fetch-Site cross-site -> 403.
      const csrfOrigin = await fetch(`${url}/api/invitaciones/consultar`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://sitio-ajeno.example.test" },
        body: JSON.stringify({ token: "x" }),
      });
      assert.equal(csrfOrigin.status, 403);
      assert.equal((await csrfOrigin.json()).error, "origen_no_permitido");

      const csrfFetchSite = await fetch(`${url}/api/recuperacion/validar`, {
        method: "POST",
        headers: { "content-type": "application/json", "sec-fetch-site": "cross-site" },
        body: JSON.stringify({ token: "x" }),
      });
      assert.equal(csrfFetchSite.status, 403);

      // Rate limit NAT en Better Auth (tope mínimo 30/min): >3 peticiones seguidas pasan (no bloquea en 3/10s).
      for (let i = 0; i < 5; i++) {
        const intento = await fetch(`${url}/api/auth/sign-in/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: url },
          body: JSON.stringify({ email: datos.email, password: datos.password }),
        });
        assert.equal(intento.status, 200, `el intento ${i + 1} detrás de NAT no debe ser bloqueado por 3/10s`);
      }

      // Al superar el tope NAT configurado (30), Better Auth responde 429 desde PostgreSQL.
      for (let i = 5; i < 30; i++) {
        await fetch(`${url}/api/auth/sign-in/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: url },
          body: JSON.stringify({ email: datos.email, password: datos.password }),
        });
      }
      const excedidoAuth = await fetch(`${url}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: url },
        body: JSON.stringify({ email: datos.email, password: datos.password }),
      });
      assert.equal(excedidoAuth.status, 429);

      // Rate limit Express en /api/recuperacion/validar (tope 20/min).
      for (let i = 0; i < 20; i++) {
        const res = await fetch(`${url}/api/recuperacion/validar`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: url },
          body: JSON.stringify({ token: "inventado" }),
        });
        assert.equal(res.status, 400);
      }
      const excedidoHttp = await fetch(`${url}/api/recuperacion/validar`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: url },
        body: JSON.stringify({ token: "inventado" }),
      });
      assert.equal(excedidoHttp.status, 429);
      assert.equal((await excedidoHttp.json()).error, "demasiadas_peticiones");

      // CSRF fail-closed cuando viaja Cookie sin Origin, Referer ni Sec-Fetch-Site same-origin.
      const sinOrigenNiFetch = await fetch(`${url}/api/recuperacion/validar`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: "sesion=abc" },
        body: JSON.stringify({ token: "x" }),
      });
      assert.equal(sinOrigenNiFetch.status, 403);
      assert.equal((await sinOrigenNiFetch.json()).error, "origen_no_permitido");

      const refererAjeno = await fetch(`${url}/api/recuperacion/validar`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: "sesion=abc", referer: "https://evil.example.test/page" },
        body: JSON.stringify({ token: "x" }),
      });
      assert.equal(refererAjeno.status, 403);

      const sameOrigin = await fetch(`${url}/api/invitaciones/consultar`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: "sesion=abc", "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ token: "inventado" }),
      });
      assert.notEqual(sameOrigin.status, 403);
    });
  });
});

test("bloqueo por cuenta tras 5 contraseñas incorrectas y purga de límites vencidos", { skip }, async () => {
  const { purgarLimitesExpirados } = await import("../../../src/http/limite-peticiones.js");
  await withIsolatedSchema(databaseUrl, async (pool) => {
    const port = await puertoLibre();
    const baseUrl = `http://127.0.0.1:${port}`;
    await bootstrapFirstAdmin({ pool, secret, baseUrl, ...datos });
    const auth = createAuth({
      pool,
      secret,
      baseUrl,
      habilitarRateLimit: true,
      maximoOtpPorIp: 100,
    });
    const app = createApp({ pool, auth, baseUrl, limitarPeticiones: true });
    await conServidor(app, port, async (url) => {
      for (let i = 0; i < 5; i++) {
        const fallo = await fetch(`${url}/api/auth/sign-in/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: url },
          body: JSON.stringify({ email: datos.email, password: "incorrecta-123" }),
        });
        assert.equal(fallo.status, 401);
      }
      const bloqueada = await fetch(`${url}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: url },
        body: JSON.stringify({ email: datos.email, password: datos.password }),
      });
      assert.equal(bloqueada.status, 429);
      assert.equal((await bloqueada.json()).code, "CUENTA_BLOQUEADA_TEMPORALMENTE");

      // purgarLimitesExpirados elimina filas vencidas sin tocar las vigentes.
      await pool.query(
        "INSERT INTO limite_envio_otp (clave, ventana_inicio, envios) VALUES ('rl:vieja', now() - interval '3 hours', 1)",
      );
      const borradas = await purgarLimitesExpirados(pool, { maxAntiguedadSegundos: 7200 });
      assert.ok(borradas >= 1);
      assert.equal((await pool.query("SELECT 1 FROM limite_envio_otp WHERE clave = 'rl:vieja'")).rowCount, 0);
    });
  });
});
