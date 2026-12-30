import { useMemo, useState } from "react";
import { variablesEstiloComparsa } from "../../../../shared/theme/paleta-comparsa.js";
import { esLogoDataUrlSeguro } from "../../../../shared/utils/logo-comparsa.js";
import { notas, permiteNoPresentadoEnFila } from "../../utils/planilla-local.js";
import {
  bloquesActivosPorPosicion,
  buscarProximaPasadaEvaluacion,
  contarProgresoPasada,
} from "./recorrido-jurado.js";
import { IconoAlerta, IconoCheck } from "../IconosJurado/IconosJurado.jsx";
import styles from "../PanelJurado/PanelJurado.module.css";

function etiquetaRubro(rubro) {
  return rubro?.padreNombre ? `${rubro.padreNombre} › ${rubro.nombre}` : rubro?.nombre ?? "";
}

function estadoCriterio(crit, requeridas, puntajes) {
  if (!crit.corresponde || crit.esInformativo || !crit.filaId) {
    return { tipo: "GRIS", etiqueta: "No corresponde a tu especialidad" };
  }
  if (crit.heredada) {
    return { tipo: "HEREDADA", etiqueta: "Puntaje heredado (no editable)" };
  }
  if (!requeridas.has(crit.filaId)) {
    return { tipo: "INFO", etiqueta: "Referencia informativa" };
  }
  const valor = puntajes[crit.filaId];
  if (valor === 0 || notas.includes(valor)) {
    return { tipo: "VOTADO", etiqueta: "Votado" };
  }
  return { tipo: "PENDIENTE", etiqueta: "Pendiente" };
}

