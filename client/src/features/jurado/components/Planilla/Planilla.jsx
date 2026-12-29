import { useEffect, useMemo, useRef, useState } from "react";
import { esErrorTransitorioHttp } from "../../../../shared/api/http.js";
import { Modal } from "../../../../components/Modal/Modal.jsx";
import { useTema } from "../../../../shared/theme/ThemeProvider.jsx";
import { variablesEstiloComparsa } from "../../../../shared/theme/paleta-comparsa.js";
import {
  bloquearBorradorParaTraspaso, borradorVacio, cacheOfflinePorDefecto, claveCachePlanilla, confirmar, esTraspaso, guardarAcuseTraspaso,
  notas, olvidarAccesoJurado, permiteNoPresentadoEnFila, planillaCompleta, puntuar, sePuedeVincularBorrador, vincularBorrador,
} from "../../utils/planilla-local.js";
import { RecepcionPlanilla } from "../RecepcionPlanilla/RecepcionPlanilla.jsx";
import styles from "../PanelJurado/PanelJurado.module.css";

import { textoParticipante, textoRepresentacion } from "../../utils/formateadores.js";
import { ordenarFilasPorParticipante } from "../../utils/ordenar-filas.js";
import { esLogoDataUrlSeguro } from "../../../../shared/utils/logo-comparsa.js";
import { IconoCheck, IconoPendiente, IconoAlerta, IconoTraspaso } from "../IconosJurado/IconosJurado.jsx";

