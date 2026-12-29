import { useEffect, useRef, useState } from "react";
import { Modal } from "../../../../components/Modal/Modal.jsx";
import { useActualizacionEnVivo } from "../../../../shared/hooks/use-actualizacion-en-vivo.js";
import { esReglamentoModerno } from "../../../../shared/version-reglas.js";
import styles from "./SupervisionJornada.module.css";

const ESTADO_NOCHE = {
  DRAFT: { texto: "Sin abrir", clase: "badgeNeutral", ventana: "Pendiente de apertura" },
  OPEN: { texto: "Abierta", clase: "badgeOpen", ventana: "Abierta" },
  CLOSED: { texto: "Cerrada", clase: "badgeNeutral", ventana: "Cerrada" },
  SUSPENDED: { texto: "Suspendida (no computable)", clase: "badgeWarn", ventana: "Suspendida" },
};

const ESTADO_PLANILLA = {
  EN_CARGA: { texto: "En carga", clase: "badgeNeutral" },
  TRASPASO_EN_CURSO: { texto: "Traspaso en curso", clase: "badgeWarn" },
  RECIBIDA: { texto: "Recibida", clase: "badgeOpen" },
};

function formatearHora(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
}

function guardarBlob(blob, nombreArchivo) {
  if (!blob || typeof URL.createObjectURL !== "function") return false;
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombreArchivo;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

function formatearNumeroActa(numero) {
  if (numero === null || numero === undefined) return "0000";
  return String(numero).padStart(4, "0");
}

function nombreEvento(evento) {
  if (!evento?.nombre) return "";
  if (!evento.anio || evento.nombre.includes(String(evento.anio))) return evento.nombre;
  return `${evento.nombre} ${evento.anio}`;
}

function IconoResumen() {
  return (
    <svg className={styles.icon} width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function IconoJurados() {
  return (
    <svg className={styles.icon} width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 4v16M5 8h14M6 8l-2.5 5a3 3 0 0 0 5 0L6 8zm12 0l-2.5 5a3 3 0 0 0 5 0L18 8zM8.5 20h7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconoPlanillas() {
  return (
    <svg className={styles.icon} width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="5" y="4" width="14" height="17" rx="2" stroke="currentColor" strokeWidth="1.8" />
      <path d="M9 4.5h6M9 10h6M9 14h6M9 18h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function IconoCustodia() {
  return (
    <svg className={styles.icon} width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-3z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M9.5 12.2l1.8 1.8 3.7-3.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconoActualizar() {
  return (
    <svg className={styles.icon} width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M20 11a8 8 0 0 0-14.6-4.5M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5M20 20v-4h-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconoActa() {
  return (
    <svg className={styles.icon} width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M14 3v5h5M9 13h6M9 17h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconoImpresora() {
  return (
    <svg className={styles.icon} width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M7 8V4h10v4M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <rect x="7" y="14" width="10" height="6" rx="1" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

export function SupervisionJornada({
  api,
  evento,
  noches,
  nocheSeleccionadaId,
  onSeleccionarNoche,
  onIrACierre,
  onNocheSuspendida,
}) {
  const nocheActiva = noches.find((n) => n.id === nocheSeleccionadaId)
    ?? noches.find((n) => n.estado === "OPEN")
    ?? noches[0]
    ?? null;

  const [pestana, setPestana] = useState("resumen");
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState("");
  const [errorActas, setErrorActas] = useState("");
  const [avisoRefresco, setAvisoRefresco] = useState("");
  const [cargandoInicial, setCargandoInicial] = useState(Boolean(nocheActiva));
  const [refrescando, setRefrescando] = useState(false);
  const [intentoManual, setIntentoManual] = useState(0);
  const [verificaciones, setVerificaciones] = useState({});
  const [actasJornada, setActasJornada] = useState([]);
  const [modalEmision, setModalEmision] = useState(null);
  const [emitiendo, setEmitiendo] = useState(false);
  const [errorEmision, setErrorEmision] = useState("");
  const [confirmarLote, setConfirmarLote] = useState(false);
  const [descargandoLote, setDescargandoLote] = useState(false);
  const [errorLote, setErrorLote] = useState("");
  const [avisoLote, setAvisoLote] = useState("");
  const [descargandoResumen, setDescargandoResumen] = useState(false);
  const [estadosActa, setEstadosActa] = useState({});
  const [modalSuspension, setModalSuspension] = useState(false);
  const [motivoSuspension, setMotivoSuspension] = useState("");
  const [referenciaSuspension, setReferenciaSuspension] = useState("");
  const [suspendiendo, setSuspendiendo] = useState(false);
  const [errorSuspension, setErrorSuspension] = useState("");

  const contextoId = `${evento?.id ?? ""}:${nocheActiva?.id ?? ""}`;
  const contextoRef = useRef(contextoId);
  contextoRef.current = contextoId;
  const datosRef = useRef(null);

  const estadoNocheActual = datos?.noche?.estado ?? nocheActiva?.estado;
  const pausadoEnVivo = !nocheActiva
    || estadoNocheActual === "CLOSED"
    || estadoNocheActual === "SUSPENDED"
    || modalEmision !== null
    || confirmarLote
    || modalSuspension
    || emitiendo
    || descargandoLote
    || suspendiendo;

  const { pulso, enLinea } = useActualizacionEnVivo({
    intervaloMs: 5_000,
    pausado: pausadoEnVivo,
  });

  const nocheActivaId = nocheActiva?.id ?? null;
  const nocheActivaEstado = nocheActiva?.estado ?? null;

  useEffect(() => {
    datosRef.current = null;
    setDatos(null);
    setError("");
    setErrorActas("");
    setAvisoRefresco("");
    setVerificaciones({});
    setActasJornada([]);
    setModalEmision(null);
    setEmitiendo(false);
    setErrorEmision("");
    setConfirmarLote(false);
    setDescargandoLote(false);
    setErrorLote("");
    setAvisoLote("");
    setEstadosActa({});
    setModalSuspension(false);
    setMotivoSuspension("");
    setReferenciaSuspension("");
    setSuspendiendo(false);
    setErrorSuspension("");
    setCargandoInicial(Boolean(nocheActivaId));
  }, [evento?.id, nocheActivaId]);

  const esModerno = esReglamentoModerno(evento);

  useEffect(() => {
    if (!evento?.id || !nocheActivaId) return undefined;
    let vigente = true;
    const controller = new AbortController();

    setRefrescando(true);
    const estadoActual = nocheActivaEstado ?? datosRef.current?.noche?.estado;
    const admiteActas = (estado) => esModerno ? estado === "CLOSED" : estado !== "DRAFT";
    const consultoActas = admiteActas(estadoActual) && typeof api.listarActasJornada === "function";
    const promesaSupervision = api.consultarSupervisionNoche(evento.id, nocheActivaId, controller.signal);
    const promesaActas = consultoActas
      ? api.listarActasJornada(evento.id, nocheActivaId, controller.signal)
        .catch(() => ({ ok: false, errorRed: true }))
      : Promise.resolve(null);

    Promise.all([promesaSupervision, promesaActas])
      .then(async ([resSup, resActas]) => {
        if (!vigente) return;
        if (!resSup?.ok || !resSup.cuerpo?.noche) throw new Error();
        datosRef.current = resSup.cuerpo;
        setDatos(resSup.cuerpo);
        if (consultoActas) {
          if (resActas?.ok && Array.isArray(resActas.cuerpo?.items)) {
            setActasJornada(resActas.cuerpo.items);
            setErrorActas("");
          } else {
            setErrorActas(resActas?.cuerpo?.mensaje ?? "No se pudieron consultar las actas emitidas de la jornada.");
          }
        } else if (admiteActas(resSup.cuerpo.noche.estado) && typeof api.listarActasJornada === "function") {
          const resActasTardias = await api
            .listarActasJornada(evento.id, nocheActivaId, controller.signal)
            .catch(() => ({ ok: false, errorRed: true }));
          if (!vigente) return;
          if (resActasTardias?.ok && Array.isArray(resActasTardias.cuerpo?.items)) {
            setActasJornada(resActasTardias.cuerpo.items);
            setErrorActas("");
          } else {
            setErrorActas(resActasTardias?.cuerpo?.mensaje ?? "No se pudieron consultar las actas emitidas de la jornada.");
          }
        } else {
          setErrorActas("");
        }
        if (!vigente) return;
        setError("");
        setAvisoRefresco("");
      })
      .catch((err) => {
        if (!vigente || err?.name === "AbortError") return;
        if (datosRef.current) {
          setAvisoRefresco("No se pudo actualizar en este intento. Se conservan los últimos datos recibidos.");
        } else {
          setError("No se pudo cargar la supervisión de la jornada.");
        }
      })
      .finally(() => {
        if (vigente) {
          setCargandoInicial(false);
          setRefrescando(false);
        }
      });

    return () => {
      vigente = false;
      controller.abort();
    };
  }, [api, evento?.id, esModerno, nocheActivaId, nocheActivaEstado, pulso, intentoManual]);

  async function verificarCustodia(planillaId) {
    if (!evento?.id || !nocheActiva?.id || !planillaId || typeof api.verificarCustodiaPlanilla !== "function") return;
    const contextoInicial = contextoRef.current;
    setVerificaciones((prev) => ({ ...prev, [planillaId]: { cargando: true, resultado: null, error: "" } }));
    try {
      const { ok, cuerpo } = await api.verificarCustodiaPlanilla(evento.id, nocheActiva.id, planillaId);
      if (contextoRef.current !== contextoInicial) return;
      if (!ok || !cuerpo?.planillaId) throw new Error();
      setVerificaciones((prev) => ({ ...prev, [planillaId]: { cargando: false, resultado: cuerpo, error: "" } }));
    } catch {
      if (contextoRef.current !== contextoInicial) return;
      setVerificaciones((prev) => ({
        ...prev,
        [planillaId]: {
          cargando: false,
          resultado: null,
          error: "No se pudo verificar la integridad SHA-256 en este momento. Volvé a intentarlo.",
        },
      }));
    }
  }

  function actualizarEstadoActa(actaId, cambios) {
    setEstadosActa((prev) => ({ ...prev, [actaId]: { ...prev[actaId], ...cambios } }));
  }

  async function descargarActaPdf(acta) {
    if (!evento?.id || !nocheActiva?.id || !acta?.id || typeof api.descargarActaJornada !== "function") return;
    const contextoInicial = contextoRef.current;
    actualizarEstadoActa(acta.id, { descargando: true, avisoDescarga: "", errorDescarga: "" });
    try {
      const res = await api.descargarActaJornada(evento.id, nocheActiva.id, acta.id);
      if (contextoRef.current !== contextoInicial) return;
      if (!res.ok) {
        actualizarEstadoActa(acta.id, {
          descargando: false,
          errorDescarga: res.cuerpo?.mensaje ?? "No se pudo descargar el PDF del acta.",
        });
        return;
      }
      const guardado = guardarBlob(
        res.cuerpo?.blob,
        res.cuerpo?.nombreArchivo ?? `acta-jornada-${formatearNumeroActa(acta.numero)}.pdf`,
      );
      actualizarEstadoActa(acta.id, {
        descargando: false,
        avisoDescarga: guardado ? "Descarga iniciada." : "PDF listo para descarga.",
      });
    } catch {
      if (contextoRef.current !== contextoInicial) return;
      actualizarEstadoActa(acta.id, {
        descargando: false,
        errorDescarga: "No se pudo descargar el PDF del acta. Revisá la conexión.",
      });
    }
  }

  async function verificarActaPdf(actaId) {
    if (!evento?.id || !nocheActiva?.id || !actaId || typeof api.verificarActaJornada !== "function") return;
    const contextoInicial = contextoRef.current;
    actualizarEstadoActa(actaId, { verificando: true, verificacion: null, errorVerificacion: "" });
    try {
      const res = await api.verificarActaJornada(evento.id, nocheActiva.id, actaId);
      if (contextoRef.current !== contextoInicial) return;
      if (!res.ok) {
        actualizarEstadoActa(actaId, {
          verificando: false,
          errorVerificacion: res.cuerpo?.mensaje ?? "No se pudo verificar la integridad del PDF.",
        });
        return;
      }
      actualizarEstadoActa(actaId, { verificando: false, verificacion: res.cuerpo, errorVerificacion: "" });
    } catch {
      if (contextoRef.current !== contextoInicial) return;
      actualizarEstadoActa(actaId, {
        verificando: false,
        errorVerificacion: "No se pudo verificar la integridad del PDF. Volvé a intentarlo.",
      });
    }
  }

  function abrirModalEmision(item) {
    setErrorEmision("");
    setModalEmision({
      item,
      planillaId: item.custodia.planillaId,
      operationId: globalThis.crypto.randomUUID(),
    });
  }

  async function confirmarEmisionActa() {
    if (emitiendo || !modalEmision || !evento?.id || !nocheActiva?.id) return;
    if (typeof api.emitirActaPlanillaJornada !== "function") return;
    const contextoInicial = contextoRef.current;
    setEmitiendo(true);
    setErrorEmision("");
    try {
      const res = await api.emitirActaPlanillaJornada(
        evento.id,
        nocheActiva.id,
        modalEmision.planillaId,
        modalEmision.operationId,
      );
      if (contextoRef.current !== contextoInicial) return;
      if (!res.ok || !res.cuerpo?.id) {
        setErrorEmision(res.cuerpo?.mensaje ?? "No se pudo emitir el acta de registro de votación.");
        return;
      }
      const nueva = res.cuerpo;
      setActasJornada((prev) => [nueva, ...prev.filter((a) => a.id !== nueva.id)].sort((a, b) => b.numero - a.numero));
      setModalEmision(null);
      setErrorEmision("");
      if (typeof api.descargarActaJornada === "function") {
        void descargarActaPdf(nueva);
      }
    } catch {
      if (contextoRef.current !== contextoInicial) return;
      setErrorEmision("No se pudo emitir el acta. Podés reintentar con el mismo identificador.");
    } finally {
      if (contextoRef.current === contextoInicial) {
        setEmitiendo(false);
      }
    }
  }

  async function ejecutarDescargaLote() {
    if (descargandoLote || !evento?.id || !nocheActiva?.id || typeof api.descargarLoteActasJornada !== "function") return;
    const contextoInicial = contextoRef.current;
    setDescargandoLote(true);
    setErrorLote("");
    setAvisoLote("");
    try {
      const res = await api.descargarLoteActasJornada(evento.id, nocheActiva.id);
      if (contextoRef.current !== contextoInicial) return;
      if (!res.ok) {
        setErrorLote(res.cuerpo?.mensaje ?? "No se pudo generar el lote de actas en PDF.");
        return;
      }
      const guardado = guardarBlob(
        res.cuerpo?.blob,
        res.cuerpo?.nombreArchivo ?? `actas-jornada-noche-${datos?.noche?.orden ?? 1}.pdf`,
      );
      setConfirmarLote(false);
      setAvisoLote(guardado ? "Descarga del lote de actas iniciada." : "Lote de actas PDF generado correctamente.");
      setIntentoManual((n) => n + 1);
    } catch {
      if (contextoRef.current !== contextoInicial) return;
      setErrorLote("No se pudo generar el lote de actas. Revisá la conexión e intentá nuevamente.");
    } finally {
      if (contextoRef.current === contextoInicial) {
        setDescargandoLote(false);
      }
    }
  }

  async function descargarResumen() {
    if (descargandoResumen || !evento?.id || !nocheActiva?.id) return;
    const contextoInicial = contextoRef.current;
    setDescargandoResumen(true);
    setErrorLote("");
    setAvisoLote("");
    try {
      const res = await api.descargarResumenNocturno(evento.id, nocheActiva.id);
      if (contextoRef.current !== contextoInicial) return;
      if (!res.ok) {
        setErrorLote(res.cuerpo?.mensaje ?? "No se pudo generar el resumen nocturno.");
        return;
      }
      guardarBlob(res.cuerpo?.blob, res.cuerpo?.nombreArchivo ?? "resumen-nocturno.pdf");
      setAvisoLote("Descarga del resumen nocturno iniciada. Imprimilo, firmalo y guardalo en el sobre de la jornada.");
    } catch {
      if (contextoRef.current === contextoInicial) setErrorLote("No se pudo descargar el resumen nocturno.");
    } finally {
      if (contextoRef.current === contextoInicial) setDescargandoResumen(false);
    }
  }

  async function confirmarSuspensionNoche(event) {
    event.preventDefault();
    if (suspendiendo || !evento?.id || !nocheActiva?.id || typeof api.suspenderNoche !== "function") return;
    const motivo = motivoSuspension.trim();
    const referenciaActa = referenciaSuspension.trim();
    if (!motivo || !referenciaActa) {
      setErrorSuspension("Completá el motivo y la referencia de acta para suspender la jornada.");
      return;
    }
    const contextoInicial = contextoRef.current;
    setSuspendiendo(true);
    setErrorSuspension("");
    try {
      const res = await api.suspenderNoche(evento.id, nocheActiva.id, { motivo, referenciaActa });
      if (contextoRef.current !== contextoInicial) return;
      if (!res.ok || res.cuerpo?.estado !== "SUSPENDED") {
        setErrorSuspension(res.cuerpo?.mensaje ?? "No se pudo suspender la jornada.");
        return;
      }
      setModalSuspension(false);
      setMotivoSuspension("");
      setReferenciaSuspension("");
      onNocheSuspendida?.(nocheActiva.id, res.cuerpo);
      setIntentoManual((n) => n + 1);
    } catch {
      if (contextoRef.current !== contextoInicial) return;
      setErrorSuspension("No se pudo suspender la jornada. Revisá la conexión e intentá nuevamente.");
    } finally {
      if (contextoRef.current === contextoInicial) {
        setSuspendiendo(false);
      }
    }
  }

  if (!noches.length || !nocheActiva) {
    return (
      <section aria-labelledby="titulo-supervision" className={styles.stageCard}>
        <div className={styles.stageHeader}>
          <div>
            <h2 id="titulo-supervision" className={styles.stageTitle}>Supervisión de la jornada</h2>
            <p className={styles.stageDesc}>
              Monitoreo en tiempo real del progreso de votación y custodia de planillas, sin puntajes.
            </p>
          </div>
        </div>
        <div className={styles.emptyState}>
          <p className={styles.emptyStateTitle}>Sin jornadas competitivas</p>
          <p className={styles.emptyStateCopy}>
            Este evento todavía no tiene noches competitivas configuradas para supervisar.
          </p>
        </div>
      </section>
    );
  }

  const estadoNoche = ESTADO_NOCHE[datos?.noche?.estado ?? nocheActiva.estado] ?? ESTADO_NOCHE.DRAFT;
  const planillas = datos?.planillas ?? [];
  const pdfHabilitado = !esReglamentoModerno(evento) || datos?.noche?.estado === "CLOSED";
  const resumen = datos?.resumen ?? {
    enCarga: 0,
    confirmadas: 0,
    reemplazadas: 0,
    totalVotante: 0,
    porcentajeConfirmacion: 0,
  };

  const pestanas = [
    { id: "resumen", texto: "Resumen", Icono: IconoResumen, cuenta: null },
    { id: "jurados", texto: "Jurados", Icono: IconoJurados, cuenta: datos?.instantaneaDisponible ? resumen.totalVotante : null },
    { id: "planillas", texto: "Planillas", Icono: IconoPlanillas, cuenta: datos?.instantaneaDisponible ? resumen.totalVotante : null },
    { id: "custodia", texto: "Custodia", Icono: IconoCustodia, cuenta: resumen.confirmadas > 0 ? resumen.confirmadas : null },
  ];

  function manejarTecladoPestanas(event, indiceActual) {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    let siguiente = indiceActual;
    if (event.key === "ArrowRight") siguiente = (indiceActual + 1) % pestanas.length;
    else if (event.key === "ArrowLeft") siguiente = (indiceActual - 1 + pestanas.length) % pestanas.length;
    else if (event.key === "Home") siguiente = 0;
    else if (event.key === "End") siguiente = pestanas.length - 1;
    const siguienteId = pestanas[siguiente].id;
    setPestana(siguienteId);
    document.getElementById(`tab-supervision-${siguienteId}`)?.focus();
  }

  return (
    <section aria-labelledby="titulo-supervision" className={styles.stageCard}>
      <div className={styles.stageHeader}>
        <div>
          <h2 id="titulo-supervision" className={styles.stageTitle}>Supervisión de la jornada</h2>
          <p className={styles.stageDesc}>
            Monitoreo en tiempo real del progreso de votación por jornada, sin exponer puntajes.
          </p>
        </div>
        <div className={styles.headerControls}>
          <span className={styles.livePill} aria-live="polite">
            <span className={`${styles.liveDot} ${!enLinea ? styles.liveDotOffline : ""}`} aria-hidden="true" />
            {datos?.actualizadoEn ? `Actualizado ${formatearHora(datos.actualizadoEn)}` : "Sincronizando…"}
          </span>
          <button
            type="button"
            className={styles.btnSecondary}
            disabled={refrescando}
            onClick={() => setIntentoManual((n) => n + 1)}
          >
            <IconoActualizar />
            Actualizar
          </button>
        </div>
      </div>

      {!enLinea && (
        <p role="status" className={`${styles.statusBanner} ${styles.statusWarn}`}>
          Sin conexión en este dispositivo. Los datos mostrados corresponden a la última actualización recibida.
        </p>
      )}

      <div className={styles.contextCard}>
        <div className={styles.contextInfo}>
          <p className={styles.contextEdition}>{nombreEvento(evento)}</p>
          <div className={styles.contextNightRow}>
            {noches.length > 1 ? (
              <label className={styles.nightSelector}>
                <span>Jornada</span>
                <select
                  name="jornadaSupervisionId"
                  value={nocheActiva.id}
                  onChange={(e) => onSeleccionarNoche?.(e.target.value)}
                >
                  {noches.map((item) => (
                    <option key={item.id} value={item.id}>{item.nombre}</option>
                  ))}
                </select>
              </label>
            ) : (
              <h3 className={styles.contextNightTitle}>{nocheActiva.nombre}</h3>
            )}
          </div>
          <p className={styles.contextMeta}>
            Estado de la jornada: {estadoNoche.texto} · Ventana de votación: {estadoNoche.ventana}
          </p>
        </div>
        <span className={`${styles.badge} ${styles[estadoNoche.clase]}`}>
          {estadoNoche.texto}
        </span>
      </div>

      {avisoRefresco && (
        <p role="status" className={`${styles.statusBanner} ${styles.statusWarn}`}>
          {avisoRefresco}
        </p>
      )}

      {errorActas && (
        <p role="alert" className={`${styles.statusBanner} ${styles.statusDanger}`}>
          {errorActas}
        </p>
      )}

      {datos?.noche?.estado === "SUSPENDED" && (
        <p role="status" className={`${styles.statusBanner} ${styles.statusWarn}`}>
          Jornada suspendida (no computable)
          {datos.noche.suspendidaEn ? ` el ${formatearHora(datos.noche.suspendidaEn)}` : ""}.
          {datos.noche.motivoSuspension ? ` Motivo: ${datos.noche.motivoSuspension}.` : ""}
          {datos.noche.referenciaActaSuspension ? ` Referencia: ${datos.noche.referenciaActaSuspension}.` : ""}{" "}
          Las planillas recibidas se conservan en solo lectura y no computan para el resultado oficial.
        </p>
      )}

      {error ? (
        <div className={styles.actionsRow}>
          <p role="alert" className={`${styles.statusBanner} ${styles.statusDanger}`}>{error}</p>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={() => {
              setError("");
              setCargandoInicial(true);
              setIntentoManual((n) => n + 1);
            }}
          >
            Reintentar
          </button>
        </div>
      ) : cargandoInicial && !datos ? (
        <div className={styles.skeletonStack} role="status" aria-label="Cargando supervisión de la jornada">
          <div className={styles.skeletonBlock} />
          <div className={styles.skeletonBlock} />
        </div>
      ) : datos ? (
        <>
          <div role="tablist" aria-label="Vistas de supervisión de la jornada" className={styles.tabBar}>
            {pestanas.map(({ id, texto, Icono, cuenta }, indice) => {
              const activa = pestana === id;
              return (
                <button
                  key={id}
                  id={`tab-supervision-${id}`}
                  type="button"
                  role="tab"
                  aria-selected={activa}
                  aria-controls={`panel-supervision-${id}`}
                  tabIndex={activa ? 0 : -1}
                  className={`${styles.tabBtn} ${activa ? styles.tabBtnActive : ""}`}
                  onClick={() => setPestana(id)}
                  onKeyDown={(e) => manejarTecladoPestanas(e, indice)}
                >
                  <Icono />
                  <span>{texto}</span>
                  {cuenta !== null && <span className={styles.tabCount}>{cuenta}</span>}
                </button>
              );
            })}
          </div>

          {!datos.instantaneaDisponible ? (
            <div role="tabpanel" id={`panel-supervision-${pestana}`} aria-labelledby={`tab-supervision-${pestana}`} className={styles.emptyState}>
              <p className={styles.emptyStateTitle}>Jornada sin planillas congeladas</p>
              <p className={styles.emptyStateCopy}>
                Todavía no existe una instantánea de planillas esperadas para esta noche. La supervisión en vivo se habilita cuando Administración abre la jornada.
              </p>
            </div>
          ) : (
            <>
              {pestana === "resumen" && (
                <div role="tabpanel" id="panel-supervision-resumen" aria-labelledby="tab-supervision-resumen">
                  <div className={styles.kpiGrid}>
                    <div className={styles.kpiCard}>
                      <span className={styles.kpiLabel}>En carga</span>
                      <span className={styles.kpiValue}>{resumen.enCarga}</span>
                    </div>
                    <div className={`${styles.kpiCard} ${styles.kpiCardSuccess}`}>
                      <span className={styles.kpiLabel}>Confirmadas</span>
                      <span className={styles.kpiValue}>{resumen.confirmadas}</span>
                    </div>
                    <div className={styles.kpiCard}>
                      <span className={styles.kpiLabel}>Reemplazadas</span>
                      <span className={styles.kpiValue}>{resumen.reemplazadas}</span>
                    </div>
                    <div className={`${styles.kpiCard} ${styles.kpiCardTotal}`}>
                      <span className={styles.kpiLabel}>Total votante</span>
                      <span className={styles.kpiValue}>{resumen.totalVotante}</span>
                    </div>
                  </div>

                  <div className={styles.progressCard}>
                    <div className={styles.progressHeader}>
                      <h3 className={styles.progressTitle}>Confirmación de planillas</h3>
                      <span className={styles.progressPct}>{resumen.porcentajeConfirmacion}%</span>
                    </div>
                    <div
                      className={styles.progressBar}
                      role="progressbar"
                      aria-label="Confirmación de planillas"
                      aria-valuemin={0}
                      aria-valuemax={resumen.totalVotante}
                      aria-valuenow={resumen.confirmadas}
                    >
                      <span style={{ width: `${resumen.porcentajeConfirmacion}%` }} />
                    </div>
                    <div className={styles.progressFooter}>
                      <p className={styles.progressCaption}>
                        {resumen.confirmadas} de {resumen.totalVotante} planillas confirmadas oficialmente
                      </p>
                      <div className={styles.actionsRow}>
                        {datos.noche.estado === "OPEN"
                          && datos.noche.puedeSuspender !== false
                          && typeof api.suspenderNoche === "function" && (
                          <button
                            type="button"
                            className={styles.btnDanger}
                            onClick={() => {
                              setErrorSuspension("");
                              setModalSuspension(true);
                            }}
                          >
                            Suspender jornada (no computable)
                          </button>
                        )}
                        {datos.noche.puedeCerrar && typeof onIrACierre === "function" && (
                          <button
                            type="button"
                            className={styles.btnPrimary}
                            onClick={() => onIrACierre(nocheActiva.id)}
                          >
                            Ir a cerrar noche
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {pestana === "jurados" && (
                <div role="tabpanel" id="panel-supervision-jurados" aria-labelledby="tab-supervision-jurados">
                  <h3 className={styles.sectionTitle}>Supervisión de jurados ({planillas.length})</h3>
                  {!planillas.length ? (
                    <div className={styles.emptyState}>
                      <p className={styles.emptyStateTitle}>Sin jurados asignados</p>
                      <p className={styles.emptyStateCopy}>No hay obligaciones registradas en la instantánea de esta jornada.</p>
                    </div>
                  ) : (
                    <div className={styles.juradoGrid}>
                      {planillas.map((item) => {
                        const etiquetaEstado = ESTADO_PLANILLA[item.estado] ?? ESTADO_PLANILLA.EN_CARGA;
                        return (
                          <article key={item.id} className={styles.juradoCard}>
                            <div className={styles.juradoTop}>
                              <div className={styles.juradoIdentity}>
                                <h4 className={styles.juradoName}>{item.jurado.nombre}</h4>
                                {item.jurado.correo && <p className={styles.juradoMail}>{item.jurado.correo}</p>}
                              </div>
                              <span className={styles.especialidadPill}>{item.especialidad.nombre}</span>
                            </div>

                            <div className={styles.juradoMetaRow}>
                              <span>Rol: <strong>{item.rol === "SUPLENTE" ? "Suplente" : "Titular"}</strong></span>
                              <span>·</span>
                              <span>Planilla:</span>
                              <span className={`${styles.badge} ${styles[etiquetaEstado.clase]}`}>
                                {etiquetaEstado.texto}
                              </span>
                            </div>

                            <div>
                              <div className={styles.juradoProgressRow}>
                                <span>Evaluaciones</span>
                                <span>{item.progreso.porcentaje}%</span>
                              </div>
                              <div
                                className={`${styles.progressBar} ${item.estado !== "RECIBIDA" ? styles.progressBarAccent : ""}`}
                                role="progressbar"
                                aria-label={`Evaluaciones de ${item.jurado.nombre}`}
                                aria-valuemin={0}
                                aria-valuemax={item.progreso.total}
                                aria-valuenow={item.progreso.resueltas}
                              >
                                <span style={{ width: `${item.progreso.porcentaje}%` }} />
                              </div>
                            </div>

                            <p className={styles.progressCaption}>
                              {item.progreso.resueltas} de {item.progreso.total} rubros resueltos
                              {" · "}
                              {item.estado === "RECIBIDA" && item.custodia.recibidaEn
                                ? `Recibida ${formatearHora(item.custodia.recibidaEn)}`
                                : item.progreso.ultimoReporteEn
                                  ? `Último reporte ${formatearHora(item.progreso.ultimoReporteEn)}`
                                  : "Sin reporte reciente"}
                            </p>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {pestana === "planillas" && (
                <div role="tabpanel" id="panel-supervision-planillas" aria-labelledby="tab-supervision-planillas">
                  <h3 className={styles.sectionTitle}>Supervisión de planillas y evaluaciones ({planillas.length})</h3>
                  {!planillas.length ? (
                    <div className={styles.emptyState}>
                      <p className={styles.emptyStateTitle}>Sin planillas esperadas</p>
                      <p className={styles.emptyStateCopy}>No hay planillas configuradas en esta jornada.</p>
                    </div>
                  ) : (
                    <div className={styles.tableWrap} role="region" tabIndex={0} aria-label="Supervisión de planillas y evaluaciones">
                      <table>
                        <thead>
                          <tr>
                            <th scope="col">Especialidad / Jurado</th>
                            <th scope="col">Comparsas evaluadas</th>
                            <th scope="col">Rubros calificados</th>
                            <th scope="col">Estado planilla</th>
                            <th scope="col">Custodia</th>
                            <th scope="col">Acción</th>
                          </tr>
                        </thead>
                        <tbody>
                          {planillas.map((item) => {
                            const etiquetaEstado = ESTADO_PLANILLA[item.estado] ?? ESTADO_PLANILLA.EN_CARGA;
                            const enCustodia = item.custodia.estado === "EN_CUSTODIA";
                            return (
                              <tr key={item.id}>
                                <td>
                                  <span className={styles.cellPrimary}>{item.especialidad.nombre}</span>
                                  <span className={styles.cellSecondary}>
                                    {item.jurado.nombre}
                                    {item.relevo ? " · Suplente" : ""}
                                  </span>
                                </td>
                                <td>
                                  {item.progreso.comparsas.length ? (
                                    <ul className={styles.comparsaList}>
                                      {item.progreso.comparsas.map((comparsa) => (
                                        <li key={comparsa.id}>
                                          • {comparsa.nombre} ({comparsa.resueltas}/{comparsa.total})
                                        </li>
                                      ))}
                                    </ul>
                                  ) : (
                                    <span className={styles.cellSecondary}>Sin filas configuradas</span>
                                  )}
                                </td>
                                <td>
                                  <strong>{item.progreso.resueltas}</strong> / {item.progreso.total}
                                </td>
                                <td>
                                  <span className={`${styles.badge} ${styles[etiquetaEstado.clase]}`}>
                                    {etiquetaEstado.texto}
                                  </span>
                                </td>
                                <td>
                                  <span className={`${styles.badge} ${enCustodia ? styles.badgeOpen : styles.badgeNeutral}`}>
                                    {enCustodia ? "En custodia" : "Pendiente"}
                                  </span>
                                </td>
                                <td>
                                  {enCustodia ? (
                                    <button
                                      type="button"
                                      className={styles.btnSecondary}
                                      onClick={() => setPestana("custodia")}
                                    >
                                      Ver custodia
                                    </button>
                                  ) : (
                                    <span className={styles.cellSecondary}>—</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {pestana === "custodia" && (
                <div role="tabpanel" id="panel-supervision-custodia" aria-labelledby="tab-supervision-custodia">
                  <div className={styles.custodiaTopBar}>
                    <div>
                      <h3 className={styles.sectionTitle}>Custodia oficial de planillas</h3>
                      <p className={styles.sectionLead}>
                        {pdfHabilitado
                          ? "Cada descarga queda registrada. Retirá las copias de inmediato, recabá firma y aclaración y lacrá el sobre con los representantes."
                          : "Los PDF se habilitan al cerrar la jornada. Podés verificar la integridad de las planillas sin consultar las notas."}
                      </p>
                    </div>
                    {pdfHabilitado && resumen.confirmadas > 0 && typeof api.descargarLoteActasJornada === "function" && (
                      <button
                        type="button"
                        className={styles.btnPrimary}
                        onClick={() => {
                          setErrorLote("");
                          setAvisoLote("");
                          setConfirmarLote(true);
                        }}
                      >
                        <IconoImpresora />
                        Imprimir lote de actas (PDF)
                      </button>
                    )}
                  </div>
                  {pdfHabilitado && typeof api.descargarResumenNocturno === "function" && (
                    <button type="button" className={styles.btnPrimary} disabled={descargandoResumen} onClick={() => void descargarResumen()}>
                      <IconoImpresora /> {descargandoResumen ? "Generando resumen…" : "Imprimir resumen nocturno (PDF)"}
                    </button>
                  )}
                  {pdfHabilitado && <p className={styles.sectionLead}>Firmá el resumen nocturno y guardalo con las planillas firmadas en el mismo sobre. Dejá constancia de la entrega física a la custodia policial.</p>}
                  {avisoLote && (
                    <p role="status" className={`${styles.statusBanner} ${styles.statusOk}`}>
                      {avisoLote}
                    </p>
                  )}
                  {errorLote && !confirmarLote && (
                    <p role="alert" className={`${styles.statusBanner} ${styles.statusDanger}`}>
                      {errorLote}
                    </p>
                  )}
                  {!planillas.length ? (
                    <div className={styles.emptyState}>
                      <p className={styles.emptyStateTitle}>Sin planillas en custodia</p>
                      <p className={styles.emptyStateCopy}>Todavía no hay planillas esperadas en esta jornada.</p>
                    </div>
                  ) : (
                    <ul className={styles.custodiaList}>
                      {planillas.map((item) => {
                        const enCustodia = item.custodia.estado === "EN_CUSTODIA";
                        const planillaId = item.custodia.planillaId;
                        const estadoVerif = planillaId ? verificaciones[planillaId] : null;
                        const actasDePlanilla = pdfHabilitado && planillaId
                          ? actasJornada.filter((acta) => acta.planillaId === planillaId)
                          : [];
                        return (
                          <li key={item.id} className={styles.custodiaItem}>
                            <div className={styles.custodiaHeader}>
                              <div className={styles.custodiaHeading}>
                                <span
                                  className={`${styles.badge} ${
                                    enCustodia
                                      ? styles.badgeOpen
                                      : item.estado === "TRASPASO_EN_CURSO"
                                        ? styles.badgeWarn
                                        : styles.badgeNeutral
                                  }`}
                                >
                                  {enCustodia
                                    ? "En custodia"
                                    : item.estado === "TRASPASO_EN_CURSO"
                                      ? "Traspaso en curso"
                                      : "En votación"}
                                </span>
                                <h4 className={styles.custodiaTitle}>
                                  {item.especialidad.nombre} — {item.jurado.nombre}
                                </h4>
                              </div>
                              {enCustodia && planillaId && (
                                <div className={styles.custodiaActions}>
                                  <button
                                    type="button"
                                    className={styles.btnSecondary}
                                    disabled={Boolean(estadoVerif?.cargando)}
                                    onClick={() => void verificarCustodia(planillaId)}
                                  >
                                    {estadoVerif?.cargando ? "Verificando…" : "Verificar SHA-256"}
                                  </button>
                                  {pdfHabilitado && typeof api.emitirActaPlanillaJornada === "function" && (
                                    <button
                                      type="button"
                                      className={styles.btnPrimary}
                                      onClick={() => abrirModalEmision(item)}
                                    >
                                      <IconoActa />
                                      {actasDePlanilla.length > 0 ? "Emitir nueva versión" : "Emitir acta (PDF)"}
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>

                            {!enCustodia ? (
                              <p className={styles.progressCaption}>
                                {item.estado === "TRASPASO_EN_CURSO"
                                  ? "El borrador se encuentra congelado para completar el relevo con el suplente."
                                  : "El jurado se encuentra evaluando la jornada (votación en curso)."}
                              </p>
                            ) : (
                              <>
                                <div className={styles.custodiaMeta}>
                                  <span>Recibida: {formatearHora(item.custodia.recibidaEn)}</span>
                                  <span>Operación: {item.custodia.operationId}</span>
                                </div>
                                <div>
                                  <span className={styles.cellSecondary}>Huella SHA-256 almacenada:</span>
                                  <code className={styles.hashCode}>{item.custodia.hashSha256}</code>
                                </div>
                                {estadoVerif?.error && (
                                  <p role="alert" className={`${styles.verifyResult} ${styles.statusDanger}`}>
                                    {estadoVerif.error}
                                  </p>
                                )}
                                {estadoVerif?.resultado && (
                                  <div
                                    role="status"
                                    className={`${styles.verifyResult} ${
                                      estadoVerif.resultado.coincide ? styles.statusOk : styles.statusDanger
                                    }`}
                                  >
                                    {estadoVerif.resultado.coincide ? (
                                      <span>
                                        Integridad SHA-256 verificada ({formatearHora(estadoVerif.resultado.verificadaEn)}).
                                      </span>
                                    ) : (
                                      <span>
                                        Discrepancia detectada en la huella SHA-256. Almacenada: {estadoVerif.resultado.hashAlmacenado} · Recalculada: {estadoVerif.resultado.hashRecalculado}
                                      </span>
                                    )}
                                  </div>
                                )}
                                {actasDePlanilla.length > 0 && (
                                  <div className={styles.actasSection}>
                                    <p className={styles.actasSectionTitle}>Actas emitidas para firma manuscrita</p>
                                    <ul className={styles.actasSubList}>
                                      {actasDePlanilla.map((acta) => {
                                        const st = estadosActa[acta.id] ?? {};
                                        return (
                                          <li key={acta.id} className={styles.actasSubItem}>
                                            <div className={styles.actasSubRow}>
                                              <div className={styles.actasSubInfo}>
                                                <strong>Acta N° {formatearNumeroActa(acta.numero)}</strong>
                                                <span className={styles.actasSubMeta}>
                                                  Emitida {formatearHora(acta.generadaEn)}
                                                  {acta.generadaPorNombre ? ` · ${acta.generadaPorNombre}` : ""}
                                                </span>
                                              </div>
                                              <div className={styles.custodiaActions}>
                                                {typeof api.descargarActaJornada === "function" && (
                                                  <button
                                                    type="button"
                                                    className={styles.btnSecondary}
                                                    disabled={Boolean(st.descargando)}
                                                    onClick={() => void descargarActaPdf(acta)}
                                                  >
                                                    {st.descargando ? "Descargando…" : "Descargar PDF"}
                                                  </button>
                                                )}
                                                {typeof api.verificarActaJornada === "function" && (
                                                  <button
                                                    type="button"
                                                    className={styles.btnSecondary}
                                                    disabled={Boolean(st.verificando)}
                                                    onClick={() => void verificarActaPdf(acta.id)}
                                                  >
                                                    {st.verificando ? "Verificando…" : "Verificar PDF"}
                                                  </button>
                                                )}
                                              </div>
                                            </div>
                                            {st.avisoDescarga && (
                                              <p role="status" className={`${styles.verifyResult} ${styles.statusOk}`}>
                                                {st.avisoDescarga}
                                              </p>
                                            )}
                                            {st.errorDescarga && (
                                              <p role="alert" className={`${styles.verifyResult} ${styles.statusDanger}`}>
                                                {st.errorDescarga}
                                              </p>
                                            )}
                                            {st.errorVerificacion && (
                                              <p role="alert" className={`${styles.verifyResult} ${styles.statusDanger}`}>
                                                {st.errorVerificacion}
                                              </p>
                                            )}
                                            {st.verificacion && (
                                              <p
                                                role="status"
                                                className={`${styles.verifyResult} ${
                                                  st.verificacion.coincide ? styles.statusOk : styles.statusDanger
                                                }`}
                                              >
                                                {st.verificacion.coincide
                                                  ? "Integridad del PDF verificada."
                                                  : `Discrepancia detectada en el PDF del acta. Almacenado: ${st.verificacion.hashAlmacenado} · Recalculado: ${st.verificacion.hashRecalculado}`}
                                              </p>
                                            )}
                                          </li>
                                        );
                                      })}
                                    </ul>
                                  </div>
                                )}
                              </>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </>
          )}
        </>
      ) : null}

      {pdfHabilitado && modalEmision && (
        <Modal
          title="Emitir acta de registro de votación"
          tone="info"
          onClose={() => { if (!emitiendo) { setModalEmision(null); setErrorEmision(""); } }}
          footer={(
            <div className={styles.modalFooter}>
              <button
                type="button"
                className={styles.btnSecondary}
                disabled={emitiendo}
                onClick={() => { setModalEmision(null); setErrorEmision(""); }}
              >
                Cancelar
              </button>
              <button
                type="button"
                className={styles.btnPrimary}
                disabled={emitiendo}
                onClick={() => void confirmarEmisionActa()}
              >
                {emitiendo ? "Emitiendo…" : "Confirmar emisión y descargar"}
              </button>
            </div>
          )}
        >
          <p className={styles.modalCopy}>
            Vas a emitir una versión oficial e inmutable del acta de{" "}
            <strong>{modalEmision.item.especialidad.nombre}</strong> correspondiente a{" "}
            <strong>{modalEmision.item.jurado.nombre}</strong>.
          </p>
          <p className={styles.modalCopyMuted}>
            El PDF incluirá únicamente las calificaciones individuales emitidas en esta planilla para imprimir y recabar firma manuscrita. La emisión quedará registrada en auditoría.
          </p>
          {errorEmision && (
            <p role="alert" className={`${styles.statusBanner} ${styles.statusDanger}`}>
              {errorEmision}
            </p>
          )}
        </Modal>
      )}

      {pdfHabilitado && confirmarLote && (
        <Modal
          title="Imprimir lote de actas de la jornada"
          tone="info"
          onClose={() => { if (!descargandoLote) { setConfirmarLote(false); setErrorLote(""); } }}
          footer={(
            <div className={styles.modalFooter}>
              <button
                type="button"
                className={styles.btnSecondary}
                disabled={descargandoLote}
                onClick={() => { setConfirmarLote(false); setErrorLote(""); }}
              >
                Cancelar
              </button>
              <button
                type="button"
                className={styles.btnPrimary}
                disabled={descargandoLote}
                onClick={() => void ejecutarDescargaLote()}
              >
                {descargandoLote ? "Generando lote…" : "Confirmar y descargar lote"}
              </button>
            </div>
          )}
        >
          <p className={styles.modalCopy}>
            Se emitirán las actas oficiales faltantes de las{" "}
            <strong>{resumen.confirmadas}</strong> planillas recibidas en esta jornada y se descargará un único PDF multipágina listo para imprimir y firmar.
          </p>
          <p className={styles.modalCopyMuted}>
            Cada planilla incluirá las calificaciones individuales del jurado correspondiente y cada nueva emisión quedará registrada en auditoría.
          </p>
          {errorLote && (
            <p role="alert" className={`${styles.statusBanner} ${styles.statusDanger}`}>
              {errorLote}
            </p>
          )}
        </Modal>
      )}

      {modalSuspension && (
        <Modal
          title="Suspender jornada (no computable)"
          tone="warning"
          icon="alert"
          onClose={() => { if (!suspendiendo) { setModalSuspension(false); setErrorSuspension(""); } }}
          footer={(
            <div className={styles.modalFooter}>
              <button
                type="button"
                className={styles.btnSecondary}
                disabled={suspendiendo}
                onClick={() => { setModalSuspension(false); setErrorSuspension(""); }}
              >
                Cancelar
              </button>
              <button
                type="submit"
                form="form-suspender-noche"
                className={styles.btnDanger}
                disabled={suspendiendo}
              >
                {suspendiendo ? "Suspendiendo…" : "Confirmar suspensión"}
              </button>
            </div>
          )}
        >
          <form id="form-suspender-noche" className={styles.modalForm} onSubmit={(e) => void confirmarSuspensionNoche(e)}>
            <p className={styles.modalCopy}>
              Vas a declarar <strong>{nocheActiva.nombre}</strong> como{" "}
              <strong>suspendida y no computable</strong>. Esta acción es irreversible: bloquea nuevas
              planillas y penalizaciones, conserva las planillas recibidas en solo lectura y excluye
              la jornada del cálculo oficial.
            </p>
            <label className={styles.modalField}>
              <span>Motivo de suspensión</span>
              <input
                type="text"
                name="motivoSuspensionNoche"
                required
                disabled={suspendiendo}
                placeholder="Ej.: Suspensión climática por lluvia intensa"
                value={motivoSuspension}
                onChange={(e) => setMotivoSuspension(e.target.value)}
              />
            </label>
            <label className={styles.modalField}>
              <span>Referencia de acta / resolución COC</span>
              <input
                type="text"
                name="referenciaSuspensionNoche"
                required
                disabled={suspendiendo}
                placeholder="Ej.: Acta COC N.º 04/2027"
                value={referenciaSuspension}
                onChange={(e) => setReferenciaSuspension(e.target.value)}
              />
            </label>
            {errorSuspension && (
              <p role="alert" className={`${styles.statusBanner} ${styles.statusDanger}`}>
                {errorSuspension}
              </p>
            )}
          </form>
        </Modal>
      )}
    </section>
  );
}
