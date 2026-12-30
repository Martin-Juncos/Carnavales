import { useCallback, useEffect, useRef, useState } from "react";
import { esErrorTransitorioHttp } from "../../../../shared/api/http.js";
import { useEstadoConexion } from "../../hooks/use-estado-conexion.js";
import {
  cacheOfflinePorDefecto,
  claveCacheContextos,
  guardarAccesoJurado,
  olvidarAccesoJurado,
  solicitarPersistenciaAlmacenamiento,
} from "../../utils/planilla-local.js";
import { CabeceraJurado } from "../CabeceraJurado/CabeceraJurado.jsx";
import { Planilla } from "../Planilla/Planilla.jsx";
import {
  OrdenPasadaJurado,
  ProgresoJurado,
  ReglamentoJurado,
  ReportarProblemaJurado,
} from "../SeccionesJurado/SeccionesJurado.jsx";
import styles from "./PanelJurado.module.css";

function fechaLocalHoy() {
  const ahora = new Date();
  const anio = ahora.getFullYear();
  const mes = String(ahora.getMonth() + 1).padStart(2, "0");
  const dia = String(ahora.getDate()).padStart(2, "0");
  return `${anio}-${mes}-${dia}`;
}

function esNochePasada(fecha) {
  if (typeof fecha !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(fecha)) return false;
  return fecha.slice(0, 10) < fechaLocalHoy();
}

const TITULOS_VISTA = {
  progreso: "Progreso de votación",
  orden: "Orden de pasada",
  reglamento: "Reglamento",
  reportar: "Reportar un problema",
};

const ESTADOS_ATENCION_LOCAL = new Set([
  "PENDIENTE",
  "PENDIENTE_CONCILIAR",
  "CONFLICTO",
  "TRASPASO_PENDIENTE",
  "NO_VERIFICABLE",
]);

function clasificarEstadoLocal(local, acuseRemoto) {
  if (local?.estado === "pendiente") {
    if (local.conflicto || (acuseRemoto && acuseRemoto.operationId !== local.operationId)) {
      return "CONFLICTO";
    }
    if (acuseRemoto && acuseRemoto.operationId === local.operationId) {
      return "PENDIENTE_CONCILIAR";
    }
    return "PENDIENTE";
  }
  if (local?.estado === "traspaso_pendiente") return "TRASPASO_PENDIENTE";
  if (local?.estado === "recibida") return "RECIBIDA_LOCAL";
  return "SIN_PENDIENTES";
}

function etiquetaEstadoLocal(estadoLocal, estadoNoche) {
  if (estadoLocal === "PENDIENTE_CONCILIAR") {
    return { badge: "Pendiente de verificación", clase: styles.badgeWarning, cta: "Verificar recepción →" };
  }
  if (estadoLocal === "CONFLICTO") {
    return { badge: "Conflicto de recepción", clase: styles.badgeDanger, cta: "Revisar conflicto →" };
  }
  if (estadoLocal === "PENDIENTE") {
    return { badge: "Confirmación local pendiente", clase: styles.badgeWarning, cta: "Revisar estado y recuperar →" };
  }
  if (estadoLocal === "TRASPASO_PENDIENTE") {
    return { badge: "Traspaso pendiente", clase: styles.badgeWarning, cta: "Continuar traspaso →" };
  }
  if (estadoLocal === "NO_VERIFICABLE") {
    return { badge: "No se pudo verificar copia local", clase: styles.badgeWarning, cta: "Revisar estado →" };
  }
  return {
    badge: null,
    clase: null,
    cta: estadoNoche === "OPEN" ? "Abrir planilla →" : "Ver planilla →",
  };
}

function etiquetaEstadoNoche(estado) {
  if (estado === "OPEN") return { texto: "Abierta", clase: styles.badgeSuccess };
  if (estado === "CLOSED") return { texto: "Cerrada", clase: styles.badgeNeutral };
  if (estado === "SUSPENDED") return { texto: "Suspendida (no computable)", clase: styles.badgeWarning };
  return { texto: "En preparación", clase: styles.badgeWarning };
}

