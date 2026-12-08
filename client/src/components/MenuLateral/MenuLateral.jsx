/*
 * Menú lateral accesible para todos los roles: disparador con el isotipo,
 * fondo difuminado y cajón deslizante con foco atrapado y restaurado.
 * Se monta en un portal para no quedar recortado por el layout del panel.
 * Depende de react, react-dom, el isotipo y MenuLateral.module.css.
 */
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import isotipo from "../../assets/icons/isotipo.webp";
import { useAccionesHeader } from "../../shared/layout/acciones-header.jsx";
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

function getFocusable(contenedor) {
  if (!contenedor) return [];
  return Array.from(contenedor.querySelectorAll(FOCUSABLE_SELECTOR));
}

export function MenuLateral({
  titulo = "Menú",
  descripcion,
  children,
  footer,
  etiquetaAbrir = "Abrir menú de navegación",
  etiquetaCerrar = "Cerrar menú",
}) {
  const [presente, setPresente] = useState(false);
  const [saliendo, setSaliendo] = useState(false);
  const contenedorAcciones = useAccionesHeader();
  const triggerRef = useRef(null);
  const drawerRef = useRef(null);
  const timeoutRef = useRef(null);
  const titleId = useId();
  const panelId = useId();

  function abrir() {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    setSaliendo(false);
    setPresente(true);
  }

  function cerrar() {
    if (!presente || saliendo) return;
    setSaliendo(true);
    timeoutRef.current = setTimeout(() => {
      setPresente(false);
      setSaliendo(false);
    }, DURACION_CIERRE);
  }

  useEffect(() => () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
  }, []);

  useEffect(() => {
    if (!presente) return undefined;

    const drawer = drawerRef.current;
    if (!drawer) return undefined;

    const previouslyFocused = document.activeElement;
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
      document.body.style.overflow = previousOverflow;
      if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
      else triggerRef.current?.focus();
    };
  }, [presente]);

  const trigger = (
    <button
      ref={triggerRef}
      type="button"
      className={styles.trigger}
      aria-label={etiquetaAbrir}
      aria-expanded={presente && !saliendo}
      aria-controls={panelId}
      aria-haspopup="dialog"
      onClick={abrir}
    >
      <img src={isotipo} alt="" aria-hidden="true" />
    </button>
  );

  return (
    <>
      {contenedorAcciones ? createPortal(trigger, contenedorAcciones) : trigger}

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
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
                  <path
                    d="M6 6l12 12M18 6L6 18"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </header>

            <div className={styles.body}>
              {typeof children === "function" ? children({ cerrar }) : children}
            </div>
            {footer && <footer className={styles.footer}>{footer}</footer>}
          </aside>
        </div>,
        document.body,
      )}
    </>
  );
}
