import { useEffect, useRef, useState } from "react";
import { AppHeader } from "../../../../components/AppHeader/AppHeader.jsx";
import { Button } from "../../../../components/Button/Button.jsx";
import { AccionesCuentaMenu, MenuLateral } from "../../../../components/MenuLateral/MenuLateral.jsx";
import { Modal } from "../../../../components/Modal/Modal.jsx";
import { IndicadorEnVivo } from "../../../../components/IndicadorEnVivo/IndicadorEnVivo.jsx";
import { useActualizacionEnVivo } from "../../../../shared/hooks/use-actualizacion-en-vivo.js";
import { esReglamentoModerno } from "../../../../shared/version-reglas.js";
import { PenalizacionesEscribano } from "../PenalizacionesEscribano/PenalizacionesEscribano.jsx";
import { SupervisionJornada } from "../SupervisionJornada/SupervisionJornada.jsx";
import { RegistroDesfile } from "./RegistroDesfile.jsx";
import { SeccionResultadosEscribano } from "../../../resultados/components/ResultadosEdicion/ResultadosEdicion.jsx";
import styles from "../../PanelEscribano.module.css";

const bloqueos = {
  noche_cerrada: "Noche cerrada.",
  noche_suspendida: "Jornada suspendida (no computable). No admite cierre.",
  noche_no_abierta: "La noche no está abierta.",
  instantanea_no_disponible: "No hay un registro verificable de las planillas esperadas.",
  sin_planillas_esperadas: "No se puede cerrar una noche sin planillas esperadas.",
  planillas_pendientes: "Hay planillas esperadas que el servidor todavía no recibió.",
};

const bloqueosEdicion = {
  edicion_cerrada: "Votación completa cerrada.",
  edicion_no_abierta: "La edición todavía no está abierta.",
  edicion_retirada: "La edición fue retirada.",
  sin_noches_puntuables: "La edición no tiene noches competitivas puntuables.",
  noches_en_votacion: "Todavía hay una noche competitiva en votación.",
  noches_puntuables_pendientes: "Todavía quedan noches competitivas puntuables sin cerrar.",
};

const ESTADO_NOCHE = {
  DRAFT: { texto: "Sin abrir", clase: "badgeNeutral" },
  OPEN: { texto: "En votación", clase: "badgeOpen" },
  CLOSED: { texto: "Cerrada", clase: "badgeClosed" },
  SUSPENDED: { texto: "Suspendida (no computable)", clase: "badgeClosed" },
};

const ESTADO_EDICION = {
  DRAFT: { texto: "En preparación", clase: "badgeNeutral" },
  OPEN: { texto: "Votación abierta", clase: "badgeOpen" },
  CLOSED: { texto: "Votación cerrada", clase: "badgeClosed" },
};

// Datos propios del Escribano para el encabezado común de la vista.
const CABECERAS = {
  resumen: {
    titulo: "Resumen del evento",
    subtitulo: "Estado general de la votación y próximos pasos de la jornada.",
  },
  supervision: {
    titulo: "Supervisión de jornada",
    subtitulo: "Seguimiento en vivo de las planillas y del cierre de cada noche.",
  },
  noches: {
    titulo: "Cierre de noche",
    subtitulo: "Cerrá una jornada cuando todas sus planillas estén recibidas.",
  },
  penalizaciones: {
    titulo: "Penalizaciones",
    subtitulo: "Registrá y consultá las penalizaciones de la edición.",
  },
  cierreTotal: {
    titulo: "Cierre total",
    subtitulo: "Cerrá la votación completa de la edición.",
  },
  resultados: {
    titulo: "Resultados y publicación",
    subtitulo: "Calculá, revisá y publicá los resultados oficiales.",
  },
};

function Estado({ estado, etiquetas }) {
  const { texto, clase } = etiquetas[estado] ?? { texto: estado, clase: "badgeNeutral" };
  return <span className={`${styles.badge} ${styles[clase]}`}>{texto}</span>;
}

// Eventos que puede supervisar el Escribano. Si la API no lista ediciones, se deducen de las noches.
function listarEventos(ediciones, noches) {
  if (ediciones) return ediciones;
  const vistos = new Map();
  for (const { edicion } of noches ?? []) {
    if (!vistos.has(edicion.id)) vistos.set(edicion.id, { ...edicion, estado: null });
  }
  return [...vistos.values()];
}

function nombreEvento(evento) {
  // Muchos eventos ya llevan el año en el nombre («Carnaval 2027»): no se repite.
  if (!evento.anio || evento.nombre.includes(String(evento.anio))) return evento.nombre;
  return `${evento.nombre} ${evento.anio}`;
}

function formatearFecha(iso) {
  return new Date(iso).toLocaleString("es-AR", { dateStyle: "long", timeStyle: "short" });
}

