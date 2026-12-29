import { useEffect, useId, useRef, useState } from "react";
import { Modal } from "../../../components/Modal/Modal.jsx";
import { PasoOrdenSalida } from "./PasoOrdenSalida.jsx";
import { formatearFechaNoche } from "./resumen-edicion.js";
import { sincronizarPlanillaNoche } from "./sincronizar-planilla.js";
import styles from "./ConfiguracionEdicion.module.css";

const ETIQUETA_NOCHE = { DRAFT: "Borrador", OPEN: "Abierta", CLOSED: "Cerrada", SUSPENDED: "Suspendida (no computable)" };
const TIPO_NOCHE = { COMPETENCIA: "Competitiva", PREMIACION: "Premiación" };

const MENSAJE_BLOQUEANTE = {
  escala_inexistente: "La versión del reglamento necesita configurar su escala de puntaje.",
  reina_infantil_invalida: "Configurá una sola Reina Infantil con uno o dos subrubros de persona, uno por traje, y una candidata por comparsa.",
  rubro_sin_modalidad_calculo: "Faltan definir modalidades de cálculo en el reglamento.",
  rubro_sin_especialidad: "Hay rubros sin especialidades asignadas.",
  rubro_padre_con_especialidades: "Hay rubros padres con especialidades directas.",
  fila_nominativa_faltante: "Faltan generar filas nominativas en la planilla base.",
  rubro_fijo_multiples_sujetos: "Hay rubros fijos con más de un sujeto activo en la misma comparsa.",
  noche_sin_orden: "La jornada competitiva no tiene orden de pasada cargado.",
  especialidades_sin_jurado: "Falta asignar un jurado activo en esta jornada",
  comparsas_sin_orden: "Hay comparsas activas sin orden de pasada en esta jornada",
  orden_desfile_incompleto: "Entrá en Comparsas y participantes y guardá el orden de desfile de",
  generales_sin_preparar: "En Orden de desfile, generá las filas automáticas para",
  orden_planilla_desactualizado: "Volvé a guardar el orden de desfile para actualizar las planillas de",
  especialidades_sin_planilla: "Falta preparar o guardar la planilla en esta jornada",
  especialidades_con_planilla_vacia: "Hay especialidades con planilla vacía sin confirmar",
  filas_planilla_fuera_de_contexto: "La planilla de la jornada incluye filas que ya no corresponden al desfile.",
  comisario_sin_designar: "Designá un comisario activo para esta jornada antes de abrirla.",
  calendario_incompleto_2027: "La versión Goya 2027 V2.3 requiere exactamente 3 jornadas competitivas.",
  premiacion_no_admitida: "La versión Goya 2027 V2.3 no admite jornadas de premiación.",
};

function listarNombres(items) {
  if (!Array.isArray(items) || items.length === 0) return "";
  const nombres = items
    .map((item) => item?.nombre ?? item?.codigo)
    .filter(Boolean);
  return nombres.length > 0 ? `: ${nombres.join(", ")}.` : ".";
}

function textoBloqueante(item) {
  if (typeof item === "string") {
    return MENSAJE_BLOQUEANTE[item] ?? item.replaceAll("_", " ");
  }
  if (item?.mensaje) return item.mensaje;
  const codigo = item?.codigo;
  if (codigo && MENSAJE_BLOQUEANTE[codigo]) {
    if (Array.isArray(item.especialidades)) {
      return `${MENSAJE_BLOQUEANTE[codigo]}${listarNombres(item.especialidades)}`;
    }
    if (Array.isArray(item.comparsas)) {
      return `${MENSAJE_BLOQUEANTE[codigo]}${listarNombres(item.comparsas)}`;
    }
    return MENSAJE_BLOQUEANTE[codigo];
  }
  if (typeof codigo === "string") return codigo.replaceAll("_", " ");
  return JSON.stringify(item);
}

