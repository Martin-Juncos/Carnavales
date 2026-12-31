import { useEffect, useId, useState } from "react";
import { Modal } from "../../../components/Modal/Modal.jsx";
import { useActualizacionEnVivo } from "../../../shared/hooks/use-actualizacion-en-vivo.js";
import { PlanillasNoche } from "./components/PlanillasNoche/PlanillasNoche.jsx";
import { PasoOperacionEnVivo } from "./PasoOperacionEnVivo.jsx";
import { sincronizarPlanillaEdicion } from "./sincronizar-planilla.js";
import styles from "./ConfiguracionEdicion.module.css";

function textoItem(item) {
  if (typeof item === "string") return item;
  return item?.mensaje ?? item?.codigo ?? JSON.stringify(item);
}

export function PasoPlanillaYHabilitacion({
  edicion,
  estadoEdicionActual,
  versionActiva,
  noches,
  especialidades,
  api,
  planillas,
  soloLectura,
  alPublicar,
  alAbrirEdicion,
  alAbrirNoche,
}) {
  const idTitulo = useId();
  const [checklist, setChecklist] = useState(null);
  const [diagnostico, setDiagnostico] = useState(null);
  const [vistaPrevia, setVistaPrevia] = useState(null);
  const [sincronizando, setSincronizando] = useState(false);
  const [confirmarSincronizacion, setConfirmarSincronizacion] = useState(false);
  const [mostrarExcepciones, setMostrarExcepciones] = useState(false);
  const [mostrarDiagnostico, setMostrarDiagnostico] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [avisosSincronizacion, setAvisosSincronizacion] = useState([]);
  const [recarga, setRecarga] = useState(0);

  const versionId = versionActiva?.id ?? null;
  const esBorrador = !soloLectura && versionActiva?.estado === "BORRADOR";
  const hayNocheDraft = noches.some((noche) => noche.tipo === "COMPETENCIA" && noche.estado === "DRAFT");
  // Con el reglamento publicado o congelado no se generan filas nuevas, pero sí se
  // sincronizan selecciones para las jornadas competitivas que sigan en borrador.
  const puedeSincronizar = !soloLectura && versionActiva
    && (esBorrador || hayNocheDraft);
  // La revisión de la planilla se refresca sola; en pausa mientras se sincroniza o se confirma.
  const { pulso } = useActualizacionEnVivo({ pausado: sincronizando || confirmarSincronizacion });

  useEffect(() => {
    if (!versionId || typeof api.obtenerChecklistPublicacion !== "function") return;
    const controlador = new AbortController();
    Promise.all([
      api.obtenerChecklistPublicacion(edicion.id, versionId, controlador.signal),
      typeof api.obtenerVistaPreviaVersion === "function"
        ? api.obtenerVistaPreviaVersion(edicion.id, versionId, controlador.signal)
        : Promise.resolve({ ok: true, cuerpo: null }),
      typeof api.obtenerDiagnosticoReglamentario === "function"
        ? api.obtenerDiagnosticoReglamentario(edicion.id, controlador.signal)
        : Promise.resolve({ ok: false, cuerpo: null }),
    ]).then(([resCheck, resPrev, resDiag]) => {
      if (controlador.signal.aborted) return;
      if (resCheck.ok && resPrev.ok) setError("");
      else if (!resCheck.ok) setError(resCheck.cuerpo?.mensaje ?? "No se pudo consultar el estado de la planilla.");
      else setError(resPrev.cuerpo?.mensaje ?? "No se pudo cargar la vista previa de planillas.");
      if (resCheck.ok) setChecklist(resCheck.cuerpo);
      if (resPrev.ok) setVistaPrevia(resPrev.cuerpo);
      if (resDiag?.ok) setDiagnostico(resDiag.cuerpo);
    }).catch(() => {
      if (!controlador.signal.aborted) setError("No se pudo cargar la revisión. Revisá la conexión.");
    });
    return () => controlador.abort();
  }, [api, edicion.id, versionId, recarga, pulso]);

  async function prepararYSincronizar() {
    if (sincronizando || !puedeSincronizar) return;
    setSincronizando(true);
    setError("");
    setAviso("");
    setAvisosSincronizacion([]);
    try {
      const res = await sincronizarPlanillaEdicion({
        edicionId: edicion.id,
        versionActiva,
        noches,
        especialidades,
        api,
        planillas,
      });
      if (!res.ok) {
        setError(res.mensaje);
        return;
      }
      setAviso(
        `Planillas sincronizadas: ${res.seleccionesGuardadas} ${
          res.seleccionesGuardadas === 1 ? "selección actualizada" : "selecciones actualizadas"
        } en ${res.jornadasSincronizadas} ${
          res.jornadasSincronizadas === 1 ? "jornada" : "jornadas"
        }.`,
      );
      setAvisosSincronizacion(res.avisos ?? []);
      setRecarga((n) => n + 1);
    } finally {
      setSincronizando(false);
      setConfirmarSincronizacion(false);
    }
  }

  const bloqueantes = checklist?.bloqueantes ?? [];
  const advertencias = checklist?.advertencias ?? [];
  const especialidadesPrev = (() => {
    const gruposApi = vistaPrevia?.grupos;
    if (!Array.isArray(gruposApi)) return vistaPrevia?.especialidades ?? [];
    const mapa = new Map();
    for (const grupo of gruposApi) {
      const espId = grupo?.especialidad?.id ?? grupo?.especialidad?.nombre;
      if (!espId) continue;
      if (!mapa.has(espId)) {
        mapa.set(espId, {
          id: grupo.especialidad.id,
          nombre: grupo.especialidad.nombre,
          comparsas: [],
        });
      }
      mapa.get(espId).comparsas.push({
        id: grupo.comparsa?.id,
        nombre: grupo.comparsa?.nombre,
        filas: grupo.filas ?? [],
      });
    }
    return [...mapa.values()];
  })();
  const sinRubrosIds = new Set(
    advertencias.filter((item) => item.codigo === "especialidad_sin_rubros").map((item) => item.elementoId),
  );
  const especialidadesSinFilas = (checklist?.resumen?.filasPorEspecialidad ?? [])
    .filter((esp) => esp.filas === 0 && !sinRubrosIds.has(esp.especialidadId));

  return (
    <section aria-labelledby={idTitulo} className="admin-configuracion-grupo">
      <div className={styles.itemCardHeader}>
        <div>
          <h3 id={idTitulo}>Planilla y habilitación</h3>
          <p className={styles.itemMeta}>
            {soloLectura
              ? "La votación completa está cerrada. Podés consultar el historial de jornadas en solo lectura."
              : !esBorrador && noches.some((n) => n.estado !== "DRAFT")
                ? "El reglamento está congelado. Sincronizá y abrí las jornadas pendientes cuando tengan su orden de pasada."
                : "Prepará las planillas, revisá qué falta y abrí la votación cuando esté todo listo."}
          </p>
        </div>
        {checklist && esBorrador && (
          <span
            className={
              !checklist.publicable
                ? styles.badgeDanger
                : especialidadesSinFilas.length > 0
                  ? styles.badgeWarn
                  : styles.badgeOk
            }
          >
            {!checklist.publicable
              ? `${bloqueantes.length} pendiente(s)`
              : especialidadesSinFilas.length > 0
                ? "Falta sincronizar planillas"
                : "Lista para abrir"}
          </span>
        )}
      </div>

      {esBorrador && especialidadesSinFilas.length > 0 && (
        <p className="admin-aviso" role="status" style={{ marginTop: "0.75rem" }}>
          Falta preparar filas base para: {especialidadesSinFilas.map((e) => e.nombre).join(", ")}. Pulsá «Preparar y sincronizar planillas» y revisá el orden antes de abrir la jornada.
        </p>
      )}

      {error && <p className="admin-aviso" role="alert" style={{ marginTop: "0.75rem" }}>{error}</p>}
      {aviso && <p role="status">{aviso}</p>}
      {avisosSincronizacion.map((texto, indice) => (
        <p key={indice} className="admin-aviso" role="status">{texto}</p>
      ))}

      {!soloLectura && versionActiva && (
        <div className={styles.inlineActions} style={{ marginTop: "1rem", marginBottom: "1rem" }}>
          {puedeSincronizar && (
            <button type="button" disabled={sincronizando} onClick={() => setConfirmarSincronizacion(true)}>
              {sincronizando
                ? "Sincronizando planillas…"
                : esBorrador
                  ? "Preparar y sincronizar planillas"
                  : "Sincronizar jornadas pendientes"}
            </button>
          )}
          <button
            type="button"
            aria-expanded={mostrarExcepciones}
            onClick={() => setMostrarExcepciones((prev) => !prev)}
          >
            {mostrarExcepciones ? "Ocultar excepciones por noche" : "Ajustar excepciones por noche"}
          </button>
        </div>
      )}

      {diagnostico && !diagnostico.esHistorica && (
        <article className={styles.itemCard} aria-label="Diagnóstico reglamentario" style={{ marginBottom: "1rem" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.75rem", flexWrap: "wrap" }}>
            <div>
              <h4 className={styles.itemTitle}>Diagnóstico reglamentario (Goya 2027 V2.3)</h4>
              <p className={styles.itemMeta} style={{ margin: 0 }}>
                Cálculo oficial:{" "}
                <strong>{diagnostico.calculoOficialHabilitado ? "Habilitado" : "Bloqueado hasta ratificación"}</strong>
              </p>
            </div>
            <button
              type="button"
              className={styles.secondaryBtn}
              aria-expanded={mostrarDiagnostico}
              onClick={() => setMostrarDiagnostico((prev) => !prev)}
            >
              {mostrarDiagnostico ? "Ocultar detalle" : "Ver detalle C1–C6"}
            </button>
          </div>
          {mostrarDiagnostico && (
            <div style={{ marginTop: "0.75rem" }}>
              {diagnostico.reglasVigentes?.length > 0 && (
                <>
                  <strong>Reglas vigentes</strong>
                  <ul>{diagnostico.reglasVigentes.map((r, i) => <li key={i}>{r}</li>)}</ul>
                </>
              )}
              {diagnostico.acuerdosOperativos?.length > 0 && (
                <>
                  <strong>Acuerdos operativos</strong>
                  <ul>{diagnostico.acuerdosOperativos.map((r, i) => <li key={i}>{r}</li>)}</ul>
                </>
              )}
              {diagnostico.escenariosProvisionales?.length > 0 && (
                <>
                  <strong>Escenarios provisionales</strong>
                  <ul>{diagnostico.escenariosProvisionales.map((r, i) => <li key={i}>{r}</li>)}</ul>
                </>
              )}
              {diagnostico.decisionesPendientes?.length > 0 && (
                <>
                  <strong>Decisiones C1–C6</strong>
                  <ul>
                    {diagnostico.decisionesPendientes.map((d) => (
                      <li key={d.id}>
                        <strong>{d.id} ({d.estado === "RATIFICADA" ? "Ratificada" : "Pendiente"}):</strong>{" "}
                        {d.titulo}. <em>{d.consecuencia}</em>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </article>
      )}

      {checklist && (bloqueantes.length > 0 || advertencias.length > 0) && (
        <div className={styles.cardList}>
          {bloqueantes.length > 0 && (
            <article className={styles.itemCard}>
              <h4 className={styles.itemTitle}>Falta completar antes de abrir</h4>
              <ul>
                {bloqueantes.map((item, idx) => (
                  <li key={idx}>{textoItem(item)}</li>
                ))}
              </ul>
            </article>
          )}
          {advertencias.length > 0 && (
            <article className={styles.itemCard}>
              <h4 className={styles.itemTitle}>Avisos (no bloquean)</h4>
              <ul>
                {advertencias.map((item, idx) => (
                  <li key={idx}>{textoItem(item)}</li>
                ))}
              </ul>
            </article>
          )}
        </div>
      )}

      {especialidadesPrev.length > 0 && (
        <article className={styles.itemCard} style={{ marginBottom: "1rem" }}>
          <h4 className={styles.itemTitle}>Vista previa de planillas</h4>
          {especialidadesPrev.map((esp, i) => (
            <div key={esp.id ?? esp.nombre ?? i} style={{ marginTop: "0.65rem" }}>
              <strong>{esp.nombre}</strong>
              {(esp.comparsas ?? []).map((comp, j) => (
                <div key={comp.id ?? comp.nombre ?? j} style={{ marginLeft: "1rem", marginTop: "0.25rem" }}>
                  <span>{comp.nombre}</span>
                  <ul>
                    {(comp.filas ?? []).map((fila, k) => (
                      <li key={fila.id ?? k}>
                        {fila.rubroPadre ? `${fila.rubroPadre} › ` : ""}
                        {fila.rubro ?? fila.rubroNombre ?? ""}
                        {(fila.sujeto ?? fila.sujetoNombre) ? ` · ${fila.sujeto ?? fila.sujetoNombre}` : ""}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ))}
        </article>
      )}

      {mostrarExcepciones && (
        <PlanillasNoche edicion={edicion} api={api} planillas={planillas} />
      )}

      <PasoOperacionEnVivo
        edicion={edicion}
        estadoEdicionActual={estadoEdicionActual}
        versionActiva={versionActiva}
        noches={noches}
        especialidades={especialidades}
        api={api}
        planillas={planillas}
        alActualizarChecklist={() => setRecarga((n) => n + 1)}
        alPublicar={alPublicar}
        alAbrirEdicion={alAbrirEdicion}
        alAbrirNoche={alAbrirNoche}
      />

      {confirmarSincronizacion && (
        <Modal
          title={esBorrador ? "Preparar y sincronizar planillas" : "Sincronizar jornadas pendientes"}
          closeDisabled={sincronizando}
          onClose={() => { if (!sincronizando) setConfirmarSincronizacion(false); }}
        >
          <p>
            {esBorrador
              ? "Se generará la planilla base del reglamento en borrador y se crearán las selecciones que falten en las jornadas pendientes."
              : "Se crearán las selecciones que falten en las jornadas competitivas en borrador."}
            {" "}Se conservarán las selecciones guardadas. Para agregarles filas, usá «Ajustar excepciones por noche».
          </p>
          <button type="button" disabled={sincronizando} onClick={() => setConfirmarSincronizacion(false)}>
            Cancelar
          </button>{" "}
          <button type="button" disabled={sincronizando} onClick={prepararYSincronizar}>
            {sincronizando ? "Sincronizando…" : "Confirmar sincronización"}
          </button>
        </Modal>
      )}
    </section>
  );
}
