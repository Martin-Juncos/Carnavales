/*
 * Paso 1 de la recuperación de contraseña: pedir el enlace por correo.
 * La respuesta es siempre genérica para no revelar si la cuenta existe.
 * Depende de AuthShell, AuthField, Button y auth.js.
 */
import { useState } from 'react';
import { Button } from '../../../../components/Button/Button.jsx';
import { AuthField } from '../AuthField/AuthField.jsx';
import { AuthShell } from '../AuthShell/AuthShell.jsx';
import { isValidEmail } from '../../utils/auth.js';
import styles from '../AuthForm/AuthForm.module.css';

const MENSAJE_ENVIO_FALLIDO = 'No pudimos enviar el pedido. Revisá tu conexión e intentá de nuevo.';

export function RecuperarContrasena({ api, onVolver }) {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [enviado, setEnviado] = useState(false);
  const [enviando, setEnviando] = useState(false);

  async function pedir(evento) {
    evento.preventDefault();
    if (enviando) return;

    const correo = email.trim();
    if (!correo) {
      setError('El campo de correo está vacío.');
      return;
    }
    if (!isValidEmail(correo)) {
      setError('Ingresá un correo electrónico válido.');
      return;
    }

    setEnviando(true);
    setError('');
    try {
      const resultado = await api.pedirRecuperacion(
        correo,
        `${window.location.origin}/restablecer-contrasena`,
      );
      if (resultado.ok) {
        setEnviado(true);
      } else {
        setError(MENSAJE_ENVIO_FALLIDO);
      }
    } catch {
      setError(MENSAJE_ENVIO_FALLIDO);
    } finally {
      setEnviando(false);
    }
  }

  if (enviado) {
    return (
      <AuthShell title="Recuperar contraseña" showLogo={false} variant="recovery">
        <div className={`${styles.success} ${styles.recoveryDark}`} role="status">
          <span className={styles.successIcon} aria-hidden="true">
            ✉
          </span>
          <p className={styles.successTitle}>Revisá tu correo</p>
          <p className={styles.successText}>
            Si el correo está registrado en el sistema, te enviamos las instrucciones para crear una nueva
            contraseña. El enlace vence en 60 minutos y se puede usar una sola vez.
          </p>
        </div>
        <div className={`${styles.actions} ${styles.recoveryDark}`}>
          <Button className={`${styles.submit} ${styles.submitCarnaval}`} onClick={onVolver}>
            Volver al inicio de sesión
          </Button>
          <a
            className={`${styles.link} ${styles.recoveryLink}`}
            href="/recuperar-contrasena"
            onClick={(evento) => {
              evento.preventDefault();
              setEnviado(false);
              setEmail('');
            }}
          >
            Usar otro correo
          </a>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Recuperar contraseña"
      description="Ingresá tu correo electrónico y te enviaremos las instrucciones para recuperar tu contraseña."
      showLogo={false}
      variant="recovery"
    >
      <form className={`${styles.form} ${styles.formRecovery}`} onSubmit={pedir} noValidate>
        <AuthField
          id="recuperar-email"
          label="Correo electrónico"
          type="email"
          value={email}
          valid={isValidEmail(email.trim())}
          onChange={(evento) => {
            setEmail(evento.target.value);
            if (error) setError('');
          }}
          error={error}
          autoComplete="email"
          inputMode="email"
          name="email"
          placeholder="email@example.com"
          disabled={enviando}
        />

        <Button
          type="submit"
          className={`${styles.submit} ${styles.submitCarnaval}`}
          disabled={enviando}
          aria-busy={enviando}
        >
          {enviando ? 'Enviando…' : 'Enviar instrucciones'}
        </Button>

        <a
          className={`${styles.link} ${styles.recoveryBackLink}`}
          href="/"
          onClick={(evento) => {
            evento.preventDefault();
            onVolver?.();
          }}
        >
          Volver al inicio de sesión
        </a>
      </form>
    </AuthShell>
  );
}
