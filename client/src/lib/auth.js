/*
 * Cliente de autenticación del login.
 * Llama a la API local de server-local (o a VITE_API_URL en otros entornos),
 * administra el desafío de código de acceso y guarda la sesión en sessionStorage.
 * Expone DEMO_CREDENTIALS, isValidEmail, maskEmail, authenticate,
 * verifyAccessCode, resendAccessCode y utilidades de sesión.
 */

export const DEMO_CREDENTIALS = Object.freeze({
  email: 'jurado@carnavalesgoyanos.gob.ar',
  password: 'carnaval2027',
});

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const API_BASE_URL = (import.meta.env?.VITE_API_URL ?? '').replace(/\/+$/, '');
const SESSION_STORAGE_KEY = 'carnavales.session';

let activeChallengeId = null;

function waitForResponse(path, { method = 'POST', body, token } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return Promise.reject(
      new Error(
        'No pudimos conectar con el servidor. Verificá que la API local esté iniciada.',
      ),
    );
  }

  return Promise.resolve(response)
    .then(async (result) => {
      const text = await result.text();
      let data = null;
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          data = null;
        }
      }
      return { status: result.status, data };
    })
    .catch(() => {
      throw new Error(
        'No pudimos conectar con el servidor. Verificá que la API local esté iniciada.',
      );
    });
}

export function isValidEmail(value) {
  return typeof value === 'string' && EMAIL_PATTERN.test(value.trim());
}

/**
 * Enmascara el email con la forma del diseño: a*****@*******.com.
 * Conserva la primera letra del usuario, el TLD y la longitud de cada etiqueta.
 */
export function maskEmail(value) {
  const [localPart = '', domainPart = ''] = String(value ?? '').trim().split('@');
  if (!localPart || !domainPart) return String(value ?? '');

  const maskedLocal = localPart[0] + '*'.repeat(Math.max(1, localPart.length - 1));
  const labels = domainPart.split('.');
  if (labels.length < 2) {
    return `${maskedLocal}@${'*'.repeat(domainPart.length)}`;
  }

  const tld = labels.pop();
  const maskedDomain = labels
    .map((label) => '*'.repeat(Math.max(1, label.length)))
    .join('.');

  return `${maskedLocal}@${maskedDomain}.${tld}`;
}

/** Inicia sesión en la API; true si la API emitió el desafío de código. */
export async function authenticate({ email, password }) {
  activeChallengeId = null;
  clearStoredSession();

  const { status, data } = await waitForResponse('/api/auth/login', {
    body: { email, password },
  });

  if (status === 200 && data?.challengeId) {
    activeChallengeId = data.challengeId;
    return true;
  }
  if (status === 401) return false;

  throw new Error(data?.message ?? 'No pudimos iniciar sesión. Intentá nuevamente.');
}

/** Verifica el código de cinco dígitos contra el desafío activo. */
export async function verifyAccessCode(code) {
  if (!activeChallengeId) return false;

  const { status, data } = await waitForResponse('/api/auth/verify-code', {
    body: { challengeId: activeChallengeId, code },
  });

  if (status === 200 && data?.token) {
    activeChallengeId = null;
    storeSession({
      token: data.token,
      user: data.user,
      expiresAt: data.expiresAt,
    });
    return true;
  }
  if ([400, 401, 404, 410, 429].includes(status)) return false;

  throw new Error(data?.message ?? 'No pudimos verificar el código.');
}

/** Pide un nuevo código de acceso para el desafío activo. */
export async function resendAccessCode() {
  if (!activeChallengeId) return false;

  const { status, data } = await waitForResponse('/api/auth/resend-code', {
    body: { challengeId: activeChallengeId },
  });

  if (status === 200) return true;
  if ([400, 404, 410, 429].includes(status)) return false;

  throw new Error(data?.message ?? 'No pudimos reenviar el código.');
}

/** Devuelve la sesión guardada en sessionStorage, si sigue vigente. */
export function getStoredSession() {
  let raw = null;
  try {
    raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  try {
    const session = JSON.parse(raw);
    if (!session?.token) return null;
    if (session.expiresAt && new Date(session.expiresAt).getTime() <= Date.now()) {
      clearStoredSession();
      return null;
    }
    return session;
  } catch {
    clearStoredSession();
    return null;
  }
}

export function clearStoredSession() {
  try {
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // sessionStorage puede no estar disponible en algunos contextos.
  }
}

function storeSession(session) {
  try {
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Si no se puede guardar, la sesión sigue siendo válida en memoria.
  }
}
