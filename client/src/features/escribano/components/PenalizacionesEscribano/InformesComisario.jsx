import styles from "../../PanelEscribano.module.css";

const etiquetas = {
  evidencia: "Evidencia", participantes: "Participantes", servicio: "Servicio técnico",
  coc: "Comunicación a la COC", descargo: "Descargo", resolucion: "Resolución de la COC",
};
const formato = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Cordoba", dateStyle: "short", timeStyle: "medium",
});
const fecha = valor => valor ? formato.format(new Date(valor)) : "Sin registrar";

function Constancias({ incidentes, penalizaciones, registrar }) {
  return incidentes.map(incidente => (
    <article key={incidente.operacionId}>
      <strong>#{incidente.version} · {incidente.descripcion}</strong>
      {[incidente, ...incidente.ampliaciones].map((registro, indice) => (
        <div key={registro.operacionId ?? registro.version}>
          <small>{indice ? "Ampliación" : "Hecho"} · {fecha(registro.observadaEn)}</small>
          {Object.entries(registro.campos).map(([campo, texto]) =>
            <p key={campo}>{etiquetas[campo]}: {texto}</p>)}
        </div>
      ))}
      {penalizaciones.filter(p => p.incidenteId === incidente.operacionId).map(p =>
        <p key={p.id}>Penalización {p.estado.toLowerCase()} · {p.referenciaActa} · Informe v{p.informeVersion}</p>)}
      {registrar && (
        <button type="button" className={styles.btnPrimary} onClick={() => registrar(incidente)}>
          Registrar penalización desde este incidente
        </button>
      )}
    </article>
  ));
}

export function InformesComisario({ informes, penalizaciones, registrarDesdePasada }) {
  if (!informes.length) return null;
  return (
    <section className={styles.informes} aria-label="Informes del Comisario">
      <h3>Informes del Comisario</h3>
      <p>Muestras no oficiales. Los incidentes no generan descuentos. Para sancionar necesitás un acta.</p>
      {informes.map(informe => (
        <details key={informe.id}>
          <summary>{informe.nombre} · Versión {informe.version} · Pendientes: {informe.pendientes.length}</summary>
          <p>{informe.autor} · {fecha(informe.generadoEn)}</p>
          {informe.motivo && <p>Rectificación: {informe.motivo}</p>}
          <p>Referencias de firma: {informe.referencias?.map(f =>
            f === "COMISARIO" ? "Comisario" : "Representante legal").join(", ") || "ninguna"}.</p>
          <ul>{informe.pendientes.map((texto, i) => <li key={i}>{texto}</li>)}</ul>
          {!!informe.incidentesGenerales.length && <h4>Incidentes generales</h4>}
          <Constancias incidentes={informe.incidentesGenerales} penalizaciones={penalizaciones} />
          {informe.pasadas.map(({ pasada, desarrollo, conteos, dimensiones = [], incidentes }) => (
            <section key={pasada.id}>
              <h4>{pasada.comparsa}</h4>
              <p>Ingreso: {fecha(desarrollo?.ingreso)} · Salida: {fecha(desarrollo?.salida)}</p>
              <p>Batería: {fecha(desarrollo?.inicioBateria)} — {fecha(desarrollo?.finBateria)}</p>
              {conteos.map(c => <p key={c.operacionId}>
                Conteo #{c.version}: {c.declarado.total} declarados, {c.observado.total} observados.
                {" "}Bailarines: {c.observado.bailarines} (de 4 a 11 años: {c.observado.menores}).
                {" "}Ritmistas: {c.observado.ritmistas} (mayores de 11: {c.observado.mayores11}). {c.observaciones}
              </p>)}
              {dimensiones.map(d => (
                <div key={d.operacionId ?? d.version}>
                  <p>
                    Dimensiones #{d.version}
                    {d.referenciaActaInicial ? ` · ${d.referenciaActaInicial}` : ""}
                    {typeof d.cronometrosSincronizados === "boolean"
                      ? ` · Cronómetros sincronizados: ${d.cronometrosSincronizados ? "Sí" : "No"}`
                      : ""}
                  </p>
                  {(d.estructuras ?? []).map((e, idx) => (
                    <p key={idx}>
                      {e.nombre || e.tipo}: {e.anchoM} m × {e.largoM} m
                      {e.alertas?.length ? ` · Alertas: ${e.alertas.join(", ")}` : ""}
                    </p>
                  ))}
                </div>
              ))}
              {!incidentes.length && <p>Sin incidentes registrados.</p>}
              <Constancias incidentes={incidentes} penalizaciones={penalizaciones}
                registrar={registrarDesdePasada?.(informe, pasada.id)} />
            </section>
          ))}
          <small>SHA-256 del PDF: {informe.sha256}</small>
        </details>
      ))}
    </section>
  );
}
