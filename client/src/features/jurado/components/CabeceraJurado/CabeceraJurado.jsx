import styles from "../PanelJurado/PanelJurado.module.css";
import { MenuLateral } from "../../../../components/MenuLateral/MenuLateral.jsx";
import { ThemeToggle } from "../../../../components/ThemeToggle/ThemeToggle.jsx";
import { MenuJurado } from "../MenuJurado/MenuJurado.jsx";

export function CabeceraJurado({
  contexto,
  estadoPlanilla,
  enLinea,
  nombre,
  onCambiarRol,
  onCerrarSesion,
  vistaMenu = null,
  onSeleccionarVista,
  hayNochesAsignadas = true,
}) {
  return (
    <header role="banner" className={styles.topBar}>
      <div className={styles.topBarContext}>
        <MenuLateral
          titulo="Menú del jurado"
          descripcion={nombre ? `${nombre} · Jurado` : "Rol Jurado"}
          disparadorEnLinea
          footer={(
            <>
              <ThemeToggle />
              {onCambiarRol ? (
                <button type="button" onClick={onCambiarRol}>
                  Cambiar rol
                </button>
              ) : null}
            </>
          )}
        >
          {({ cerrar }) => (
            <>
              <MenuJurado
                vistaActiva={vistaMenu}
                mostrarPrincipales={hayNochesAsignadas}
                onSeleccionar={(vista) => {
                  onSeleccionarVista?.(vista);
                  cerrar?.();
                }}
                onCerrarSesion={() => {
                  cerrar?.();
                  onCerrarSesion?.();
                }}
              />
              <p className={styles.menuHint}>
                {contexto
                  ? `Planilla abierta: ${contexto.noche.edicion.nombre} · ${contexto.noche.nombre}.`
                  : "Elegí una noche y especialidad en la planilla para empezar a evaluar."}
              </p>
            </>
          )}
        </MenuLateral>
        <span className={styles.brandMark}>
          {contexto?.noche?.edicion?.nombre ?? "Carnavales · Votación"}
        </span>
        {contexto ? (
          <>
            <span className={styles.topBarSep} aria-hidden="true" />
            <span className={styles.topBarNight}>{contexto.noche.nombre}</span>
            <span className={styles.specialtyPill}>{contexto.especialidad.nombre}</span>
            {estadoPlanilla ? <span className={styles.sheetStatusText}>{estadoPlanilla}</span> : null}
          </>
        ) : null}
      </div>

      <div className={styles.topBarRight}>
        <span
          role="status"
          aria-live="polite"
          className={`${styles.connPill} ${enLinea ? styles.connOnline : styles.connOffline}`}
        >
          <span className={styles.connDot} aria-hidden="true" />
          {enLinea ? "Con conexión" : "Sin conexión"}
        </span>
        {nombre ? (
          <span className={styles.userTag}>
            <strong>{nombre}</strong> · Jurado
          </span>
        ) : null}
      </div>
    </header>
  );
}
