/*
 * Menú lateral accesible para todos los roles: soporta modo "cajon" (disparador
 * con isotipo en el encabezado) y modo "riel" (barra fija compacta de iconos que
 * se expande al panel completo). Atrapa y restaura el foco al abrirse y cerrarse.
 * Depende de react, react-dom, el isotipo y MenuLateral.module.css.
 */
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import isotipo from "../../assets/icons/isotipo.webp";
import { useAccionesHeader, useAccionesHeaderIzquierda } from "../../shared/layout/acciones-header.jsx";
import { ThemeToggle } from "../ThemeToggle/ThemeToggle.jsx";
import styles from "./MenuLateral.module.css";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

const DURACION_CIERRE = 180;
const DURACION_CIERRE_RIEL_ADMIN = 250;

function getFocusable(contenedor) {
  if (!contenedor) return [];
  return Array.from(contenedor.querySelectorAll(FOCUSABLE_SELECTOR));
}

function esViewportMovil() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    && window.matchMedia("(max-width: 900px)").matches;
}

function prefiereMovimientoReducido() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function IconoCerrar() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
      <path
        d="M6 6l12 12M18 6L6 18"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconoContraer() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true" focusable="false">
      <path
        d="M15 6l-6 6 6 6"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconoExpandir() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true" focusable="false">
      <path
        d="M9 6l6 6-6 6"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconoMenu() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true" focusable="false">
      <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}



