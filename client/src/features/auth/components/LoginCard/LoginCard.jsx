/*
 * Tarjeta blanca con el formulario de acceso.
 * Valida email y contraseña, consulta la autenticación recibida por props y avisa a LoginPage
 * si debe abrir el modal de error o el de código. Depende de auth.js, Button y tokens.
 */
import { useId, useRef, useState } from 'react';
import { isValidEmail } from '../../utils/auth.js';
import { Button } from '../../../../components/Button/Button.jsx';
import { IconoOjo } from '../AuthField/AuthField.jsx';
import styles from './LoginCard.module.css';

function IconoUsuario() {
  return (
    <svg viewBox="0 0 24 24" width="30" height="30" fill="none" aria-hidden="true" focusable="false">
      <circle cx="12" cy="8.5" r="3.6" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M5 19.5c.9-3.1 3.6-5 7-5s6.1 1.9 7 5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconoTrofeo() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true" focusable="false">
      <path
        d="M7 4h10v5a5 5 0 0 1-10 0V4ZM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3M12 14v3M8.5 20h7M10 17h4"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function LoginCard({ authenticate, onAuthenticated, onInvalidCredentials, onRecuperar }) {
  const emailId = useId();
  const passwordId = useId();
  const emailErrorId = `${emailId}-error`;
  const passwordErrorId = `${passwordId}-error`;
  const emailRef = useRef(null);
  const passwordRef = useRef(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [visiblePassword, setVisiblePassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;

    const normalizedEmail = email.trim();
    const nextErrors = {};
    if (!isValidEmail(normalizedEmail)) {
      nextErrors.email = 'Ingresá un email válido.';
    }
    if (!password) {
      nextErrors.password = 'Ingresá tu contraseña.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      (nextErrors.email ? emailRef : passwordRef).current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const isValid = await authenticate({
        email: normalizedEmail,
        password,
      });

      if (isValid) {
        onAuthenticated?.(normalizedEmail);
      } else {
        onInvalidCredentials?.();
      }
    } catch (error) {
      setErrors({
        form:
          error?.message ??
          'No pudimos iniciar sesión. Intentá nuevamente.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className={styles.card} aria-label="Iniciar sesión">
      <span className={styles.avatar} aria-hidden="true">
        <IconoUsuario />
      </span>

      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <div className={styles.field}>
          <label className={styles.label} htmlFor={emailId}>
            Email
          </label>
          <input
            ref={emailRef}
            id={emailId}
            className={styles.input}
            type="email"
            name="email"
            placeholder="Email@example.com"
            autoComplete="email"
            spellCheck="false"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              if (errors.email || errors.form) {
                setErrors((current) => ({ ...current, email: '', form: '' }));
              }
            }}
            aria-invalid={errors.email ? 'true' : undefined}
            aria-describedby={errors.email ? emailErrorId : undefined}
          />
          {errors.email && (
            <p id={emailErrorId} className={styles.error} role="alert">
              {errors.email}
            </p>
          )}
        </div>

        <div className={styles.field}>
          <label className={styles.label} htmlFor={passwordId}>
            Contraseña
          </label>
          <div className={styles.control}>
            <input
              ref={passwordRef}
              id={passwordId}
              className={`${styles.input} ${styles.conBoton}`}
              type={visiblePassword ? 'text' : 'password'}
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (errors.password || errors.form) {
                  setErrors((current) => ({ ...current, password: '', form: '' }));
                }
              }}
              aria-invalid={errors.password ? 'true' : undefined}
              aria-describedby={errors.password ? passwordErrorId : undefined}
            />
            <button
              type="button"
              className={styles.toggle}
              onClick={() => setVisiblePassword((actual) => !actual)}
              aria-label={visiblePassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              aria-pressed={visiblePassword}
              disabled={submitting}
            >
              <IconoOjo visible={visiblePassword} />
            </button>
          </div>
          {errors.password && (
            <p id={passwordErrorId} className={styles.error} role="alert">
              {errors.password}
            </p>
          )}
        </div>

        {errors.form && (
          <p className={styles.error} role="alert">
            {errors.form}
          </p>
        )}

        <Button
          type="submit"
          variant="primary"
          className={styles.submit}
          aria-disabled={submitting}
          aria-busy={submitting}
        >
          {submitting ? 'Ingresando…' : 'Ingresar'}
        </Button>

        <a
          className={styles.forgot}
          href="/recuperar-contrasena"
          onClick={(evento) => {
            evento.preventDefault();
            onRecuperar?.();
          }}
        >
          ¿Olvidaste tu contraseña?
        </a>

        <a className={styles.results} href="/resultados">
          <span className={styles.resultsIcon} aria-hidden="true">
            <IconoTrofeo />
          </span>
          <span>Ver resultados Públicos Oficiales</span>
        </a>
      </form>
    </section>
  );
}