export function VistaPlanillaPasadas({
  recorrido,
  filasPorId,
  comparsasCatalogo,
  esOscuro = false,
  requeridas,
  puntajes,
  camposDeshabilitados,
  modoVista,
  onCambioModoVista,
  pasadaActivaId,
  onCambioPasadaActiva,
  onSolicitarVoto,
}) {
  const [verOrdenCompleto, setVerOrdenCompleto] = useState(false);

  const listaPasadas = useMemo(() => {
    const out = [];
    for (const grupo of recorrido ?? []) {
      const bloquePorId = bloquesActivosPorPosicion(grupo.elementos ?? []);
      const pasadasComp = (grupo.elementos ?? []).filter((el) => el.tipo === "PASADA");
      const totalComp = pasadasComp.length;
      pasadasComp.forEach((p, idx) => {
        out.push({
          ...p,
          comparsaId: grupo.comparsa?.id ?? p.sujeto?.comparsa?.id ?? null,
          comparsaNombre: grupo.comparsa?.nombre ?? p.sujeto?.comparsa?.nombre ?? "",
          comparsaColor: grupo.comparsa?.colorPrimario ?? p.sujeto?.comparsa?.colorPrimario ?? null,
          comparsaLogo: grupo.comparsa?.logoDataUrl ?? p.sujeto?.comparsa?.logoDataUrl ?? null,
          posicionEnComparsa: idx + 1,
          totalEnComparsa: totalComp,
          bloqueEtiqueta: bloquePorId.get(p.id) ?? "Bloque principal",
        });
      });
    }
    return out;
  }, [recorrido]);

  const indiceActual = useMemo(() => {
    const idx = listaPasadas.findIndex((p) => p.id === pasadaActivaId);
    return idx >= 0 ? idx : 0;
  }, [listaPasadas, pasadaActivaId]);

  const pasadaActual = listaPasadas[indiceActual] ?? null;

  const progresoJornada = useMemo(() => {
    let total = 0;
    let completadas = 0;
    for (const p of listaPasadas) {
      const prog = contarProgresoPasada(p, requeridas, puntajes);
      total += prog.requeridas;
      completadas += prog.completadas;
    }
    return { completadas, requeridas: total };
  }, [listaPasadas, requeridas, puntajes]);

  function irAProximaEvaluacion(soloPendientes = false) {
    const idx = buscarProximaPasadaEvaluacion(listaPasadas, indiceActual, requeridas, puntajes, { soloPendientes });
    if (idx >= 0) {
      onCambioPasadaActiva?.(listaPasadas[idx].id);
    } else if (soloPendientes) {
      const desdeInicio = buscarProximaPasadaEvaluacion(listaPasadas, -1, requeridas, puntajes, { soloPendientes: true });
      if (desdeInicio >= 0) onCambioPasadaActiva?.(listaPasadas[desdeInicio].id);
    }
  }

  return (
    <section aria-label="Votación por pasadas del desfile" className={styles.mainCol}>
      <div className={styles.pasadasToolbar}>
        <div role="tablist" aria-label="Modo de visualización de planilla" className={styles.pasadasTabs}>
          <button
            type="button"
            role="tab"
            aria-selected={modoVista === "tarjetas"}
            className={modoVista === "tarjetas" ? styles.btnPrimary : styles.btnSecondary}
            onClick={() => onCambioModoVista?.("tarjetas")}
          >
            Tarjetas por pasada
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={modoVista === "planilla"}
            className={modoVista === "planilla" ? styles.btnPrimary : styles.btnSecondary}
            onClick={() => onCambioModoVista?.("planilla")}
          >
            Planilla completa
          </button>
        </div>

        <div className={styles.pasadasToolbarMeta}>
          <span className={`${styles.badge} ${styles.badgeNeutral}`}>
            Jornada: {progresoJornada.completadas} de {progresoJornada.requeridas}
          </span>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={() => setVerOrdenCompleto((prev) => !prev)}
          >
            {verOrdenCompleto ? "Ocultar orden completo" : "Ver orden completo"}
          </button>
        </div>
      </div>

      {verOrdenCompleto ? (
        <div className={styles.reviewTableCard} role="region" aria-label="Orden completo del desfile">
          {(recorrido ?? []).map((grupo) => (
            <div key={grupo.comparsa.id}>
              <div className={styles.reviewGroupHeader}>
                <strong>{grupo.comparsa.nombre}</strong>
              </div>
              {(grupo.elementos ?? []).map((el) => {
                if (el.tipo === "BLOQUE") {
                  return (
                    <div key={el.id} className={styles.orderBlockRow}>
                      <span>
                        <strong>{el.titulo}</strong>
                        {el.descripcion ? ` · ${el.descripcion}` : ""}
                      </span>
                      <span className={`${styles.badge} ${styles.badgeNeutral}`}>Separador informativo</span>
                    </div>
                  );
                }
                const prog = contarProgresoPasada(el, requeridas, puntajes);
                return (
                  <button
                    key={el.id}
                    type="button"
                    className={styles.orderPassRow}
                    onClick={() => {
                      onCambioPasadaActiva?.(el.id);
                      onCambioModoVista?.("tarjetas");
                      setVerOrdenCompleto(false);
                    }}
                  >
                    <span className={styles.orderPassLabel}>
                      Pasada {el.orden}: {el.sujeto?.nombre ?? el.sujeto?.tipo}
                      {el.esInformativa ? " (informativa)" : ""}
                    </span>
                    <span className={`${styles.badge} ${prog.requeridas === 0 ? styles.badgeNeutral : prog.completadas === prog.requeridas ? styles.badgeSuccess : styles.badgeWarning}`}>
                      {prog.requeridas === 0 ? "No corresponde" : `${prog.completadas} de ${prog.requeridas}`}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      ) : null}

      {modoVista === "tarjetas" && pasadaActual ? (() => {
        const prog = contarProgresoPasada(pasadaActual, requeridas, puntajes);
        const hayAnterior = indiceActual > 0;
        const haySiguiente = indiceActual < listaPasadas.length - 1;
        const sinEvaluaciones = prog.requeridas === 0;
        const completaPasada = !sinEvaluaciones && prog.completadas === prog.requeridas;
        const comparsaInfo = pasadaActual.comparsaId ? comparsasCatalogo?.get(pasadaActual.comparsaId) : null;
        const colorPrimario = comparsaInfo?.colorPrimario ?? pasadaActual.comparsaColor ?? null;
        const logoDataUrl = comparsaInfo?.logoDataUrl ?? pasadaActual.comparsaLogo ?? null;
        const estiloComparsa = variablesEstiloComparsa(colorPrimario, { oscuro: esOscuro });
        const tieneColorComparsa = Boolean(estiloComparsa["--comparsa-header-bg"]);

        return (
          <article
            className={`${styles.scoreCard} ${sinEvaluaciones ? styles.scoreCardMuted : completaPasada ? styles.scoreCardScored : styles.scoreCardActive}`}
            style={estiloComparsa}
            aria-label={`${pasadaActual.comparsaNombre} · Pasada ${pasadaActual.posicionEnComparsa} de ${pasadaActual.totalEnComparsa}`}
          >
            <div className={`${styles.scoreCardHeader} ${tieneColorComparsa ? styles.scoreCardHeaderThemed : ""}`}>
              <div className={styles.scoreCardTitles}>
                <p className={styles.comparsaLabel}>
                  {esLogoDataUrlSeguro(logoDataUrl) ? (
                    <img src={logoDataUrl} alt="" className={styles.comparsaLogoMd} />
                  ) : null}
                  <span>{pasadaActual.comparsaNombre}</span>
                </p>
                <h3 className={styles.rubroTitle}>
                  {pasadaActual.sujeto?.nombre ?? pasadaActual.sujeto?.tipo}
                </h3>
                {pasadaActual.sujeto?.representacion ? (
                  <p className={styles.subjectDetailLine}>{pasadaActual.sujeto.representacion}</p>
                ) : null}
                <div className={styles.passMetaRow}>
                  <span className={styles.passMetaText}>
                    {pasadaActual.comparsaNombre} · Pasada {pasadaActual.posicionEnComparsa} de {pasadaActual.totalEnComparsa} · {pasadaActual.bloqueEtiqueta}
                  </span>
                  <span
                    className={`${styles.badge} ${sinEvaluaciones ? styles.badgeNeutral : completaPasada ? styles.badgeSuccess : styles.badgeWarning} ${tieneColorComparsa ? styles.passHeaderBadge : ""}`}
                  >
                    {sinEvaluaciones
                      ? "No corresponde a tu especialidad"
                      : `${prog.completadas} de ${prog.requeridas}`}
                  </span>
                </div>
              </div>
            </div>

            <div className={styles.scoreCardBody}>
              <div className={styles.criteriaList}>
                {(pasadaActual.criterios ?? []).map((crit, cIdx) => {
                  const estado = estadoCriterio(crit, requeridas, puntajes);
                  const nombreRubro = etiquetaRubro(crit.rubro);
                  const filaRef = crit.filaId ? filasPorId.get(crit.filaId) : null;
                  const permiteAusencia = permiteNoPresentadoEnFila(filaRef ?? { rubro: crit.rubro });

                  if (estado.tipo === "GRIS" || estado.tipo === "INFO" || estado.tipo === "HEREDADA") {
                    return (
                      <div
                        key={`${pasadaActual.id}-${crit.rubro?.id}-${cIdx}`}
                        className={styles.criterionMutedRow}
                      >
                        <span className={styles.criterionMutedTitle}>{nombreRubro}</span>
                        <span className={`${styles.badge} ${styles.badgeNeutral}`}>
                          {estado.etiqueta}
                        </span>
                      </div>
                    );
                  }

                  const evaluada = estado.tipo === "VOTADO";
                  return (
                    <div
                      key={crit.filaId}
                      role="group"
                      aria-label={`${pasadaActual.comparsaNombre} · ${nombreRubro}`}
                      className={styles.criterionBlock}
                    >
                      <div className={styles.criterionHeader}>
                        <strong className={styles.criterionTitle}>{nombreRubro}</strong>
                        {!evaluada ? (
                          <span className={`${styles.badge} ${styles.badgeNeutral}`}>
                            Pendiente
                          </span>
                        ) : null}
                      </div>
                      {evaluada ? (
                        <div className={styles.decisionBox}>
                          <span className={styles.decisionIcon}>
                            <IconoCheck size={22} />
                          </span>
                          <div className={styles.decisionTextGroup}>
                            <strong className={styles.decisionHeadline}>Votado</strong>
                            <span className={styles.decisionSub}>Decisión registrada · No modificable</span>
                          </div>
                        </div>
                      ) : (
                        <>
                          <p className={styles.scalePrompt}>Seleccioná una puntuación del 1 al 5</p>
                          <div className={styles.scaleGrid}>
                            {notas.map((nota) => (
                              <button
                                key={nota}
                                type="button"
                                disabled={camposDeshabilitados}
                                className={styles.scoreTile}
                                aria-label={`Puntuar ${nombreRubro} con ${nota}`}
                                onClick={() => onSolicitarVoto?.({
                                  id: crit.filaId,
                                  comparsa: pasadaActual.comparsaNombre,
                                  rubro: nombreRubro,
                                  participante: pasadaActual.sujeto?.nombre ?? null,
                                  valor: nota,
                                })}
                              >
                                {nota}
                              </button>
                            ))}
                          </div>
                          {permiteAusencia ? (
                            <button
                              type="button"
                              disabled={camposDeshabilitados}
                              className={styles.btnWarning}
                              onClick={() => onSolicitarVoto?.({
                                id: crit.filaId,
                                comparsa: pasadaActual.comparsaNombre,
                                rubro: nombreRubro,
                                participante: pasadaActual.sujeto?.nombre ?? null,
                                valor: 0,
                              })}
                            >
                              <IconoAlerta size={15} />
                              No se presentó
                            </button>
                          ) : null}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className={styles.stepperNav}>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  disabled={!hayAnterior}
                  onClick={() => hayAnterior && onCambioPasadaActiva?.(listaPasadas[indiceActual - 1].id)}
                >
                  ← Anterior
                </button>
                <div className={styles.stepperCenter}>
                  <span className={styles.stepperCounter}>
                    PASADA {pasadaActual.posicionEnComparsa} DE {pasadaActual.totalEnComparsa}
                  </span>
                  {sinEvaluaciones ? (
                    <button
                      type="button"
                      className={styles.btnPrimary}
                      onClick={() => irAProximaEvaluacion(false)}
                    >
                      Ir a la próxima evaluación
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      onClick={() => irAProximaEvaluacion(true)}
                    >
                      Próxima pendiente
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  disabled={!haySiguiente}
                  onClick={() => haySiguiente && onCambioPasadaActiva?.(listaPasadas[indiceActual + 1].id)}
                >
                  Siguiente →
                </button>
              </div>
            </div>
          </article>
        );
      })() : null}

      {modoVista === "planilla" ? (
        <div className={`${styles.reviewTableCard} ${styles.sheetTableWrap}`} role="region" aria-label="Planilla completa">
          <table className={styles.sheetTable}>
            <thead>
              <tr>
                <th scope="col">Pasada</th>
                <th scope="col">Comparsa / Bloque</th>
                <th scope="col">Participante</th>
                <th scope="col">Criterio</th>
                <th scope="col">Estado / Nota</th>
              </tr>
            </thead>
            <tbody>
              {listaPasadas.flatMap((p) => (
                (p.criterios ?? []).map((crit, cIdx) => {
                  const estado = estadoCriterio(crit, requeridas, puntajes);
                  const nombreRubro = etiquetaRubro(crit.rubro);
                  const filaRef = crit.filaId ? filasPorId.get(crit.filaId) : null;
                  const permiteAusencia = permiteNoPresentadoEnFila(filaRef ?? { rubro: crit.rubro });
                  return (
                    <tr
                      key={`${p.id}-${crit.rubro?.id}-${cIdx}`}
                      className={estado.tipo === "GRIS" ? styles.sheetRowMuted : undefined}
                    >
                      <td className={styles.sheetNumCell}>{p.posicionEnComparsa}</td>
                      <td>
                        <span className={styles.sheetPrimaryCell}>{p.comparsaNombre}</span>
                        <span className={styles.sheetSecondaryCell}>{p.bloqueEtiqueta}</span>
                      </td>
                      <td><span className={styles.sheetPrimaryCell}>{p.sujeto?.nombre ?? p.sujeto?.tipo}</span></td>
                      <td>{nombreRubro}</td>
                      <td>
                        {estado.tipo === "PENDIENTE" ? (
                          <div className={styles.sheetScoreGroup}>
                            {notas.map((nota) => (
                              <button
                                key={nota}
                                type="button"
                                disabled={camposDeshabilitados}
                                className={styles.sheetScoreTile}
                                aria-label={`Planilla ${nombreRubro} nota ${nota}`}
                                onClick={() => onSolicitarVoto?.({
                                  id: crit.filaId,
                                  comparsa: p.comparsaNombre,
                                  rubro: nombreRubro,
                                  participante: p.sujeto?.nombre ?? null,
                                  valor: nota,
                                })}
                              >
                                {nota}
                              </button>
                            ))}
                            {permiteAusencia ? (
                              <button
                                type="button"
                                disabled={camposDeshabilitados}
                                className={`${styles.sheetScoreTile} ${styles.sheetScoreZero}`}
                                aria-label={`Planilla ${nombreRubro} no se presentó`}
                                title="No se presentó"
                                onClick={() => onSolicitarVoto?.({
                                  id: crit.filaId,
                                  comparsa: p.comparsaNombre,
                                  rubro: nombreRubro,
                                  participante: p.sujeto?.nombre ?? null,
                                  valor: 0,
                                })}
                              >
                                0
                              </button>
                            ) : null}
                          </div>
                        ) : estado.tipo === "VOTADO" ? (
                          <span className={`${styles.badge} ${styles.badgeSuccess}`}>
                            <IconoCheck size={13} />
                            Votado
                          </span>
                        ) : (
                          <span className={`${styles.badge} ${styles.badgeNeutral}`}>
                            {estado.etiqueta}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
