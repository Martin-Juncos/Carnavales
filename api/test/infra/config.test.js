import assert from "node:assert/strict";
import test from "node:test";
import { loadAuthConfig, loadConfig, loadOtpRateLimitConfig } from "../../src/infra/config.js";
import { loadEmailConfig } from "../../src/infra/email.js";

test("loadConfig accepts a PostgreSQL URL and defaults to a local listener", () => {
  assert.deepEqual(
    loadConfig({ DATABASE_URL: "postgresql://user:secret@localhost:5432/app" }),
    {
      databaseUrl: "postgresql://user:secret@localhost:5432/app",
      port: 3000,
      host: "127.0.0.1",
      trustProxy: false,
    },
  );
});

test("loadConfig rejects non-PostgreSQL URLs without echoing their value", () => {
  assert.throws(
    () => loadConfig({ DATABASE_URL: "https://private.example/secret" }),
    {
      message: "DATABASE_URL must be a valid PostgreSQL connection URL.",
    },
  );
});

test("loadConfig rejects ports outside the valid TCP range", () => {
  assert.throws(
    () =>
      loadConfig({
        DATABASE_URL: "postgres://localhost/app",
        PORT: "65536",
      }),
    { message: "PORT must be an integer between 1 and 65535." },
  );
});

const validSecret = "a".repeat(32);

test("loadAuthConfig requires BETTER_AUTH_SECRET", () => {
  assert.throws(() => loadAuthConfig({}), {
    message: "BETTER_AUTH_SECRET is required.",
  });
});

test("loadAuthConfig rejects secrets shorter than 32 characters", () => {
  assert.throws(() => loadAuthConfig({ BETTER_AUTH_SECRET: "a".repeat(31) }), {
    message: "BETTER_AUTH_SECRET must be at least 32 characters.",
  });
});

test("loadAuthConfig rejects the development placeholder secret", () => {
  assert.throws(
    () =>
      loadAuthConfig({
        BETTER_AUTH_SECRET: "spike-only-secret-change-me-0123456789",
      }),
    {
      message: "BETTER_AUTH_SECRET must not use a development placeholder.",
    },
  );
});

test("loadAuthConfig defaults the public URL to the local listener", () => {
  assert.deepEqual(loadAuthConfig({ BETTER_AUTH_SECRET: validSecret }), {
    secret: validSecret,
    baseUrl: "http://127.0.0.1:3000",
    appUrl: "http://127.0.0.1:5173",
  });
});

test("loadAuthConfig rejects an invalid APP_URL", () => {
  assert.throws(
    () =>
      loadAuthConfig({
        BETTER_AUTH_SECRET: validSecret,
        APP_URL: "no es una url",
      }),
    { message: "APP_URL must be a valid URL." },
  );
});

test("loadAuthConfig rejects an invalid BETTER_AUTH_URL", () => {
  assert.throws(
    () =>
      loadAuthConfig({
        BETTER_AUTH_SECRET: validSecret,
        BETTER_AUTH_URL: "no es una url",
      }),
    { message: "BETTER_AUTH_URL must be a valid URL." },
  );
});

const strongProdSecret = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789!@#$";

test("loadAuthConfig enforces strong secret entropy and https URLs in production", () => {
  assert.throws(
    () =>
      loadAuthConfig({
        NODE_ENV: "production",
        BETTER_AUTH_SECRET: validSecret,
        BETTER_AUTH_URL: "https://api.example.test",
        APP_URL: "https://app.example.test",
      }),
    { message: "BETTER_AUTH_SECRET must have sufficient entropy in production." },
  );
  assert.throws(
    () =>
      loadAuthConfig({
        NODE_ENV: "production",
        BETTER_AUTH_SECRET: strongProdSecret,
        BETTER_AUTH_URL: "http://api.example.test",
        APP_URL: "https://app.example.test",
      }),
    { message: "BETTER_AUTH_URL must be an https:// URL in production." },
  );
  assert.throws(
    () =>
      loadAuthConfig({
        NODE_ENV: "production",
        BETTER_AUTH_SECRET: strongProdSecret,
        BETTER_AUTH_URL: "https://api.example.test",
      }),
    { message: "APP_URL must be an https:// URL in production." },
  );
  assert.deepEqual(
    loadAuthConfig({
      NODE_ENV: "production",
      BETTER_AUTH_SECRET: strongProdSecret,
      BETTER_AUTH_URL: "https://api.example.test",
      APP_URL: "https://app.example.test",
    }),
    {
      secret: strongProdSecret,
      baseUrl: "https://api.example.test",
      appUrl: "https://app.example.test",
    },
  );
});

test("loadOtpRateLimitConfig defaults to 30 and validates integer bounds", () => {
  assert.deepEqual(loadOtpRateLimitConfig({}), { maximoPorIp: 30 });
  assert.deepEqual(loadOtpRateLimitConfig({ OTP_MAX_PER_IP: "50" }), { maximoPorIp: 50 });
  assert.throws(() => loadOtpRateLimitConfig({ OTP_MAX_PER_IP: "0" }), {
    message: "OTP_MAX_PER_IP must be an integer between 1 and 1000.",
  });
  assert.throws(() => loadOtpRateLimitConfig({ OTP_MAX_PER_IP: "abc" }), {
    message: "OTP_MAX_PER_IP must be an integer between 1 and 1000.",
  });
});

test("loadEmailConfig requires gmail provider in production", () => {
  assert.throws(() => loadEmailConfig({ NODE_ENV: "production" }), {
    message: "EMAIL_PROVIDER must be 'gmail' in production.",
  });
  assert.throws(() => loadEmailConfig({ NODE_ENV: "production", EMAIL_PROVIDER: "console" }), {
    message: "EMAIL_PROVIDER must be 'gmail' in production.",
  });
});
