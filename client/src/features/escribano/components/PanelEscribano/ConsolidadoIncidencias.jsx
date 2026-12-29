import styles from "../../PanelEscribano.module.css";

export function formatearMmSs(segundos) {
  const total = Math.max(0, Math.trunc(Number(segundos) || 0));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function textoEstadoIntegrantes(comparsa) {
  const cantidad = comparsa.nochesConIncumplimientoIntegrantes ?? 0;
  const etiquetaJornada = cantidad === 1 ? "1 jornada" : `${cantidad} jornadas`;
  if (cantidad >= 3) {
    return `${etiquetaJornada} con incumplimiento — requiere resolución con acta (sin exclusión automática)`;
  }
  if (cantidad > 0) {
    return `${etiquetaJornada} con incumplimiento — sin exclusión automática`;
  }
  return "Sin incumplimientos de integrantes";
}

function describirTiempos(resumen) {
  if (!resumen) return [];
  const lineas = [];
  if (Number(resumen.retrasoIngresoSegundos) > 0) {
    lineas.push(
      `Retraso de ingreso: ${formatearMmSs(resumen.retrasoIngresoSegundos)}${resumen.cedeTurno ? " · cede turno" : ""}`,
    );
  }
  if (Number(resumen.excesoSalidaSegundos) > 0) {
    lineas.push(`Exceso de salida: ${formatearMmSs(resumen.excesoSalidaSegundos)}`);
  }
  if (Number.isFinite(Number(resumen.bateriaSegundos)) && resumen.bateriaSegundos !== null && resumen.bateriaSegundos !== undefined) {
    const seg = Number(resumen.bateriaSegundos);
    const nota = seg < 300 ? " · inferior a 5 min (alerta)" : seg > 480 ? " · supera 8 min" : "";
    lineas.push(`Show de batería: ${formatearMmSs(seg)}${nota}`);
  }
  return lineas;
}

export function ConsolidadoIncidencias({ datos }) {
  if (!datos) return null;
  const generales = datos.incidentesGenerales ?? [];
  const comparsas = datos.comparsas ?? [];

  return (
    <section aria-label="Consolidado de incidencias del desfile" className={styles.informes}>
      <h3>Consolidado de incidencias del desfile</h3>
      <p>Alertas consolidadas de las jornadas competitivas. No generan sanciones ni exclusiones automáticas.</p>

      {generales.length > 0 && (
        <div>
          <h4>Incidentes generales</h4>
          <ul>
            {generales.map((inc, idx) => (
              <li key={inc.operacionId ?? idx}>{inc.descripcion}</li>
            ))}
          </ul>
        </div>
      )}

      {comparsas.length === 0 ? (
        <p>Sin comparsas para consolidar.</p>
      ) : (
        comparsas.map((comparsa) => (
          <article key={comparsa.id}>
            <h4>{comparsa.nombre}</h4>
            <p>{textoEstadoIntegrantes(comparsa)}</p>
            {comparsa.incumplimientosDistintosEntreNoches && (
              <p role="status">
                Incumplimientos distintos entre jornadas (pendiente C3: requiere ratificación antes de resolver exclusión).
              </p>
            )}
            {(comparsa.noches ?? []).length > 0 && (
              <ul>
                {comparsa.noches.map((noche) => {
                  const tiempos = describirTiempos(noche.resumenTiempos);
                  return (
                    <li key={`${comparsa.id}-${noche.nocheId}`}>
                      <strong>{noche.nocheNombre}</strong>
                      {tiempos.length > 0 && <p>{tiempos.join(" · ")}</p>}
                      {noche.alertasIntegrantes?.length > 0 && (
                        <p>Integrantes: {noche.alertasIntegrantes.join(", ")}</p>
                      )}
                      {noche.dimensionesAlertas?.length > 0 && (
                        <p>Dimensiones: {noche.dimensionesAlertas.join(", ")}</p>
                      )}
                      {(noche.incidentes ?? []).map((inc, idx) => (
                        <p key={inc.operacionId ?? idx}>Incidente: {inc.descripcion}</p>
                      ))}
                    </li>
                  );
                })}
              </ul>
            )}
          </article>
        ))
      )}
    </section>
  );
}
