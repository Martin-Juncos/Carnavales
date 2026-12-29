import { useEffect, useState } from "react";
import { Button } from "../../../../components/Button/Button.jsx";
import { Modal } from "../../../../components/Modal/Modal.jsx";
import styles from "../../PanelEscribano.module.css";
import { ConsolidadoIncidencias } from "./ConsolidadoIncidencias.jsx";

const TIPOS_RESOLUCION = [
  { codigo: "EMPATE", nombre: "Resolución de empate" },
  { codigo: "EXCLUSION_COMPARSA", nombre: "Exclusión de comparsa" },
  { codigo: "IMPUGNACION", nombre: "Impugnación" },
  { codigo: "ACLARACION_REGLAMENTO", nombre: "Aclaración de reglamento" },
  { codigo: "OTRA", nombre: "Otra resolución" },
];

export function RegistroDesfile({ api, id }) {
  const [abierto, setAbierto] = useState(false);

  const fnIncidencias = api.consultarIncidencias ?? api.consultarIncidenciasDesfile;
  const fnSustituciones = api.consultarSustituciones ?? api.listarSustitucionesEscribano;
  const fnResoluciones = api.consultarResoluciones ?? api.listarResolucionesCoc;
  const fnSupervisar = api.supervisarSustitucion;
  const fnRegistrar = api.registrarResolucion ?? api.registrarResolucionCoc;

  if (!fnIncidencias && !fnSustituciones && !fnResoluciones && !fnRegistrar) {
    return null;
  }

  return (
    <section aria-label="Incidencias, sustituciones y resoluciones" className={styles.stageCard}>
      <button
        type="button"
        className={styles.btnSecondary}
        aria-expanded={abierto}
        onClick={() => setAbierto((actual) => !actual)}
      >
        Incidencias, sustituciones y resoluciones
      </button>
      {abierto && (
        <ContenidoRegistroDesfile
          edicionId={id}
          fnIncidencias={fnIncidencias}
          fnSustituciones={fnSustituciones}
          fnResoluciones={fnResoluciones}
          fnSupervisar={fnSupervisar}
          fnRegistrar={fnRegistrar}
        />
      )}
    </section>
  );
}

