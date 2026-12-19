/*
 * Marco visual común de las pantallas de autenticación: fondo de plumas,
 * tarjeta translúcida con matiz rosa, isotipo, título y texto introductorio.
 * Depende de FeatherBackground, el isotipo oficial y tokens.css.
 */
import isotipo from '../../../../assets/icons/isotipo.webp';
import { ThemeToggle } from '../../../../components/ThemeToggle/ThemeToggle.jsx';
import { FeatherBackground } from '../FeatherBackground/FeatherBackground.jsx';
import styles from './AuthShell.module.css';

export function AuthShell({ title, description, children, showLogo = true, variant = 'default' }) {
  const cardClassName = [
    styles.card,
    variant === 'pill' || variant === 'recovery' ? styles.cardPill : '',
    variant === 'recovery' ? styles.cardRecovery : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <main className={styles.page}>
      <FeatherBackground tone={variant === 'pill' || variant === 'recovery' ? 'authMagenta' : 'default'} />
      <ThemeToggle variante="soloPildora" className={styles.themeToggle} />
      <section className={cardClassName} aria-labelledby="auth-title">
        {showLogo && <img className={styles.isotipo} src={isotipo} alt="" aria-hidden="true" />}
        <h2 id="auth-title" className={styles.title}>
          {title}
        </h2>
        {variant === 'recovery' && <div className={styles.recoveryDivider} aria-hidden="true" />}
        {description && (
          <p className={`${styles.description} ${variant === 'recovery' ? styles.recoveryDescription : ''}`}>
            {description}
          </p>
        )}
        {children}
      </section>
    </main>
  );
}
