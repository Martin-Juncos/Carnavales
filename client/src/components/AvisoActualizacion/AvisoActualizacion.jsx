import { Button } from "../Button/Button.jsx";
import styles from "./AvisoActualizacion.module.css";

function textoAviso(estado, votacionEnCurso) {
  if (estado.activadaEnOtraPestana) {
    return "Hay una nueva versión activa en otra pestaña. Actualizá cuando termines para usarla aquí.";
  }
  if (votacionEnCurso) {
    return "Hay una nueva versión disponible. Tenés una planilla en curso; actualizá cuando termines de editar.";
  }
  return "Hay una nueva versión disponible de la aplicación.";
}

export function AvisoActualizacion({ estado, votacionEnCurso = false, onActualizar }) {
  if (!estado?.disponible && !estado?.error) return null;

  const esError = Boolean(estado.error);
  const mostrarBoton = Boolean(estado.disponible || estado.activadaEnOtraPestana || esError);

  return (
    <aside
      className={`${styles.aviso} ${esError ? styles.avisoError : ""}`}
      aria-label="Actualización de la aplicación"
    >
      <p className={styles.texto} role={esError ? "alert" : "status"}>
        {esError ? estado.error : textoAviso(estado, votacionEnCurso)}
      </p>
      {mostrarBoton ? (
        <Button
          variant="primary"
          disabled={Boolean(estado.actualizando)}
          onClick={onActualizar}
        >
          {estado.actualizando ? "Actualizando…" : "Actualizar"}
        </Button>
      ) : null}
    </aside>
  );
}
