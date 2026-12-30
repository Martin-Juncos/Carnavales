import { useEffect, useRef, useState } from "react";
import { crearSenalConTimeout } from "../../../../shared/api/http.js";
import { guardarRespuestaRecepcion, olvidarAccesoJurado } from "../../utils/planilla-local.js";
import styles from "../PanelJurado/PanelJurado.module.css";

const transitorios = new Set([408, 429, 500, 502, 503, 504]);
const maxIntentos = 5;
const esperasBaseMs = [500, 2_000, 6_000, 15_000];

function notificarCambioPlanilla(juradoId, asignacionId) {
  if (typeof BroadcastChannel === "undefined") return;
  try {
    const canal = new BroadcastChannel("carnavales-planillas");
    canal.postMessage([juradoId, asignacionId]);
    canal.close();
  } catch {
    // Entorno sin soporte completo de BroadcastChannel.
  }
}

function acuseValido(cuerpo, envio) {
  return cuerpo?.estado === "RECIBIDA" && cuerpo.operationId === envio.operationId
    && cuerpo.asignacionId === envio.asignacionId
    && typeof cuerpo.recibidaEn === "string" && Number.isFinite(Date.parse(cuerpo.recibidaEn));
}

function IconoSinConexion() {
  return (
    <svg className={styles.icon} width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="1.8" />
      <path d="M7.5 10.5a7 7 0 0 1 9 0M9.8 13.5a3.5 3.5 0 0 1 4.4 0M12 16.5h.01M6.5 6.5l11 11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function IconoConflicto() {
  return (
    <svg className={styles.icon} width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="currentColor" />
      <path d="M12 7v6M12 16.5h.01" stroke="var(--color-white)" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function RecepcionPlanilla({
  api,
  guardar,
  juradoId,
  planilla,
  local,
  setCarga,
  dispositivoId,
  estadoSesion = "autorizada",
  cicloConexion = 0,
  onVolver,
  onPlanillaRecibida,
  onSesionInvalida,
  onSolicitarRevalidacion,
  onReautenticar,
}) {
  const [intentoManual, setIntentoManual] = useState(0);
  const [estado, setEstado] = useState("pendiente");
  const intentos = useRef(0);
  const detenido = useRef(false);
  const ultimoCicloRef = useRef(cicloConexion);
  const onPlanillaRecibidaRef = useRef(onPlanillaRecibida);
  const onSesionInvalidaRef = useRef(onSesionInvalida);
  onPlanillaRecibidaRef.current = onPlanillaRecibida;
  onSesionInvalidaRef.current = onSesionInvalida;
  const { asignacionId, recepcionHabilitada, versionId } = planilla;
  // Solo el POST idempotente comprueba también el contenido tras perder el acuse.
  const reconciliar = planilla.acuse && planilla.acuse.operationId === local.operationId;
  const verificable = (recepcionHabilitada || reconciliar) && local.versionId && local.versionId === versionId;

  useEffect(() => {
    if (cicloConexion !== ultimoCicloRef.current) {
      ultimoCicloRef.current = cicloConexion;
      if (estadoSesion === "autorizada" && !detenido.current && !local.conflicto) {
        intentos.current = 0;
      }
    }
    if (!verificable || local.conflicto || detenido.current || estadoSesion !== "autorizada") return;
    const controlador = new AbortController();
    let ocupado = false;
    let temporizador;
    const envio = {
      operationId: local.operationId,
      asignacionId,
      versionId: local.versionId,
      ...(dispositivoId && { dispositivoId }),
      puntajes: Object.entries(local.puntajes).map(([filaId, valor]) => ({ filaId, valor, noPresentado: valor === 0 })),
    };
    async function enviar() {
      if (ocupado || detenido.current || controlador.signal.aborted || intentos.current >= maxIntentos) return;
      if (navigator.onLine === false) return;
      ocupado = true;
      clearTimeout(temporizador);
      setEstado("enviando");
      intentos.current += 1;
      let respuesta;
      const peticion = crearSenalConTimeout(controlador.signal, 6000);
      try {
        respuesta = await api.recibirPlanillaJurado(envio, peticion.signal);
      } catch {
        // Una desconexión o timeout puede ocurrir después de recibir la planilla.
      } finally {
        peticion.limpiar();
      }
      if (controlador.signal.aborted) return;
      ocupado = false;
      if ((respuesta?.ok && acuseValido(respuesta.cuerpo, envio)) || respuesta?.status === 409) {
        detenido.current = true;
        const conflicto = respuesta.status === 409;
        try {
          const siguiente = await guardar(
            [juradoId, asignacionId],
            (actual) => guardarRespuestaRecepcion(actual, local.operationId, conflicto ? null : respuesta.cuerpo),
          );
          if (!controlador.signal.aborted && siguiente) {
            notificarCambioPlanilla(juradoId, asignacionId);
            setCarga((previa) => (
              !conflicto && siguiente.estado === "recibida"
                ? { ...previa, planilla: { ...previa.planilla, acuse: respuesta.cuerpo }, local: siguiente }
                : { ...previa, local: siguiente }
            ));
            if (!conflicto && siguiente.estado === "recibida") {
              onPlanillaRecibidaRef.current?.(respuesta.cuerpo);
            }
          }
        } catch {
          if (!controlador.signal.aborted) setEstado(conflicto ? "conflicto" : "almacenamiento");
        }
      } else if (respuesta?.status === 401) {
        detenido.current = true;
        intentos.current = maxIntentos;
        olvidarAccesoJurado();
        setEstado("sesion_expirada");
        onSesionInvalidaRef.current?.();
      } else {
        setEstado("error");
        if ((!respuesta || transitorios.has(respuesta.status)) && intentos.current < maxIntentos) {
          const base = esperasBaseMs[intentos.current - 1] ?? 15_000;
          const espera = base + Math.round(Math.random() * Math.min(base * 0.5, 5_000));
          temporizador = setTimeout(enviar, espera);
        } else {
          intentos.current = maxIntentos;
        }
      }
    }
    function iniciarEnvio() { void enviar(); }
    // StrictMode cancela la primera suscripción sin consumir un intento.
    queueMicrotask(iniciarEnvio);
    return () => {
      controlador.abort();
      clearTimeout(temporizador);
    };
  }, [api, asignacionId, cicloConexion, dispositivoId, estadoSesion, guardar, intentoManual, juradoId, local, setCarga, verificable]);

  const esConflicto = Boolean(local.conflicto || estado === "conflicto");
  const claseEmblema = esConflicto
    ? `${styles.receiptEmblem} ${styles.receiptEmblemDanger}`
    : `${styles.receiptEmblem} ${styles.receiptEmblemWarning}`;

  return (
    <div className={styles.receiptWrap}>
      <article className={styles.receiptCard}>
        <div className={claseEmblema} aria-hidden="true">
          {esConflicto ? <IconoConflicto /> : <IconoSinConexion />}
        </div>

        <h3 className={styles.receiptTitle}>
          {esConflicto
            ? "Conflicto al enviar"
            : estadoSesion === "validando"
              ? "Verificando sesión…"
              : estado === "enviando"
                ? (reconciliar ? "Verificando recepción…" : "Enviando planilla…")
                : (reconciliar ? "Verificación de recepción pendiente" : "Planilla pendiente de envío")}
        </h3>

        <p className={styles.receiptContext}>
          {planilla.noche.nombre} · {planilla.especialidad.nombre}
        </p>

        <p role="status" className={styles.receiptMessage}>
          <strong>Pendiente de recepción</strong>. Tus votos quedaron guardados en este dispositivo.
        </p>

        {!verificable ? (
          <p role="alert" className={`${styles.banner} ${styles.bannerWarning} ${styles.receiptAlert}`}>
            No se puede enviar una planilla sin una versión verificable y una selección congelada.
          </p>
        ) : esConflicto ? (
          <p role="alert" className={`${styles.banner} ${styles.bannerAlert} ${styles.receiptAlert}`}>
            El servidor rechazó el envío. La planilla sigue bloqueada; no se reintentará automáticamente.
          </p>
        ) : (
          <>
            {estadoSesion === "error_red" ? (
              <p role="status" className={`${styles.banner} ${styles.bannerWarning} ${styles.receiptAlert}`}>
                No se pudo verificar la sesión por un problema de conexión. Tus votos siguen guardados.
              </p>
            ) : estado === "error" ? (
              <p role="status" className={`${styles.banner} ${styles.bannerWarning} ${styles.receiptAlert}`}>
                No se pudo obtener el acuse del servidor.
              </p>
            ) : null}
            {estado === "sesion_expirada" ? (
              <p role="alert" className={`${styles.banner} ${styles.bannerAlert} ${styles.receiptAlert}`}>
                Tu sesión venció. Volvé a iniciar sesión en este dispositivo para enviar la planilla pendiente (tus votos siguen guardados localmente).
              </p>
            ) : null}
            {estado === "almacenamiento" ? (
              <p role="alert" className={`${styles.banner} ${styles.bannerAlert} ${styles.receiptAlert}`}>
                No se pudo guardar el acuse en este dispositivo.
              </p>
            ) : null}
          </>
        )}

        <div className={styles.receiptActions}>
          {estado === "sesion_expirada" && onReautenticar ? (
            <button
              type="button"
              className={styles.btnPrimary}
              onClick={() => void onReautenticar()}
            >
              Volver a iniciar sesión
            </button>
          ) : null}
          {verificable && !esConflicto ? (
            <button
              type="button"
              className={estado === "sesion_expirada" && onReautenticar ? styles.btnSecondary : styles.btnPrimary}
              disabled={estado === "enviando" || estadoSesion === "validando"}
              onClick={() => {
                if (estadoSesion === "error_red" || estadoSesion === "sin_conexion") {
                  void onSolicitarRevalidacion?.();
                  return;
                }
                intentos.current = 0;
                detenido.current = false;
                setIntentoManual((anterior) => anterior + 1);
              }}
            >
              {reconciliar ? "Verificar recepción" : "Reintentar ahora"}
            </button>
          ) : null}
          {onVolver ? (
            <button type="button" className={styles.btnSecondary} onClick={onVolver}>
              Volver a las asignaciones
            </button>
          ) : null}
        </div>
      </article>
    </div>
  );
}
