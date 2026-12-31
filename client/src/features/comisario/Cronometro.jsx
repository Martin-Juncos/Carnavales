// Cronometraje del desfile y del show de batería a partir de las marcas
// observadas, más la tarjeta de marcas recibidas. Sólo registra marcas reales.

import { useEffect, useState } from "react";
import { EstadoVacio, Icono } from "./Icono.jsx";
import styles from "./Comisario.module.css";

const nombres = {
  PRESENCIA: "Presencia en concentración",
  INGRESO: "Ingreso",
  INICIO_BATERIA: "Primer pitazo",
  FIN_BATERIA: "Fin de batería",
  INTERRUPCION: "Interrupción",
  REANUDACION: "Reanudación",
  SALIDA: "Salida del último integrante",
};
const iconos = {
  PRESENCIA: "usuario",
  INGRESO: "play",
  INICIO_BATERIA: "bateria",
  FIN_BATERIA: "stop",
  INTERRUPCION: "incidentes",
  REANUDACION: "play",
  SALIDA: "stop",
};
const hora = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Cordoba",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
const horario = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Cordoba",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function duracion(inicio, fin, ahora) {
  if (!inicio) return "—";
  const segundos = Math.floor(((fin ? Date.parse(fin) : ahora) - Date.parse(inicio)) / 1000);
  if (segundos < 0) {
    if (!fin && segundos >= -5) return "00:00:00";
    return "Revisá el reloj";
  }
  return [Math.floor(segundos / 3600), Math.floor(segundos / 60) % 60, segundos % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

function useAhora() {
  const [ahora, actualizar] = useState(Date.now);
  useEffect(() => {
    const refrescar = () => actualizar(Date.now());
    const intervalo = setInterval(refrescar, 500);
    document.addEventListener("visibilitychange", refrescar);
    return () => {
      clearInterval(intervalo);
      document.removeEventListener("visibilitychange", refrescar);
    };
  }, []);
  return ahora;
}

export function Cronometro({
  datos,
  jornada,
  pasada,
  registrar,
  soloLectura = false,
  conflicto = false,
  sinConexion = false,
}) {
  const ahora = useAhora();
  const marcas = datos?.marcas ?? [];
  const pendiente = marcas.some((marca) => marca.pendiente);
  const hitos = Object.fromEntries(marcas.map((marca) => [marca.tipo, marca.observadaEn]));
  const ultimaPausa = marcas.findLast((marca) => ["INTERRUPCION", "REANUDACION"].includes(marca.tipo));
  const interrumpida = ultimaPausa?.tipo === "INTERRUPCION";
  const bloqueado = soloLectura || conflicto;

  const tiempoDesfile = duracion(hitos.INGRESO, hitos.SALIDA, ahora);
  const tiempoShow = duracion(hitos.INICIO_BATERIA, hitos.FIN_BATERIA, ahora);
  const desfileRunning = Boolean(hitos.INGRESO && !hitos.SALIDA);
  const desfileFin = Boolean(hitos.SALIDA);
  const showRunning = Boolean(hitos.INICIO_BATERIA && !hitos.FIN_BATERIA);
  const showFin = Boolean(hitos.FIN_BATERIA);

  const puedeIniciarDesfile = !hitos.INGRESO;
  const puedeDetenerDesfile = Boolean(
    hitos.INGRESO
    && !hitos.SALIDA
    && !interrumpida
    && (!hitos.INICIO_BATERIA || hitos.FIN_BATERIA),
  );
  const puedeIniciarShow = Boolean(hitos.INGRESO && !hitos.INICIO_BATERIA && !hitos.SALIDA);
  const puedeFinalizarShow = Boolean(hitos.INICIO_BATERIA && !hitos.FIN_BATERIA);
  const puedePresencia = !hitos.PRESENCIA && !hitos.INGRESO;
  const puedeInterrumpir = Boolean(hitos.INGRESO && !hitos.SALIDA && !interrumpida);
  const puedeReanudar = Boolean(hitos.INGRESO && !hitos.SALIDA && interrumpida);

  let primario = null;
  if (interrumpida) primario = "REANUDACION";
  else if (puedeIniciarDesfile) primario = "INGRESO";
  else if (puedeDetenerDesfile) primario = "SALIDA";
  else if (puedeIniciarShow) primario = "INICIO_BATERIA";
  else if (puedeFinalizarShow) primario = "FIN_BATERIA";

  function registrarMarca(tipo, evento) {
    if (evento.detail > 1) return;
    registrar({
      tipo,
      version: marcas.length,
      operationId: crypto.randomUUID(),
      observadaEn: new Date().toISOString(),
    });
  }

  function boton(tipo, texto, habilitado, icono) {
    const esPrimario = primario === tipo;
    return (
      <button
        key={tipo}
        type="button"
        className={`${styles.btn} ${esPrimario ? styles.btnPrimary : styles.btnSecondary} ${styles.btnBlock}`}
        disabled={bloqueado || !habilitado}
        onClick={(evento) => registrarMarca(tipo, evento)}
      >
        <Icono nombre={icono} clase={styles.iconSm} />
        {texto}
      </button>
    );
  }

  const textoDesfase = pendiente || sinConexion || !Number.isFinite(datos?.desfase)
    ? "sin sincronizar"
    : `último desfase estimado con el servidor: ${datos.desfase} s`;

  return (
    <div className={styles.secStack}>
      <div className={styles.timers}>
        <article className={`${styles.card} ${styles.timerCard} ${desfileRunning ? styles.timerCardRunning : ""}`}>
          <div className={styles.timerHead}>
            <span className={styles.timerName}>
              <Icono nombre="cronometro" clase={styles.iconSm} />
              Desfile
            </span>
            <span className={styles.timerState}>
              {desfileRunning ? "En curso" : desfileFin ? "Finalizado" : "Sin iniciar"}
            </span>
          </div>
          <div className={styles.timerTime} role="timer" aria-label={`Desfile: ${tiempoDesfile}`}>
            {tiempoDesfile}
          </div>
          <p className={styles.timerSub}>
            Desde el ingreso de la comparsa hasta la salida del último integrante.
          </p>
          {!soloLectura && <div className={styles.timerActions}>
            {puedeIniciarDesfile && boton("INGRESO", "Iniciar desfile", true, "play")}
            {puedeDetenerDesfile && boton("SALIDA", "Detener desfile", true, "stop")}
          </div>}
        </article>

        <article className={`${styles.card} ${styles.timerCard} ${showRunning ? styles.timerCardRunning : ""}`}>
          <div className={styles.timerHead}>
            <span className={styles.timerName}>
              <Icono nombre="bateria" clase={styles.iconSm} />
              Show de batería
            </span>
            <span className={styles.timerState}>
              {showRunning ? "En curso" : showFin ? "Finalizado" : "Sin iniciar"}
            </span>
          </div>
          <div className={styles.timerTime} role="timer" aria-label={`Show de batería: ${tiempoShow}`}>
            {tiempoShow}
          </div>
          <p className={styles.timerSub}>Desde el primer pitazo hasta el fin de batería.</p>
          {!soloLectura && <div className={styles.timerActions}>
            {puedeIniciarShow && boton("INICIO_BATERIA", "Iniciar show de batería", true, "play")}
            {puedeFinalizarShow && boton("FIN_BATERIA", "Finalizar show de batería", true, "stop")}
          </div>}
        </article>
      </div>

      <p className={styles.hint}>
        Ingreso previsto:{" "}
        {pasada.programadoEn
          ? `${horario.format(new Date(pasada.programadoEn))} h`
          : "sin horario programado"}
        {" · "}Reloj del dispositivo · {textoDesfase}. Tiempo orientativo.
      </p>

      {interrumpida && (
        <p className={styles.notice} role="status">
          Interrupción en curso. Los relojes siguen contando.
        </p>
      )}
      {soloLectura && (
        <p className={styles.hint}>Jornada o edición cerrada o suspendida. Solo consulta.</p>
      )}

      {!soloLectura && <div className={styles.extraActions}>
        {puedePresencia && boton("PRESENCIA", "Registrar presencia", true, "usuario")}
        {puedeInterrumpir && boton("INTERRUPCION", "Registrar interrupción", true, "incidentes")}
        {puedeReanudar && boton("REANUDACION", "Registrar reanudación", true, "play")}
      </div>}
      <span className={styles.srOnly}>{jornada.nombre}</span>
    </div>
  );
}

export function Marcas({ datos, sinConexion = false }) {
  const marcas = datos?.marcas ?? [];
  return (
    <section className={styles.card} aria-label="Marcas recibidas">
      <div className={styles.cardHead}>
        <h2 className={styles.cardTitle}>
          <Icono nombre="bandera" />
          <span>Marcas recibidas</span>
        </h2>
        {marcas.length > 0 && <span className={styles.tag}>{marcas.length}</span>}
      </div>
      {marcas.length === 0 ? (
        <EstadoVacio
          tipo="marcas"
          titulo="Todavía no hay marcas recibidas"
          texto="Iniciá el desfile para registrar el ingreso de la comparsa."
          compacto
        />
      ) : (
        <div className={styles.markList}>
          {marcas.map((marca) => {
            const pendiente = Boolean(marca.pendiente);
            const etiqueta = pendiente ? (sinConexion ? "En dispositivo" : "Pendiente") : "Recibida";
            return (
              <div key={marca.version} className={styles.markRow}>
                <span
                  className={`${styles.markIcon} ${
                    ["INGRESO", "INICIO_BATERIA"].includes(marca.tipo) ? styles.markIconAccent : ""
                  }`}
                >
                  <Icono nombre={iconos[marca.tipo] ?? "reloj"} clase={styles.iconSm} />
                </span>
                <div>
                  <div className={styles.markName}>{nombres[marca.tipo] ?? marca.tipo}</div>
                  <div className={styles.markMeta}>
                    <time dateTime={marca.observadaEn}>{hora.format(new Date(marca.observadaEn))}</time>
                  </div>
                </div>
                <span className={`${styles.markStatus} ${pendiente ? styles.markStatusPending : styles.markStatusOk}`}>
                  <Icono nombre={pendiente ? "pendiente" : "check"} clase={styles.iconSm} />
                  {etiqueta}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
