/*
 * Interruptor píldora de modo claro/oscuro.
 * Consume el tema compartido y muestra el sol o la luna según el estado.
 * Depende de useTema, los iconos oficiales y su CSS Module.
 */
import iconoSol from "../../assets/icons/icono_modo_claro_sol_blanco.webp";
import iconoLuna from "../../assets/icons/icono_modo_oscuro_luna_blanco.webp";
import { useTema } from "../../shared/theme/ThemeProvider.jsx";
import styles from "./ThemeToggle.module.css";

function IconoSol() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M12 2.5v2.5M12 19v2.5M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M2.5 12H5M19 12h2.5M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconoLuna() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true" focusable="false">
      <path
        d="M20 14.5A8 8 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ThemeToggle({ className = "", compacto = false, variante = "pildora" }) {
  const { esOscuro, alternarTema } = useTema();
  const etiqueta = esOscuro ? "Cambiar a modo claro" : "Cambiar a modo oscuro";

  if (variante === "circular") {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={esOscuro}
        aria-label={etiqueta}
        title={etiqueta}
        className={`${styles.circular} ${esOscuro ? styles.circularOscuro : ""} ${className}`.trim()}
        onClick={alternarTema}
      >
        <span className={styles.circularIcono} aria-hidden="true">
          {esOscuro ? <IconoLuna /> : <IconoSol />}
        </span>
      </button>
    );
  }

  if (variante === "riel") {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={esOscuro}
        aria-label={etiqueta}
        data-tooltip={compacto ? etiqueta : undefined}
        className={`${styles.rielBtn} ${className}`.trim()}
        onClick={alternarTema}
      >
        <span className={styles.rielIcon} aria-hidden="true">
          {esOscuro ? <IconoLuna /> : <IconoSol />}
        </span>
        <span className={compacto ? styles.srOnly : styles.rielLabel}>
          {esOscuro ? "Tema oscuro" : "Tema claro"}
        </span>
      </button>
    );
  }

  if (variante === "menu") {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={esOscuro}
        aria-label={etiqueta}
        title={etiqueta}
        data-tooltip={compacto ? etiqueta : undefined}
        className={`${styles.menuItem} ${className}`.trim()}
        onClick={alternarTema}
      >
        <span className={styles.menuIcon} aria-hidden="true">
          {esOscuro ? <IconoLuna /> : <IconoSol />}
        </span>
        <span className={compacto ? styles.srOnly : styles.menuLabel}>
          {esOscuro ? "Tema oscuro" : "Tema claro"}
        </span>
      </button>
    );
  }
  if (variante === "soloPildora") {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={esOscuro}
        aria-label={etiqueta}
        title={etiqueta}
        className={`${styles.soloPildora} ${className}`.trim()}
        onClick={alternarTema}
      >
        <span className={styles.pill} aria-hidden="true">
          <span className={`${styles.icono} ${!esOscuro ? styles.activo : ""}`.trim()}>
            <img src={iconoSol} alt="" />
          </span>
          <span className={`${styles.icono} ${esOscuro ? styles.activo : ""}`.trim()}>
            <img src={iconoLuna} alt="" />
          </span>
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={esOscuro}
      aria-label={etiqueta}
      title={compacto ? undefined : etiqueta}
      data-tooltip={compacto ? etiqueta : undefined}
      className={`${styles.toggle} ${compacto ? styles.compacto : ""} ${className}`.trim()}
      onClick={alternarTema}
    >
      {compacto ? (
        <span className={styles.iconoCompacto} aria-hidden="true">
          <img src={esOscuro ? iconoLuna : iconoSol} alt="" />
        </span>
      ) : (
        <>
          <span className={styles.pill} aria-hidden="true">
            <span className={`${styles.icono} ${!esOscuro ? styles.activo : ""}`.trim()}>
              <img src={iconoSol} alt="" />
            </span>
            <span className={`${styles.icono} ${esOscuro ? styles.activo : ""}`.trim()}>
              <img src={iconoLuna} alt="" />
            </span>
          </span>
          <span className={styles.texto}>{esOscuro ? "Oscuro" : "Claro"}</span>
        </>
      )}
    </button>
  );
}
