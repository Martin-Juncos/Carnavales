import styles from "./AppHeader.module.css";

// Encabezado de vista compartido por los paneles con menú lateral tipo riel.
// Reproduce la barra de título y subtítulo usada en Administración para que
// cada rol cambie solo sus datos y acciones, no la apariencia.
export function AppHeader({ titulo, subtitulo, tituloId, acciones }) {
  return (
    <header className={styles.header}>
      <div className={styles.lead}>
        <div className={styles.copy}>
          <h2 id={tituloId} className={styles.title}>{titulo}</h2>
          {subtitulo ? <p className={styles.subtitle}>{subtitulo}</p> : null}
        </div>
      </div>
      {acciones ? <div className={styles.actions}>{acciones}</div> : null}
    </header>
  );
}
