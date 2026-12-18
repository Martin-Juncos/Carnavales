// Modal accesible del módulo Comisario de Corsos.
// Portal a <body>, cierre único con X, Escape, foco inicial, trampa y
// restauración del foco. Depende de ModalComisario, Icono y los estilos del módulo.

import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { Icono } from "./Icono.jsx";
import styles from "./Comisario.module.css";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "summary",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

function getFocusable(contenedor) {
  if (!contenedor) return [];
  return Array.from(contenedor.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
    (element) => !element.closest("[hidden], details:not([open]) > :not(summary)"),
  );
}

export function ModalComisario({
  titulo,
  kicker,
  onClose,
  closeDisabled = false,
  initialFocusRef,
  children,
  actions,
}) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  const closeDisabledRef = useRef(closeDisabled);

  useEffect(() => {
    onCloseRef.current = onClose;
    closeDisabledRef.current = closeDisabled;
  }, [onClose, closeDisabled]);

  useEffect(() => {
    const anterior = document.activeElement;
    const dialog = dialogRef.current;
    const destino = initialFocusRef?.current ?? dialog;
    destino?.focus?.();
    const overflowAnterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        if (!closeDisabledRef.current) {
          event.preventDefault();
          onCloseRef.current?.();
        }
        return;
      }
      if (event.key !== "Tab") return;

      const focusable = getFocusable(dialog);
      if (focusable.length === 0) {
        event.preventDefault();
        dialog?.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      const fuera = !dialog?.contains(active);

      if (event.shiftKey && (active === first || fuera)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || fuera)) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = overflowAnterior;
      if (anterior && typeof anterior.focus === "function") anterior.focus();
    };
  }, [initialFocusRef]);

  return createPortal(
    <div
      className={styles.modalBackdrop}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !closeDisabled) onClose?.();
      }}
    >
      <div
        ref={dialogRef}
        className={`${styles.sheet} ${styles.modal}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className={styles.modalHead}>
          <div>
            {kicker && <span className={styles.modalKicker}>{kicker}</span>}
            <h2 id={titleId} className={styles.modalTitle}>{titulo}</h2>
          </div>
          <button
            type="button"
            className={`${styles.iconBtn} ${styles.iconBtnGhost}`}
            aria-label="Cerrar"
            onClick={onClose}
            disabled={closeDisabled}
          >
            <Icono nombre="cerrar" />
          </button>
        </div>
        {children}
        {actions && <div className={styles.modalActions}>{actions}</div>}
      </div>
    </div>,
    document.body,
  );
}
