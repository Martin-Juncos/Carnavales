/*
 * Señal discreta de estado. Variante por defecto ("estado"): indica que la vista se actualiza
 * sola ("En vivo"). Variante "conexion": muestra conectividad del dispositivo ("En línea"/
 * "Sin conexión") para el encabezado de Administración, sin afirmar disponibilidad de la API.
 * Depende de IndicadorEnVivo.module.css.
 */
import styles from "./IndicadorEnVivo.module.css";

export function IndicadorEnVivo({ enLinea, className = "", variante = "estado" }) {
  if (variante === "conexion") {
    return (
      <span
        className={[styles.conexion, enLinea ? styles.enVivo : styles.sinConexion, !enLinea && styles.conexionSinConexion, className]
          .filter(Boolean)
          .join(" ")}
        role="status"
        aria-label={enLinea ? "En línea" : "Sin conexión"}
      >
        <span className={styles.punto} aria-hidden="true" />
        <span className={styles.conexionTexto}>{enLinea ? "En línea" : "Sin conexión"}</span>
      </span>
    );
  }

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
