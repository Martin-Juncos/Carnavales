import { useState } from "react";
import { Modal } from "../../../components/Modal/Modal.jsx";
import { Button } from "../../../components/Button/Button.jsx";
import styles from "./PasoPadron.module.css";

// Los nombres anteriores son texto libre: no se separan adivinando por «y».
export function IdentidadPareja({ pareja, edicionId, api, soloLectura, alCambiar }) {
  const [accion, setAccion] = useState(null);
  const [primero, setPrimero] = useState("");
  const [segundo, setSegundo] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  async function confirmar(evento) {
    evento.preventDefault();
    if (guardando) return;
    const nombre = accion === "editar" ? `${primero.trim()} y ${segundo.trim()}` : null;
    if (accion === "editar" && (!primero.trim() || !segundo.trim())) return;
    setGuardando(true);
    setError("");
    try {
      const res = accion === "editar"
        ? await api.actualizarSujeto(edicionId, pareja.sujetoId, { nombre })
        : await api.eliminarSujeto(edicionId, pareja.sujetoId);
      if (!res.ok) {
        setError(res.cuerpo?.mensaje ?? "No se pudo guardar el cambio. Volvé a intentar.");
        return;
      }
      alCambiar(pareja.sujetoId, nombre);
      setAccion(null);
      setPrimero("");
      setSegundo("");
    } catch {
      setError("No se pudo guardar el cambio. Revisá la conexión y volvé a intentar.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <>
      <div className={styles.bloqueCabecera}>
        <p className={styles.integranteNombre}>{pareja.nombre}</p>
        {!soloLectura && (
          <div className={styles.accionesPareja}>
            {typeof api.actualizarSujeto === "function" && (
              <Button variant="secondary" onClick={() => { setError(""); setAccion("editar"); }} aria-label={`Editar integrantes de ${pareja.nombre}`}>
                Editar integrantes
              </Button>
            )}
            {typeof api.eliminarSujeto === "function" && (
              <Button variant="secondary" onClick={() => { setError(""); setAccion("quitar"); }} aria-label={`Quitar pareja ${pareja.nombre}`}>
                Quitar
              </Button>
            )}
          </div>
        )}
      </div>
      {accion && (
        <Modal
          title={accion === "editar" ? "Editar integrantes de la pareja" : "Quitar pareja"}
          closeDisabled={guardando}
          onClose={() => { if (!guardando) setAccion(null); }}
        >
          <form onSubmit={confirmar} aria-busy={guardando}>
            <p>Pareja actual: <strong>{pareja.nombre}</strong>.</p>
            {error && <p role="alert" className={styles.mensajeError}>{error}</p>}
            {accion === "editar" ? (
              <>
                <p>Escribí ambos nombres. Se conservarán los rubros asignados y la puntuación conjunta.</p>
                <div className={styles.filaCampos}>
                  <label className={`${styles.campoNombre} ${styles.edicionCampo}`}>Primer integrante
                    <input name="primerIntegrante" required value={primero} disabled={guardando} onChange={(e) => setPrimero(e.target.value)} autoComplete="off" />
                  </label>
                  <label className={`${styles.campoNombre} ${styles.edicionCampo}`}>Segundo integrante
                    <input name="segundoIntegrante" required value={segundo} disabled={guardando} onChange={(e) => setSegundo(e.target.value)} autoComplete="off" />
                  </label>
                </div>
              </>
            ) : <p>¿Confirmás quitar esta pareja? Si tiene planillas o historial asociado, no podrá eliminarse.</p>}
            <div className={styles.formularioAcciones}>
              <Button variant="secondary" disabled={guardando} onClick={() => setAccion(null)}>Cancelar</Button>
              <Button variant="primary" type="submit" disabled={guardando}>{guardando ? "Guardando…" : "Confirmar"}</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
