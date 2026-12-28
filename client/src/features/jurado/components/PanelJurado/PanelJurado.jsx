import { useEffect, useRef, useState } from "react";
import { useEstadoConexion } from "../../hooks/use-estado-conexion.js";
import {
  cacheOfflinePorDefecto,
  claveCacheContextos,
  guardarAccesoJurado,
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
  onCambioVotacionEnCurso,
}) {
  const [contextos, setContextos] = useState(null);
  const [error, setError] = useState(false);
  const [sesionExpirada, setSesionExpirada] = useState(false);
  const [modoOffline, setModoOffline] = useState(iniciarSinConexion);
  const [planillaOffline, setPlanillaOffline] = useState(false);
  const [intento, setIntento] = useState(0);
  const [seleccion, setSeleccion] = useState(null);
  const [estadoPlanilla, setEstadoPlanilla] = useState("");
  const [vistaMenu, setVistaMenu] = useState(null);
  const [estadosLocales, setEstadosLocales] = useState(null);
  const enLinea = useEstadoConexion();
  const conexionAnterior = useRef(enLinea);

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
        if (await cargarDesdeCache()) return;
        if (vigente) setError(true);
        return;
      }

      if (!vigente) return;
      const { ok, status, cuerpo } = resultado ?? {};
      if (!ok && status >= 500) {
        if (await cargarDesdeCache()) return;
        if (vigente) setError(true);
        return;
      }
      if (!ok || !Array.isArray(cuerpo?.items)) {
        setError(true);
        setSesionExpirada(status === 401);
        return;
      }
      setContextos(cuerpo.items);
      setModoOffline(false);
      setError(false);
      setSesionExpirada(false);
      if (juradoId && typeof cacheOffline?.escribir === "function") {
        try {
          await cacheOffline.escribir(claveCacheContextos(juradoId), { items: cuerpo.items });
        } catch {
          // El caché offline no debe bloquear la operación en línea.
        }
      }
      if (juradoId) {
        guardarAccesoJurado({ usuarioId: juradoId, nombre });
      }
    }
    cargar();
    return () => { vigente = false; };
  }, [api, cacheOffline, intento, juradoId, nombre]);

  useEffect(() => {
    if (!enLinea) {
      conexionAnterior.current = false;
      return undefined;
    }
    if (conexionAnterior.current) return undefined;
    conexionAnterior.current = true;
    let vigente = true;
    async function revalidarSesion() {
      try {
        const resultado = await api.obtenerSesion();
        if (!vigente) return;
        const usuarioActual = resultado?.cuerpo?.user;
        if (!resultado?.ok || usuarioActual?.id !== juradoId) {
          setContextos(null);
          setError(true);
          setSesionExpirada(true);
          return;
        }
        setError(false);
        setSesionExpirada(false);
        setIntento((actual) => actual + 1);
      } catch {
        if (vigente) {
          setError(true);
          setSesionExpirada(false);
        }
      }
    }
    void revalidarSesion();
    return () => { vigente = false; };
  }, [api, enLinea, juradoId]);

  useEffect(() => {
    let vigente = true;
    async function consultarPendientesLocales() {
      if (!Array.isArray(contextos)) return;
      const estados = new Map();
      await Promise.all(contextos.map(async (contexto) => {
        try {
          const local = typeof guardar === "function"
            ? await guardar([juradoId, contexto.asignacionId], (actual) => actual)
            : undefined;
          estados.set(
            contexto.asignacionId,
            local?.estado === "pendiente" || local?.estado === "traspaso_pendiente"
              ? "PENDIENTE"
              : "SIN_PENDIENTES",
          );
        } catch {
          estados.set(contexto.asignacionId, "NO_VERIFICABLE");
        }
      }));
      if (vigente) setEstadosLocales(estados);
    }
    void consultarPendientesLocales();
    return () => { vigente = false; };
  }, [contextos, guardar, juradoId]);

  async function volverAlInicio(acuse) {
    setSeleccion(null);
    setEstadoPlanilla("");
    setPlanillaOffline(false);
    if (acuse?.estado === "RECIBIDA" && acuse.asignacionId === seleccion?.asignacionId) {
      const items = contextos.map(item => item.asignacionId === acuse.asignacionId ? { ...item, acuse } : item);
      setContextos(items);
      if (juradoId && cacheOffline?.escribir) {
        try {
          await cacheOffline.escribir(claveCacheContextos(juradoId), { items });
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
  const contextosVisibles = listaContextos.filter((contexto) => {
    if (contexto?.acuse) return false;
    const estadoLocal = estadosLocales?.get(contexto.asignacionId);
    if (estadoLocal === "PENDIENTE" || !estadosLocales || estadoLocal === "NO_VERIFICABLE") return true;
    return !esNochePasada(contexto?.noche?.fecha) || contexto?.noche?.estado === "OPEN";
  });
  const haySoloNochesConcluidas = listaContextos.length > 0 && contextosVisibles.length === 0;

  return (
    <div className={`jurado-contenido ${styles.shell}`}>
      <CabeceraJurado
        contexto={seleccion}
        estadoPlanilla={estadoPlanilla}
        enLinea={enLinea && !modoOffline && !planillaOffline}
        nombre={nombre}
        onCambiarRol={onCambiarRol}
        onCerrarSesion={onCerrarSesion}
        vistaMenu={vistaMenu}
        onSeleccionarVista={(vista) => setVistaMenu((actual) => (actual === vista ? null : vista))}
        hayNochesAsignadas={contextosVisibles.length > 0}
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
            {vistaMenu === "orden" && <OrdenPasadaJurado api={api} contextos={listaContextos} />}
            {vistaMenu === "reglamento" && <ReglamentoJurado api={api} contextos={listaContextos} />}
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
            onVolver={volverAlInicio}
            onCambioEstado={setEstadoPlanilla}
            onCambioModoOffline={setPlanillaOffline}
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
              <p role="status" className={`${styles.banner} ${styles.bannerWarning}`}>
                Sin conexión: mostrando tus asignaciones guardadas en este dispositivo.
              </p>
            ) : null}

            {error ? (
              <div className={`${styles.stateCard} ${styles.stateCardDanger}`}>
                <p role="alert" className={styles.stateCopy}>
                  {sesionExpirada
                    ? "Tu sesión venció. Volvé a iniciar sesión para consultar tus asignaciones."
                    : "No se pudieron consultar las asignaciones. Revisá la conexión."}
                </p>
                <div className={styles.stateActions}>
                  {sesionExpirada && onReautenticar ? (
                    <button
                      type="button"
                      className={styles.btnPrimary}
                      onClick={() => void onReautenticar()}
                    >
                      Volver a iniciar sesión
                    </button>
                  ) : null}
                  {!sesionExpirada ? (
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
                  const localPendiente = estadosLocales?.get(contexto.asignacionId) === "PENDIENTE";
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
                          {localPendiente ? (
                            <span className={`${styles.badge} ${styles.badgeWarning}`}>
                              Confirmación local pendiente
                            </span>
                          ) : null}
                        </div>
                        <span className={styles.contextNight}>{contexto.noche.nombre}</span>
                        <span className={styles.contextSpec}>{contexto.especialidad.nombre}</span>
                        <span className={styles.contextCta}>
                          {localPendiente
                            ? "Revisar estado y recuperar →"
                            : contexto.noche.estado === "OPEN" ? "Abrir planilla →" : "Ver planilla →"}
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
