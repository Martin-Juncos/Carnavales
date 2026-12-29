import { useEffect, useState } from "react";
import { Button } from "../../../components/Button/Button.jsx";
import { Modal } from "../../../components/Modal/Modal.jsx";
import { nombreSujeto } from "./participacion.js";
import styles from "./PasoParticipacion.module.css";

export function Sustituciones(props) {
  const [abierto, abrir] = useState(false);
  return <section aria-label={`Sustituciones de ${props.comparsa.nombre}`} className={styles.carga}>
    <Button variant="secondary" aria-expanded={abierto} onClick={() => abrir(!abierto)}>Sustituciones</Button>
    {abierto && <Registro {...props} />}
  </section>;
}

function Registro({ api, edicionId, comparsa, sujetos, filas, rubros, soloLectura }) {
  const [datos, actualizar] = useState(null);
  const [error, informar] = useState("");
  const [pendiente, confirmar] = useState(null);
  const [guardando, guardar] = useState(false);
  useEffect(() => {
    const control = new AbortController();
    Promise.all([
      api.listarNochesEdicion(edicionId, control.signal),
      api.listarSustitucionesAdmin(edicionId, control.signal),
    ]).then(([noches, historial]) => {
      if (control.signal.aborted) return;
      if (!noches.ok || !historial.ok) return informar("No se pudieron consultar las sustituciones.");
      actualizar({
        noches: noches.cuerpo.items.filter(n => n.tipo === "COMPETENCIA" && n.estado === "DRAFT"),
        historial: historial.cuerpo.items.filter(s => s.comparsaId === comparsa.id),
      });
    }).catch(() => {
      if (!control.signal.aborted) informar("No se pudo cargar el registro. Revisa la conexión.");
    });
    return () => control.abort();
  }, [api, edicionId, comparsa.id]);

  if (!datos) return error ? <p role="alert">{error}</p> : <p>Cargando sustituciones…</p>;
  const opciones = new Map();
  for (const fila of filas) {
    if (fila.comparsaId !== comparsa.id || fila.excluida) continue;
    const titular = sujetos.find(s => s.id === fila.sujetoId && s.tipoSujeto === "PERSONA" && s.activo !== false);
    const rubro = rubros.find(r => r.id === fila.rubroId);
    if (!titular || !rubro) continue;
    opciones.set(`${titular.id}:${rubro.id}`, {
      titularSujetoId: titular.id, rubroVersionId: rubro.id, etiqueta: `${nombreSujeto(titular)} · ${rubro.nombre}`,
    });
  }

  function preparar(evento) {
    evento.preventDefault();
    const form = new FormData(evento.currentTarget);
    const { etiqueta, ...ids } = opciones.get(form.get("candidatura"));
    const nocheId = form.get("nocheId");
    const cuerpo = { ...ids, nocheId, comparsaId: comparsa.id };
    for (const campo of ["sustitutoNombre", "motivo", "respaldo"]) {
      cuerpo[campo] = form.get(campo).trim();
      if (!cuerpo[campo]) return informar("Completa todos los campos.");
    }
    informar("");
    confirmar({ cuerpo, etiqueta, noche: datos.noches.find(n => n.id === nocheId).nombre });
  }

  async function registrar() {
    if (guardando) return;
    guardar(true);
    try {
      const res = await api.registrarSustitucion(edicionId, pendiente.cuerpo);
      if (!res.ok) return informar(res.cuerpo?.mensaje ?? "No se pudo registrar. Revisa el estado de la jornada.");
      actualizar(actual => ({ ...actual, historial: [res.cuerpo, ...actual.historial] }));
    } catch {
      informar("No se pudo confirmar el registro. Vuelve a consultar el historial antes de repetirlo.");
    } finally {
      guardar(false);
      confirmar(null);
    }
  }

  return <>
    {error && <p role="alert">{error}</p>}
    {!soloLectura && (datos.noches.length && opciones.size ?
      <form key={datos.historial.length} onSubmit={preparar}>
        <label>Jornada<select name="nocheId" required>
          {datos.noches.map(n => <option key={n.id} value={n.id}>{n.nombre}</option>)}
        </select></label>
        <label>Titular y rubro<select name="candidatura" required>
          {[...opciones].map(([id, opcion]) => <option key={id} value={id}>{opcion.etiqueta}</option>)}
        </select></label>
        <label>Reemplazante<input name="sustitutoNombre" maxLength={200} required /></label>
        <label>Motivo<textarea name="motivo" maxLength={1000} required /></label>
        <label>Respaldo<input name="respaldo" maxLength={500} required /></label>
        <Button type="submit" disabled={guardando}>Registrar sustitución</Button>
      </form> : <p>Se necesita una persona nominada y una jornada en borrador.</p>)}
    {datos.historial.length ? <ul>{datos.historial.map(s => <li key={s.id}>
      {s.nocheNombre} · {s.rubroNombre}: {s.titularNombre} → {s.sustitutoNombre}.
      {" "}{s.motivo} · {s.respaldo} · {s.supervisadoEn ? "Supervisada" : "Pendiente de supervisión"}
    </li>)}</ul> : <p>Sin sustituciones registradas.</p>}
    {pendiente && <Modal title="Revisar sustitución" onClose={() => confirmar(null)} closeDisabled={guardando}
      footer={<>
        <Button variant="secondary" disabled={guardando} onClick={() => confirmar(null)}>Cancelar</Button>
        <Button disabled={guardando} onClick={registrar}>Confirmar sustitución</Button>
      </>}>
      <p>{pendiente.noche} · {pendiente.etiqueta} → {pendiente.cuerpo.sustitutoNombre}</p>
      <p>{pendiente.cuerpo.motivo} · {pendiente.cuerpo.respaldo}</p>
    </Modal>}
  </>;
}
