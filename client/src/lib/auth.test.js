/*
 * Pruebas del cliente de autenticación.
 * Cubren validación, enmascaramiento y la integración HTTP con la API local
 * mediante fetch simulado (login, OTP, reenvío y sesión en sessionStorage).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEMO_CREDENTIALS,
  authenticate,
  clearStoredSession,
  getStoredSession,
  isValidEmail,
  maskEmail,
  resendAccessCode,
  verifyAccessCode,
} from './auth.js';

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn());
  clearStoredSession();
});

afterEach(() => {
  vi.unstubAllGlobals();
  clearStoredSession();
});

describe('isValidEmail', () => {
  it('acepta emails con usuario, dominio y TLD', () => {
    expect(isValidEmail('jurado@carnavalesgoyanos.gob.ar')).toBe(true);
    expect(isValidEmail('  persona@example.com  ')).toBe(true);
  });

  it('rechaza emails incompletos o con espacios internos', () => {
    expect(isValidEmail('sin-arroba.com')).toBe(false);
    expect(isValidEmail('a@b')).toBe(false);
    expect(isValidEmail('a b@example.com')).toBe(false);
    expect(isValidEmail('')).toBe(false);
  });
});

describe('maskEmail', () => {
  it('reproduce el formato a*****@*******.com', () => {
    expect(maskEmail('ana@ejemplo.com')).toBe('a**@*******.com');
    expect(maskEmail('jurado@carnavalesgoyanos.gob.ar')).toBe(
      'j*****@*****************.***.ar',
    );
  });

  it('devuelve el valor original si no es un email reconocible', () => {
    expect(maskEmail('sin-arroba')).toBe('sin-arroba');
    expect(maskEmail('')).toBe('');
  });
});

describe('authenticate', () => {
  it('abre un desafío cuando la API acepta las credenciales', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse(200, {
        challengeId: 'desafio-1',
        maskedEmail: 'j*****@*****************.***.ar',
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        resendAvailableAt: new Date(Date.now() + 60_000).toISOString(),
      }),
    );

    await expect(authenticate(DEMO_CREDENTIALS)).resolves.toBe(true);

    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe('/api/auth/login');
    expect(JSON.parse(options.body)).toEqual(DEMO_CREDENTIALS);
  });

  it('devuelve false cuando la API responde 401', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse(401, {
        error: 'credenciales_invalidas',
        message: 'Email y/o contraseña incorrecto.',
      }),
    );

    await expect(
      authenticate({ email: DEMO_CREDENTIALS.email, password: 'incorrecta' }),
    ).resolves.toBe(false);
  });

  it('propaga un mensaje claro si la API no responde', async () => {
    fetch.mockRejectedValueOnce(new Error('ECONNREFUSED'));

    await expect(authenticate(DEMO_CREDENTIALS)).rejects.toThrow(
      'Verificá que la API local esté iniciada',
    );
  });
});

describe('flujo de código y sesión', () => {
  async function openChallenge() {
    fetch.mockResolvedValueOnce(
      jsonResponse(200, {
        challengeId: 'desafio-1',
        maskedEmail: 'j*****@*****************.***.ar',
      }),
    );
    await authenticate(DEMO_CREDENTIALS);
  }

  it('guarda la sesión al verificar el código correcto', async () => {
    await openChallenge();
    const expiresAt = new Date(Date.now() + 3_600_000).toISOString();
    fetch.mockResolvedValueOnce(
      jsonResponse(200, {
        token: 'token-sesion',
        user: { email: DEMO_CREDENTIALS.email, role: 'jurado' },
        expiresAt,
      }),
    );

    await expect(verifyAccessCode('12345')).resolves.toBe(true);

    const [url, options] = fetch.mock.calls[1];
    expect(url).toBe('/api/auth/verify-code');
    expect(JSON.parse(options.body)).toEqual({
      challengeId: 'desafio-1',
      code: '12345',
    });
    expect(getStoredSession()).toMatchObject({
      token: 'token-sesion',
      user: { email: DEMO_CREDENTIALS.email, role: 'jurado' },
    });
  });

  it('devuelve false si el código es inválido', async () => {
    await openChallenge();
    fetch.mockResolvedValueOnce(
      jsonResponse(401, {
        error: 'codigo_invalido',
        message: 'El código ingresado no es válido.',
      }),
    );

    await expect(verifyAccessCode('00000')).resolves.toBe(false);
    expect(getStoredSession()).toBeNull();
  });

  it('pide el reenvío del código para el desafío activo', async () => {
    await openChallenge();
    fetch.mockResolvedValueOnce(jsonResponse(200, { sent: true }));

    await expect(resendAccessCode()).resolves.toBe(true);

    const [url, options] = fetch.mock.calls[1];
    expect(url).toBe('/api/auth/resend-code');
    expect(JSON.parse(options.body)).toEqual({ challengeId: 'desafio-1' });
  });

  it('devuelve false si la API limita el reenvío', async () => {
    await openChallenge();
    fetch.mockResolvedValueOnce(
      jsonResponse(429, { error: 'reenvio_en_espera' }),
    );

    await expect(resendAccessCode()).resolves.toBe(false);
  });
});