function formatearFechaSimple(iso) {
  if (!iso || !Number.isFinite(Date.parse(iso))) return null;
  try {
    return new Date(iso).toLocaleString("es-AR", {
      day: "2-digit", month: "2-digit", year: "numeric",
      hour: "2-digit", minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function LogoComparsa({ src, size = "md", ringColor = null }) {
  if (!esLogoDataUrlSeguro(src)) return null;
  const esChico = size === "sm";
  return (
    <img
      src={src}
      alt=""
      className={`${esChico ? styles.comparsaLogoSm : styles.comparsaLogoMd} ${esChico && ringColor ? styles.comparsaLogoRing : ""}`}
      style={esChico && ringColor ? { borderColor: ringColor } : undefined}
    />
  );
}

function etiquetaRubro(rubro) {
  return rubro?.padreNombre ? `${rubro.padreNombre} › ${rubro.nombre}` : rubro?.nombre ?? "";
}

function etiquetaSujetoEnGrupo(fila, conteoPorRubro) {
  return textoParticipante(fila.rubro.nombre, fila.sujeto.comparsa.nombre, fila.sujeto.nombre)
    ?? (conteoPorRubro?.get(fila.rubro.id) > 1 ? (fila.sujeto.nombre?.trim() || null) : null);
}

export function Planilla({
  api,
  juradoId,
  contexto,
  guardar,
  cacheOffline = cacheOfflinePorDefecto,
  estadoSesion = "autorizada",
  cicloConexion = 0,
  onVolver,
  onCambioEstado,
  onCambioModoOffline,
  onPlanillaRecibida,
  onSesionInvalida,
  onSolicitarRevalidacion,
  onReautenticar,
}) {
  const { asignacionId } = contexto;
  const { esOscuro } = useTema();
  const [carga, setCarga] = useState(null);
  const [error, setError] = useState("");
  const [sesionExpirada, setSesionExpirada] = useState(false);
  const [modoOffline, setModoOffline] = useState(false);
  useEffect(() => {
    onCambioModoOffline?.(modoOffline);
    return () => {
      onCambioModoOffline?.(false);
    };
  }, [modoOffline, onCambioModoOffline]);
  const [escriturasActivas, setEscriturasActivas] = useState(0);
  const [revisar, setRevisar] = useState(false);
  const [verResumen, setVerResumen] = useState(false);
  const [prepararTraspaso, setPrepararTraspaso] = useState(false);
  const [votoPendiente, setVotoPendiente] = useState(null);
  const [ultimoVoto, setUltimoVoto] = useState(null);
  const [comparsaActiva, setComparsaActiva] = useState(null);
  const [filaActivaId, setFilaActivaId] = useState(null);
  const canal = useRef(null);
  const ultimoAvanceEnviadoRef = useRef("");
  const avancePendienteRef = useRef(null);
  const cicloAplicadoRef = useRef(cicloConexion);
  const escribiendo = escriturasActivas > 0;

  useEffect(() => {
    let vigente = true;
    const clave = [juradoId, asignacionId];
    let autorizado = false;
    // El mensaje no transporta votos ni autoriza una lectura.
    const avisos = typeof BroadcastChannel === "function"
      ? new BroadcastChannel("carnavales-planillas") : null;
    canal.current = avisos;

    async function actualizarLocal() {
      try {
        const local = await guardar(clave, (actual) => actual);
        if (!vigente || !local) return;
        const sincronizable = local.estado === "pendiente"
          || local.estado === "recibida"
          || local.estado === "borrador"
          || esTraspaso(local);
        if (sincronizable) {
          setCarga((previa) => {
            if (!previa || previa.local.estado === "recibida") return previa;
            const actual = previa.local;
            // IndexedDB devuelve otra instancia incluso si no cambió nada.
            if (
              actual.estado === local.estado
              && actual.operationId === local.operationId
              && actual.conflicto === local.conflicto
              && actual.versionId === local.versionId
              && JSON.stringify(actual.puntajes ?? {}) === JSON.stringify(local.puntajes ?? {})
            ) {
              return previa;
            }
            return { ...previa, local };
          });
        }
      } catch {
        if (vigente) setError("No se pudo consultar el guardado de este dispositivo.");
      }
    }
    if (avisos) {
      avisos.onmessage = ({ data }) => {
        if (autorizado && data?.[0] === juradoId && data?.[1] === asignacionId) void actualizarLocal();
      };
    }
    function alVolver() {
      if (autorizado && document.visibilityState === "visible") void actualizarLocal();
    }
    document.addEventListener("visibilitychange", alVolver);

    let acuseConocido = contexto.acuse;
    async function cargarDesdeCache() {
      try {
        const cache = typeof cacheOffline?.leer === "function"
          ? await cacheOffline.leer(claveCachePlanilla(juradoId, asignacionId))
          : null;
        const local = await guardar(clave, (actual) => actual);
        const dispositivoGuardado = await guardar([...clave, "dispositivo"], (actual) => actual);
        if (!vigente) return false;
        if (cache?.planilla?.asignacionId === asignacionId && Array.isArray(cache.planilla.filas)) {
          setModoOffline(true);
          setCarga({
            planilla: { ...cache.planilla, acuse: acuseConocido ?? cache.planilla.acuse },
            local: local ?? borradorVacio,
            dispositivoId: dispositivoGuardado ?? cache.dispositivoId,
          });
          autorizado = true;
          return true;
        }
      } catch {
        // Sin copia local utilizable, se reporta el fallo de apertura.
      }
      return false;
    }

    async function cargar() {
      try {
        const { ok, status, cuerpo } = await api.obtenerPlanillaJurado(asignacionId);
        if (!vigente) return;
        if (!ok && esErrorTransitorioHttp(status)) {
          if (await cargarDesdeCache()) return;
          if (vigente) setError("No se pudo abrir la planilla. Revisá la conexión y el almacenamiento del dispositivo.");
          return;
        }
        if (!ok && status === 401) {
          olvidarAccesoJurado();
          setSesionExpirada(true);
          setError("Tu sesión venció. Volvé a iniciar sesión para abrir la planilla.");
          onSesionInvalida?.();
          return;
        }
        if (!ok || cuerpo?.asignacionId !== asignacionId || !Array.isArray(cuerpo.filas)) {
          setError("No se pudo abrir la planilla. Revisá la conexión y el almacenamiento del dispositivo.");
          return;
        }
        acuseConocido = cuerpo.acuse ?? acuseConocido;
        const local = await guardar(clave, (actual) => actual);
        if (!vigente) return;
        let planilla = { ...cuerpo, acuse: acuseConocido };
        let dispositivoId;
        if (acuseConocido && cuerpo.requiereDispositivo && local?.estado === "pendiente") {
          dispositivoId = await guardar([...clave, "dispositivo"], actual => actual);
          if (!vigente) return;
        } else if (!acuseConocido && cuerpo.requiereDispositivo && cuerpo.noche.estado === "OPEN" && cuerpo.filas.length
          && local?.estado !== "recibida") {
          dispositivoId = await guardar([...clave, "dispositivo"], (actual) => actual ?? crypto.randomUUID());
          if (!vigente) return;
          const reclamo = esTraspaso(local) ? null : await api.abrirEdicionPlanillaJurado(asignacionId, dispositivoId);
          if (!vigente) return;
          if (reclamo?.status === 401) {
            olvidarAccesoJurado();
            setSesionExpirada(true);
            setError("Tu sesión venció. Volvé a iniciar sesión para abrir la planilla.");
            onSesionInvalida?.();
            return;
          }
          if (reclamo?.status === 409 && reclamo.cuerpo?.error === "dispositivo_no_autorizado") {
            setError("Esta planilla ya se abrió para editar en otro dispositivo.");
            return;
          }
          if (reclamo && !reclamo.ok && esErrorTransitorioHttp(reclamo.status)) {
            if (await cargarDesdeCache()) return;
            if (vigente) setError("No se pudo abrir la planilla. Revisá la conexión y el almacenamiento del dispositivo.");
            return;
          }
          if (reclamo) {
            if (!reclamo.ok || reclamo.cuerpo?.asignacionId !== asignacionId
              || !reclamo.cuerpo.recepcionHabilitada || !Array.isArray(reclamo.cuerpo.filas)) {
              setError("No se pudo abrir la planilla. Revisá la conexión y el almacenamiento del dispositivo.");
              return;
            }
            planilla = reclamo.cuerpo;
          }
        }
        if (typeof cacheOffline?.escribir === "function") {
          try {
            await cacheOffline.escribir(claveCachePlanilla(juradoId, asignacionId), { planilla, dispositivoId });
          } catch {
            // El caché offline no debe impedir mostrar la planilla obtenida en línea.
          }
        }
        if (vigente) {
          setModoOffline(false);
          setSesionExpirada(false);
          setCarga({ planilla, local: local ?? borradorVacio, dispositivoId });
          autorizado = true;
        }
      } catch {
        if (!vigente) return;
        if (await cargarDesdeCache()) return;
        if (vigente) setError("No se pudo abrir la planilla. Revisá la conexión y el almacenamiento del dispositivo.");
      }
    }
    cargar();
    return () => {
      vigente = false;
      avisos?.close();
      canal.current = null;
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [api, asignacionId, cacheOffline, contexto.acuse, guardar, juradoId, onSesionInvalida]);

  useEffect(() => {
    if (estadoSesion !== "autorizada" || cicloConexion <= cicloAplicadoRef.current) return undefined;
    cicloAplicadoRef.current = cicloConexion;
    if (!modoOffline || !carga) return undefined;
    let vigente = true;
    const clave = [juradoId, asignacionId];
    async function refrescarPlanilla() {
      try {
        const { ok, status, cuerpo } = await api.obtenerPlanillaJurado(asignacionId);
        if (!vigente) return;
        if (!ok && esErrorTransitorioHttp(status)) return;
        if (!ok && status === 401) {
          olvidarAccesoJurado();
          setSesionExpirada(true);
          setError("Tu sesión venció. Volvé a iniciar sesión para abrir la planilla.");
          onSesionInvalida?.();
          return;
        }
        if (!ok || cuerpo?.asignacionId !== asignacionId || !Array.isArray(cuerpo.filas)) return;
        const local = await guardar(clave, (actual) => actual);
        if (!vigente) return;
        const acuseConocido = cuerpo.acuse ?? contexto.acuse;
        let planilla = { ...cuerpo, acuse: acuseConocido };
        let dispositivoId = carga.dispositivoId;
        if (!acuseConocido && cuerpo.requiereDispositivo && cuerpo.noche.estado === "OPEN" && cuerpo.filas.length
          && local?.estado !== "recibida" && !esTraspaso(local)) {
          dispositivoId = await guardar([...clave, "dispositivo"], (actual) => actual ?? crypto.randomUUID());
          if (!vigente) return;
          const reclamo = await api.abrirEdicionPlanillaJurado(asignacionId, dispositivoId);
          if (!vigente) return;
          if (reclamo?.status === 401) {
            olvidarAccesoJurado();
            setSesionExpirada(true);
            setError("Tu sesión venció. Volvé a iniciar sesión para abrir la planilla.");
            onSesionInvalida?.();
            return;
          }
          if (reclamo?.status === 409 && reclamo.cuerpo?.error === "dispositivo_no_autorizado") {
            setCarga(null);
            setModoOffline(false);
            setError("Esta planilla ya se abrió para editar en otro dispositivo.");
            return;
          }
          if (reclamo && !reclamo.ok && esErrorTransitorioHttp(reclamo.status)) return;
          if (!reclamo?.ok || reclamo.cuerpo?.asignacionId !== asignacionId
            || !reclamo.cuerpo.recepcionHabilitada || !Array.isArray(reclamo.cuerpo.filas)) return;
          planilla = reclamo.cuerpo;
        }
        if (typeof cacheOffline?.escribir === "function") {
          try {
            await cacheOffline.escribir(claveCachePlanilla(juradoId, asignacionId), { planilla, dispositivoId });
          } catch {
            // El caché offline no debe impedir actualizar la planilla obtenida en línea.
          }
        }
        if (!vigente) return;
        setModoOffline(false);
        setSesionExpirada(false);
        setCarga((previa) => {
          if (!previa) return previa;
          return {
            planilla,
            local: previa.local.estado === "recibida" ? previa.local : (local ?? previa.local),
            dispositivoId: dispositivoId ?? previa.dispositivoId,
          };
        });
      } catch {
        // Ante error de red se conserva el modo offline y la copia local intacta.
      }
    }
    void refrescarPlanilla();
    return () => { vigente = false; };
  }, [api, asignacionId, cacheOffline, carga, cicloConexion, contexto.acuse, estadoSesion, guardar, juradoId, modoOffline, onSesionInvalida]);

  const acuse = carga?.planilla.acuse;
  const recibida = carga?.local.estado === "recibida" || (acuse && carga.local.estado === "borrador");
  const conflicto = acuse && carga.local.estado === "pendiente" && acuse.operationId !== carga.local.operationId;
  const estadoBarra = !carga ? "Cargando…"
    : conflicto ? "Conflicto de recepción"
    : recibida ? "Recibida oficialmente"
    : esTraspaso(carga.local) ? "Traspaso en curso"
    : carga.local.estado === "pendiente" ? "Pendiente de recepción"
    : carga.planilla.noche.estado !== "OPEN" ? "Noche no abierta"
    : "Planilla abierta";

  useEffect(() => {
    onCambioEstado(estadoBarra);
  }, [estadoBarra, onCambioEstado]);

  const puedeReportarAvance = Boolean(
    carga
    && estadoSesion === "autorizada"
    && !acuse
    && carga.local.estado === "borrador"
    && carga.planilla.noche.estado === "OPEN"
    && carga.planilla.recepcionHabilitada
    && carga.planilla.versionId
    && (!carga.local.versionId || carga.local.versionId === carga.planilla.versionId)
    && (!carga.planilla.requiereDispositivo || carga.dispositivoId)
    && typeof api?.reportarAvancePlanillaJurado === "function",
  );

  let claveAvance = "";
  const filaIdsResueltas = useMemo(() => {
    if (!puedeReportarAvance || !carga) return [];
    const rubrosPadreAvance = new Set(carga.planilla.filas.map(({ rubro }) => rubro.padreId).filter(Boolean));
    const heredadasAvance = new Set(carga.planilla.filasHeredadas ?? []);
    return carga.planilla.filas
      .filter(({ id, evaluable, rubro }) => evaluable && !heredadasAvance.has(id) && !rubrosPadreAvance.has(rubro.id))
      .map(({ id }) => id)
      .filter((id) => {
        const valor = carga.local.puntajes?.[id];
        return valor === 0 || notas.includes(valor);
      })
      .sort();
  }, [carga, puedeReportarAvance]);
  if (puedeReportarAvance) {
    claveAvance = `${asignacionId}:${carga.planilla.versionId}:${carga.dispositivoId ?? ""}:${filaIdsResueltas.join(",")}`;
  }

  useEffect(() => {
    if (!puedeReportarAvance || !claveAvance) {
      avancePendienteRef.current = null;
      return undefined;
    }
    if (ultimoAvanceEnviadoRef.current === claveAvance) return undefined;

    const cuerpo = {
      versionId: carga.planilla.versionId,
      filaIdsResueltas,
      ...(carga.dispositivoId ? { dispositivoId: carga.dispositivoId } : {}),
    };
    avancePendienteRef.current = { clave: claveAvance, cuerpo };

    let vigente = true;
    const enviar = async () => {
      if (!vigente || ultimoAvanceEnviadoRef.current === claveAvance) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      try {
        const { ok } = await api.reportarAvancePlanillaJurado(asignacionId, cuerpo);
        if (vigente && ok) {
          ultimoAvanceEnviadoRef.current = claveAvance;
          if (avancePendienteRef.current?.clave === claveAvance) {
            avancePendienteRef.current = null;
          }
        }
      } catch {
        // Telemetría no bloqueante: ante corte de red el borrador local sigue intacto.
      }
    };

    const temporizador = setTimeout(() => { void enviar(); }, 1_500);

    return () => {
      vigente = false;
      clearTimeout(temporizador);
    };
  }, [api, asignacionId, carga, cicloConexion, claveAvance, estadoSesion, filaIdsResueltas, puedeReportarAvance]);

  async function guardarCambio(cambiar, esConfirmacion = false) {
    setEscriturasActivas((n) => n + 1);
    setError("");
    try {
      const clave = [juradoId, asignacionId];
      const local = await guardar(clave, cambiar);
      setCarga((previa) => (previa.local.estado === "borrador" ? { ...previa, local } : previa));
      if (local) canal.current?.postMessage(clave);
      if (esConfirmacion && local?.estado !== "pendiente") {
        setRevisar(false);
        setError("La planilla cambió en otra pestaña. Revisá los puntajes antes de confirmar.");
      }
      return local;
    } catch {
      setError("No se pudo guardar en este dispositivo. Volvé a intentarlo.");
      return null;
    } finally {
      setEscriturasActivas((n) => Math.max(0, n - 1));
    }
  }

  async function guardarTraspaso(preparar) {
    if (!preparar && estadoSesion !== "autorizada") {
      if (estadoSesion === "error_red" || estadoSesion === "sin_conexion") {
        setError("Verificá tu conexión y sesión antes de reintentar guardar el borrador.");
        void onSolicitarRevalidacion?.();
      }
      return;
    }
    const clave = [juradoId, asignacionId];
    setEscriturasActivas((n) => n + 1);
    setError("");
    try {
      const local = await guardar(clave, preparar ?? ((actual) => actual));
      if (!local) throw new Error();
      setCarga((previa) => ({ ...previa, local }));
      setPrepararTraspaso(false);
      if (preparar && local.estado === "borrador") {
        setError("La planilla cambió en otra pestaña. Revisá los puntajes antes de preparar el traspaso.");
        return;
      }
      if (local.estado !== "traspaso_pendiente") return;
      canal.current?.postMessage(clave);
      const { operationId, versionId, puntajes } = local;
      const { ok, status, cuerpo } = await api.congelarBorradorTraspaso(asignacionId, {
        operationId,
        versionId,
        dispositivoId: carga.dispositivoId,
        puntajes: Object.entries(puntajes).map(([filaId, valor]) => ({ filaId, valor, noPresentado: valor === 0 })),
      });
      if (status === 401) {
        olvidarAccesoJurado();
        setSesionExpirada(true);
        setError("Tu sesión venció. Volvé a iniciar sesión para guardar el borrador del traspaso.");
        onSesionInvalida?.();
        return;
      }
      if (!ok || cuerpo?.estado !== "BORRADOR_CONGELADO" || cuerpo.asignacionId !== asignacionId
        || cuerpo.operationId !== operationId
        || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(cuerpo.confirmacionId ?? "")) throw new Error();
      const confirmado = await api.confirmarAcuseTraspaso(asignacionId, {
        operationId,
        dispositivoId: carga.dispositivoId,
        confirmacionId: cuerpo.confirmacionId,
      });
      if (confirmado.status === 401) {
        olvidarAccesoJurado();
        setSesionExpirada(true);
        setError("Tu sesión venció. Volvé a iniciar sesión para guardar el borrador del traspaso.");
        onSesionInvalida?.();
        return;
      }
      if (!confirmado.ok || confirmado.cuerpo?.estado !== "TRASPASO_CONFIRMADO"
        || confirmado.cuerpo.asignacionId !== asignacionId || confirmado.cuerpo.operationId !== operationId) throw new Error();
      const siguiente = await guardar(clave, (actual) => guardarAcuseTraspaso(actual, operationId));
      setCarga((previa) => ({ ...previa, local: siguiente }));
      canal.current?.postMessage(clave);
    } catch {
      setError("No se pudo guardar el borrador para el traspaso. Volvé a intentarlo con conexión.");
    } finally {
      setEscriturasActivas((n) => Math.max(0, n - 1));
    }
  }

  if (!carga) {
    return (
      <div className={styles.stateCard}>
        <button type="button" className={styles.linkBtn} onClick={onVolver}>← Volver a las asignaciones</button>
        <h2 id="titulo-planilla" className={styles.stateHeading}>
          {contexto.noche.nombre} · {contexto.especialidad.nombre}
        </h2>
        {error ? (
          <p role="alert" className={`${styles.banner} ${styles.bannerAlert}`}>
            {sesionExpirada ? "Tu sesión venció. Volvé a iniciar sesión para abrir la planilla." : error}
          </p>
        ) : (
          <p role="status" className={styles.stateCopy}>Cargando planilla…</p>
        )}
        {sesionExpirada && onReautenticar ? (
          <button type="button" className={styles.btnPrimary} onClick={() => void onReautenticar()}>
            Volver a iniciar sesión
          </button>
        ) : null}
      </div>
    );
  }

  const { planilla, local, dispositivoId } = carga;

  // Estado 1: Recibida oficialmente por el servidor
  if (conflicto) {
    return (
      <article className={styles.stateCard}>
        <h2 id="titulo-planilla">Conflicto de recepción</h2>
        <p role="alert">El servidor recibió otra operación. La copia pendiente sigue bloqueada en este dispositivo y no se enviará.</p>
        <button type="button" className={styles.btnPrimary} onClick={() => onVolver(acuse)}>Volver a las asignaciones</button>
      </article>
    );
  }
  if (recibida) {
    const comprobante = acuse ?? {
      estado: "RECIBIDA", asignacionId, operationId: local.operationId, recibidaEn: local.recibidaEn,
    };
    const fechaRegistro = formatearFechaSimple(comprobante.recibidaEn);
    return (
      <div className={styles.receiptWrap}>
        <article className={styles.receiptCard}>
          <div className={`${styles.receiptEmblem} ${styles.receiptEmblemSuccess}`} aria-hidden="true">
            <IconoCheck size={30} />
          </div>
          <h2 id="titulo-planilla" className={styles.receiptTitle}>
            Planilla recibida
          </h2>
          <p className={styles.receiptContext}>
            {planilla.noche.nombre} · {planilla.especialidad.nombre}
          </p>
          <p role="status" className={styles.receiptMessage}>
            Tus puntuaciones quedaron registradas y no se pueden modificar.
          </p>
          {fechaRegistro ? (
            <p className={styles.receiptTimestamp}>
              Registrada el {fechaRegistro}
            </p>
          ) : null}
          <div className={styles.receiptActions}>
            <button type="button" className={styles.btnPrimary} onClick={() => onVolver(comprobante)}>
              Volver a las asignaciones
            </button>
          </div>
        </article>
      </div>
    );
  }

  // Estado 2: Traspaso a suplente (mantiene el mismo diseño nuevo!)
  if (esTraspaso(local)) {
    const guardado = local.estado === "traspaso_guardado";
    const traspasoSinConexion = !guardado && (modoOffline || estadoSesion === "sin_conexion" || estadoSesion === "error_red");
    return (
      <article className={`${styles.stateCard} ${guardado ? styles.stateCardAccent : styles.stateCardWarning}`}>
        <div className={styles.stateHeader}>
          <div className={styles.stateHeadingGroup} style={{ color: guardado ? "var(--color-jurado-accent)" : "var(--color-jurado-warning)" }}>
            <IconoTraspaso size={26} />
            <h2 id="titulo-planilla" className={styles.stateHeading}>
              {planilla.noche.nombre} · {planilla.especialidad.nombre}
            </h2>
          </div>
          <span className={`${styles.badge} ${guardado ? styles.badgeAccent : styles.badgeWarning}`}>
            {guardado ? "Borrador congelado" : "Traspaso pendiente"}
          </span>
        </div>
        <p role="status" className={styles.stateCopy}>
          {guardado
            ? "Borrador guardado en el servidor. La planilla quedó bloqueada."
            : "Borrador pendiente de guardar para el traspaso."}
        </p>
        {traspasoSinConexion ? (
          <p role="status" className={`${styles.banner} ${styles.bannerWarning}`}>
            El borrador está bloqueado para el traspaso. Cuando recuperes la conexión, selecciona “Reintentar guardar borrador”.
          </p>
        ) : null}

        {error ? <p role="alert" className={`${styles.banner} ${styles.bannerAlert}`}>{error}</p> : null}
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
          {!guardado ? (
            <button
              type="button"
              className={sesionExpirada && onReautenticar ? styles.btnSecondary : styles.btnPrimary}
              disabled={escribiendo || !dispositivoId || estadoSesion === "validando"}
              onClick={() => void guardarTraspaso()}
            >
              Reintentar guardar borrador
            </button>
          ) : null}
          <button type="button" className={styles.btnSecondary} onClick={onVolver}>
            Volver a las asignaciones
          </button>
        </div>
      </article>
    );
  }

  // Estado 3: Confirmada localmente, pendiente de recepción oficial (mantiene el mismo diseño nuevo!)
  if (local.estado === "pendiente") {
    return (
      <>
        <h2 id="titulo-planilla" className={styles.legendSrOnly}>
          {planilla.noche.nombre} · {planilla.especialidad.nombre}
        </h2>
        <RecepcionPlanilla
          api={api}
          guardar={guardar}
          juradoId={juradoId}
          planilla={planilla}
          local={local}
          setCarga={setCarga}
          dispositivoId={dispositivoId}
          estadoSesion={estadoSesion}
          cicloConexion={cicloConexion}
          onVolver={() => onVolver(acuse)}
          onPlanillaRecibida={onPlanillaRecibida}
          onSesionInvalida={onSesionInvalida}
          onSolicitarRevalidacion={onSolicitarRevalidacion}
          onReautenticar={onReautenticar}
        />
      </>
    );
  }

  // Estado 4: Noche no abierta
  if (planilla.noche.estado !== "OPEN") {
    return (
      <article className={styles.stateCard}>
        <div className={styles.stateHeader}>
          <h2 id="titulo-planilla" className={styles.stateHeading}>
            {planilla.noche.nombre} · {planilla.especialidad.nombre}
          </h2>
          <span className={`${styles.badge} ${styles.badgeNeutral}`}>Solo lectura</span>
        </div>
        <p className={styles.stateCopy}>
          {planilla.noche.estado === "SUSPENDED"
            ? "Jornada suspendida (no computable). No admite nuevas puntuaciones."
            : "La noche no está abierta para puntuar."}
        </p>
        <div className={styles.stateActions}>
          <button type="button" className={styles.btnSecondary} onClick={onVolver}>
            Volver a las asignaciones
          </button>
        </div>
      </article>
    );
  }

  // Estado 5: Noche histórica / versión no verificable
  if (!planilla.recepcionHabilitada || !planilla.versionId || (local.versionId && local.versionId !== planilla.versionId)) {
    return (
      <article className={styles.stateCard}>
        <div className={styles.stateHeader}>
          <h2 id="titulo-planilla" className={styles.stateHeading}>
            {planilla.noche.nombre} · {planilla.especialidad.nombre}
          </h2>
          <span className={`${styles.badge} ${styles.badgeNeutral}`}>Solo consulta</span>
        </div>
        <p className={styles.stateCopy}>
          Esta planilla no tiene una versión verificable para enviarse. No se modificaron los datos locales.
        </p>
        <ul className={styles.historicalList}>
          {planilla.filas.map(({ id, rubro, sujeto }) => (
            <li key={id} className={styles.historicalItem}>
              {etiquetaRubro(rubro)} · {sujeto.nombre ?? sujeto.comparsa.nombre}
            </li>
          ))}
        </ul>
        <div className={styles.stateActions}>
          <button type="button" className={styles.btnSecondary} onClick={onVolver}>
            Volver a las asignaciones
          </button>
        </div>
      </article>
    );
  }

  // Estado 6: Evaluación activa (borrador local editable)
  const rubrosPadre = new Set(planilla.filas.map(({ rubro }) => rubro.padreId).filter(Boolean));
  const heredadas = new Set(planilla.filasHeredadas ?? []);
  const requeridas = new Set(
    planilla.filas
      .filter(({ id, evaluable, rubro }) => evaluable && !heredadas.has(id) && !rubrosPadre.has(rubro.id))
      .map(({ id }) => id),
  );
  const completa = planillaCompleta(planilla.filas, requeridas, local.puntajes);
  const anteriorSinVersion = local !== borradorVacio && !local.versionId;
  const puedeVincular = anteriorSinVersion && sePuedeVincularBorrador(local, requeridas, planilla.filas);
  const camposDeshabilitados = revisar || anteriorSinVersion || prepararTraspaso || Boolean(votoPendiente);

  // Agrupación por comparsa conservando el orden de la planilla
  const comparsaCatalogo = new Map((planilla.comparsas ?? []).map((c) => [c.id, c]));
  const comparsasOrdenadas = [];
  const comparsaMapa = new Map();
  for (const filaActual of planilla.filas) {
    const nombreComparsa = filaActual.sujeto.comparsa.nombre;
    const comparsaCatalogada = comparsaCatalogo.get(filaActual.sujeto.comparsa.id);
    if (!comparsaMapa.has(nombreComparsa)) {
      const grupo = {
        nombre: nombreComparsa,
        logoDataUrl: comparsaCatalogada?.logoDataUrl ?? filaActual.sujeto.comparsa.logoDataUrl ?? null,
        colorPrimario: comparsaCatalogada?.colorPrimario ?? filaActual.sujeto.comparsa.colorPrimario ?? null,
        ordenDesfilePersonalizado: Boolean(comparsaCatalogada?.ordenDesfilePersonalizado),
        filas: [],
        conteoPorRubro: new Map(),
        requeridas: 0,
        completadas: 0,
      };
      comparsaMapa.set(nombreComparsa, grupo);
      comparsasOrdenadas.push(grupo);
    }
    const grupo = comparsaMapa.get(nombreComparsa);
    grupo.filas.push(filaActual);
    grupo.conteoPorRubro.set(filaActual.rubro.id, (grupo.conteoPorRubro.get(filaActual.rubro.id) ?? 0) + 1);
    if (requeridas.has(filaActual.id)) {
      grupo.requeridas += 1;
      const v = local.puntajes[filaActual.id];
      if (v === 0 || notas.includes(v)) grupo.completadas += 1;
    }
  }
  for (const grupo of comparsasOrdenadas) {
    grupo.filas = ordenarFilasPorParticipante(grupo.filas, {
      soloPersonas: grupo.ordenDesfilePersonalizado,
    });
  }

  const totalRequeridas = requeridas.size;
  const totalCompletadas = [...requeridas].filter((id) => {
    const v = local.puntajes[id];
    return v === 0 || notas.includes(v);
  }).length;
  const faltantes = totalRequeridas - totalCompletadas;

  const comparsaSeleccionada = comparsasOrdenadas.find((g) => g.nombre === comparsaActiva) ?? comparsasOrdenadas[0] ?? null;
  const estiloComparsaActiva = variablesEstiloComparsa(comparsaSeleccionada?.colorPrimario, { oscuro: esOscuro });
  const tieneColorComparsa = Boolean(estiloComparsaActiva["--comparsa-header-bg"]);
  const filasDeComparsa = comparsaSeleccionada?.filas ?? [];
  const indiceFilaActual = Math.max(0, filasDeComparsa.findIndex((f) => f.id === filaActivaId));
  const filaActual = filasDeComparsa[indiceFilaActual] ?? null;

  const comparsaCompleta = Boolean(
    comparsaSeleccionada
    && comparsaSeleccionada.requeridas > 0
    && comparsaSeleccionada.completadas === comparsaSeleccionada.requeridas,
  );
  const siguienteComparsaPendiente = comparsasOrdenadas.find(
    (g) => g.nombre !== comparsaSeleccionada?.nombre && g.completadas < g.requeridas,
  ) ?? null;
  const comparsasPendientes = comparsasOrdenadas
    .filter((g) => g.completadas < g.requeridas)
    .map((g) => g.nombre);

  const primeraPendiente = planilla.filas.find(({ id }) => {
    if (!requeridas.has(id)) return false;
    const v = local.puntajes[id];
    return !(v === 0 || notas.includes(v));
  });

  function seleccionarComparsa(nombreComparsa) {
    setVerResumen(false);
    setUltimoVoto(null);
    setComparsaActiva(nombreComparsa);
    const grupo = comparsasOrdenadas.find((g) => g.nombre === nombreComparsa);
    if (!grupo) return;
    const pendienteEnGrupo = grupo.filas.find(({ id }) => {
      if (!requeridas.has(id)) return false;
      const v = local.puntajes[id];
      return !(v === 0 || notas.includes(v));
    });
    setFilaActivaId((pendienteEnGrupo ?? grupo.filas[0])?.id ?? null);
  }

  function irAFila(id, comparsaNombre) {
    setVerResumen(false);
    setUltimoVoto(null);
    if (comparsaNombre) setComparsaActiva(comparsaNombre);
    setFilaActivaId(id);
  }

  function irAlAnterior() {
    if (indiceFilaActual > 0) {
      setUltimoVoto(null);
      setFilaActivaId(filasDeComparsa[indiceFilaActual - 1].id);
    }
  }

  function irAlSiguiente() {
    setUltimoVoto(null);
    if (indiceFilaActual < filasDeComparsa.length - 1) {
      setFilaActivaId(filasDeComparsa[indiceFilaActual + 1].id);
      return;
    }
    const idxComparsa = comparsasOrdenadas.findIndex((g) => g.nombre === comparsaSeleccionada?.nombre);
    if (idxComparsa >= 0 && idxComparsa < comparsasOrdenadas.length - 1) {
      seleccionarComparsa(comparsasOrdenadas[idxComparsa + 1].nombre);
    }
  }

  async function confirmarVotoIndividual() {
    if (!votoPendiente || escribiendo) return;
    const seleccionado = votoPendiente;
    const filaSeleccionada = planilla.filas.find((f) => f.id === seleccionado.id);
    const resultado = await guardarCambio((actual) => puntuar(
      actual,
      planilla.versionId,
      requeridas,
      seleccionado.id,
      seleccionado.valor,
      { permiteNoPresentado: permiteNoPresentadoEnFila(filaSeleccionada) },
    ));
    setVotoPendiente(null);
    if (!resultado || resultado.estado !== "borrador") return;
    if (resultado.puntajes?.[seleccionado.id] !== seleccionado.valor) {
      setError("Este ítem ya tenía una votación registrada en otra pestaña. Se conservó la decisión previa.");
      return;
    }

    setUltimoVoto({ comparsa: seleccionado.comparsa, rubro: seleccionado.rubro, valor: seleccionado.valor });
  }

  return (
    <>
      <div className={styles.pageHeader}>
        <div>
          <button type="button" className={styles.linkBtn} onClick={onVolver}>
            ← Volver a las asignaciones
          </button>
          <h2 id="titulo-planilla" className={styles.pageTitle}>
            {verResumen ? "Revisá tu planilla" : "Evaluación"}
          </h2>
          <p className={styles.pageSubtitle}>
            {verResumen
              ? "El cierre incluye todas las comparsas de esta planilla. No se cierra una sola comparsa."
              : "Podés puntuar y confirmar esta planilla sin conexión; las puntuaciones se guardan en este dispositivo y se envían al recuperar conexión."}
          </p>
          <p className={styles.pageSubtitle}>
            Escala {planilla.escala?.minimo ?? 1} a {planilla.escala?.maximo ?? 5} · 0 = No se presentó
            {requeridas.size > 0
              ? ` · ${requeridas.size} ${requeridas.size === 1 ? "criterio asignado" : "criterios asignados"}`
              : ""}
          </p>
        </div>

        <div className={styles.footerActions}>
          {planilla.filas.length > 0 ? (
            <button
              type="button"
              className={styles.btnSecondary}
              onClick={() => setVerResumen((anterior) => !anterior)}
            >
              {verResumen ? "Volver a puntuar" : "Revisar planilla"}
            </button>
          ) : null}
          {dispositivoId && !anteriorSinVersion && !revisar ? (
            <button
              type="button"
              className={styles.btnSecondary}
              disabled={escribiendo}
              onClick={() => setPrepararTraspaso(true)}
            >
              Preparar traspaso
            </button>
          ) : null}
        </div>
      </div>

      {modoOffline ? (
        <p role="status" className={`${styles.banner} ${styles.bannerWarning}`}>
          Sin conexión: trabajando con la copia guardada en este dispositivo. Podés puntuar y confirmar localmente; se enviará al recuperar conexión.
        </p>
      ) : null}

      {error ? <p role="alert" className={`${styles.banner} ${styles.bannerAlert}`}>{error}</p> : null}

      {puedeVincular ? (
        <div className={`${styles.banner} ${styles.bannerWarning}`}>
          <div>
            <p className={styles.bannerTitle}>Borrador anterior sin versión vinculada</p>
            <p className={styles.bannerBody}>
              Este borrador se guardó antes de registrar la versión. Revisá los puntajes que ves contra estas filas antes de vincularlo al reglamento de la noche.
            </p>
          </div>
          <button
            type="button"
            className={styles.btnPrimary}
            disabled={escribiendo}
            onClick={() => guardarCambio((actual) => vincularBorrador(actual, planilla.versionId, requeridas, local.puntajes, planilla.filas))}
          >
            Vincular borrador revisado
          </button>
        </div>
      ) : anteriorSinVersion ? (
        <p className={`${styles.banner} ${styles.bannerWarning}`}>
          El borrador anterior contiene puntajes que no coinciden con estas filas. Se conservó sin cambios.
        </p>
      ) : null}

      {verResumen ? (
        <div className={styles.reviewTableCard}>
          {comparsasOrdenadas.map((grupo) => {
            const grupoCompleto = grupo.completadas === grupo.requeridas;
            const estiloGrupo = variablesEstiloComparsa(grupo.colorPrimario, { oscuro: esOscuro });
            const tieneColorGrupo = Boolean(estiloGrupo["--comparsa-accent"]);
            return (
              <div key={grupo.nombre}>
                <div
                  className={`${styles.reviewGroupHeader} ${tieneColorGrupo ? styles.reviewGroupHeaderThemed : ""}`}
                  style={estiloGrupo}
                >
                  <span className={styles.comparsaInline}>
                    <LogoComparsa src={grupo.logoDataUrl} size="sm" ringColor={grupo.colorPrimario} />
                    {!grupo.logoDataUrl && grupo.colorPrimario ? (
                      <span
                        className={styles.comparsaColorDot}
                        style={{ backgroundColor: grupo.colorPrimario }}
                        aria-hidden="true"
                      />
                    ) : null}
                    <span>{grupo.nombre}</span>
                  </span>
                  <span className={`${styles.badge} ${grupoCompleto ? styles.badgeSuccess : styles.badgeNeutral}`}>
                    {grupoCompleto ? <IconoCheck size={14} /> : null}
                    {grupoCompleto ? "Completa" : `${grupo.completadas}/${grupo.requeridas}`}
                  </span>
                </div>
                {grupo.filas.map((f) => {
                  const valor = local.puntajes[f.id];
                  const esHeredada = heredadas.has(f.id);
                  const esReq = requeridas.has(f.id);
                  const nombreRubro = etiquetaRubro(f.rubro);
                  const participante = etiquetaSujetoEnGrupo(f, grupo.conteoPorRubro);
                  const representacion = textoRepresentacion(f.sujeto.representacion);
                  return (
                    <div key={f.id} className={styles.reviewRow}>
                      <div>
                        <button type="button" className={styles.reviewRowTitle}
                          onClick={() => irAFila(f.id, f.sujeto.comparsa.nombre)}>
                          {nombreRubro}
                          {participante ? ` (${participante})` : ""}
                        </button>
                        {representacion ? (
                          <div className={styles.reviewRowParticipant}>{representacion}</div>
                        ) : null}
                        {f.sujeto.integrantes?.length ? (
                          <div className={styles.reviewRowParticipant}>
                            Integrantes: {f.sujeto.integrantes.join(", ")}
                          </div>
                        ) : null}
                      </div>
                      {esHeredada ? (
                        <span className={`${styles.badge} ${styles.badgeNeutral}`}>Puntaje heredado</span>
                      ) : !esReq ? (
                        <span className={`${styles.badge} ${styles.badgeNeutral}`}>Informativa</span>
                      ) : valor === 0 ? (
                        <span className={`${styles.badge} ${styles.badgeWarning}`}>No se presentó (0)</span>
                      ) : notas.includes(valor) ? (
                        <span className={styles.reviewScore}>{valor}</span>
                      ) : (
                        <span className={`${styles.badge} ${styles.badgeNeutral}`}>Sin puntuar</span>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      ) : (
        <div className={styles.workspace} style={estiloComparsaActiva}>
          {/* Barra lateral de comparsas y resumen */}
          <aside className={styles.sidebar} aria-label="Navegación de comparsas">
            <div className={styles.sidebarCard}>
              <h3 className={styles.sidebarHeading}>Comparsas</h3>
              <div className={styles.comparsaTabsRow}>
                {comparsasOrdenadas.map((grupo, idx) => {
                  const activo = comparsaSeleccionada?.nombre === grupo.nombre;
                  const done = grupo.requeridas > 0 && grupo.completadas === grupo.requeridas;
                  return (
                    <button
                      key={grupo.nombre}
                      type="button"
                      className={`${styles.comparsaTab} ${activo ? styles.comparsaTabActive : ""}`}
                      onClick={() => seleccionarComparsa(grupo.nombre)}
                    >
                      <span className={styles.comparsaInline}>
                        <LogoComparsa src={grupo.logoDataUrl} size="sm" ringColor={grupo.colorPrimario} />
                        {!grupo.logoDataUrl && grupo.colorPrimario ? (
                          <span
                            className={styles.comparsaColorDot}
                            style={{ backgroundColor: grupo.colorPrimario }}
                            aria-hidden="true"
                          />
                        ) : null}
                        <span>{idx + 1}. {grupo.nombre}</span>
                      </span>
                      <span className={`${styles.comparsaCount} ${done ? styles.comparsaCountDone : ""}`}>
                        {grupo.completadas}/{grupo.requeridas}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {filasDeComparsa.length > 0 ? (
              <div className={`${styles.sidebarCard} ${styles.summaryCard}`}>
                <h3 className={styles.sidebarHeading}>Resumen</h3>
                <ul className={styles.summaryList}>
                  {filasDeComparsa.map((f) => {
                    const v = local.puntajes[f.id];
                    const puntuada = v === 0 || notas.includes(v);
                    const esHeredada = heredadas.has(f.id);
                    const esReq = requeridas.has(f.id);
                    const esActiva = filaActual?.id === f.id;
                    const sujetoEtiqueta = etiquetaSujetoEnGrupo(f, comparsaSeleccionada.conteoPorRubro);
                    return (
                      <li key={f.id}>
                        <button
                          type="button"
                          className={`${styles.summaryItemBtn} ${esActiva ? styles.summaryItemActive : ""}`}
                          onClick={() => irAFila(f.id, f.sujeto.comparsa.nombre)}
                        >
                          <span style={{ color: puntuada || esHeredada ? "var(--color-jurado-success)" : esActiva ? "var(--color-jurado-accent)" : "var(--color-admin-muted)" }}>
                            {puntuada || esHeredada ? <IconoCheck size={16} /> : <IconoPendiente />}
                          </span>
                          <span className={styles.summaryItemLabel}>
                            {etiquetaRubro(f.rubro)}
                            {sujetoEtiqueta ? ` (${sujetoEtiqueta})` : ""}
                            {!esReq && !esHeredada ? " (Info)" : ""}
                          </span>
                          {puntuada ? <span className={styles.summaryStatusTag}>Votado</span> : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </aside>

          {/* Tarjeta individual de votación (un ítem a la vez con Anterior / Siguiente) */}
          <div className={styles.mainCol}>
            {comparsaCompleta && siguienteComparsaPendiente ? (
              <div className={`${styles.banner} ${styles.bannerSuccess}`} role="status">
                <div>
                  <p className={styles.bannerTitle}>¡Completaste la evaluación de {comparsaSeleccionada.nombre}!</p>
                  <p className={styles.bannerBody}>
                    Otra comparsa pendiente: <strong>{siguienteComparsaPendiente.nombre}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  className={styles.btnPrimary}
                  onClick={() => seleccionarComparsa(siguienteComparsaPendiente.nombre)}
                >
                  Continuar con {siguienteComparsaPendiente.nombre} →
                </button>
              </div>
            ) : null}

            <fieldset disabled={camposDeshabilitados} className={styles.fieldsetReset}>
              <legend className={styles.legendSrOnly}>Puntuaciones</legend>
              {filaActual ? (() => {
                const { id, rubro, sujeto } = filaActual;
                const comparsa = sujeto.comparsa.nombre;
                const logoComparsa = comparsaCatalogo.get(sujeto.comparsa.id)?.logoDataUrl ?? sujeto.comparsa.logoDataUrl ?? null;
                const nombreRubro = etiquetaRubro(rubro);
                const participante = textoParticipante(rubro.nombre, comparsa, sujeto.nombre);
                const detallesSujeto = [
                  textoRepresentacion(sujeto.representacion),
                  sujeto.integrantes?.length ? `Integrantes: ${sujeto.integrantes.join(", ")}` : null,
                ].filter(Boolean);
                const hayAnterior = indiceFilaActual > 0;
                const idxComparsa = comparsasOrdenadas.findIndex((g) => g.nombre === comparsaSeleccionada?.nombre);
                const haySiguienteEnComparsa = indiceFilaActual < filasDeComparsa.length - 1;
                const haySiguienteComparsa = idxComparsa >= 0 && idxComparsa < comparsasOrdenadas.length - 1;
                const haySiguiente = haySiguienteEnComparsa || haySiguienteComparsa;
                const cabeceraComparsa = (
                  <div className={`${styles.scoreCardHeader} ${tieneColorComparsa ? styles.scoreCardHeaderThemed : ""}`}>
                    <div className={styles.scoreCardTitles}>
                      <p className={styles.comparsaLabel}>
                        <LogoComparsa src={logoComparsa} size="md" />
                        <span>{comparsa}</span>
                      </p>
                      <div className={styles.rubroLine}>
                        <h3 className={styles.rubroTitle}>{nombreRubro}</h3>
                        {participante ? (
                          <>
                            <span className={styles.rubroSeparador} aria-hidden="true">·</span>
                            <span className={styles.participantName}>{participante}</span>
                          </>
                        ) : null}
                      </div>
                      {detallesSujeto.length > 0 ? (
                        <div className={styles.subjectDetails}>
                          {detallesSujeto.map((texto) => (
                            <p key={texto} className={styles.subjectDetailLine}>{texto}</p>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </div>
                );

                const barraNavegacion = (
                  <div className={styles.stepperNav}>
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      disabled={!hayAnterior}
                      onClick={irAlAnterior}
                    >
                      ← Anterior
                    </button>
                    <span className={styles.stepperCounter}>
                      ÍTEM {indiceFilaActual + 1} DE {filasDeComparsa.length}
                    </span>
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      disabled={!haySiguiente}
                      onClick={irAlSiguiente}
                    >
                      {haySiguienteEnComparsa ? "Siguiente →" : "Siguiente comparsa →"}
                    </button>
                  </div>
                );

                if (heredadas.has(id)) {
                  return (
                    <article key={id} id={`fila-jurado-${id}`} className={`${styles.scoreCard} ${styles.scoreCardMuted}`}>
                      {cabeceraComparsa}
                      <div className={styles.scoreCardBody}>
                        <span className={`${styles.badge} ${styles.badgeNeutral}`}>Puntaje heredado (no editable)</span>
                        {barraNavegacion}
                      </div>
                    </article>
                  );
                }

                if (!requeridas.has(id)) {
                  return (
                    <article key={id} id={`fila-jurado-${id}`} className={`${styles.scoreCard} ${styles.scoreCardMuted}`}>
                      {cabeceraComparsa}
                      <div className={styles.scoreCardBody}>
                        <span className={`${styles.badge} ${styles.badgeNeutral}`}>Fila informativa</span>
                        {barraNavegacion}
                      </div>
                    </article>
                  );
                }

                const valor = local.puntajes[id];
                const tieneNota = notas.includes(valor);
                const ausente = valor === 0;
                const evaluada = tieneNota || ausente;
                const filaBloqueada = camposDeshabilitados || evaluada;
                const permiteNoPresentado = permiteNoPresentadoEnFila(filaActual);

                return (
                  <div
                    key={id}
                    id={`fila-jurado-${id}`}
                    role="group"
                    aria-label={`${comparsa} · ${nombreRubro}`}
                    className={`${styles.scoreCard} ${evaluada ? styles.scoreCardScored : styles.scoreCardActive}`}
                  >
                    {cabeceraComparsa}
                    <div className={styles.scoreCardBody}>
                      {evaluada ? (
                          <>
                            <div className={`${styles.decisionBox} ${ausente ? styles.decisionBoxWarning : ""}`}>
                              <span className={styles.decisionIcon}>
                                <IconoCheck size={24} />
                              </span>
                              <div className={styles.decisionTextGroup}>
                                <strong className={styles.decisionHeadline}>
                                  {ausente ? "No se presentó" : `${valor} ${valor === 1 ? "punto" : "puntos"}`}
                                </strong>
                                <span className={styles.decisionSub}>Decisión registrada · No modificable</span>
                              </div>
                            </div>
                            <span className={`${styles.badge} ${ausente ? styles.badgeWarning : styles.badgeSuccess}`}>
                              {ausente ? "Votado · No se presentó" : `Votado · ${valor} pts`}
                            </span>
                          </>
                        ) : (
                          <>
                            <p className={styles.scalePrompt}>Seleccioná una puntuación del 1 al 5</p>
                            <div className={styles.scaleGrid}>
                              {notas.map((nota) => (
                                <button
                                  key={nota}
                                  type="button"
                                  aria-pressed={false}
                                  disabled={filaBloqueada}
                                  className={styles.scoreTile}
                                  onClick={() => setVotoPendiente({ id, comparsa, rubro: nombreRubro, participante, valor: nota })}
                                >
                                  {nota}
                                </button>
                              ))}
                            </div>
                            {permiteNoPresentado ? (
                              <button
                                type="button"
                                aria-pressed={false}
                                disabled={filaBloqueada}
                                className={styles.btnWarning}
                                onClick={() => setVotoPendiente({ id, comparsa, rubro: nombreRubro, participante, valor: 0 })}
                              >
                                <IconoAlerta size={15} />
                                No se presentó
                              </button>
                            ) : null}
                          </>
                        )}

                      {barraNavegacion}
                    </div>
                  </div>
                );
              })() : null}
            </fieldset>
          </div>
        </div>
      )}

      {/* Pie de confirmación (sin subtotales acumulados) */}
      <div id="pie-confirmacion-planilla" className={`${styles.footerCard} ${completa ? styles.footerCardReady : ""}`}>
        <div>
          <p className={styles.bannerTitle}>
            {completa
              ? "Planilla lista para confirmar"
              : faltantes === 1 ? "Falta 1 puntuación" : `Faltan ${faltantes} puntuaciones`}
          </p>
          <p className={styles.bannerBody}>
            {completa
              ? "Todas las puntuaciones están completas. Confirmá para bloquear y enviar tu planilla."
              : comparsasPendientes.length > 0
                ? `Completá las comparsas: ${comparsasPendientes.join(", ")}. El cierre se habilita cuando todas las puntuaciones estén confirmadas.`
                : "Cada voto confirmado queda bloqueado y no puede modificarse."}
          </p>
        </div>

        <div className={styles.footerActions}>
          {!completa && primeraPendiente ? (
            <button
              type="button"
              className={styles.btnSecondary}
              onClick={() => irAFila(primeraPendiente.id, primeraPendiente.sujeto.comparsa.nombre)}
            >
              Ir al próximo ítem pendiente
            </button>
          ) : null}
          <button
            type="button"
            className={styles.btnPrimary}
            disabled={!completa || escribiendo || anteriorSinVersion || prepararTraspaso}
            onClick={() => setRevisar(true)}
          >
            Confirmar planilla
          </button>
        </div>
      </div>

      {/* Modal de confirmación de voto individual */}
      {votoPendiente ? (
        <Modal
          title="¿Confirmar voto?"
          dialogLabel="Confirmar votación"
          tone="vote"
          icon="star"
          closeDisabled={escribiendo}
          onClose={() => { if (!escribiendo) setVotoPendiente(null); }}
        >
          <div className={styles.modalBody}>
            <div className={styles.voteSummaryBox}>
              <div className={styles.voteSummaryDetails}>
                {votoPendiente.participante ? (
                  <>
                    <p className={styles.voteSummaryName}>{votoPendiente.comparsa}</p>
                    <p className={styles.voteSummaryRubroSub}>{votoPendiente.rubro}</p>
                    <p className={styles.voteSummaryHero}>{votoPendiente.participante}</p>
                  </>
                ) : (
                  <>
                    <p className={styles.voteSummaryName}>{votoPendiente.comparsa}</p>
                    <p className={styles.voteSummaryHero}>{votoPendiente.rubro}</p>
                  </>
                )}
              </div>
              <span
                className={`${styles.voteSummaryScore} ${votoPendiente.valor === 0 ? styles.voteSummaryScoreWarning : ""}`}
              >
                {votoPendiente.valor === 0
                  ? "No se presentó"
                  : `${votoPendiente.valor} ${votoPendiente.valor === 1 ? "punto" : "puntos"}`}
              </span>
            </div>
            <p className={styles.voteConfirmationPrompt}>
              Una vez confirmada, esta votación <strong>no puede ser modificada</strong>.
            </p>
            <div className={styles.voteDialogActions}>
              <button
                type="button"
                className={styles.btnSecondary}
                disabled={escribiendo}
                onClick={() => setVotoPendiente(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className={styles.btnPrimary}
                disabled={escribiendo}
                onClick={() => void confirmarVotoIndividual()}
              >
                {escribiendo ? "Guardando…" : "Confirmar voto"}
              </button>
            </div>
          </div>
        </Modal>
      ) : null}

      {/* Acuse visual del voto recién registrado en este dispositivo */}
      {ultimoVoto ? (
        <Modal title="¡Voto registrado!" tone="success" icon="check" onClose={() => setUltimoVoto(null)}>
          <div className={styles.modalBody}>
            <p className={styles.voteRegisteredText}>
              {ultimoVoto.comparsa} · {ultimoVoto.rubro}
            </p>
            <div className={styles.voteDialogActions}>
              <button type="button" className={styles.btnPrimary} onClick={() => setUltimoVoto(null)}>
                Aceptar
              </button>
            </div>
          </div>
        </Modal>
      ) : null}

      {/* Modal de cierre definitivo (sin subtotales: solo ícono de completo) */}
      {revisar ? (
        <Modal
          title="Cierre definitivo de planilla"
          tone="warning"
          icon="alert"
          closeDisabled={escribiendo}
          onClose={() => { if (!escribiendo) setRevisar(false); }}
          showCloseButton
        >
          <div className={styles.modalBody}>
            <p className={styles.modalWarningText}>
              Si confirmás, ya no vas a poder editar los puntajes. Quedará pendiente hasta que el servidor confirme la recepción.
            </p>
            <ul className={styles.modalComparsaList}>
              {comparsasOrdenadas.map((grupo) => (
                <li key={grupo.nombre} className={styles.modalComparsaItem}>
                  <div>
                    <div className={`${styles.modalComparsaName} ${styles.comparsaInline}`}>
                      <LogoComparsa src={grupo.logoDataUrl} size="sm" />
                      <span>{grupo.nombre}</span>
                    </div>
                    <div className={styles.modalComparsaCount}>
                      {grupo.requeridas > 0
                        ? `${grupo.completadas} de ${grupo.requeridas} ítems evaluados`
                        : "Sin ítems puntuables requeridos"}
                    </div>
                  </div>
                  <span className={`${styles.badge} ${styles.badgeSuccess}`}>
                    <IconoCheck size={14} />
                    Completa
                  </span>
                </li>
              ))}
            </ul>
            <div className={styles.modalFooter}>
              <button type="button" className={styles.btnSecondary} disabled={escribiendo} onClick={() => setRevisar(false)}>
                Seguir revisando
              </button>
              <button
                type="button"
                className={styles.btnPrimary}
                disabled={escribiendo}
                onClick={() => guardarCambio((actual) => confirmar(actual, planilla.versionId, planilla.filas, requeridas, local.puntajes), true)}
              >
                Guardar y bloquear
              </button>
            </div>
          </div>
        </Modal>
      ) : null}

      {/* Modal de traspaso a suplente */}
      {prepararTraspaso ? (
        <Modal
          title="Preparar traspaso a suplente"
          tone="warning"
          icon="swap"
          closeDisabled={escribiendo}
          onClose={() => { if (!escribiendo) setPrepararTraspaso(false); }}
          showCloseButton
        >
          <div className={styles.modalBody}>
            <p className={styles.modalWarningText}>
              Si bloqueás el borrador, ya no vas a poder editarlo ni confirmar la planilla desde este dispositivo.
            </p>
            <div className={styles.modalFooter}>
              <button type="button" className={styles.btnSecondary} disabled={escribiendo} onClick={() => setPrepararTraspaso(false)}>
                Cancelar traspaso
              </button>
              <button
                type="button"
                className={styles.btnPrimary}
                disabled={escribiendo}
                onClick={() => void guardarTraspaso((actual) => bloquearBorradorParaTraspaso(actual, planilla.versionId, requeridas, local.puntajes, planilla.filas))}
              >
                Bloquear y guardar borrador
              </button>
            </div>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