function ContenidoRegistroDesfile({
  edicionId,
  fnIncidencias,
  fnSustituciones,
  fnResoluciones,
  fnSupervisar,
  fnRegistrar,
}) {
  const [incidencias, setIncidencias] = useState(null);
  const [sustituciones, setSustituciones] = useState(null);
  const [resoluciones, setResoluciones] = useState(null);
  const [errorCarga, setErrorCarga] = useState("");

  const [aSupervisar, setASupervisar] = useState(null);
  const [errorSupervision, setErrorSupervision] = useState("");
  const [supervisando, setSupervisando] = useState(false);

  const [tipo, setTipo] = useState("OTRA");
  const [alcance, setAlcance] = useState("");
  const [decision, setDecision] = useState("");
  const [referenciaActa, setReferenciaActa] = useState("");
  const [errorForm, setErrorForm] = useState("");
  const [pendienteResolucion, setPendienteResolucion] = useState(null);
  const [errorResolucion, setErrorResolucion] = useState("");
  const [registrando, setRegistrando] = useState(false);

  useEffect(() => {
    let vigente = true;
    const tareas = [];
    if (fnIncidencias) {
      tareas.push(fnIncidencias(edicionId).then((res) => {
        if (!vigente) return;
        if (res?.ok) setIncidencias(res.cuerpo);
        else setErrorCarga("No se pudieron consultar todos los registros del desfile.");
      }));
    }
    if (fnSustituciones) {
      tareas.push(fnSustituciones(edicionId).then((res) => {
        if (!vigente) return;
        if (res?.ok) setSustituciones(res.cuerpo?.items ?? []);
        else setErrorCarga("No se pudieron consultar todos los registros del desfile.");
      }));
    }
    if (fnResoluciones) {
      tareas.push(fnResoluciones(edicionId).then((res) => {
        if (!vigente) return;
        if (res?.ok) setResoluciones(res.cuerpo?.items ?? []);
        else setErrorCarga("No se pudieron consultar todos los registros del desfile.");
      }));
    }
    Promise.all(tareas).catch(() => {
      if (vigente) setErrorCarga("No se pudieron consultar los registros del desfile.");
    });
    return () => { vigente = false; };
  }, [edicionId, fnIncidencias, fnSustituciones, fnResoluciones]);

  async function confirmarSupervision() {
    if (!aSupervisar || !fnSupervisar || supervisando) return;
    setSupervisando(true);
    setErrorSupervision("");
    try {
      const res = await fnSupervisar(edicionId, aSupervisar.id);
      if (!res?.ok) {
        setErrorSupervision(res?.cuerpo?.mensaje ?? "No se pudo supervisar la sustitución.");
        return;
      }
      setSustituciones((prev) => (prev ?? []).map((item) =>
        item.id === aSupervisar.id ? { ...item, supervisadoEn: res.cuerpo?.supervisadoEn ?? new Date().toISOString() } : item));
      setASupervisar(null);
    } catch {
      setErrorSupervision("No se pudo confirmar la supervisión. Revisá la conexión.");
    } finally {
      setSupervisando(false);
    }
  }

  function prepararResolucion(evento) {
    evento.preventDefault();
    setErrorForm("");
    const alcanceLimpio = alcance.trim();
    const decisionLimpia = decision.trim();
    const actaLimpia = referenciaActa.trim();
    if (!alcanceLimpio || !decisionLimpia || !actaLimpia) {
      setErrorForm("Completá alcance, decisión y referencia al acta escrita.");
      return;
    }
    setErrorResolucion("");
    setPendienteResolucion({
      operationId: globalThis.crypto.randomUUID(),
      tipo,
      alcance: alcanceLimpio,
      decision: decisionLimpia,
      referenciaActa: actaLimpia,
    });
  }

  async function confirmarResolucion() {
    if (!pendienteResolucion || !fnRegistrar || registrando) return;
    setRegistrando(true);
    setErrorResolucion("");
    try {
      const res = await fnRegistrar(edicionId, pendienteResolucion);
      if (!res?.ok) {
        setErrorResolucion(res?.cuerpo?.mensaje ?? "No se pudo registrar la resolución. Podés reintentar con la misma operación.");
        return;
      }
      setResoluciones((prev) => [res.cuerpo, ...(prev ?? []).filter((r) => r.id !== res.cuerpo?.id)]);
      setPendienteResolucion(null);
      setAlcance("");
      setDecision("");
      setReferenciaActa("");
      setTipo("OTRA");
    } catch {
      setErrorResolucion("No se pudo confirmar la resolución. Reintentá con la misma operación.");
    } finally {
      setRegistrando(false);
    }
  }

  return (
    <div className={styles.stageBody}>
      {errorCarga && <p role="alert" className={`${styles.statusBanner} ${styles.statusDanger}`}>{errorCarga}</p>}

      {fnIncidencias && <ConsolidadoIncidencias datos={incidencias} />}

      {fnSustituciones && (
        <section aria-label="Sustituciones de participantes" className={styles.informes}>
          <h3>Sustituciones</h3>
          {!sustituciones ? (
            <p role="status">Cargando sustituciones…</p>
          ) : sustituciones.length === 0 ? (
            <p>Sin sustituciones registradas.</p>
          ) : (
            <ul>
              {sustituciones.map((s) => (
                <li key={s.id}>
                  <span>
                    {s.nocheNombre ? `${s.nocheNombre} · ` : ""}
                    {s.rubroNombre ? `${s.rubroNombre}: ` : ""}
                    {s.titularNombre} → {s.sustitutoNombre}
                    {s.respaldo ? ` · ${s.respaldo}` : ""}
                  </span>{" "}
                  {s.supervisadoEn ? (
                    <span className={`${styles.badge} ${styles.badgeOpen}`}>Supervisada</span>
                  ) : fnSupervisar ? (
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      onClick={() => { setErrorSupervision(""); setASupervisar(s); }}
                    >
                      Supervisar
                    </button>
                  ) : (
                    <span>Pendiente de supervisión</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {(fnResoluciones || fnRegistrar) && (
        <section aria-label="Resoluciones de la COC" className={styles.informes}>
          <h3>Resoluciones de la COC</h3>
          <p>Registrá solo la referencia al acta escrita oficial (sin adjuntos).</p>
          {fnRegistrar && (
            <form onSubmit={prepararResolucion} className={styles.formGrid}>
              <label>
                Tipo
                <select name="resolucionTipo" value={tipo} onChange={(e) => setTipo(e.target.value)} disabled={registrando}>
                  {TIPOS_RESOLUCION.map((t) => (
                    <option key={t.codigo} value={t.codigo}>{t.nombre}</option>
                  ))}
                </select>
              </label>
              <label>
                Alcance
                <input name="resolucionAlcance" value={alcance} onChange={(e) => setAlcance(e.target.value)} required maxLength={500} disabled={registrando} />
              </label>
              <label className={styles.formFull}>
                Decisión
                <textarea name="resolucionDecision" value={decision} onChange={(e) => setDecision(e.target.value)} required maxLength={2000} disabled={registrando} />
              </label>
              <label className={styles.formFull}>
                Referencia al acta
                <input name="resolucionReferenciaActa" value={referenciaActa} onChange={(e) => setReferenciaActa(e.target.value)} required maxLength={500} disabled={registrando} />
              </label>
              {errorForm && <p role="alert" className={`${styles.formFull} ${styles.statusBanner} ${styles.statusDanger}`}>{errorForm}</p>}
              <div className={styles.formFull}>
                <button type="submit" className={styles.btnPrimary} disabled={registrando}>
                  Registrar resolución
                </button>
              </div>
            </form>
          )}
          {fnResoluciones && (!resoluciones ? (
            <p role="status">Cargando resoluciones…</p>
          ) : resoluciones.length === 0 ? (
            <p>Sin resoluciones registradas.</p>
          ) : (
            <ul>
              {resoluciones.map((r) => (
                <li key={r.id}>
                  <strong>{r.tipo}</strong> · {r.alcance} — {r.decision} · Acta: {r.referenciaActa}
                  {r.autoridad ? ` · ${r.autoridad}` : ""}
                </li>
              ))}
            </ul>
          ))}
        </section>
      )}

      {aSupervisar && (
        <Modal
          title="Confirmar supervisión de sustitución"
          onClose={() => { if (!supervisando) setASupervisar(null); }}
          footer={(
            <>
              <Button variant="secondary" disabled={supervisando} onClick={() => setASupervisar(null)}>Cancelar</Button>
              <Button variant="primary" disabled={supervisando} onClick={() => void confirmarSupervision()}>
                Confirmar supervisión
              </Button>
            </>
          )}
        >
          <p>
            Vas a dejar constancia de supervisión para la sustitución{" "}
            <strong>{aSupervisar.titularNombre} → {aSupervisar.sustitutoNombre}</strong>
            {aSupervisar.respaldo ? ` (${aSupervisar.respaldo})` : ""}.
          </p>
          {errorSupervision && <p role="alert">{errorSupervision}</p>}
        </Modal>
      )}

      {pendienteResolucion && (
        <Modal
          title="Confirmar resolución de la COC"
          onClose={() => { if (!registrando) setPendienteResolucion(null); }}
          footer={(
            <>
              <Button variant="secondary" disabled={registrando} onClick={() => setPendienteResolucion(null)}>Cancelar</Button>
              <Button variant="primary" disabled={registrando} onClick={() => void confirmarResolucion()}>
                Confirmar resolución
              </Button>
            </>
          )}
        >
          <p><strong>Alcance:</strong> {pendienteResolucion.alcance}</p>
          <p><strong>Decisión:</strong> {pendienteResolucion.decision}</p>
          <p><strong>Referencia al acta:</strong> {pendienteResolucion.referenciaActa}</p>
          {errorResolucion && <p role="alert">{errorResolucion}</p>}
        </Modal>
      )}
    </div>
  );
}
