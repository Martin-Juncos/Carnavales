import { useEffect, useState } from "react";
import { Button } from "../../components/Button/Button.jsx";
import styles from "./PanelComisario.module.css";

const nombres = {
  PRESENCIA: "Presencia en concentración", INGRESO: "Ingreso", INICIO_BATERIA: "Primer pitazo",
  FIN_BATERIA: "Fin de batería", INTERRUPCION: "Interrupción", REANUDACION: "Reanudación",
  SALIDA: "Salida del último integrante",
};
const hora = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Cordoba", day: "2-digit", month: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

function duracion(inicio, fin, ahora) {
  if (!inicio) return "—";
  const segundos = Math.floor(((fin ? Date.parse(fin) : ahora) - Date.parse(inicio)) / 1000);
  if (segundos < 0) {
    if (!fin && segundos >= -5) return "00:00:00";
    return "Revisá el reloj";
  }
  return [Math.floor(segundos / 3600), Math.floor(segundos / 60) % 60, segundos % 60]
    .map(n => String(n).padStart(2, "0")).join(":");
}

function Relojes({ hitos }) {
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
  return (
    <div className={styles.opciones}>
      <div className={styles.reloj}>Desfile
        <time role="timer">{duracion(hitos.INGRESO, hitos.SALIDA, ahora)}</time>
      </div>
      <div className={styles.reloj}>Show de batería
        <time role="timer">{duracion(hitos.INICIO_BATERIA, hitos.FIN_BATERIA, ahora)}</time>
      </div>
    </div>
  );
}

function acciones(hitos, interrumpida) {
  if (hitos.SALIDA) return [];
  if (!hitos.INGRESO) return [
    ...(!hitos.PRESENCIA ? [["PRESENCIA", "Registrar presencia"]] : []),
    ["INGRESO", "Registrar ingreso"],
  ];
  const opciones = [];
  if (!hitos.INICIO_BATERIA) opciones.push(["INICIO_BATERIA", "Registrar primer pitazo"]);
  else if (!hitos.FIN_BATERIA) opciones.push(["FIN_BATERIA", "Finalizar batería"]);
  opciones.push(interrumpida ? ["REANUDACION", "Registrar reanudación"] : ["INTERRUPCION", "Registrar interrupción"]);
  if (!interrumpida && (!hitos.INICIO_BATERIA || hitos.FIN_BATERIA)) {
    opciones.push(["SALIDA", "Registrar salida del último integrante"]);
  }
  return opciones;
}

export function Cronometro({ datos, jornada, pasada, volver, registrar, sinConexion, conflicto }) {
  const { marcas } = datos;
  const pendiente = marcas.some(m => m.pendiente);
  const hitos = Object.fromEntries(marcas.map(m => [m.tipo, m.observadaEn]));
  const ultimaPausa = marcas.findLast(m => ["INTERRUPCION", "REANUDACION"].includes(m.tipo));
  const interrumpida = ultimaPausa?.tipo === "INTERRUPCION";
  const soloLectura = ["CLOSED", "SUSPENDED"].includes(datos?.estado);
  return (
    <section>
      <h3>{pasada.comparsa} · {jornada.nombre}</h3>
      <p>Ingreso previsto: {pasada.programadoEn ? hora.format(new Date(pasada.programadoEn)) : "sin horario programado"}</p>
      <Relojes hitos={hitos} />
      <p>Reloj del dispositivo · {pendiente || sinConexion || !Number.isFinite(datos.desfase)
        ? "sin sincronizar" : `último desfase estimado con el servidor: ${datos.desfase} s`}. Tiempo orientativo.</p>
      {interrumpida && <p role="status">Interrupción en curso. Los relojes siguen contando.</p>}
      {soloLectura && <p>Jornada o edición cerrada o suspendida. Solo consulta.</p>}
      {!soloLectura && !conflicto && (
        <div className={styles.controles}>
          {acciones(hitos, interrumpida).map(([tipo, texto]) => (
            <Button key={tipo} variant={tipo === "INTERRUPCION" ? "secondary" : "primary"}
              onClick={evento => {
                if (evento.detail > 1) return;
                registrar({ tipo, version: marcas.length, operationId: crypto.randomUUID(), observadaEn: new Date().toISOString() });
              }}>
              {texto}
            </Button>
          ))}
        </div>
      )}
      <h4>{pendiente ? "Historial de marcas" : "Marcas recibidas"}</h4>
      <ol className={styles.lista}>
        {marcas.map(m => <li key={m.version}>
          <div className={styles.fila}>{nombres[m.tipo]}<time dateTime={m.observadaEn}>{hora.format(new Date(m.observadaEn))}</time></div>
          {pendiente && (m.pendiente ? "Pendiente de recepción" : "Recibida")}
        </li>)}
      </ol>
      <Button variant="secondary" onClick={volver}>Volver al programa</Button>
    </section>
  );
}