export function PasoOperacionEnVivo({
  edicion,
  estadoEdicionActual,
  versionActiva,
  noches,
  especialidades = [],
  api,
  planillas,
  soloLectura: soloLecturaProp = false,
  alAbrirEdicion,
  alAbrirNoche,
  alActualizarChecklist,
}) {
  const idTitulo = useId();
  const [confirmarEdicion, setConfirmarEdicion] = useState(false);
  const [nocheAAbrir, setNocheAAbrir] = useState(null);
  const [confirmarSimultanea, setConfirmarSimultanea] = useState(false);
  const [nocheOrdenAbiertaId, setNocheOrdenAbiertaId] = useState(null);
  const [conteoOrdenPorNoche, setConteoOrdenPorNoche] = useState({});
  const [designacionesComisario, setDesignacionesComisario] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [bloqueantes, setBloqueantes] = useState([]);
  const [aviso, setAviso] = useState("");
  const claveEdicionRef = useRef(null);
  const claveNocheRef = useRef(new Map());

  const puedeConsultarOrden = typeof api.obtenerOrdenNoche === "function";
  const puedeConsultarComisarios = typeof api.contextoComisarios === "function";

  useEffect(() => {
    if (!puedeConsultarComisarios) return undefined;
    let vigente = true;
    api.contextoComisarios()
      .then((res) => {
        if (!vigente) return;
        if (!res?.ok || !Array.isArray(res.cuerpo?.noches)) {
          setDesignacionesComisario(null);
          return;
        }
        const mapa = {};
        for (const item of res.cuerpo.noches) {
          mapa[item.id] = item.designacion ?? null;
        }
        setDesignacionesComisario(mapa);
      })
      .catch(() => { if (vigente) setDesignacionesComisario(null); });
    return () => { vigente = false; };
  }, [api, puedeConsultarComisarios, estadoEdicionActual]);

  useEffect(() => {
    if (!puedeConsultarOrden || noches.length === 0) return;
    const controlador = new AbortController();
    Promise.all(
      noches.map(async (noche) => {
        try {
          const res = await api.obtenerOrdenNoche(edicion.id, noche.id, controlador.signal);
          return res.ok ? [noche.id, (res.cuerpo?.items ?? []).length] : null;
        } catch {
          return null;
        }
      }),
    ).then((pares) => {
      if (controlador.signal.aborted) return;
      const mapa = {};
      for (const par of pares) {
        if (par) mapa[par[0]] = par[1];
      }
      setConteoOrdenPorNoche(mapa);
    });
    return () => controlador.abort();
  }, [api, edicion.id, noches, puedeConsultarOrden]);

  async function manejarOrdenGuardado(nocheGuardada, items) {
    setConteoOrdenPorNoche((prev) => ({ ...prev, [nocheGuardada.id]: items.length }));
    setError("");

    let mensaje = `Orden de «${nocheGuardada.nombre}» guardado.`;
    if (
      versionActiva?.id
      && planillas
      && nocheGuardada.tipo === "COMPETENCIA"
      && nocheGuardada.estado === "DRAFT"
    ) {
      const resSync = await sincronizarPlanillaNoche({
        edicionId: edicion.id,
        versionId: versionActiva.id,
        noche: nocheGuardada,
        especialidades,
        planillas,
        actualizarExistentes: true,
      });
      if (!resSync.ok) {
        setError(resSync.mensaje);
      } else if (resSync.sinCandidatas?.length > 0) {
        mensaje = `Orden de «${nocheGuardada.nombre}» guardado. Todavía faltan filas elegibles en: ${resSync.sinCandidatas.join(", ")}. Prepará y sincronizá las planillas antes de abrir.`;
      } else if (resSync.seleccionesGuardadas > 0) {
        mensaje = `Orden de «${nocheGuardada.nombre}» guardado y ${
          resSync.seleccionesGuardadas === 1 ? "planilla actualizada" : "planillas actualizadas"
        }.`;
      } else if (versionActiva.estado === "BORRADOR") {
        mensaje = `Orden de «${nocheGuardada.nombre}» guardado. Prepará y sincronizá las planillas antes de abrir la primera jornada.`;
      }
      if (resSync.avisos?.length) mensaje += ` ${resSync.avisos.join(" ")}`;
    }
    setAviso(mensaje);
    alActualizarChecklist?.();
  }

  async function confirmarAperturaEdicion() {
    if (enviando || typeof api.abrirEdicion !== "function") return;
    if (!claveEdicionRef.current) claveEdicionRef.current = crypto.randomUUID();
    setEnviando(true);
    setError("");
    setBloqueantes([]);
    setAviso("");
    try {
      const res = await api.abrirEdicion(edicion.id, claveEdicionRef.current);
      if (res.ok) {
        claveEdicionRef.current = null;
        setAviso("Edición abierta correctamente. Definí el orden de pasada de cada jornada antes de abrirla.");
        alAbrirEdicion?.();
      } else {
        setError(res.cuerpo?.mensaje ?? "No se pudo abrir la edición.");
      }
    } catch {
      setError("No se pudo abrir la edición. Revisá la conexión.");
    } finally {
      setEnviando(false);
      setConfirmarEdicion(false);
    }
  }

  async function confirmarAperturaNoche() {
    if (enviando || !nocheAAbrir || typeof api.abrirNoche !== "function") return;
    let clave = claveNocheRef.current.get(nocheAAbrir.id);
    if (!clave) {
      clave = crypto.randomUUID();
      claveNocheRef.current.set(nocheAAbrir.id, clave);
    }
    setEnviando(true);
    setError("");
    setBloqueantes([]);
    setAviso("");
    try {
      const esBorrador = versionActiva?.estado === "BORRADOR" && Boolean(versionActiva?.id);
      const res = esBorrador
        ? await api.abrirNoche(edicion.id, nocheAAbrir.id, clave, { versionId: versionActiva.id })
        : await api.abrirNoche(edicion.id, nocheAAbrir.id, clave);
      if (res.ok) {
        claveNocheRef.current.delete(nocheAAbrir.id);
        setAviso(`Jornada «${nocheAAbrir.nombre}» abierta para votación.`);
        alAbrirNoche?.(nocheAAbrir.id);
      } else {
        if (res.status === 409) {
          claveNocheRef.current.delete(nocheAAbrir.id);
        }
        setError(res.cuerpo?.mensaje ?? "No se pudo abrir la jornada.");
        if (Array.isArray(res.cuerpo?.bloqueantes)) {
          setBloqueantes(res.cuerpo.bloqueantes);
        }
        alActualizarChecklist?.();
      }
    } catch {
      setError("No se pudo abrir la jornada. Revisá la conexión.");
    } finally {
      setEnviando(false);
      setNocheAAbrir(null);
      setConfirmarSimultanea(false);
    }
  }

  const soloLectura = soloLecturaProp || estadoEdicionActual === "CLOSED";
  const hayNocheAbierta = noches.some((n) => n.estado !== "DRAFT");
  const otrasCompetitivasAbiertas = nocheAAbrir && nocheAAbrir.tipo === "COMPETENCIA"
    ? noches.filter((n) => n.id !== nocheAAbrir.id && n.tipo === "COMPETENCIA" && n.estado === "OPEN")
    : [];
  const requiereConfirmacionSimultanea = otrasCompetitivasAbiertas.length > 0;

  const descripcionOperacion = soloLectura
    ? "La edición cerró su votación. El orden de pasada de cada jornada queda disponible en solo lectura."
    : estadoEdicionActual === "OPEN" && hayNocheAbierta
      ? "Definí el orden de pasada de las jornadas pendientes antes de abrirlas; las jornadas futuras pueden esperar hasta su noche."
      : estadoEdicionActual === "OPEN"
        ? "La edición está abierta. Definí el orden de pasada de cada jornada antes de abrirla; las jornadas futuras pueden esperar hasta su noche."
        : "Abrí la edición para habilitar la operación. Antes de abrir cada jornada, definí su orden de pasada; las jornadas futuras pueden esperar hasta su noche.";

  const descripcionEstadoEdicion = soloLectura
    ? "La votación completa está cerrada y en solo lectura."
    : estadoEdicionActual === "OPEN" && hayNocheAbierta
      ? "Edición en curso. El reglamento y las comparsas ya están congelados; solo restan las jornadas pendientes."
      : estadoEdicionActual === "OPEN"
        ? "La operación está habilitada. Todavía podés ajustar el reglamento y definir el orden de pasada de cada jornada antes de abrir la primera noche."
        : "Al abrirla, todavía podés completar el reglamento y definir el orden de pasada de cada jornada antes de abrirla.";

  const descripcionJornadas = soloLectura
    ? "Todas las jornadas quedan en solo lectura."
    : hayNocheAbierta
      ? "El reglamento ya fue publicado y congelado. Definí el orden de pasada de cada jornada pendiente antes de abrirla."
      : "Configurá el orden de pasada de cada jornada antes de abrirla. Al abrir la primera jornada, se publica y congela el reglamento.";

  return (
    <section aria-labelledby={idTitulo} className="admin-configuracion-grupo">
      <h3 id={idTitulo}>Operación en vivo</h3>
      <p className={styles.itemMeta}>{descripcionOperacion}</p>

      {error && (
        <div className="admin-aviso" role="alert" style={{ marginTop: "0.75rem", flexDirection: "column", alignItems: "flex-start" }}>
          <p>{error}</p>
          {bloqueantes.length > 0 && (
            <ul>
              {bloqueantes.map((b, idx) => (
                <li key={idx}>{textoBloqueante(b)}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {aviso && <p role="status">{aviso}</p>}

      <div className={styles.cardList} style={{ marginTop: "1rem" }}>
        <article className={styles.itemCard}>
          <div className={styles.itemCardHeader}>
            <div>
              <h4 className={styles.itemTitle}>Estado de la edición</h4>
              <p className={styles.itemMeta}>{descripcionEstadoEdicion}</p>
            </div>
            <span className={estadoEdicionActual === "OPEN" ? styles.badgeOk : styles.badgeWarn}>
              {estadoEdicionActual === "OPEN" ? "Abierta" : estadoEdicionActual === "CLOSED" ? "Votación cerrada" : "En configuración"}
            </span>
          </div>
          {estadoEdicionActual === "CONFIGURING" && typeof api.abrirEdicion === "function" && (
            <div style={{ marginTop: "0.75rem" }}>
              <button type="button" disabled={enviando} onClick={() => setConfirmarEdicion(true)}>
                Abrir edición
              </button>
            </div>
          )}
        </article>

        <article className={styles.itemCard}>
          <h4 className={styles.itemTitle}>Jornadas de votación</h4>
          <p className={styles.itemMeta}>{descripcionJornadas}</p>
          {noches.length === 0 ? (
            <p className={styles.itemMeta}>Todavía no hay jornadas cargadas en esta edición.</p>
          ) : (
            <div className={styles.cardList} style={{ marginTop: "0.75rem" }}>
              {noches.map((noche) => {
                const puedeAbrir = !soloLectura && estadoEdicionActual === "OPEN"
                  && noche.estado === "DRAFT" && typeof api.abrirNoche === "function";
                const ordenAbierto = nocheOrdenAbiertaId === noche.id;
                const cantidadOrden = conteoOrdenPorNoche[noche.id];
                const faltaOrden = noche.tipo === "COMPETENCIA"
                  && typeof cantidadOrden === "number"
                  && cantidadOrden === 0;
                const faltaComisario = designacionesComisario !== null
                  && Object.prototype.hasOwnProperty.call(designacionesComisario, noche.id)
                  && !designacionesComisario[noche.id];
                const mostrarBotonOrden = puedeConsultarOrden
                  && (noche.tipo === "COMPETENCIA" || noche.estado !== "DRAFT");
                const idPanelOrden = `${idTitulo}-orden-${noche.id}`;

                return (
                  <div key={noche.id} className={styles.itemCard}>
                    <div className={styles.itemCardHeader}>
                      <div>
                        <strong>{noche.orden}. {noche.nombre}</strong>
                        <p className={styles.itemMeta}>
                          {formatearFechaNoche(noche.fecha)} · {TIPO_NOCHE[noche.tipo] ?? noche.tipo} · {ETIQUETA_NOCHE[noche.estado] ?? noche.estado}
                        </p>
                      </div>
                      <div className={styles.inlineActions}>
                        {faltaComisario && (
                          <span className={styles.badgeWarn}>Sin comisario designado</span>
                        )}
                        {noche.tipo === "COMPETENCIA" && typeof cantidadOrden === "number" && (
                          <span className={cantidadOrden > 0 ? styles.badgeOk : styles.badgeWarn}>
                            {cantidadOrden > 0
                              ? `Orden cargado (${cantidadOrden})`
                              : "Sin orden de pasada"}
                          </span>
                        )}
                        {mostrarBotonOrden && (
                          <button
                            type="button"
                            aria-expanded={ordenAbierto}
                            aria-controls={idPanelOrden}
                            aria-label={ordenAbierto
                              ? `Ocultar orden de ${noche.nombre}`
                              : `Orden de pasada de ${noche.nombre}`}
                            disabled={enviando}
                            onClick={() => setNocheOrdenAbiertaId((prev) => (prev === noche.id ? null : noche.id))}
                          >
                            {ordenAbierto
                              ? "Ocultar orden"
                              : !soloLectura && noche.estado === "DRAFT"
                                ? "Orden de pasada"
                                : "Ver orden"}
                          </button>
                        )}
                        {puedeAbrir && (
                          <button
                            type="button"
                            aria-label={`Abrir ${noche.nombre}`}
                            disabled={enviando || faltaOrden || faltaComisario}
                            title={faltaComisario
                              ? MENSAJE_BLOQUEANTE.comisario_sin_designar
                              : faltaOrden ? "Primero definí el orden de pasada de esta jornada." : undefined}
                            onClick={() => { setConfirmarSimultanea(false); setNocheAAbrir(noche); }}
                          >
                            Abrir jornada
                          </button>
                        )}
                      </div>
                    </div>

                    {ordenAbierto && (
                      <div id={idPanelOrden} className={styles.ordenInlineContainer}>
                        <PasoOrdenSalida
                          edicion={edicion}
                          noche={noche}
                          api={api}
                          soloLectura={soloLectura}
                          alGuardarOrden={manejarOrdenGuardado}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </article>
      </div>

      {confirmarEdicion && (
        <Modal
          title="Abrir edición"
          closeDisabled={enviando}
          onClose={() => { if (!enviando) setConfirmarEdicion(false); }}
        >
          <p>
            Vas a habilitar la operación de <strong>{edicion.nombre} {edicion.anio}</strong>. Todavía podés completar el reglamento y definir el orden de pasada de cada jornada antes de abrirla.
          </p>
          <button type="button" disabled={enviando} onClick={() => setConfirmarEdicion(false)}>Cancelar</button>{" "}
          <button type="button" disabled={enviando} onClick={confirmarAperturaEdicion}>
            {enviando ? "Abriendo…" : "Confirmar apertura"}
          </button>
        </Modal>
      )}

      {nocheAAbrir && (
        <Modal
          title="Abrir jornada para votación"
          closeDisabled={enviando}
          onClose={() => { if (!enviando) { setNocheAAbrir(null); setConfirmarSimultanea(false); } }}
        >
          <p>
            Vas a abrir <strong>{nocheAAbrir.nombre}</strong>. Al confirmar se congela el reglamento, el padrón y el orden de pasada de esta jornada, y se habilitan las planillas de los jurados asignados.
          </p>
          {requiereConfirmacionSimultanea && (
            <div className={styles.freezeBanner} role="alert" style={{ flexDirection: "column", alignItems: "flex-start" }}>
              <p style={{ margin: 0 }}>
                Atención: {otrasCompetitivasAbiertas.length === 1 ? "la jornada competitiva" : "las jornadas competitivas"}{" "}
                <strong>{otrasCompetitivasAbiertas.map((n) => n.nombre).join(", ")}</strong>{" "}
                {otrasCompetitivasAbiertas.length === 1 ? "permanece abierta" : "permanecen abiertas"}.
              </p>
              <label htmlFor={`${idTitulo}-confirmar-simultanea`} style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <input
                  id={`${idTitulo}-confirmar-simultanea`}
                  name="confirmarAperturaSimultanea"
                  type="checkbox"
                  checked={confirmarSimultanea}
                  disabled={enviando}
                  onChange={(e) => setConfirmarSimultanea(e.target.checked)}
                />
                <span>Confirmo abrir esta jornada mientras otra sigue abierta</span>
              </label>
            </div>
          )}
          <button type="button" disabled={enviando} onClick={() => { setNocheAAbrir(null); setConfirmarSimultanea(false); }}>Cancelar</button>{" "}
          <button type="button" disabled={enviando || (requiereConfirmacionSimultanea && !confirmarSimultanea)} onClick={confirmarAperturaNoche}>
            {enviando ? "Abriendo…" : "Confirmar apertura de jornada"}
          </button>
        </Modal>
      )}
    </section>
  );
}