export function MenuLateral({
  titulo = "Menú",
  descripcion,
  children,
  footer,
  modo = "cajon",
  variante,
  disparadorEnLinea = false,
  etiquetaAbrir = "Abrir menú de navegación",
  etiquetaCerrar = "Cerrar menú",
  etiquetaExpandir = "Expandir menú lateral",
  perfilNombre: _perfilNombre,
  perfilRol: _perfilRol,
}) {
  const esRiel = modo === "riel";
  const usaFlecha = esRiel && (variante === "admin" || variante === "escribano");
  const esAdmin = variante === "admin";
  const [presente, setPresente] = useState(false);
  const [saliendo, setSaliendo] = useState(false);
  const [expandido, setExpandido] = useState(false);
  const [railSaliendo, setRailSaliendo] = useState(false);
  const contenedorAcciones = useAccionesHeader();
  const contenedorAccionesIzquierda = useAccionesHeaderIzquierda();
  const triggerRef = useRef(null);
  const mobileTriggerRef = useRef(null);
  const toggleRef = useRef(null);
  const adminCloseRef = useRef(null);
  const drawerRef = useRef(null);
  const origenFocoRef = useRef(null);
  const origenOverflowRef = useRef("");
  const timeoutRef = useRef(null);
  const railTimeoutRef = useRef(null);
  const presenteRef = useRef(false);
  const saliendoRef = useRef(false);
  const railSaliendoRef = useRef(false);
  const titleId = useId();
  const panelId = useId();
  presenteRef.current = presente;
  saliendoRef.current = saliendo;
  railSaliendoRef.current = railSaliendo;
  const railVisible = expandido || railSaliendo;

  function abrir() {
    origenFocoRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (esRiel) {
      if (railTimeoutRef.current) {
        clearTimeout(railTimeoutRef.current);
        railTimeoutRef.current = null;
      }
      railSaliendoRef.current = false;
      setRailSaliendo(false);
      setExpandido(true);
      return;
    }
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    setSaliendo(false);
    setPresente(true);
  }

  const restaurarFocoCajon = useCallback(() => {
    const drawer = drawerRef.current;
    const otroModalActivo = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')]
      .find((el) => el !== drawer);
    if (otroModalActivo?.contains(document.activeElement)) return;
    const destino = origenFocoRef.current;
    origenFocoRef.current = null;
    if (destino && destino.isConnected && destino !== document.body) {
      destino.focus();
    } else if (triggerRef.current?.isConnected) {
      triggerRef.current.focus();
    } else if (drawer?.contains(document.activeElement) && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, []);

  const finalizarCierreRielAdmin = useCallback(() => {
    railTimeoutRef.current = null;
    if (!railSaliendoRef.current) return;
    railSaliendoRef.current = false;
    setRailSaliendo(false);
    const esMovil = esViewportMovil();
    if (esMovil) {
      const drawer = drawerRef.current;
      const otroModalActivo = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')]
        .find((el) => el !== drawer);
      if (!otroModalActivo) {
        document.body.style.overflow = origenOverflowRef.current;
      }
    }
    const destino = origenFocoRef.current;
    origenFocoRef.current = null;
    const mobileTrigger = mobileTriggerRef.current;
    if (destino && destino.isConnected && destino !== document.body) {
      destino.focus();
    } else if (mobileTrigger?.isConnected) {
      mobileTrigger.focus();
    }
  }, []);

  const cerrar = useCallback(() => {
    if (esRiel) {
      if (esAdmin && esViewportMovil()) {
        if (!expandido || railSaliendoRef.current) return;
        if (railTimeoutRef.current) {
          clearTimeout(railTimeoutRef.current);
          railTimeoutRef.current = null;
        }
        if (!origenFocoRef.current) {
          origenFocoRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        }
        railSaliendoRef.current = true;
        setRailSaliendo(true);
        setExpandido(false);
        const duracion = prefiereMovimientoReducido() ? 0 : DURACION_CIERRE_RIEL_ADMIN;
        railTimeoutRef.current = setTimeout(finalizarCierreRielAdmin, duracion);
        return;
      }
      if (railTimeoutRef.current) {
        clearTimeout(railTimeoutRef.current);
        railTimeoutRef.current = null;
      }
      railSaliendoRef.current = false;
      setRailSaliendo(false);
      setExpandido(false);
      return;
    }
    if (!presenteRef.current || saliendoRef.current) return;
    if (drawerRef.current?.contains(document.activeElement)) {
      restaurarFocoCajon();
    }
    saliendoRef.current = true;
    setSaliendo(true);
    timeoutRef.current = setTimeout(() => {
      setPresente(false);
      setSaliendo(false);
    }, DURACION_CIERRE);
  }, [esRiel, esAdmin, expandido, finalizarCierreRielAdmin, restaurarFocoCajon]);

  useEffect(() => () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    if (railTimeoutRef.current) clearTimeout(railTimeoutRef.current);
  }, []);

  // Modo cajón: modal con bloqueo de scroll, trampa de foco y restauración al cerrar.
  useEffect(() => {
    if (esRiel || !presente) return undefined;

    const drawer = drawerRef.current;
    if (!drawer) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusTarget = getFocusable(drawer)[0] ?? drawer;
    focusTarget.focus();

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        cerrar();
        return;
      }

      if (event.key !== "Tab") return;

      const focusable = getFocusable(drawer);
      if (focusable.length === 0) {
        event.preventDefault();
        drawer.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      const focusIsOutside = !drawer.contains(active);

      if (event.shiftKey && (active === first || focusIsOutside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || focusIsOutside)) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      const otroModalActivo = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')]
        .find((el) => el !== drawer);
      if (!otroModalActivo) {
        document.body.style.overflow = previousOverflow;
      }
      if (drawer.contains(document.activeElement) || origenFocoRef.current !== null) {
        restaurarFocoCajon();
      }
    };
  }, [esRiel, presente, cerrar, restaurarFocoCajon]);

  // Modo riel: en escritorio permanece integrado en su columna y difumina el tablero; en móvil atrapa foco y bloquea scroll; cierra con Escape o clic fuera.
  useEffect(() => {
    if (!esRiel || !expandido) return undefined;

    const drawer = drawerRef.current;
    const mobileTrigger = mobileTriggerRef.current;
    const esMovil = esViewportMovil();
    const previousOverflow = esMovil ? document.body.style.overflow : "";
    if (esMovil) origenOverflowRef.current = previousOverflow;

    if (esMovil && drawer) {
      document.body.style.overflow = "hidden";
      const focusTarget = esAdmin
        ? (adminCloseRef.current ?? getFocusable(drawer).find((el) => el !== toggleRef.current) ?? drawer)
        : (getFocusable(drawer)[0] ?? drawer);
      focusTarget.focus();
    }

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        cerrar();
        if (!esMovil) (toggleRef.current ?? triggerRef.current)?.focus();
        return;
      }

      if (!esMovil || event.key !== "Tab" || !drawer) return;

      const focusable = getFocusable(drawer);
      if (focusable.length === 0) {
        event.preventDefault();
        drawer.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      const focusIsOutside = !drawer.contains(active);

      if (event.shiftKey && (active === first || focusIsOutside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || focusIsOutside)) {
        event.preventDefault();
        first.focus();
      }
    }

    function handlePointerDown(event) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (drawerRef.current?.contains(target)) return;
      if (mobileTriggerRef.current?.contains(target)) return;
      cerrar();
    }

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
      if (esMovil) {
        if (esAdmin && railSaliendoRef.current) return;
        const otroModalActivo = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')]
          .find((el) => el !== drawer);
        if (!otroModalActivo) {
          document.body.style.overflow = previousOverflow;
        }
        const destino = origenFocoRef.current;
        origenFocoRef.current = null;
        if (otroModalActivo?.contains(document.activeElement)) return;
        if (destino && destino.isConnected && destino !== document.body) {
          destino.focus();
        } else {
          mobileTrigger?.focus();
        }
      }
    };
  }, [esRiel, esAdmin, expandido, cerrar]);

  const estadoSlot = {
    cerrar,
    expandido: esRiel ? expandido : presente && !saliendo,
  };
  const contenidoBody = typeof children === "function" ? children(estadoSlot) : children;
  const contenidoFooter = typeof footer === "function" ? footer(estadoSlot) : footer;

  if (esRiel) {
    const mobileTrigger = (
      <button
        ref={mobileTriggerRef}
        type="button"
        data-solo-movil="true"
        className={`${styles.trigger} ${styles.triggerSoloMovil}${esAdmin ? ` ${styles.triggerAdmin}` : ""}${esAdmin && railVisible ? ` ${styles.triggerAdminOculto}` : ""}`.trim()}
        aria-label="Abrir menú móvil"
        aria-expanded={expandido}
        aria-controls={panelId}
        aria-hidden={esAdmin && railVisible ? "true" : undefined}
        tabIndex={esAdmin && railVisible ? -1 : undefined}
        onClick={() => (expandido ? cerrar() : abrir())}
      >
        {esAdmin ? (
          <span className={styles.adminTriggerIcono} aria-hidden="true">
            <span className={styles.soloMovilAdmin}>
              <IconoMenu />
            </span>
            <span className={styles.soloTabletAdmin}>
              <IconoExpandir />
            </span>
          </span>
        ) : (
          <img src={isotipo} alt="" aria-hidden="true" />
        )}
      </button>
    );

    return (
      <>
        {contenedorAcciones ? createPortal(mobileTrigger, esAdmin ? (contenedorAccionesIzquierda ?? contenedorAcciones) : contenedorAcciones) : null}

        <div
          className={`${styles.railSlot} ${esAdmin ? styles.railAdmin : ""} ${railVisible ? styles.railSlotExpandido : ""} ${usaFlecha ? styles.railConFlecha : ""}`.trim()}
          data-menu-lateral="true"
        >
          {railVisible && (
            <div
              className={`${styles.railScrimMovil}${railSaliendo ? ` ${styles.railScrimSaliendo}` : ""}`}
              aria-hidden="true"
              onClick={cerrar}
            />
          )}

          <aside
            ref={drawerRef}
            id={panelId}
            className={`${styles.rail} ${railVisible ? styles.railExpandido : styles.railColapsado}${railSaliendo ? ` ${styles.railCerrando}` : ""}`}
            data-colapsado={!railVisible ? "true" : undefined}
            data-expandido={railVisible ? "true" : undefined}
            aria-label={titulo}
            aria-hidden={railSaliendo ? "true" : undefined}
            inert={railSaliendo ? true : undefined}
            tabIndex={-1}
          >
            <header className={styles.railHeader}>
              {usaFlecha ? (
                <>
                  <button
                    ref={toggleRef}
                    type="button"
                    className={`${styles.railToggle}${esAdmin ? ` ${styles.adminDesktopToggle}` : ""}`}
                    aria-label={expandido ? etiquetaCerrar : etiquetaExpandir}
                    aria-expanded={expandido}
                    aria-controls={panelId}
                    data-tooltip={!expandido ? etiquetaExpandir : undefined}
                    onClick={() => {
                      if (expandido) {
                        cerrar();
                        toggleRef.current?.focus();
                      } else {
                        abrir();
                      }
                    }}
                  >
                    <span className={styles.railToggleLeft} aria-hidden="true" />
                    <span className={styles.railToggleRight} aria-hidden="true">
                      {expandido ? <IconoContraer /> : <IconoExpandir />}
                    </span>
                  </button>
                  {esAdmin && expandido && (
                    <p className={styles.railTituloMovil}>Menú</p>
                  )}
                  {esAdmin && expandido && (
                    <button
                      ref={adminCloseRef}
                      type="button"
                      className={styles.adminDrawerClose}
                      aria-label={etiquetaCerrar}
                      onClick={() => cerrar()}
                    >
                      <IconoCerrar />
                    </button>
                  )}
                  {expandido && esAdmin && (
                    <div className={styles.railBrand}>
                      <p id={titleId} className={styles.railTitle}>Menú</p>
                    </div>
                  )}
                  {expandido && !esAdmin && (
                    <div className={styles.railBrand}>
                      <p id={titleId} className={styles.railTitle}>{titulo}</p>
                      {descripcion && <p className={styles.railDesc}>{descripcion}</p>}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <button
                    ref={triggerRef}
                    type="button"
                    className={styles.railBrandBtn}
                    aria-label={etiquetaAbrir}
                    aria-expanded={expandido}
                    aria-controls={panelId}
                    data-tooltip={!expandido ? etiquetaExpandir : undefined}
                    onClick={() => (expandido ? cerrar() : abrir())}
                  >
                    <img src={isotipo} alt="" aria-hidden="true" />
                  </button>

                  {expandido && (
                    <>
                      <div className={styles.railBrand}>
                        <p id={titleId} className={styles.railTitle}>{titulo}</p>
                        {descripcion && <p className={styles.railDesc}>{descripcion}</p>}
                      </div>
                      <button
                        type="button"
                        className={styles.railClose}
                        aria-label={etiquetaCerrar}
                        onClick={() => {
                          cerrar();
                          triggerRef.current?.focus();
                        }}
                      >
                        <IconoContraer />
                      </button>
                    </>
                  )}
                </>
              )}
            </header>



            <div className={styles.railBody}>{contenidoBody}</div>
            {contenidoFooter && <footer className={styles.railFooter}>{contenidoFooter}</footer>}
          </aside>
        </div>
      </>
    );
  }

  const trigger = (
    <button
      ref={triggerRef}
      type="button"
      className={styles.trigger}
      aria-label={etiquetaAbrir}
      aria-expanded={estadoSlot.expandido}
      aria-controls={panelId}
      aria-haspopup="dialog"
      onClick={abrir}
    >
      <img src={isotipo} alt="" aria-hidden="true" />
    </button>
  );

  return (
    <>
      {contenedorAcciones && !disparadorEnLinea ? createPortal(trigger, contenedorAcciones) : trigger}

      {presente && createPortal(
        <div
          className={`${styles.overlay} ${saliendo ? styles.overlaySaliendo : ""}`}
          aria-hidden={saliendo ? "true" : undefined}
          onClick={(event) => {
            if (event.target === event.currentTarget) cerrar();
          }}
        >
          <aside
            ref={drawerRef}
            id={panelId}
            className={`${styles.drawer} ${saliendo ? styles.drawerSaliendo : ""}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
          >
            <header className={styles.header}>
              <div className={styles.brand}>
                <p id={titleId} className={styles.title}>{titulo}</p>
                {descripcion && <p className={styles.description}>{descripcion}</p>}
              </div>
              <button
                type="button"
                className={styles.close}
                aria-label={etiquetaCerrar}
                onClick={cerrar}
              >
                <IconoCerrar />
              </button>
            </header>

            <div className={styles.body}>{contenidoBody}</div>
            {contenidoFooter && <footer className={styles.footer}>{contenidoFooter}</footer>}
          </aside>
        </div>,
        document.body,
      )}
    </>
  );
}

function IconoCambiarRol() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true" focusable="false">
      <path
        d="M7 7h11l-3-3M17 17H6l3 3"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconoCerrarSesion() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true" focusable="false">
      <path
        d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 16l4-4-4-4M9 12h10"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function AccionesCuentaMenu({ expandido, onCambiarRol, onCerrarSesion }) {
  return (
    <>
      <ThemeToggle variante="riel" compacto={!expandido} />
      {onCambiarRol && (
        <button
          type="button"
          className={styles.footerBtn}
          data-tooltip={!expandido ? "Cambiar rol" : undefined}
          onClick={onCambiarRol}
        >
          <span className={styles.footerIcon} aria-hidden="true">
            <IconoCambiarRol />
          </span>
          <span className={!expandido ? styles.srOnly : styles.footerLabel}>Cambiar rol</span>
        </button>
      )}
      {onCerrarSesion && (
        <button
          type="button"
          className={`${styles.footerBtn} ${styles.footerBtnDanger}`.trim()}
          data-tooltip={!expandido ? "Cerrar sesión" : undefined}
          onClick={onCerrarSesion}
        >
          <span className={styles.footerIcon} aria-hidden="true">
            <IconoCerrarSesion />
          </span>
          <span className={!expandido ? styles.srOnly : styles.footerLabel}>Cerrar sesión</span>
        </button>
      )}
    </>
  );
}
