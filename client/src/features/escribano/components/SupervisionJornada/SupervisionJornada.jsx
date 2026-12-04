import { useEffect, useState } from "react";
import { useActualizacionEnVivo } from "../../../../shared/hooks/use-actualizacion-en-vivo.js";
import styles from "./SupervisionJornada.module.css";

const ESTADO_NOCHE = {
  DRAFT: { texto: "Sin abrir", clase: "badgeNeutral", ventana: "Pendiente de apertura" },
  OPEN: { texto: "Abierta", clase: "badgeOpen", ventana: "Abierta" },
  CLOSED: { texto: "Cerrada", clase: "badgeNeutral", ventana: "Cerrada" },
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

export function SupervisionJornada({
  api,
  evento,
  noches,
  nocheSeleccionadaId,
  onSeleccionarNoche,
  onIrACierre,
}) {
  const nocheActiva = noches.find((n) => n.id === nocheSeleccionadaId)
    ?? noches.find((n) => n.estado === "OPEN")
    ?? noches[0]
    ?? null;

  const [pestana, setPestana] = useState("resumen");
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState("");
  const [avisoRefresco, setAvisoRefresco] = useState("");
  const [cargandoInicial, setCargandoInicial] = useState(Boolean(nocheActiva));
  const [refrescando, setRefrescando] = useState(false);
  const [intentoManual, setIntentoManual] = useState(0);
  const [verificaciones, setVerificaciones] = useState({});

  const { pulso, enLinea } = useActualizacionEnVivo({
    intervaloMs: 5_000,
    pausado: !nocheActiva || (datos?.noche?.estado ?? nocheActiva.estado) === "CLOSED",
  });

  useEffect(() => {
    setDatos(null);
    setError("");
    setAvisoRefresco("");
    setVerificaciones({});
    setCargandoInicial(Boolean(nocheActiva));
  }, [evento?.id, nocheActiva?.id]);

  useEffect(() => {
    if (!evento?.id || !nocheActiva?.id) return undefined;
    let vigente = true;
    const controller = new AbortController();

    setRefrescando(true);
    api.consultarSupervisionNoche(evento.id, nocheActiva.id, controller.signal)
      .then(({ ok, cuerpo }) => {
        if (!vigente) return;
        if (!ok || !cuerpo?.noche) throw new Error();
        setDatos(cuerpo);
        setError("");
        setAvisoRefresco("");
      })
      .catch((err) => {
        if (!vigente || err?.name === "AbortError") return;
        setDatos((actual) => {
          if (actual) {
            setAvisoRefresco("No se pudo actualizar en este intento. Se conservan los últimos datos recibidos.");
          } else {
            setError("No se pudo cargar la supervisión de la jornada.");
          }
          return actual;
        });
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
  }, [api, evento?.id, nocheActiva?.id, pulso, intentoManual]);

  async function verificarCustodia(planillaId) {
    if (!evento?.id || !nocheActiva?.id || !planillaId || typeof api.verificarCustodiaPlanilla !== "function") return;
    setVerificaciones((prev) => ({ ...prev, [planillaId]: { cargando: true, resultado: null, error: "" } }));
    try {
      const { ok, cuerpo } = await api.verificarCustodiaPlanilla(evento.id, nocheActiva.id, planillaId);
      if (!ok || !cuerpo?.planillaId) throw new Error();
      setVerificaciones((prev) => ({ ...prev, [planillaId]: { cargando: false, resultado: cuerpo, error: "" } }));
    } catch {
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
                    <div className={styles.tableWrap}>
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
                  <h3 className={styles.sectionTitle}>Custodia oficial de planillas</h3>
                  <p className={styles.sectionLead}>
                    Registro inmutable con verificación criptográfica SHA-256 sobre los votos recibidos, sin exponer puntajes.
                  </p>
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
                                <button
                                  type="button"
                                  className={styles.btnSecondary}
                                  disabled={Boolean(estadoVerif?.cargando)}
                                  onClick={() => void verificarCustodia(planillaId)}
                                >
                                  {estadoVerif?.cargando ? "Verificando…" : "Verificar SHA-256"}
                                </button>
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
    </section>
  );
}