function IconoVistaGeneral() {
  return (
    <svg className={styles.icon} width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="3" width="8" height="8" rx="2" stroke="currentColor" strokeWidth="1.8" />
      <rect x="13" y="3" width="8" height="8" rx="2" stroke="currentColor" strokeWidth="1.8" />
      <rect x="3" y="13" width="8" height="8" rx="2" stroke="currentColor" strokeWidth="1.8" />
      <rect x="13" y="13" width="8" height="8" rx="2" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

function IconoSupervision() {
  return (
    <svg className={styles.icon} width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M3 12h4l2.5-6 4 12 2.5-6H21" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconoCandado() {
  return (
    <svg className={styles.icon} width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="4" y="11" width="16" height="10" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function IconoAlerta() {
  return (
    <svg className={styles.icon} width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3.5L2.5 20h19L12 3.5z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M12 9.5v4.5M12 17h.01" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function IconoSello() {
  return (
    <svg className={styles.icon} width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8.5 12.2l2.4 2.4 4.8-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconoTrofeo() {
  return (
    <svg className={styles.icon} width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M7 4h10v5a5 5 0 0 1-10 0V4z" stroke="currentColor" strokeWidth="1.8" />
      <path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3M12 14v5M8.5 19h7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function IconoHecho() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function PanelEscribano({ api, nombre, onCambiarRol, onCerrarSesion }) {
  const [vista, setVista] = useState("resumen");
  const [noches, setNoches] = useState(null);
  const [ediciones, setEdiciones] = useState(null);
  const [eventoId, setEventoId] = useState(null);
  const [nocheId, setNocheId] = useState(null);
  const [errorNoches, setErrorNoches] = useState("");
  const [errorEdiciones, setErrorEdiciones] = useState("");
  const [avisoRefrescoNoches, setAvisoRefrescoNoches] = useState("");
  const [avisoRefrescoEdiciones, setAvisoRefrescoEdiciones] = useState("");
  const [intento, setIntento] = useState(0);
  const [revisionNoches, setRevisionNoches] = useState(0);
  const [revisionEdiciones, setRevisionEdiciones] = useState(0);
  const [modalCierreAbierto, setModalCierreAbierto] = useState(false);
  const nochesRef = useRef(null);
  const edicionesRef = useRef(null);

  const tieneSupervision = typeof api.consultarSupervisionNoche === "function";
  const tieneCierreTotal = typeof api.listarEdicionesEscribano === "function";
  const tienePenalizaciones = tieneCierreTotal && typeof api.listarPenalizaciones === "function";
  const tieneResultados = tieneCierreTotal && typeof api.obtenerResultadosEdicion === "function";
  // Noches y eventos se vuelven a consultar solos: así se ve cuándo otra persona abre o cierra una.
  const { pulso, enLinea } = useActualizacionEnVivo({ pausado: modalCierreAbierto });

  useEffect(() => {
    let vigente = true;
    api.listarNochesEscribano().then(({ ok, cuerpo }) => {
      if (!ok || !Array.isArray(cuerpo?.items)) throw new Error();
      if (vigente) {
        nochesRef.current = cuerpo.items;
        setErrorNoches("");
        setAvisoRefrescoNoches("");
        setNoches(cuerpo.items);
      }
    }).catch(() => {
      if (!vigente) return;
      if (nochesRef.current !== null) {
        setAvisoRefrescoNoches("No se pudo actualizar las noches en este intento. Se conservan los últimos datos recibidos.");
      } else {
        setErrorNoches("No se pudieron consultar las noches.");
      }
    });
    return () => { vigente = false; };
  }, [api, intento, pulso]);

  useEffect(() => {
    if (!tieneCierreTotal) return undefined;
    let vigente = true;
    api.listarEdicionesEscribano().then(({ ok, cuerpo }) => {
      if (!ok || !Array.isArray(cuerpo?.items)) throw new Error();
      if (vigente) {
        edicionesRef.current = cuerpo.items;
        setErrorEdiciones("");
        setAvisoRefrescoEdiciones("");
        setEdiciones(cuerpo.items);
      }
    }).catch(() => {
      if (!vigente) return;
      if (edicionesRef.current !== null) {
        setAvisoRefrescoEdiciones("No se pudo actualizar los eventos en este intento. Se conservan los últimos datos recibidos.");
      } else {
        setErrorEdiciones("No se pudieron consultar los eventos.");
      }
    });
    return () => { vigente = false; };
  }, [api, tieneCierreTotal, intento, pulso, revisionNoches, revisionEdiciones]);

  const error = [errorNoches, errorEdiciones].filter(Boolean).join(" ");
  const avisoRefresco = [avisoRefrescoNoches, avisoRefrescoEdiciones].filter(Boolean).join(" ");

  const eventos = listarEventos(ediciones, noches);
  // Por defecto, el primer evento con la votación sin cerrar: es en el que se trabaja durante el carnaval.
  const evento = eventos.find(({ id }) => id === eventoId)
    ?? eventos.find(({ estado }) => estado !== "CLOSED")
    ?? eventos[0]
    ?? null;
  const nochesEvento = evento ? (noches ?? []).filter((item) => item.edicion.id === evento.id) : [];
  const noche = nochesEvento.find(({ id }) => id === nocheId)
    ?? nochesEvento.find(({ estado }) => estado === "OPEN")
    ?? nochesEvento.find(({ estado }) => estado === "DRAFT")
    ?? null;
  const cerradas = nochesEvento.filter(({ estado }) => estado === "CLOSED").length;
  const cargando = !error && (!noches || (tieneCierreTotal && !ediciones));
  const cabecera = CABECERAS[vista] ?? CABECERAS.resumen;

  function irA(destino) {
    setVista(destino);
  }

  const enVotacion = nochesEvento.find(({ estado }) => estado === "OPEN");
  const navegacion = [
    { id: "resumen", texto: "Resumen", Icono: IconoVistaGeneral },
    tieneSupervision && {
      id: "supervision", texto: "Supervisión de jornada", Icono: IconoSupervision,
      pista: enVotacion ? enVotacion.nombre : null,
    },
    {
      id: "noches", texto: "Cierre de noche", Icono: IconoCandado,
      pista: nochesEvento.length ? `${cerradas} de ${nochesEvento.length} cerradas` : null,
    },
    tienePenalizaciones && { id: "penalizaciones", texto: "Penalizaciones", Icono: IconoAlerta },
    tieneCierreTotal && {
      id: "cierreTotal", texto: "Cierre total", Icono: IconoSello,
      pista: evento?.estado === "CLOSED" ? "Cerrada" : null,
    },
    tieneResultados && { id: "resultados", texto: "Resultados y publicación", Icono: IconoTrofeo },
  ].filter(Boolean);

  return (
    <div className={`escribano-contenido ${styles.shell}`}>
      <MenuLateral
        modo="riel"
        titulo="Escribanía"
        descripcion={nombre ? `${nombre} · Escribano` : "Rol Escribano"}
        footer={({ expandido }) => (
          <AccionesCuentaMenu
            expandido={expandido}
            onCambiarRol={onCambiarRol}
            onCerrarSesion={onCerrarSesion}
          />
        )}
      >
        {({ cerrar, expandido }) => (
          <nav aria-label="Etapas del escribano" className={styles.navGroup}>
            {navegacion.map(({ id, texto, Icono, pista }) => (
              <button
                key={id}
                type="button"
                className={`${styles.navItem} ${vista === id ? styles.navItemActive : ""}`}
                aria-current={vista === id ? "page" : undefined}
                data-tooltip={!expandido ? (pista ? `${texto} · ${pista}` : texto) : undefined}
                onClick={() => { irA(id); cerrar(); }}
              >
                <span className={styles.navIcon} aria-hidden="true">
                  <Icono />
                </span>
                <span className={expandido ? styles.navTexto : styles.visualmenteOculto}>
                  <span>{texto}</span>
                  {pista && <span className={styles.navPista}>{pista}</span>}
                </span>
              </button>
            ))}
          </nav>
        )}
      </MenuLateral>

      <div className={styles.workspace}>
        <div className={styles.visualmenteOculto}><AppHeader titulo={cabecera.titulo} subtitulo={cabecera.subtitulo} /></div>

        {/* Contexto de trabajo: evento activo, su estado y la conexión. */}
        <div className={styles.contexto}>
          <div className={styles.contextoEvento}>
            {eventos.length > 1 ? (
              <label className={styles.eventoSelector}>
                <span>Evento</span>
                <select
                  name="eventoEscribanoId"
                  value={evento?.id ?? ""}
                  onChange={(e) => { setEventoId(e.target.value); setNocheId(null); }}
                >
                  {eventos.map((item) => (
                    <option key={item.id} value={item.id}>{nombreEvento(item)}</option>
                  ))}
                </select>
              </label>
            ) : (
              <p className={styles.eventoNombre}>{evento ? nombreEvento(evento) : "Mesa de Escribano"}</p>
            )}
            {evento?.estado && <Estado estado={evento.estado} etiquetas={ESTADO_EDICION} />}
          </div>
          <IndicadorEnVivo enLinea={enLinea} />
        </div>

        {error ? (
          <div className={`${styles.stageCard} ${styles.actionsRow}`}>
            <p role="alert" className={`${styles.statusBanner} ${styles.statusDanger}`}>{error}</p>
            <button
              type="button"
              className={styles.btnSecondary}
              onClick={() => {
                setErrorNoches("");
                setErrorEdiciones("");
                setIntento(intento + 1);
              }}
            >
              Reintentar
            </button>
          </div>
        ) : cargando ? (
          <p role="status" className={styles.stageCard}>Cargando noches…</p>
        ) : !evento ? (
          <section className={styles.stageCard}>
            <p className={styles.vacioTitulo}>Todavía no hay eventos para supervisar.</p>
            <p className={styles.stageDesc}>
              Cuando Administración cree un evento con noches competitivas, vas a poder cerrarlas desde acá.
            </p>
          </section>
        ) : (
          <>
            {avisoRefresco && (
              <p role="status" className={`${styles.statusBanner} ${styles.statusWarn}`}>
                {avisoRefresco}
              </p>
            )}
            {vista === "resumen" && (
              <>
                <AperturaEdicion api={api} evento={evento} alAbrir={() => {
                  setEdiciones((actual) => actual?.map((item) => item.id === evento.id ? { ...item, estado: "OPEN" } : item));
                  setRevisionEdiciones((n) => n + 1);
                }} />
                <ResumenEvento
                  evento={evento}
                  noches={nochesEvento}
                  tieneCierreTotal={tieneCierreTotal}
                  tienePenalizaciones={tienePenalizaciones}
                  tieneResultados={tieneResultados}
                  irA={irA}
                />
                {!tieneSupervision && <RegistroDesfile api={api} id={evento.id} />}
              </>
            )}

            {vista === "supervision" && tieneSupervision && (
              <>
                <SupervisionJornada
                  api={api}
                  evento={evento}
                  noches={nochesEvento}
                  nocheSeleccionadaId={noche?.id ?? null}
                  onSeleccionarNoche={setNocheId}
                  onIrACierre={(id) => {
                    setNocheId(id);
                    irA("noches");
                  }}
                  onNocheSuspendida={(id) => {
                    setNoches((actual) => actual.map((item) =>
                      item.id === id ? { ...item, estado: "SUSPENDED" } : item));
                    setRevisionNoches((n) => n + 1);
                  }}
                />
                <RegistroDesfile api={api} id={evento.id} />
              </>
            )}

            {vista === "noches" && (
              <section aria-labelledby="titulo-cierre-noches" className={styles.stageCard}>
                <div className={styles.stageHeader}>
                  <div>
                    <h3 id="titulo-cierre-noches" className={styles.stageTitle}>Cierre de noche</h3>
                    <p className={styles.stageDesc}>
                      Solo se cierra una jornada cuando el servidor recibió oficialmente todas las planillas esperadas.
                    </p>
                  </div>
                </div>
                {!nochesEvento.length ? (
                  <p>Este evento no tiene noches competitivas.</p>
                ) : (
                  <div className={styles.nochesLayout}>
                    <ul className={styles.nocheLista} aria-label="Noches del evento">
                      {nochesEvento.map((item) => {
                        const activa = noche?.id === item.id;
                        return (
                          <li key={item.id}>
                            <button
                              type="button"
                              className={`${styles.nocheFila} ${activa ? styles.nocheFilaActiva : ""}`}
                              aria-pressed={activa}
                              onClick={() => setNocheId(item.id)}
                            >
                              <span className={styles.nocheNombre}>{item.nombre}</span>
                              <Estado estado={item.estado} etiquetas={ESTADO_NOCHE} />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                    {noche ? (
                      <CierreNoche
                        key={noche.id}
                        api={api}
                        noche={noche}
                        eventoEstado={evento.estado}
                        alPausar={setModalCierreAbierto}
                        alCerrar={() => {
                          setNoches((actual) => actual.map((item) =>
                            item.id === noche.id ? { ...item, estado: "CLOSED" } : item));
                          setRevisionNoches((n) => n + 1);
                        }}
                        alAbrir={() => {
                          setNoches((actual) => actual.map((item) => item.id === noche.id ? { ...item, estado: "OPEN" } : item));
                          setRevisionNoches((n) => n + 1);
                        }}
                      />
                    ) : (
                      <div className={styles.nocheDetalle}>
                        <p className={styles.stageDesc}>
                          Elegí una noche para consultar su cierre y sus planillas.
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

            {vista === "cierreTotal" && tieneCierreTotal && (
              <section aria-labelledby="titulo-cierre-total" className={styles.stageCard}>
                <div className={styles.stageHeader}>
                  <div>
                    <h3 id="titulo-cierre-total" className={styles.stageTitle}>Cierre total de la votación</h3>
                    <p className={styles.stageDesc}>
                      Una vez cerradas todas las jornadas puntuables, cerrá la votación completa. {esReglamentoModerno(evento) && "Luego abrí el escrutinio en Resultados y publicación."}
                    </p>
                  </div>
                </div>
                {evento.estado ? (
                  <CierreTotalEdicion
                    key={evento.id}
                    api={api}
                    edicion={evento}
                    revisionNoches={revisionNoches}
                    alPausar={setModalCierreAbierto}
                    alCerrar={(cerradaEn) => {
                      setEdiciones((actual) => actual.map((item) =>
                        item.id === evento.id ? { ...item, estado: "CLOSED", cerradaEn } : item));
                      setRevisionEdiciones((n) => n + 1);
                    }}
                  />
                ) : (
                  <p role="status">Cargando evento…</p>
                )}
              </section>
            )}

            {vista === "penalizaciones" && tienePenalizaciones && (
              <PenalizacionesEscribano api={api} edicion={evento} revisionEdiciones={revisionEdiciones} />
            )}

            {vista === "resultados" && tieneResultados && (
              <SeccionResultadosEscribano
                api={api}
                edicion={evento}
                onEscrutinioAbierto={() => setRevisionEdiciones((n) => n + 1)}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}

// Qué falta hacer en el evento, en el orden en que lo hace el Escribano durante el carnaval.
function ResumenEvento({ evento, noches, tieneCierreTotal, tienePenalizaciones, tieneResultados, irA }) {
  const cerradas = noches.filter(({ estado }) => estado === "CLOSED").length;
  const enVotacion = noches.find(({ estado }) => estado === "OPEN");
  const votacionCerrada = evento.estado === "CLOSED";

  let detalleNoches;
  if (!noches.length) detalleNoches = "Este evento todavía no tiene noches competitivas.";
  else if (enVotacion) detalleNoches = `${enVotacion.nombre} está en votación. Cerrala cuando el servidor reciba todas las planillas.`;
  else if (cerradas === noches.length) detalleNoches = "Todas las noches están cerradas.";
  else detalleNoches = "Ninguna noche está en votación. Administración abre la próxima noche.";

  const pasos = [
    {
      id: "noches",
      titulo: "Cerrar cada noche",
      dato: noches.length ? `${cerradas} de ${noches.length} cerradas` : null,
      detalle: detalleNoches,
      hecho: votacionCerrada || (noches.length > 0 && cerradas === noches.length),
      accion: "Ir a cierre de noche",
    },
    tienePenalizaciones && {
      id: "penalizaciones",
      titulo: "Registrar penalizaciones",
      detalle: votacionCerrada
        ? "Quedaron congeladas con el cierre total."
        : "Retrasos, excesos o falta de integrantes, con la referencia del acta. Se registran durante las noches.",
      hecho: votacionCerrada,
      accion: "Ir a penalizaciones",
    },
    tieneCierreTotal && {
      id: "cierreTotal",
      titulo: "Cerrar la votación completa",
      detalle: votacionCerrada
        ? `Votación cerrada${evento.cerradaEn ? ` el ${formatearFecha(evento.cerradaEn)}` : ""}.`
        : enVotacion
          ? "Primero cerrá la noche en votación."
          : "Se habilita cuando están cerradas todas las noches puntuables.",
      hecho: votacionCerrada,
      accion: "Ir a cierre total",
    },
    tieneResultados && {
      id: "resultados",
      titulo: "Calcular y publicar resultados",
      detalle: votacionCerrada
        ? "Calculá el escrutinio, resolvé los empates y publicá los resultados oficiales."
        : "Se habilita después del cierre total.",
      hecho: false,
      accion: "Ir a resultados",
    },
  ].filter(Boolean);
  // El paso actual es el primero sin terminar; penalizaciones corre en paralelo a las noches.
  const actual = pasos.find(({ id, hecho }) => !hecho && id !== "penalizaciones")?.id;

  return (
    <section aria-labelledby="titulo-resumen" className={styles.stageCard}>
      <div className={styles.stageHeader}>
        <div>
          <h3 id="titulo-resumen" className={styles.stageTitle}>Resumen del evento</h3>
          <p className={styles.stageDesc}>Lo que falta hacer, en el orden en que se hace.</p>
        </div>
      </div>
      <ol className={styles.pasos}>
        {pasos.map((paso, indice) => {
          const esActual = paso.id === actual;
          return (
            <li
              key={paso.id}
              className={`${styles.paso} ${esActual ? styles.pasoActual : ""} ${paso.hecho ? styles.pasoHecho : ""}`}
              aria-current={esActual ? "step" : undefined}
            >
              <span className={styles.pasoMarca} aria-hidden="true">
                {paso.hecho ? <IconoHecho /> : indice + 1}
              </span>
              <div className={styles.pasoCuerpo}>
                <h3 className={styles.pasoTitulo}>
                  {paso.titulo}
                  {paso.hecho && <span className={styles.visualmenteOculto}> (terminado)</span>}
                </h3>
                {paso.dato && <p className={styles.pasoDato}>{paso.dato}</p>}
                <p className={styles.pasoDetalle}>{paso.detalle}</p>
              </div>
              <button
                type="button"
                className={esActual ? styles.btnPrimary : styles.btnSecondary}
                onClick={() => irA(paso.id)}
              >
                {paso.accion}
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function AperturaEdicion({ api, evento, alAbrir }) {
  const [confirmar, setConfirmar] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const clave = useRef(null);
  if (evento.estado !== "CONFIGURING" || typeof api.abrirEdicionEscribano !== "function") return null;
  async function abrir() {
    clave.current ??= crypto.randomUUID();
    setEnviando(true);
    try {
      const res = await api.abrirEdicionEscribano(evento.id, clave.current);
      if (!res.ok) { setError(res.cuerpo?.mensaje ?? "No se pudo abrir el evento."); return; }
      setConfirmar(false);
      alAbrir();
    } catch { setError("No se pudo abrir el evento. Revisá la conexión."); }
    finally { setEnviando(false); }
  }
  return <section className={styles.stageCard}>
    <h2 className={styles.stageTitle}>Apertura del evento</h2>
    <p className={styles.stageDesc}>La configuración del concurso debe estar completa antes de abrir la votación.</p>
    {error && <p role="alert">{error}</p>}
    <Button variant="primary" onClick={() => setConfirmar(true)}>Abrir evento</Button>
    {confirmar && <Modal title="Confirmar apertura del evento" onClose={() => !enviando && setConfirmar(false)} footer={<>
      <Button variant="secondary" disabled={enviando} onClick={() => setConfirmar(false)}>Cancelar</Button>
      <Button variant="primary" disabled={enviando} onClick={() => void abrir()}>Confirmar apertura</Button>
    </>}><p>Vas a abrir {evento.nombre} para comenzar las jornadas de votación.</p></Modal>}
  </section>;
}

function CierreNoche({ api, noche, eventoEstado, alCerrar, alPausar, alAbrir }) {
  const [estado, setEstado] = useState(null);
  const [error, setError] = useState("");
  const [intento, setIntento] = useState(0);
  const [confirmar, setConfirmar] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [confirmarApertura, setConfirmarApertura] = useState(false);
  const claveApertura = useRef(null);
  const { id, edicion } = noche;
  const cerrada = noche.estado === "CLOSED";
  const suspendida = noche.estado === "SUSPENDED";
  async function abrirJornada() {
    claveApertura.current ??= crypto.randomUUID();
    setEnviando(true);
    setError("");
    try {
      const res = await api.abrirNocheEscribano(edicion.id, id, claveApertura.current);
      if (!res.ok) { setError(res.cuerpo?.mensaje ?? "No se pudo abrir la jornada. Revisá su configuración."); return; }
      setConfirmarApertura(false);
      alAbrir();
    } catch { setError("No se pudo abrir la jornada. Revisá la conexión."); }
    finally { setEnviando(false); }
  }
  // Mientras la noche está abierta, el estado se vuelve a consultar cada pocos segundos para ver
  // llegar las planillas de los jurados. Se pausa mientras se confirma o se envía el cierre.
  const { pulso } = useActualizacionEnVivo({ intervaloMs: 5_000, pausado: cerrada || suspendida || confirmar || enviando });

  useEffect(() => {
    alPausar?.(confirmar || confirmarApertura || enviando);
    return () => alPausar?.(false);
  }, [alPausar, confirmar, confirmarApertura, enviando]);

  useEffect(() => {
    if (cerrada || suspendida) return;
    let vigente = true;
    api.consultarCierreNoche(edicion.id, id).then(({ ok, cuerpo }) => {
      if (!ok || cuerpo?.nocheId !== id || typeof cuerpo.puedeCerrar !== "boolean") throw new Error();
      if (vigente) {
        setError("");
        setEstado(cuerpo);
      }
    }).catch(() => {
      if (vigente) setError("No se pudo consultar el estado del cierre.");
    });
    return () => { vigente = false; };
  }, [api, cerrada, suspendida, edicion.id, id, intento, pulso]);

  async function cerrar() {
    if (enviando || !confirmar || !estado?.puedeCerrar) return;
    setEnviando(true);
    setError("");
    try {
      const { ok, cuerpo } = await api.cerrarNoche(edicion.id, id);
      if (ok && cuerpo?.nocheId === id && cuerpo.estado === "CLOSED") alCerrar();
      else {
        setEstado(null);
        setError(bloqueos[cuerpo?.error] ?? "No se pudo cerrar la noche. Actualizá el estado antes de volver a intentar.");
      }
    } catch {
      setEstado(null);
      setError("No se pudo confirmar el cierre. Actualizá el estado antes de volver a intentar.");
    } finally {
      setEnviando(false);
      setConfirmar(false);
    }
  }

  return (
    <section className={styles.nocheDetalle} aria-labelledby={`titulo-noche-${id}`}>
      <h3 id={`titulo-noche-${id}`} className={styles.detailTitle}>{noche.nombre}</h3>
      {cerrada ? (
        <p role="status" className={`${styles.statusBanner} ${styles.statusNeutral}`}>Noche cerrada.</p>
      ) : suspendida ? (
        <p role="status" className={`${styles.statusBanner} ${styles.statusWarn}`}>
          Jornada suspendida (no computable). No admite cierre.
        </p>
      ) : noche.estado === "DRAFT" ? (
        <>
          {error && <p role="alert" className={`${styles.statusBanner} ${styles.statusDanger}`}>{error}</p>}
          <p className={styles.stageDesc}>La jornada aún no admite votos. Verificá jurados, planillas, reglamento y orden antes de abrirla.</p>
          <Button variant="primary" disabled={eventoEstado !== "OPEN" || enviando || typeof api.abrirNocheEscribano !== "function"} onClick={() => setConfirmarApertura(true)}>Abrir jornada</Button>
          {eventoEstado !== "OPEN" && <p>Primero abrí el evento.</p>}
          {confirmarApertura && <Modal title="Confirmar apertura de jornada" onClose={() => !enviando && setConfirmarApertura(false)} footer={<>
            <Button variant="secondary" disabled={enviando} onClick={() => setConfirmarApertura(false)}>Cancelar</Button>
            <Button variant="primary" disabled={enviando} onClick={() => void abrirJornada()}>Confirmar apertura</Button>
          </>}><p>Vas a abrir {noche.nombre}. Los jurados asignados podrán comenzar a votar.</p></Modal>}
        </>
      ) : (
        <>
          {error ? (
            <p role="alert" className={`${styles.statusBanner} ${styles.statusDanger}`}>{error}</p>
          ) : (
            <p
              role="status"
              className={`${styles.statusBanner} ${
                !estado ? styles.statusNeutral : estado.puedeCerrar ? styles.statusOk : styles.statusWarn
              }`}
            >
              {estado
                ? (estado.puedeCerrar ? "La noche puede cerrarse." : bloqueos[estado.motivo] ?? "La noche no puede cerrarse.")
                : "Consultando estado…"}
            </p>
          )}
          {!error && estado?.avance && <AvancePlanillas avance={estado.avance} />}
          <div className={styles.actionsRow}>
            <button
              type="button"
              className={styles.btnSecondary}
              disabled={enviando || confirmar}
              onClick={() => {
                setEstado(null);
                setError("");
                setIntento(intento + 1);
              }}
            >
              Actualizar estado
            </button>
            <button
              type="button"
              className={styles.btnPrimary}
              disabled={!estado?.puedeCerrar || enviando}
              onClick={() => setConfirmar(true)}
            >
              Cerrar noche
            </button>
          </div>
          {confirmar && (
            <Modal
              title="Confirmar cierre de noche"
              tone="warning"
              icon="alert"
              onClose={() => { if (!enviando) setConfirmar(false); }}
              footer={(
                <>
                  <Button variant="secondary" disabled={enviando} onClick={() => setConfirmar(false)}>
                    Cancelar
                  </Button>
                  <Button variant="primary" disabled={enviando} onClick={() => void cerrar()}>
                    Confirmar cierre
                  </Button>
                </>
              )}
            >
              <p>Vas a cerrar {noche.nombre}. Esta acción no se puede deshacer.</p>
            </Modal>
          )}
        </>
      )}
    </section>
  );
}

function formatearHora(iso) {
  return new Date(iso).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}

// Qué planillas esperadas ya recibió oficialmente el servidor. Nunca muestra puntajes.
function AvancePlanillas({ avance }) {
  const { esperadas, recibidas, planillas } = avance;
  if (!esperadas) return null;
  // Las pendientes primero: son las que el Escribano necesita seguir.
  const ordenadas = [...planillas.filter(({ recibida }) => !recibida), ...planillas.filter(({ recibida }) => recibida)];
  return (
    <div className={styles.avance}>
      <p className={styles.avanceResumen}>
        <strong>{recibidas} de {esperadas}</strong> planillas recibidas
        {recibidas < esperadas && <span> · faltan {esperadas - recibidas}</span>}
      </p>
      <div
        className={styles.avanceBarra}
        role="progressbar"
        aria-label="Planillas recibidas"
        aria-valuemin={0}
        aria-valuemax={esperadas}
        aria-valuenow={recibidas}
      >
        <span style={{ width: `${(recibidas / esperadas) * 100}%` }} />
      </div>
      <ul className={styles.avanceLista} aria-label="Planillas esperadas">
        {ordenadas.map((planilla) => (
          <li key={planilla.id} className={styles.avanceFila}>
            <span className={styles.avanceJurado}>
              {planilla.jurado}
              {planilla.relevo && <span className={styles.avanceRelevo}> · suplente</span>}
            </span>
            <span className={styles.avanceEspecialidad}>{planilla.especialidad}</span>
            {planilla.recibida ? (
              <span className={`${styles.badge} ${styles.badgeOpen}`}>
                Recibida{planilla.recibidaEn ? ` ${formatearHora(planilla.recibidaEn)}` : ""}
              </span>
            ) : (
              <span className={`${styles.badge} ${styles.badgeWarn}`}>Pendiente</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function AvisosInformes({ avisos }) {
  if (!avisos?.length) return null;
  return <div className={`${styles.statusBanner} ${styles.statusWarn}`}>
    <strong>Revisá los informes del Comisario en Penalizaciones.</strong>
    <ul>{avisos.map((aviso, i) => <li key={i}>{aviso}</li>)}</ul>
    Estos avisos no bloquean el cierre. Después de cerrar no podrás registrar ni anular penalizaciones.
  </div>;
}

function CierreTotalEdicion({ api, edicion, revisionNoches, alCerrar, alPausar }) {
  const [estado, setEstado] = useState(null);
  const [error, setError] = useState("");
  const [intento, setIntento] = useState(0);
  const [confirmar, setConfirmar] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const { id } = edicion;
  const cerrada = edicion.estado === "CLOSED";
  const { pulso } = useActualizacionEnVivo({ intervaloMs: 5_000, pausado: cerrada || confirmar || enviando });

  useEffect(() => {
    alPausar?.(confirmar || enviando);
    return () => alPausar?.(false);
  }, [alPausar, confirmar, enviando]);

  useEffect(() => {
    if (cerrada) return;
    let vigente = true;
    api.consultarCierreTotal(id).then(({ ok, cuerpo }) => {
      if (!ok || cuerpo?.edicionId !== id || typeof cuerpo.puedeCerrar !== "boolean") throw new Error();
      if (vigente) {
        setError("");
        setEstado(cuerpo);
      }
    }).catch(() => {
      if (vigente) setError("No se pudo consultar el estado del cierre total.");
    });
    return () => { vigente = false; };
  }, [api, cerrada, id, intento, revisionNoches, pulso]);

  async function cerrar() {
    if (enviando || !confirmar || !estado?.puedeCerrar) return;
    setEnviando(true);
    setError("");
    try {
      const { ok, cuerpo } = await api.cerrarVotacionTotal(id);
      if (ok && cuerpo?.edicionId === id && cuerpo.estado === "CLOSED") {
        alCerrar(cuerpo.cerradaEn ?? null);
      } else {
        setEstado(null);
        setError(bloqueosEdicion[cuerpo?.error]
          ?? "No se pudo cerrar la votación completa. Actualizá el estado antes de volver a intentar.");
      }
    } catch {
      setEstado(null);
      setError("No se pudo confirmar el cierre total. Actualizá el estado antes de volver a intentar.");
    } finally {
      setEnviando(false);
      setConfirmar(false);
    }
  }

  return (
    <div className={styles.stageBody}>
      {cerrada ? (
        <p role="status" className={`${styles.statusBanner} ${styles.statusNeutral}`}>Votación completa cerrada.</p>
      ) : (
        <>
          {error ? (
            <p role="alert" className={`${styles.statusBanner} ${styles.statusDanger}`}>{error}</p>
          ) : (
            <p
              role="status"
              className={`${styles.statusBanner} ${
                !estado ? styles.statusNeutral : estado.puedeCerrar ? styles.statusOk : styles.statusWarn
              }`}
            >
              {estado
                ? (estado.puedeCerrar
                  ? "La votación completa puede cerrarse."
                  : bloqueosEdicion[estado.motivo] ?? "La votación completa no puede cerrarse.")
                : "Consultando estado…"}
            </p>
          )}
          <AvisosInformes avisos={estado?.avisosInformes} />
          <div className={styles.actionsRow}>
            <button
              type="button"
              className={styles.btnSecondary}
              disabled={enviando || confirmar}
              onClick={() => {
                setEstado(null);
                setError("");
                setIntento(intento + 1);
              }}
            >
              Actualizar estado de la edición
            </button>
            <button
              type="button"
              className={styles.btnPrimary}
              disabled={!estado?.puedeCerrar || enviando}
              onClick={() => setConfirmar(true)}
            >
              Cerrar votación completa
            </button>
          </div>
          {confirmar && (
            <Modal
              title="Confirmar cierre total de la votación"
              tone="danger"
              icon="alert"
              onClose={() => { if (!enviando) setConfirmar(false); }}
              footer={(
                <>
                  <Button variant="secondary" disabled={enviando} onClick={() => setConfirmar(false)}>
                    Cancelar
                  </Button>
                  <Button variant="danger" disabled={enviando} onClick={() => void cerrar()}>
                    Confirmar cierre total
                  </Button>
                </>
              )}
            >
              <p>
                Vas a cerrar definitivamente la votación completa de <strong>{edicion.nombre} ({edicion.anio})</strong>.
                Esta acción es irreversible: bloquea nuevas noches y votos. {esReglamentoModerno(edicion) && "Las notas seguirán reservadas hasta que abras el escrutinio."}
              </p>
              <AvisosInformes avisos={estado?.avisosInformes} />
            </Modal>
          )}
        </>
      )}
    </div>
  );
}
