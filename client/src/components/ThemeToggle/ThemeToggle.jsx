/*
 * Interruptor píldora de modo claro/oscuro.
 * Consume el tema compartido y muestra el sol o la luna según el estado.
 * Depende de useTema, los iconos oficiales y su CSS Module.
 */
import iconoSol from "../../assets/icons/icono_modo_claro_sol_blanco.webp";
import iconoLuna from "../../assets/icons/icono_modo_oscuro_luna_blanco.webp";
import { useTema } from "../../shared/theme/ThemeProvider.jsx";
import styles from "./ThemeToggle.module.css";

export function ThemeToggle({ className = "" }) {
  const { esOscuro, alternarTema } = useTema();
  const etiqueta = esOscuro ? "Cambiar a modo claro" : "Cambiar a modo oscuro";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={esOscuro}
      aria-label={etiqueta}
      title={etiqueta}
      className={`${styles.toggle} ${className}`.trim()}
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
      <span className={styles.texto}>{esOscuro ? "Oscuro" : "Claro"}</span>
    </button>
  );
}
