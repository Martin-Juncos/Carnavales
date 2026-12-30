import styles from "./MenuJurado.module.css";

function IconoProgreso() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true" focusable="false">
      <path d="M4 19V5M4 19h16M7 15l3-4 3 2 4-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="17" cy="7" r="1.5" fill="currentColor" />
    </svg>
  );
}

function IconoOrden() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true" focusable="false">
      <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

function IconoReglamento() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true" focusable="false">
      <path d="M6 4h9a2 2 0 0 1 2 2v14H8a2 2 0 0 1-2-2V4Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M6 16a2 2 0 0 1 2-2h9M9 8h5M9 11h5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function IconoReporte() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true" focusable="false">
      <path d="M12 8v5M12 16h.01M10.3 4.9 3.6 16.5A2 2 0 0 0 5.3 19.5h13.4a2 2 0 0 0 1.7-3L13.7 4.9a2 2 0 0 0-3.4 0Z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconoSalir() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true" focusable="false">
      <path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 16l4-4-4-4M9 12h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const PRINCIPALES = [
  { id: "progreso", etiqueta: "Progreso de votación", Icono: IconoProgreso },
  { id: "orden", etiqueta: "Orden de pasada", Icono: IconoOrden },
  { id: "reglamento", etiqueta: "Reglamento", Icono: IconoReglamento },
];

const SECUNDARIOS = [
  { id: "reportar", etiqueta: "Reportar un problema", Icono: IconoReporte },
  { id: "cerrar-sesion", etiqueta: "Cerrar sesión", Icono: IconoSalir },
];

export function MenuJurado({
  vistaActiva = null,
  onSeleccionar,
  onCerrarSesion,
  mostrarPrincipales = true,
}) {
  function activar(id) {
    if (id === "cerrar-sesion") {
      onCerrarSesion?.();
      return;
    }
    onSeleccionar?.(id);
  }

  return (
    <nav aria-label="Secciones del jurado" className={styles.nav}>
      {mostrarPrincipales ? (
        <>
          <ul className={styles.lista}>
            {PRINCIPALES.map(({ id, etiqueta, Icono }) => {
              const activo = vistaActiva === id;
              return (
                <li key={id}>
                  <button
                    type="button"
                    className={`${styles.item} ${activo ? styles.activo : ""}`.trim()}
                    aria-current={activo ? "page" : undefined}
                    onClick={() => activar(id)}
                  >
                    <span className={styles.icono} aria-hidden="true"><Icono /></span>
                    <span>{etiqueta}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <hr className={styles.separador} />
        </>
      ) : null}
      <ul className={styles.lista}>
        {SECUNDARIOS.map(({ id, etiqueta, Icono }) => {
          const activo = vistaActiva === id;
          const peligro = id === "cerrar-sesion";
          return (
            <li key={id}>
              <button
                type="button"
                className={`${styles.item} ${activo ? styles.activo : ""} ${peligro ? styles.peligro : ""}`.trim()}
                aria-current={activo ? "page" : undefined}
                onClick={() => activar(id)}
              >
                <span className={styles.icono} aria-hidden="true"><Icono /></span>
                <span>{etiqueta}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