export function PanelJurado({
  api,
  juradoId,
  guardar,
  cacheOffline = cacheOfflinePorDefecto,
  nombre,
  iniciarSinConexion = false,
  onCambiarRol,
  onCerrarSesion,
  onReautenticar,
  onSesionRevalidada,
  onCambioVotacionEnCurso,
}) {
  const [contextos, setContextos] = useState(null);
  const [error, setError] = useState(false);
  const [errorPermiso, setErrorPermiso] = useState(false);
  const [sesionExpirada, setSesionExpirada] = useState(false);
  const [modoOffline, setModoOffline] = useState(iniciarSinConexion);
  const [planillaOffline, setPlanillaOffline] = useState(false);
  const [intento, setIntento] = useState(0);
  const [seleccion, setSeleccion] = useState(null);
  const [estadoPlanilla, setEstadoPlanilla] = useState("");
  const [vistaMenu, setVistaMenu] = useState(null);
  const [estadosLocales, setEstadosLocales] = useState(null);
  const enLinea = useEstadoConexion();
  const [estadoSesion, setEstadoSesion] = useState(() => (
    iniciarSinConexion || !enLinea ? "sin_conexion" : "autorizada"
  ));
  const [cicloConexion, setCicloConexion] = useState(0);
  const estadoSesionRef = useRef(estadoSesion);
  const secuenciaRevalidacionRef = useRef(0);
  const montadoRef = useRef(true);
  const onSesionRevalidadaRef = useRef(onSesionRevalidada);
  onSesionRevalidadaRef.current = onSesionRevalidada;
  estadoSesionRef.current = estadoSesion;

  useEffect(() => {
    montadoRef.current = true;
    return () => {
      montadoRef.current = false;
      secuenciaRevalidacionRef.current += 1;
    };
  }, []);

  const invalidarSesionLocal = useCallback((esPermiso = false) => {
    secuenciaRevalidacionRef.current += 1;
    olvidarAccesoJurado();
    estadoSesionRef.current = "invalida";
    setEstadoSesion("invalida");
    setSesionExpirada(!esPermiso);
    setErrorPermiso(esPermiso);
    setError(true);
    setSeleccion(null);
    setVistaMenu(null);
    setContextos(null);
    setEstadoPlanilla("");
    setPlanillaOffline(false);
  }, []);

  const revalidarSesion = useCallback(async () => {
    if (estadoSesionRef.current === "invalida") return;
    if (typeof api?.obtenerSesion !== "function") {
      estadoSesionRef.current = "autorizada";
      setEstadoSesion("autorizada");
      setError(false);
      setErrorPermiso(false);
      setSesionExpirada(false);
      setCicloConexion((actual) => actual + 1);
      setIntento((actual) => actual + 1);
      return;
    }
    const seq = ++secuenciaRevalidacionRef.current;
    estadoSesionRef.current = "validando";
    setEstadoSesion("validando");
    try {
      const resultado = await api.obtenerSesion();
      if (!montadoRef.current || seq !== secuenciaRevalidacionRef.current) return;
      if (esErrorTransitorioHttp(resultado?.status)) {
        estadoSesionRef.current = "error_red";
        setEstadoSesion("error_red");
        setSesionExpirada(false);
        return;
      }
      const usuarioActual = resultado?.cuerpo?.user;
      if (!resultado?.ok || usuarioActual?.id !== juradoId) {
        invalidarSesionLocal(resultado?.status === 403);
        return;
      }
      estadoSesionRef.current = "autorizada";
      setEstadoSesion("autorizada");
      setError(false);
      setErrorPermiso(false);
      setSesionExpirada(false);
      setCicloConexion((actual) => actual + 1);
      setIntento((actual) => actual + 1);
      onSesionRevalidadaRef.current?.(usuarioActual);
    } catch {
      if (!montadoRef.current || seq !== secuenciaRevalidacionRef.current) return;
      estadoSesionRef.current = "error_red";
      setEstadoSesion("error_red");
      setSesionExpirada(false);
    }
  }, [api, invalidarSesionLocal, juradoId]);

  useEffect(() => {
    void solicitarPersistenciaAlmacenamiento();
  }, []);

  useEffect(() => {
    let vigente = true;
    async function cargarDesdeCache() {
      if (!juradoId || typeof cacheOffline?.leer !== "function") return false;
      try {
        const cache = await cacheOffline.leer(claveCacheContextos(juradoId));
        if (!vigente) return true;
        if (Array.isArray(cache?.items)) {
          setContextos(cache.items);
          setModoOffline(true);
          setError(false);
          return true;
        }
      } catch {
        // Si la lectura local falla, se informa el error de conexión.
      }
      return false;
    }

    async function cargar() {
      let resultado;
      try {
        resultado = await api.listarContextosJurado();
      } catch {
        if (!vigente) return;
        if (await cargarDesdeCache()) {
          if (estadoSesionRef.current === "autorizada") {
            estadoSesionRef.current = "error_red";
            setEstadoSesion("error_red");
          }
          return;
        }
        if (vigente) setError(true);
        return;
      }

      if (!vigente) return;
      const { ok, status, cuerpo } = resultado ?? {};
      if (!ok && esErrorTransitorioHttp(status)) {
        if (await cargarDesdeCache()) {
          if (estadoSesionRef.current === "autorizada") {
            estadoSesionRef.current = "error_red";
            setEstadoSesion("error_red");
          }
          return;
        }
        if (vigente) setError(true);
        return;
      }
      if (status === 401 || status === 403) {
        invalidarSesionLocal(status === 403);
        return;
      }
      if (!ok || !Array.isArray(cuerpo?.items)) {
        setError(true);
        setSesionExpirada(false);
        return;
      }
      setContextos(cuerpo.items);
      setModoOffline(false);
      setError(false);
      setErrorPermiso(false);
      setSesionExpirada(false);
      if (estadoSesionRef.current !== "invalida" && estadoSesionRef.current !== "validando") {
        estadoSesionRef.current = "autorizada";
        setEstadoSesion("autorizada");
      }
      if (juradoId && typeof cacheOffline?.escribir === "function") {
        try {
          await cacheOffline.escribir(claveCacheContextos(juradoId), { items: cuerpo.items });
        } catch {
          // El caché offline no debe bloquear la operación en línea.
        }
      }
      if (juradoId && (!iniciarSinConexion || typeof onSesionRevalidadaRef.current !== "function")) {
        guardarAccesoJurado({ usuarioId: juradoId, nombre });
      }
      if (iniciarSinConexion) {
        onSesionRevalidadaRef.current?.();
      }
    }
    cargar();
    return () => { vigente = false; };
  }, [api, cacheOffline, iniciarSinConexion, intento, invalidarSesionLocal, juradoId, nombre]);

  useEffect(() => {
    function alDesconectar() {
      secuenciaRevalidacionRef.current += 1;
      if (estadoSesionRef.current !== "invalida") {
        estadoSesionRef.current = "sin_conexion";
        setEstadoSesion("sin_conexion");
      }
    }
    function alReconectar() {
      if (estadoSesionRef.current === "invalida") return;
      void revalidarSesion();
    }
    window.addEventListener("offline", alDesconectar);
    window.addEventListener("online", alReconectar);
    return () => {
      window.removeEventListener("offline", alDesconectar);
      window.removeEventListener("online", alReconectar);
    };
  }, [revalidarSesion]);

  useEffect(() => {
    let vigente = true;
    async function consultarPendientesLocales() {
      if (!Array.isArray(contextos)) return;
      if (contextos.length === 0) {
        if (vigente) setEstadosLocales(new Map());
        return;
      }
      const estados = new Map();
      await Promise.all(contextos.map(async (contexto) => {
        try {
          const local = typeof guardar === "function"
            ? await guardar([juradoId, contexto.asignacionId], (actual) => actual)
            : undefined;
          estados.set(contexto.asignacionId, clasificarEstadoLocal(local, contexto.acuse));
        } catch {
          estados.set(contexto.asignacionId, "NO_VERIFICABLE");
        }
      }));
      if (vigente) setEstadosLocales(estados);
    }
    void consultarPendientesLocales();
    return () => { vigente = false; };
  }, [contextos, guardar, juradoId, seleccion]);

  const registrarAcuseRecibido = useCallback((acuse) => {
    if (acuse?.estado !== "RECIBIDA" || !acuse.asignacionId) return;
    setContextos((previos) => {
      if (!Array.isArray(previos)) return previos;
      const items = previos.map((item) => (item.asignacionId === acuse.asignacionId ? { ...item, acuse } : item));
      if (juradoId && typeof cacheOffline?.escribir === "function") {
        void Promise.resolve(cacheOffline.escribir(claveCacheContextos(juradoId), { items })).catch(() => {
          // La copia local no condiciona la recepción oficial.
        });
      }
      return items;
    });
    setEstadosLocales((previos) => {
      const siguiente = new Map(previos ?? []);
      siguiente.set(acuse.asignacionId, "RECIBIDA_LOCAL");
      return siguiente;
    });
    setSeleccion((previa) => (previa?.asignacionId === acuse.asignacionId ? { ...previa, acuse } : previa));
  }, [cacheOffline, juradoId]);

  async function volverAlInicio(acuse) {
    const asignacionPrevia = seleccion?.asignacionId;
    setSeleccion(null);
    setEstadoPlanilla("");
    setPlanillaOffline(false);
    if (acuse?.estado === "RECIBIDA" && acuse.asignacionId === asignacionPrevia) {
      let itemsActualizados = null;
      setContextos((previos) => {
        const items = (previos ?? []).map((item) => (item.asignacionId === acuse.asignacionId ? { ...item, acuse } : item));
        itemsActualizados = items;
        return items;
      });
      if (juradoId && itemsActualizados && typeof cacheOffline?.escribir === "function") {
        try {
          await cacheOffline.escribir(claveCacheContextos(juradoId), { items: itemsActualizados });
        } catch {
          // La copia local no condiciona la recepción oficial.
        }
      }
    }
  }

  const votacionEnCurso = Boolean(seleccion && estadoPlanilla !== "Recibida oficialmente");

  useEffect(() => {
    onCambioVotacionEnCurso?.(votacionEnCurso);
    return () => {
      onCambioVotacionEnCurso?.(false);
    };
  }, [onCambioVotacionEnCurso, votacionEnCurso]);

  const listaContextos = contextos ?? [];
  const comprobandoEstadoLocal = listaContextos.length > 0 && estadosLocales === null;
  const contextosVisibles = comprobandoEstadoLocal
    ? []
    : listaContextos.filter((contexto) => {
      const estadoLocal = estadosLocales?.get(contexto.asignacionId);
      if (ESTADOS_ATENCION_LOCAL.has(estadoLocal)) return true;
      if (contexto?.acuse) return false;
      return !esNochePasada(contexto?.noche?.fecha) || contexto?.noche?.estado === "OPEN";
    });
  const haySoloNochesConcluidas = !comprobandoEstadoLocal && listaContextos.length > 0 && contextosVisibles.length === 0;

  const sesionInvalida = estadoSesion === "invalida" || sesionExpirada || errorPermiso;

  return (
    <div className={`jurado-contenido ${styles.shell}`}>
      <CabeceraJurado
        contexto={sesionInvalida ? null : seleccion}
        estadoPlanilla={sesionInvalida ? "" : estadoPlanilla}
        enLinea={enLinea && !modoOffline && !planillaOffline && estadoSesion === "autorizada"}
        nombre={sesionInvalida ? "" : nombre}
        onCambiarRol={sesionInvalida ? undefined : onCambiarRol}
        onCerrarSesion={onCerrarSesion}
        vistaMenu={sesionInvalida ? null : vistaMenu}
        onSeleccionarVista={(vista) => setVistaMenu((actual) => (actual === vista ? null : vista))}
        hayNochesAsignadas={sesionInvalida ? false : contextosVisibles.length > 0}
      />
      <section aria-labelledby="titulo-planilla" className={styles.container}>
        {vistaMenu ? (
          <>
            <div className={styles.pageHeader}>
              <div>
                <h2 className={styles.pageTitle}>{TITULOS_VISTA[vistaMenu] ?? "Menú del jurado"}</h2>
              </div>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => setVistaMenu(null)}
              >
                Volver
              </button>
            </div>
            {vistaMenu === "progreso" && <ProgresoJurado contextos={listaContextos} />}
            {vistaMenu === "orden" && (
              <OrdenPasadaJurado api={api} contextos={listaContextos} juradoId={juradoId} cacheOffline={cacheOffline} />
            )}
            {vistaMenu === "reglamento" && (
              <ReglamentoJurado api={api} contextos={listaContextos} juradoId={juradoId} cacheOffline={cacheOffline} />
            )}
            {vistaMenu === "reportar" && <ReportarProblemaJurado api={api} contextos={listaContextos} />}
          </>
        ) : seleccion ? (
          <Planilla
            key={seleccion.asignacionId}
            api={api}
            juradoId={juradoId}
            guardar={guardar}
            cacheOffline={cacheOffline}
            contexto={seleccion}
            estadoSesion={estadoSesion}
            cicloConexion={cicloConexion}
            onVolver={volverAlInicio}
            onCambioEstado={setEstadoPlanilla}
            onCambioModoOffline={setPlanillaOffline}
            onPlanillaRecibida={registrarAcuseRecibido}
            onSesionInvalida={invalidarSesionLocal}
            onSolicitarRevalidacion={revalidarSesion}
            onReautenticar={onReautenticar}
          />
        ) : (
          <>
            <div className={styles.pageHeader}>
              <div>
                <h2 id="titulo-planilla" className={styles.pageTitle}>Planilla del jurado</h2>
                <p className={styles.pageSubtitle}>
                  Elegí una noche y especialidad asignada para evaluar. Tus puntuaciones se guardan localmente en este dispositivo.
                </p>
              </div>
            </div>

            {modoOffline && !error ? (
              <div role="status" className={`${styles.banner} ${styles.bannerWarning}`}>
                <span>Sin conexión: mostrando tus asignaciones guardadas en este dispositivo.</span>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  disabled={estadoSesion === "validando"}
                  onClick={() => void revalidarSesion()}
                >
                  Reintentar conexión
                </button>
              </div>
            ) : estadoSesion === "error_red" && !error ? (
              <div role="status" className={`${styles.banner} ${styles.bannerWarning}`}>
                <span>No se pudo verificar la sesión por un problema de conexión.</span>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() => void revalidarSesion()}
                >
                  Reintentar conexión
                </button>
              </div>
            ) : null}

            {error ? (
              <div className={`${styles.stateCard} ${styles.stateCardDanger}`}>
                <p role="alert" className={styles.stateCopy}>
                  {sesionExpirada
                    ? "Tu sesión venció. Volvé a iniciar sesión para consultar tus asignaciones."
                    : errorPermiso
                      ? "Tu cuenta ya no tiene permiso de Jurado."
                      : "No se pudieron consultar las asignaciones. Revisá la conexión."}
                </p>
                <div className={styles.stateActions}>
                  {(sesionExpirada || errorPermiso) && onReautenticar ? (
                    <button
                      type="button"
                      className={styles.btnPrimary}
                      onClick={() => void onReautenticar()}
                    >
                      Volver a iniciar sesión
                    </button>
                  ) : null}
                  {!sesionExpirada && !errorPermiso ? (
                    <button
                      type="button"
                      className={styles.btnPrimary}
                      onClick={() => { setError(false); setIntento((actual) => actual + 1); }}
                    >
                      Volver a consultar
                    </button>
                  ) : null}
                </div>
              </div>
            ) : !contextos ? (
              <div className={styles.stateCard}>
                <p role="status" className={styles.stateCopy}>Cargando asignaciones…</p>
              </div>
            ) : comprobandoEstadoLocal ? (
              <div className={styles.stateCard}>
                <p role="status" className={styles.stateCopy}>Comprobando estado local…</p>
              </div>
            ) : listaContextos.length === 0 ? (
              <div className={styles.stateCard}>
                <p className={styles.stateCopy}>No tenés asignaciones activas.</p>
              </div>
            ) : haySoloNochesConcluidas ? (
              <div className={styles.stateCard}>
                <p className={styles.thankYouTitle}>¡Gracias por tu participación como jurado!</p>
                <p className={styles.stateCopy}>
                  No quedan jornadas pendientes para evaluar. Tus planillas ya fueron recibidas o corresponden a noches pasadas.
                </p>
              </div>
            ) : (
              <ul className={styles.contextGrid}>
                {contextosVisibles.map((contexto) => {
                  const badgeNoche = etiquetaEstadoNoche(contexto.noche.estado);
                  const estadoLocal = estadosLocales?.get(contexto.asignacionId);
                  const infoLocal = etiquetaEstadoLocal(estadoLocal, contexto.noche.estado);
                  return (
                    <li key={contexto.asignacionId}>
                      <button
                        type="button"
                        className={`${styles.contextCard} ${contexto.noche.estado === "OPEN" ? styles.contextCardOpen : ""}`}
                        onClick={() => setSeleccion(contexto)}
                      >
                        <div className={styles.contextMetaRow}>
                          <span className={styles.contextEdition}>{contexto.noche.edicion.nombre}</span>
                          <span className={`${styles.badge} ${badgeNoche.clase}`}>{badgeNoche.texto}</span>
                          {infoLocal.badge ? (
                            <span className={`${styles.badge} ${infoLocal.clase}`}>
                              {infoLocal.badge}
                            </span>
                          ) : null}
                        </div>
                        <span className={styles.contextNight}>{contexto.noche.nombre}</span>
                        <span className={styles.contextSpec}>{contexto.especialidad.nombre}</span>
                        <span className={styles.contextCta}>
                          {infoLocal.cta}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </section>
    </div>
  );
}
