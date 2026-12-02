/*
 * Señal discreta de que la vista se actualiza sola. Sin conexión avisa que los datos
 * pueden estar desactualizados hasta que vuelva la red. Depende de IndicadorEnVivo.module.css.
 */
import styles from "./IndicadorEnVivo.module.css";

export function IndicadorEnVivo({ enLinea, className = "" }) {
  return (
    <span
      className={[enLinea ? styles.enVivo : styles.sinConexion, className].filter(Boolean).join(" ")}
      role="status"
      title={enLinea ? "Los datos se actualizan solos, sin recargar la página." : undefined}
    >
      <span className={styles.punto} aria-hidden="true" />
      {enLinea ? "En vivo" : "Sin conexión: los datos pueden estar desactualizados"}
    </span>
  );
}
