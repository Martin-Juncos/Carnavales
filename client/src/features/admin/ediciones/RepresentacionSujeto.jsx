import { useState } from "react";
import { Button } from "../../../components/Button/Button.jsx";
import { Modal } from "../../../components/Modal/Modal.jsx";
import styles from "./ConfiguracionEdicion.module.css";

export const LARGO_MAXIMO_REPRESENTACION = 1000;

// Texto «Representa: …» de un sujeto. El valor lo controla quien lo muestra; aquí solo se edita
// y se avisa al guardar, para que la lista siempre muestre lo que quedó en la base.
export function RepresentacionSujeto({ api, edicionId, sujetoId, nombre, valor, soloLectura = false, alGuardar }) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState("");
  const [confirmar, setConfirmar] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  function empezarEdicion() {
    setTexto(valor ?? "");
    setError("");
    setEditando(true);
  }

  function solicitarConfirmacion(evento) {
    evento.preventDefault();
    if (guardando) return;
    setError("");
    setConfirmar(true);
  }

  async function confirmarGuardado() {
    if (guardando) return;
    setGuardando(true);
    setError("");
    try {
      const res = await api.actualizarSujeto(edicionId, sujetoId, { representacion: texto });
      if (res.ok) {
        setConfirmar(false);
        setEditando(false);
        alGuardar?.(res.cuerpo?.representacion ?? null);
      } else {
        setError(res.cuerpo?.mensaje ?? "No se pudo guardar la representación.");
      }
    } catch {
      setError("No se pudo guardar la representación. Revisá la conexión.");
    } finally {
      setGuardando(false);
    }
  }

  if (editando) {
    return (
      <>
        <form onSubmit={solicitarConfirmacion} aria-busy={guardando} className={styles.formIntegrante}>
          <label>
            Representa
            <textarea
              name="representacionSujeto"
              value={texto}
              maxLength={LARGO_MAXIMO_REPRESENTACION}
              rows={3}
              disabled={guardando}
              onChange={(e) => setTexto(e.target.value)}
            />
          </label>
          <p className={styles.itemMeta}>{texto.length}/{LARGO_MAXIMO_REPRESENTACION}</p>
          {error && <p role="alert" className="admin-aviso">{error}</p>}
          <div className={styles.inlineActions}>
            <Button type="submit" variant="primary" disabled={guardando}>Guardar representación</Button>
            <Button variant="secondary" disabled={guardando} onClick={() => setEditando(false)}>Cancelar</Button>
          </div>
        </form>

        {confirmar && (
          <Modal
            title="Guardar representación"
            closeDisabled={guardando}
            onClose={() => { if (!guardando) setConfirmar(false); }}
            footer={(
              <>
                <Button variant="secondary" disabled={guardando} onClick={() => setConfirmar(false)}>Cancelar</Button>
                <Button variant="primary" disabled={guardando} onClick={confirmarGuardado}>
                  {guardando ? "Guardando…" : "Confirmar"}
                </Button>
              </>
            )}
          >
            <p>
              ¿Confirmás guardar la representación de <strong>{nombre}</strong>?
            </p>
            {error && <p role="alert" className="admin-aviso">{error}</p>}
          </Modal>
        )}
      </>
    );
  }

  return (
    <div>
      {valor ? (
        <p className={styles.itemMeta}>Representa: {valor}</p>
      ) : (
        !soloLectura && <p className={styles.itemMeta}>Sin representación cargada.</p>
      )}
      {!soloLectura && (
        <button type="button" aria-label={`Editar representación de ${nombre}`} onClick={empezarEdicion}>
          Editar representación
        </button>
      )}
    </div>
  );
}
