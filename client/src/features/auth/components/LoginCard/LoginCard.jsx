/*
 * Tarjeta de acceso con el formulario de inicio de sesión (`LoginCard`).
 * Qué hace y cómo se estructura:
 *   1. Genera identificadores únicos (`useId`) para inputs y mensajes de error accesibles, y mantiene refs (`useRef`) para enfocar el primer campo con error.
 *   2. Gestiona el estado del formulario (`email`, `password`, `showPassword`, `errors`, `submitting`).
 *   3. Valida formato de email y presencia de contraseña en `handleSubmit`, consulta `authenticate` y dispara los callbacks (`onAuthenticated`, `onRecuperar`).
 *   4. Renderiza el emblema circular fucsia con silueta de persona ampliada, ambos inputs con el mismo tamaño, el botón de ojo dentro del input de contraseña y las acciones inferiores.
 * Depende de `auth.js`, `Button.jsx` y `LoginCard.module.css`.
 */
import { useId, useRef, useState } from 'react';
import { isValidEmail } from '../../utils/auth.js';
import { Button } from '../../../../components/Button/Button.jsx';
import styles from './LoginCard.module.css';

export function LoginCard({
  authenticate,
  onAuthenticated,
  onRecuperar,
}) {
  // IDs únicos para vincular labels, inputs y mensajes de error accesibles.
  const emailId = useId();
  const passwordId = useId();
  const emailErrorId = `${emailId}-error`;
  const passwordErrorId = `${passwordId}-error`;

  // Referencias para devolver el foco al primer campo inválido al enviar.
  const emailRef = useRef(null);
  const passwordRef = useRef(null);

  // Estados controlados del formulario y visibilidad de la contraseña.
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [credencialInvalida, setCredencialInvalida] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Valida los campos y ejecuta la autenticación asíncrona recibida por props.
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
        setCredencialInvalida(false);
        onAuthenticated?.(normalizedEmail);
      } else {
        setCredencialInvalida(true);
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
    /* Contenedor semántico principal de la tarjeta de inicio de sesión. */
    <section className={styles.card} aria-label="Iniciar sesión">
      {/* Círculo fucsia superior con silueta de persona ampliada casi hasta los bordes. */}
      <div className={styles.avatarBadge} aria-hidden="true">
        <svg viewBox="0 0 24 24" className={styles.avatarIcon} fill="currentColor">
          <circle cx="12" cy="7.2" r="4.2" />
          <path d="M2.6 21.6c0-4.6 4.1-7.8 9.4-7.8s9.4 3.2 9.4 7.8a1.2 1.2 0 0 1-1.2 1.2H3.8a1.2 1.2 0 0 1-1.2-1.2Z" />
        </svg>
      </div>

      {/* Formulario principal con validación personalizada (`noValidate`). */}
      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        {credencialInvalida && (
          <p className={styles.error} role="alert" aria-live="assertive">
            Email o contraseña incorrectos.
          </p>
        )}
        {/* Bloque del campo de correo electrónico. */}
        <div className={styles.field}>
          <label htmlFor={emailId} className={styles.label}>
            Correo electrónico
          </label>
          <div className={styles.inputRow}>
            {/* Ícono decorativo de sobre a la izquierda del campo. */}
            <span className={styles.leadingIcon} aria-hidden="true">
              <svg viewBox="0 0 24 24" className={styles.glyph} fill="none" stroke="currentColor" strokeWidth="1.8">
                <rect x="3" y="5" width="18" height="14" rx="2.5" />
                <path d="m4 7 8 6 8-6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>

            {/* Contenedor flexible idéntico al del campo de contraseña. */}
            <div className={styles.fieldBox}>
              <input
                ref={emailRef}
                id={emailId}
                className={`${styles.input} ${credencialInvalida || errors.email ? styles.inputError : ''}`}
                type="email"
                name="email"
                placeholder="Email@example.com"
                autoComplete="email"
                spellCheck="false"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (credencialInvalida) setCredencialInvalida(false);
                  if (errors.email || errors.form) {
                    setErrors((current) => ({ ...current, email: '', form: '' }));
                  }
                }}
                aria-invalid={errors.email || credencialInvalida ? 'true' : undefined}
                aria-describedby={errors.email ? emailErrorId : undefined}
              />
            </div>
            {credencialInvalida && <span className={styles.errorBadge} aria-hidden="true">×</span>}
          </div>
          {/* Mensaje de error de validación para el email. */}
          {errors.email && (
            <p id={emailErrorId} className={styles.error} role="alert">
              {errors.email}
            </p>
          )}
        </div>

        {/* Bloque del campo de contraseña con el botón de ojo dentro a la derecha. */}
        <div className={styles.field}>
          <label htmlFor={passwordId} className={styles.label}>
            Contraseña
          </label>
          <div className={styles.inputRow}>
            {/* Ícono decorativo de candado a la izquierda del campo. */}
            <span className={styles.leadingIcon} aria-hidden="true">
              <svg viewBox="0 0 24 24" className={styles.glyph} fill="none" stroke="currentColor" strokeWidth="1.8">
                <rect x="5" y="11" width="14" height="10" rx="2" />
                <path d="M8 11V7a4 4 0 0 1 8 0v4" strokeLinecap="round" />
              </svg>
            </span>

            {/* Contenedor relativo que mantiene el mismo tamaño que el input de email y ancla el ojo adentro. */}
            <div className={styles.fieldBox}>
              <input
                ref={passwordRef}
                id={passwordId}
                className={`${styles.input} ${styles.inputWithToggle} ${credencialInvalida || errors.password ? styles.inputError : ''}`}
                type={showPassword ? 'text' : 'password'}
                name="password"
                placeholder="Contraseña"
                autoComplete="current-password"
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (credencialInvalida) setCredencialInvalida(false);
                  if (errors.password || errors.form) {
                    setErrors((current) => ({ ...current, password: '', form: '' }));
                  }
                }}
                aria-invalid={errors.password || credencialInvalida ? 'true' : undefined}
                aria-describedby={errors.password ? passwordErrorId : undefined}
              />

              {/* Botón interno a la derecha para alternar visibilidad de la contraseña. */}
              <button
                type="button"
                className={styles.toggleVisibility}
                data-size="compact"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                aria-pressed={showPassword}
                disabled={submitting}
              >
                <svg viewBox="0 0 24 24" className={styles.eyeGlyph} fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5-9.5-6.5-9.5-6.5Z" />
                  <circle cx="12" cy="12" r="2.8" />
                  {!showPassword && <path d="M4 20 20 4" strokeLinecap="round" />}
                </svg>
              </button>
            </div>
            {credencialInvalida && <span className={styles.errorBadge} aria-hidden="true">×</span>}
          </div>
          {/* Mensaje de error de validación para la contraseña. */}
          {errors.password && (
            <p id={passwordErrorId} className={styles.error} role="alert">
              {errors.password}
            </p>
          )}
        </div>

        {/* Mensaje de error general del formulario. */}
        {errors.form && (
          <p className={styles.error} role="alert">
            {errors.form}
          </p>
        )}

        {/* Botón principal para enviar credenciales. */}
        <Button
          type="submit"
          variant="primary"
          className={styles.submit}
          aria-disabled={submitting}
          aria-busy={submitting}
        >
          {submitting ? 'Ingresando…' : 'Ingresar'}
        </Button>

        {/* Enlace de recuperación de contraseña. */}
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
      </form>
    </section>
  );
}
