import { useEffect, useRef, useState } from "react";
import { Modal } from "../../../../components/Modal/Modal.jsx";
import { useActualizacionEnVivo } from "../../../../shared/hooks/use-actualizacion-en-vivo.js";
import { esReglamentoModerno } from "../../../../shared/version-reglas.js";
import panelStyles from "../../../../shared/styles/PanelEscenario.module.css";
import styles from "./ResultadosEdicion.module.css";
import { SimulacionResultados } from "./SimulacionResultados.jsx";

function fmt(valor) {
  return Number(valor).toFixed(2).replace(".", ",");
}

const CUERPO_REINA = /reina\s+de(?:l)?\s+carnaval/i;
const PUESTOS_REINA = ["Reina del Carnaval", "Primera Princesa", "Segunda Princesa"];

export function tituloRubro(rubro) {
  const nombre = rubro?.nombre?.trim() ?? "";
  if (nombre) return nombre.replace(/_/g, " ");
  const codigo = rubro?.codigo?.trim() ?? "";
  return codigo.replace(/_/g, " ");
}

function rubroReina(rubros) {
  return rubros.find(({ rubro }) => CUERPO_REINA.test(tituloRubro(rubro))) ?? null;
}

function podioReina(bloque) {
  if (!bloque) return [];
  return PUESTOS_REINA.map((cargo, indice) => ({ cargo, puesto: indice + 1 }));
}

function ganadorEmpate(activo, ambito, rubroId = null, posicion = 1) {
  const empate = activo.empates?.find(
    (e) => e.estado === "RESUELTO"
      && e.ambito === ambito
      && (!rubroId || e.rubro?.id === rubroId)
      && (e.posicionEmpatada ?? 1) === posicion,
  );
  if (!empate?.resolucion) return null;
  if (ambito === "COMPARSA") {
    return activo.comparsas.find((c) => c.comparsa.id === empate.resolucion.ganadorId) ?? null;
  }
  const bloque = rubroId ? activo.rubros.find((b) => b.rubro.id === rubroId) : null;
  const lista = bloque ? bloque.resultados : activo.rubros.flatMap((b) => b.resultados);
  return lista.find((r) => r.sujeto.id === empate.resolucion.ganadorId) ?? null;
}

function estadoComparsaPrimero(activo) {
  const lideres = activo.comparsas.filter((c) => !c.descalificadaComparsa && c.posicion === 1);
  if (lideres.length === 1 && !lideres[0].empatado) {
    return { ganadora: lideres[0], empatadas: [], resuelta: false };
  }
  const resuelta = ganadorEmpate(activo, "COMPARSA", null, 1);
  if (resuelta && !resuelta.descalificadaComparsa) {
    return { ganadora: resuelta, empatadas: [], resuelta: true };
  }
  return { ganadora: null, empatadas: lideres, resuelta: false };
}

function estadoRubroPuesto(bloque, activo, puesto = 1) {
  const resuelta = ganadorEmpate(activo, "RUBRO", bloque.rubro.id, puesto);
  if (resuelta) {
    return { ganadora: resuelta, empatados: [], resuelta: true };
  }
  const empatados = bloque.resultados.filter((r) => r.posicion === puesto);
  if (empatados.length === 1 && !empatados[0].empatado) {
    return { ganadora: empatados[0], empatados: [], resuelta: false };
  }
  if (empatados.length === 0) {
    // Si un puesto previo empató y ya fue resuelto, el candidato restante ocupa este puesto.
    const usados = new Set(
      (activo.empates ?? [])
        .filter((e) => e.estado === "RESUELTO" && e.ambito === "RUBRO" && e.rubro?.id === bloque.rubro.id && (e.posicionEmpatada ?? 1) < puesto)
        .map((e) => e.resolucion?.ganadorId)
        .filter(Boolean),
    );
    const remanentes = bloque.resultados.filter((r) => {
      if (r.posicion >= puesto || usados.has(r.sujeto.id)) return false;
      return Boolean(ganadorEmpate(activo, "RUBRO", bloque.rubro.id, r.posicion));
    });
    if (remanentes.length === 1) {
      return { ganadora: remanentes[0], empatados: [], resuelta: false };
    }
  }
  return { ganadora: null, empatados, resuelta: false };
}

function puestoReina(bloque, activo, puesto) {
  return estadoRubroPuesto(bloque, activo, puesto);
}

// Resultados del evento elegido en el panel del Escribano. Se habilitan con el cierre total.
export function SeccionResultadosEscribano({ api, edicion, onEscrutinioAbierto }) {
  return (
    <section aria-labelledby="titulo-resultados-escribano" className={panelStyles.stageCard}>
      <div className={panelStyles.stageHeader}>
        <div>
          <h2 id="titulo-resultados-escribano" className={panelStyles.stageTitle}>Resultados y publicación</h2>
          <p className={panelStyles.stageDesc}>
            Revisá las notas, resolvé los empates y publicá los resultados cuando estén aprobados.
          </p>
        </div>
      </div>
      {!edicion ? (
        <p>Elegí un evento para consultar sus resultados.</p>
      ) : edicion.estado !== "CLOSED" ? (
        <p role="status" className={`${panelStyles.statusBanner} ${panelStyles.statusWarn}`}>
          Cierra la votación completa de la edición para {esReglamentoModerno(edicion) ? "poder abrir el escrutinio." : "habilitar el cálculo y la consulta de resultados."}
        </p>
      ) : (
        <VistaResultadosEdicion key={edicion.id} api={api} edicion={edicion} puedeOperar onEscrutinioAbierto={onEscrutinioAbierto} />
      )}
    </section>
  );
}

function EstadoSnapshot({ activo, hayEmpatesPendientes }) {
  if (!activo) return <p>Todavía no se calcularon resultados para esta edición.</p>;
  if (activo.estado === "PUBLICADO") {
    return <p role="status">Resultados publicados oficialmente.</p>;
  }
  return (
    <p role="status">
      Snapshot #{activo.numero} calculado (sin publicar).
      {hayEmpatesPendientes && " Resolvé todos los empates pendientes antes de publicar."}
    </p>
  );
}

function SelectorSnapshot({ snapshots, activo, onChange }) {
  return (
    <label className={styles.selectorSnapshot}>
      Snapshot
      <select name="snapshotCalculoId" value={activo?.id ?? ""} onChange={(e) => onChange(e.target.value)}>
        {snapshots.map((s) => (
          <option key={s.id} value={s.id}>
            #{s.numero} · {s.estado === "PUBLICADO" ? "Publicado" : "Calculado"}
          </option>
        ))}
      </select>
    </label>
  );
}

function BloqueIncidenciasAsistencia({ api, edicion, puedeOperar }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [activa, setActiva] = useState(null);
  const [motivo, setMotivo] = useState("");
  const [referenciaActa, setReferenciaActa] = useState("");
  const [efecto, setEfecto] = useState("CONSERVAR_VOTOS_ORIGINALES");
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!puedeOperar || typeof api.listarIncidenciasAsistencia !== "function") return undefined;
    let vigente = true;
    api.listarIncidenciasAsistencia(edicion.id).then((res) => {
      if (!vigente) return;
      if (!res?.ok) {
        setError(res?.cuerpo?.mensaje ?? "");
        return;
      }
      setError("");
      setItems(res.cuerpo?.items ?? []);
    }).catch(() => {});
    return () => { vigente = false; };
  }, [api, edicion.id, puedeOperar]);

  if (!puedeOperar || typeof api.listarIncidenciasAsistencia !== "function") return null;
  if (!items?.length && !error) return null;

  async function confirmarResolucion() {
    if (enviando || !activa) return;
    if (!motivo.trim() || !referenciaActa.trim()) {
      setError("Ingresá motivo y referencia al acta escrita.");
      return;
    }
    setEnviando(true);
    setError("");
    try {
      const res = await api.resolverIncidenciaAsistencia(edicion.id, activa.id, {
        operationId: crypto.randomUUID(),
        motivoResolucion: motivo.trim(),
        referenciaActa: referenciaActa.trim(),
        efectoAutorizado: efecto,
      });
      if (!res?.ok) {
        setError(res?.cuerpo?.mensaje ?? "No se pudo resolver la incidencia.");
        return;
      }
      setItems((prev) => (prev ?? []).map((it) => (it.id === res.cuerpo.id ? res.cuerpo : it)));
      setActiva(null);
      setMotivo("");
      setReferenciaActa("");
    } catch {
      setError("No se pudo confirmar la resolución de la incidencia.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section aria-label="Incidencias de asistencia" className={styles.bloque}>
      <h4 className={styles.bloqueTitulo}>
        Incidencias de asistencia contradictoria
        {items?.some((i) => i.estado === "PENDIENTE") && (
          <span className={`${styles.badge} ${styles.badgeAlerta}`}>Pendientes</span>
        )}
      </h4>
      {error && <p role="alert">{error}</p>}
      <ul className={styles.listaEmpates}>
        {(items ?? []).map((inc) => (
          <li key={inc.id} className={styles.empate}>
            <div>
              <p>
                <strong>{inc.noche?.nombre ?? "Jornada"} · {inc.comparsa?.nombre}</strong> — {inc.rubro?.nombre} ({inc.sujeto?.nombre}) ·{" "}
                Estado: {inc.estado === "RESUELTA" ? "Resuelta" : "Pendiente"}
              </p>
              <small>
                {(inc.detalleEspecialidades ?? []).map((d) => `${d.especialidadNombre ?? d.especialidadCodigo}: ${d.noPresentado ? "Ausente" : "Presente"}`).join(" · ")}
                {inc.referenciaActa ? ` — Acta: ${inc.referenciaActa}` : ""}
              </small>
            </div>
            {inc.estado === "PENDIENTE" && typeof api.resolverIncidenciaAsistencia === "function" && (
              <button
                type="button"
                onClick={() => { setError(""); setMotivo(""); setReferenciaActa(""); setEfecto("CONSERVAR_VOTOS_ORIGINALES"); setActiva(inc); }}
              >
                Registrar resolución COC
              </button>
            )}
          </li>
        ))}
      </ul>
      {activa && (
        <Modal title="Resolver incidencia de asistencia" onClose={() => { if (!enviando) setActiva(null); }}>
          <div className={styles.modalCuerpo}>
            <p>La resolución queda registrada como constancia de la COC sin modificar los votos originales.</p>
            <label>
              Efecto autorizado
              <select name="efectoIncidencia" value={efecto} onChange={(e) => setEfecto(e.target.value)} disabled={enviando}>
                <option value="CONSERVAR_VOTOS_ORIGINALES">Conservar votos originales</option>
                <option value="ACREDITAR_ASISTENCIA_ACTA">Acreditar asistencia por acta</option>
                <option value="CONFIRMAR_AUSENCIA_ACTA">Confirmar ausencia por acta</option>
              </select>
            </label>
            <label>
              Motivo de resolución
              <input name="motivoIncidencia" value={motivo} onChange={(e) => setMotivo(e.target.value)} required disabled={enviando} />
            </label>
            <label>
              Referencia de acta
              <input name="referenciaActaIncidencia" value={referenciaActa} onChange={(e) => setReferenciaActa(e.target.value)} required disabled={enviando} />
            </label>
            {error && <p role="alert">{error}</p>}
            <div className={styles.modalAcciones}>
              <button type="button" disabled={enviando} onClick={() => setActiva(null)}>Cancelar</button>
              <button type="button" disabled={enviando} onClick={() => void confirmarResolucion()}>Confirmar resolución</button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}

function BloqueEmpates({ activo, puedeOperar, onResolver }) {
  if (!activo?.empates?.length) return null;
  return (
    <section aria-label="Empates" className={styles.bloque}>
      <h4 className={styles.bloqueTitulo}>
        Empates en puestos premiados
        {activo.empates.some((e) => e.estado === "PENDIENTE") && (
          <span className={`${styles.badge} ${styles.badgeAlerta}`}>Pendientes de resolución</span>
        )}
      </h4>
      <ul className={styles.listaEmpates}>
        {activo.empates.map((emp) => (
          <li key={emp.id} className={styles.empate}>
            <div>
              <p>
                <strong>
                  {emp.ambito === "COMPARSA" ? "Ranking general de comparsas" : tituloRubro(emp.rubro)}
                </strong>
                {emp.posicionEmpatada > 1 ? ` (${emp.posicionEmpatada}.º puesto)` : ""}
                {" — "}Puntaje empatado: {fmt(emp.puntajeEmpatado)} · Candidatos:{" "}
                {emp.candidatos.map((c) => c.nombre).join(", ")} · Estado:{" "}
                {emp.estado === "RESUELTO" ? "Resuelto" : "Pendiente"}
              </p>
              {emp.resolucion && (
                <small>
                  Ganador: {emp.candidatos.find((c) => c.id === emp.resolucion.ganadorId)?.nombre ?? emp.resolucion.ganadorId} ·{" "}
                  {emp.resolucion.motivo} ({emp.resolucion.referenciaActa})
                </small>
              )}
            </div>
            {puedeOperar && activo.estado === "CALCULADO" && emp.estado === "PENDIENTE" && (
              <button type="button" onClick={() => onResolver(emp)}>Resolver empate</button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Podio({ activo }) {
  const bloqueReina = rubroReina(activo.rubros);
  const comparsa = estadoComparsaPrimero(activo);
  const otrosRubros = activo.rubros.filter(
    (b) => b.rubro.id !== bloqueReina?.rubro.id && !b.rubro.padreId && b.resultados.length > 0,
  );
  const hayComparsa = Boolean(comparsa.ganadora || comparsa.empatadas.length > 1);
  if (!bloqueReina && !hayComparsa && otrosRubros.length === 0) return null;

  return (
    <section aria-label="Podio oficial" className={styles.bloque}>
      <h4 className={styles.bloqueTitulo}>Ganadores y podio</h4>
      <div className={styles.podio}>
        {hayComparsa && (
          <article className={styles.podioGrupo}>
            <h5>Comparsa ganadora</h5>
            {comparsa.ganadora ? (
              <p className={styles.podioNombre}>
                {comparsa.ganadora.comparsa.nombre}
                <span className={styles.podioPuntaje}>{fmt(comparsa.ganadora.puntajeTotal)} pts</span>
                {comparsa.resuelta ? <span className={styles.podioResuelta}>Resuelto por empate</span> : null}
              </p>
            ) : (
              <p className={styles.podioPendiente}>
                Empate en 1.º puesto: {comparsa.empatadas.map((c) => c.comparsa.nombre).join(", ")}
              </p>
            )}
          </article>
        )}
        {bloqueReina && (
          <article className={styles.podioGrupo}>
            <h5>{tituloRubro(bloqueReina.rubro)}</h5>
            <ol className={styles.podioLista}>
              {podioReina(bloqueReina).map(({ cargo, puesto }) => {
                const { ganadora, empatados, resuelta } = puestoReina(bloqueReina, activo, puesto);
                return (
                  <li key={cargo} className={styles.podioItem}>
                    <span className={styles.podioCargo}>{cargo}</span>
                    {ganadora ? (
                      <span className={styles.podioNombre}>
                        {ganadora.sujeto.nombre} · {ganadora.comparsa.nombre}
                        <span className={styles.podioPuntaje}>{fmt(ganadora.puntajeNeto)} pts</span>
                        {resuelta ? <span className={styles.podioResuelta}>Resuelto por empate</span> : null}
                      </span>
                    ) : empatados.length > 1 ? (
                      <span className={styles.podioPendiente}>
                        Empate en {puesto}.º puesto: {empatados.map((r) => r.sujeto.nombre).join(", ")}
                      </span>
                    ) : (
                      <span className={styles.podioPendiente}>Sin adjudicar (sin {puesto}.º puesto)</span>
                    )}
                  </li>
                );
              })}
            </ol>
          </article>
        )}
        {otrosRubros.length > 0 && (
          <article className={`${styles.podioGrupo} ${styles.podioGrupoAncho}`}>
            <h5>Ganadores por rubro</h5>
            <ul className={styles.podioLista}>
              {otrosRubros.map((bloque) => {
                const { ganadora, empatados, resuelta } = estadoRubroPuesto(bloque, activo, 1);
                return (
                  <li key={bloque.rubro.id} className={styles.podioItem}>
                    <span className={styles.podioCargo}>{tituloRubro(bloque.rubro)}</span>
                    {ganadora ? (
                      <span className={styles.podioNombre}>
                        {ganadora.sujeto.nombre} · {ganadora.comparsa.nombre}
                        <span className={styles.podioPuntaje}>{fmt(ganadora.puntajeNeto)} pts</span>
                        {resuelta ? <span className={styles.podioResuelta}>Resuelto por empate</span> : null}
                      </span>
                    ) : empatados.length > 1 ? (
                      <span className={styles.podioPendiente}>
                        Empate en 1.º puesto: {empatados.map((r) => r.sujeto.nombre).join(", ")}
                      </span>
                    ) : (
                      <span className={styles.podioPendiente}>Sin adjudicar</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </article>
        )}
      </div>
    </section>
  );
}

function TablaRanking({ comparsas, activo }) {
  const { ganadora, resuelta } = estadoComparsaPrimero(activo);
  return (
    <section className={styles.bloque}>
      <h4 className={styles.bloqueTitulo}>Ranking general de comparsas</h4>
      <div className={styles.tablaWrap} role="region" tabIndex={0} aria-label="Ranking general de comparsas">
        <table>
          <thead>
            <tr>
              <th scope="col">Pos.</th>
              <th scope="col">Comparsa</th>
              <th scope="col">Fijos</th>
              <th scope="col">Nominativos</th>
              <th scope="col">Carros</th>
              <th scope="col">Desc. general</th>
              <th scope="col">Total</th>
              <th scope="col">Estado</th>
            </tr>
          </thead>
          <tbody>
            {comparsas.map((c) => {
              const esGanadora = ganadora?.comparsa.id === c.comparsa.id;
              return (
                <tr key={c.comparsa.id} className={esGanadora ? styles.filaGanadora : ""}>
                  <td>{c.posicion ?? "—"}</td>
                  <td>
                    <span className={styles.celdaPrincipal}>
                      {c.comparsa.nombre}
                      {esGanadora && (
                        <span className={styles.badgeGanador}>
                          {resuelta ? "Ganadora · desempate" : "Ganadora"}
                        </span>
                      )}
                    </span>
                  </td>
                  <td>{fmt(c.puntajeFijos)}</td>
                  <td>{fmt(c.puntajeNominativos)}</td>
                  <td>{fmt(c.puntajeCarros)}</td>
                  <td>{fmt(c.descuentoGeneral)}</td>
                  <td className={styles.tablaTotal}><strong>{fmt(c.puntajeTotal)}</strong></td>
                  <td className={`${styles.estadoComparsa} ${c.descalificadaComparsa || (c.empatado && !esGanadora) ? styles.estadoAlerta : ""}`}>
                    {c.descalificadaComparsa
                      ? "Descalificada (mínimo integrantes)"
                      : esGanadora && resuelta
                        ? "Adjudicada por desempate"
                        : c.empatado
                          ? "Empatada"
                          : "Habilitada"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function TablaRubros({ rubros, activo }) {
  if (!rubros.length) return null;
  return (
    <section className={styles.bloque}>
      <h4 className={styles.bloqueTitulo}>Resultados por rubro</h4>
      {rubros.map((bloque) => {
        const { ganadora, empatados, resuelta } = estadoRubroPuesto(bloque, activo, 1);
        return (
          <div key={bloque.rubro.id} className={styles.rubro}>
            <div className={styles.rubroCabecera}>
              <h5>{tituloRubro(bloque.rubro)}</h5>
              {ganadora ? (
                <p className={styles.rubroDestacado}>
                  <span className={styles.badgeGanador}>1.º puesto</span>
                  <strong>{ganadora.sujeto.nombre}</strong>
                  <span className={styles.rubroComparsa}>· {ganadora.comparsa.nombre}</span>
                  <span className={styles.podioPuntaje}>{fmt(ganadora.puntajeNeto)} pts</span>
                  {resuelta && <span className={styles.podioResuelta}>Resuelto por empate</span>}
                </p>
              ) : empatados.length > 1 ? (
                <p className={styles.rubroDestacado}>
                  <span className={`${styles.badge} ${styles.badgeAlerta}`}>
                    Empate en 1.º puesto: {empatados.map((r) => r.sujeto.nombre).join(", ")}
                  </span>
                </p>
              ) : null}
            </div>
            <div className={styles.tablaWrap} role="region" tabIndex={0} aria-label={`Resultados de ${tituloRubro(bloque.rubro)}`}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Pos.</th>
                    <th scope="col">Sujeto</th>
                    <th scope="col">Comparsa</th>
                    <th scope="col">Artístico</th>
                    <th scope="col">Descuento</th>
                    <th scope="col">Neto</th>
                  </tr>
                </thead>
                <tbody>
                  {bloque.resultados.map((r) => {
                    const esGanador = ganadora?.sujeto.id === r.sujeto.id;
                    return (
                      <tr key={r.sujeto.id} className={esGanador ? styles.filaGanadora : ""}>
                        <td>{r.posicion}</td>
                        <td>
                          <span className={styles.celdaPrincipal}>
                            {r.sujeto.nombre}
                            {esGanador && (
                              <span className={styles.badgeGanador}>
                                {resuelta ? "Ganador · desempate" : "Ganador"}
                              </span>
                            )}
                          </span>
                        </td>
                        <td>{r.comparsa.nombre}</td>
                        <td>
                          {fmt(r.puntajeArtistico)}
                          {r.detalle?.noches && (
                            <div><small>
                              {r.detalle.trajes && "Mejor traje: "}
                              {r.detalle.divisor > 1
                                ? `(${r.detalle.noches.map((n) => n.total).join(" + ")}) ÷ ${r.detalle.divisor}`
                                : r.detalle.noches.map((n) => n.total).join(" + ")}
                            </small></div>
                          )}
                        </td>
                        <td>{fmt(r.descuentoRubro)}</td>
                        <td className={styles.tablaTotal}><strong>{fmt(r.puntajeNeto)}</strong></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </section>
  );
}

function Escrutinio({ api, onCargar, cargando, error, puntajes }) {
  if (typeof api.obtenerPuntajesDetallados !== "function") return null;
  return (
    <section aria-label="Puntajes detallados" className={`${styles.bloque} ${styles.escrutinio}`}>
      <h4 className={styles.bloqueTitulo}>Escrutinio de puntajes</h4>
      <p className={styles.bloqueSubtitulo}>Notas recibidas por noche, especialidad, jurado, comparsa, rubro y sujeto.</p>
      <button type="button" disabled={cargando} onClick={onCargar}>
        {cargando ? "Cargando puntajes…" : "Ver puntajes detallados"}
      </button>
      {error && <p role="alert">{error}</p>}
      {puntajes && (
        <div className={styles.tablaWrap} role="region" tabIndex={0} aria-label="Escrutinio de puntajes">
          <table>
            <thead>
              <tr>
                <th scope="col">Noche</th>
                <th scope="col">Especialidad</th>
                <th scope="col">Jurado</th>
                <th scope="col">Comparsa</th>
                <th scope="col">Rubro</th>
                <th scope="col">Sujeto</th>
                <th scope="col">Nota</th>
              </tr>
            </thead>
            <tbody>
              {puntajes.map((p, idx) => (
                <tr key={`${p.planillaId}-${idx}`}>
                  <td>{p.noche.nombre}</td>
                  <td>{p.especialidad.nombre}</td>
                  <td>{p.autor.nombre}</td>
                  <td>{p.comparsa.nombre}</td>
                  <td>{tituloRubro(p.rubro)}</td>
                  <td>{p.sujeto.nombre}</td>
                  <td>{p.noPresentado ? "No se presentó (0)" : p.valor}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function formatearFecha(valor) {
  if (!valor) return "—";
  const fecha = new Date(valor);
  return Number.isNaN(fecha.getTime()) ? String(valor) : fecha.toISOString();
}

// Guarda el blob con el nombre devuelto por la API. Los entornos sin URL.createObjectURL
// (por ejemplo, pruebas jsdom) solo informan el resultado de la descarga.
function guardarBlob(blob, nombreArchivo) {
  if (!blob || typeof URL.createObjectURL !== "function") return false;
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombreArchivo;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

const ORDEN_FORMATOS_ACTA = [
  "EXPEDIENTE_PDF",
  "PDF",
  "CSV",
  "CLASIFICACION_PDF",
  "PREMIOS_PDF",
  "PENALIZACIONES_PDF",
  "DESGLOSE_COMPARSA_PDF",
  "PLANILLAS_CUSTODIA_PDF",
];

const ETIQUETAS_FORMATOS_ACTA = {
  EXPEDIENTE_PDF: "Expediente completo (PDF)",
  PDF: "Acta oficial (PDF)",
  CSV: "Acta oficial (CSV)",
  CLASIFICACION_PDF: "Clasificación general (PDF)",
  PREMIOS_PDF: "Premios individuales e infantiles (PDF)",
  PENALIZACIONES_PDF: "Penalizaciones y resoluciones COC (PDF)",
  DESGLOSE_COMPARSA_PDF: "Desglose por comparsa (PDF)",
  PLANILLAS_CUSTODIA_PDF: "Planillas de custodia (PDF · solo Escribano)",
};

function representacionesVisibles(representaciones, puedeEmitir) {
  const filtradas = (representaciones ?? []).filter((r) =>
    puedeEmitir || r.formato !== "PLANILLAS_CUSTODIA_PDF");
  return [...filtradas].sort((a, b) => {
    const ia = ORDEN_FORMATOS_ACTA.indexOf(a.formato);
    const ib = ORDEN_FORMATOS_ACTA.indexOf(b.formato);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
}

function etiquetaBotonDescarga(formato) {
  if (formato === "PDF" || formato === "CSV") return `Descargar ${formato}`;
  return `Descargar ${ETIQUETAS_FORMATOS_ACTA[formato] ?? formato}`;
}

function PremiacionInversa({ api, edicion, calculoId }) {
  const [premiacion, setPremiacion] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!calculoId || typeof api.obtenerPremiacionEdicion !== "function") {
      setPremiacion(null);
      return undefined;
    }
    let vigente = true;
    api.obtenerPremiacionEdicion(edicion.id, calculoId).then((res) => {
      if (!vigente) return;
      if (!res?.ok) {
        setError(res?.cuerpo?.mensaje ?? "No se pudo consultar la premiación.");
        return;
      }
      setError("");
      setPremiacion(res.cuerpo);
    }).catch(() => {
      if (vigente) setError("No se pudo consultar la premiación.");
    });
    return () => { vigente = false; };
  }, [api, edicion.id, calculoId]);

  if (!calculoId || typeof api.obtenerPremiacionEdicion !== "function") return null;

  return (
    <section aria-label="Premiación en orden inverso" className={styles.bloque}>
      <h4 className={styles.bloqueTitulo}>Premiación en orden inverso</h4>
      <p className={styles.bloqueSubtitulo}>
        Orden de entrega de premios dejando a la comparsa campeona al final.
      </p>
      {error ? (
        <p role="alert">{error}</p>
      ) : !premiacion ? (
        <p role="status">Cargando premiación…</p>
      ) : (
        <div className={styles.podio}>
          <article className={`${styles.podioGrupo} ${styles.podioGrupoAncho}`}>
            <h5>Orden de mérito inverso</h5>
            <ol className={styles.podioLista}>
              {(premiacion.ordenPremiacionInverso ?? []).map((item, idx) => (
                <li key={`${item.ambito}-${item.nombre}-${idx}`} className={styles.podioItem}>
                  <span className={styles.podioCargo}>{item.nombre}</span>
                  <span className={styles.podioNombre}>
                    {item.ganador ?? "—"}
                    {item.comparsa && item.ambito !== "COMPARSA" ? ` · ${item.comparsa}` : ""}
                  </span>
                </li>
              ))}
            </ol>
          </article>
          <article className={styles.podioGrupo}>
            <h5>Premios individuales</h5>
            {(premiacion.premiosIndividuales ?? []).length === 0 ? (
              <p>Sin premios individuales.</p>
            ) : (
              <ul className={styles.podioLista}>
                {premiacion.premiosIndividuales.map((p, idx) => (
                  <li key={`${p.nombre}-${idx}`} className={styles.podioItem}>
                    <span className={styles.podioCargo}>{p.nombre}</span>
                    <span className={styles.podioNombre}>{p.ganador} · {p.comparsa}</span>
                  </li>
                ))}
              </ul>
            )}
          </article>
          <article className={styles.podioGrupo}>
            <h5>Premios infantiles</h5>
            {(premiacion.premiosInfantiles ?? []).length === 0 ? (
              <p>Sin premios infantiles.</p>
            ) : (
              <ul className={styles.podioLista}>
                {premiacion.premiosInfantiles.map((p, idx) => (
                  <li key={`${p.nombre}-${idx}`} className={styles.podioItem}>
                    <span className={styles.podioCargo}>{p.nombre}</span>
                    <span className={styles.podioNombre}>{p.ganador} · {p.comparsa}</span>
                  </li>
                ))}
              </ul>
            )}
          </article>
          <article className={styles.podioGrupo}>
            <h5>Posiciones derivadas (Princesas)</h5>
            <p className={styles.bloqueSubtitulo}>Derivan de la clasificación de Reina del Carnaval, sin votación propia.</p>
            {(premiacion.princesas ?? []).length === 0 ? (
              <p>Sin posiciones derivadas.</p>
            ) : (
              <ul className={styles.podioLista}>
                {premiacion.princesas.map((p, idx) => (
                  <li key={`${p.nombre}-${idx}`} className={styles.podioItem}>
                    <span className={styles.podioCargo}>{p.nombre}</span>
                    <span className={styles.podioNombre}>{p.ganador} · {p.comparsa}</span>
                  </li>
                ))}
              </ul>
            )}
          </article>
        </div>
      )}
    </section>
  );
}

function ActasOficiales({ api, edicion, calculoId, puedeEmitir }) {
  const [actas, setActas] = useState(null);
  const [errorCarga, setErrorCarga] = useState("");
  const [avisoRefresco, setAvisoRefresco] = useState("");
  const [recarga, setRecarga] = useState(0);
  const [confirmarEmision, setConfirmarEmision] = useState(false);
  const [operationId, setOperationId] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [errorEmision, setErrorEmision] = useState("");
  const [estados, setEstados] = useState({});
  const actasRef = useRef(null);
  const descargandoRef = useRef(new Set());
  const verificandoRef = useRef(new Set());
  const { pulso } = useActualizacionEnVivo({ intervaloMs: 15_000, pausado: confirmarEmision || enviando });

  useEffect(() => {
    actasRef.current = null;
    setAvisoRefresco("");
  }, [edicion.id]);

  useEffect(() => {
    let vigente = true;
    api.listarActas(edicion.id).then(({ ok, cuerpo }) => {
      if (!vigente) return;
      if (!ok) {
        if (actasRef.current !== null) {
          setAvisoRefresco("No se pudieron actualizar las actas en este intento. Se conservan los últimos datos recibidos.");
        } else {
          setErrorCarga(cuerpo?.mensaje ?? "No se pudieron consultar las actas oficiales.");
        }
        return;
      }
      const lista = cuerpo?.items ?? [];
      actasRef.current = lista;
      setErrorCarga("");
      setAvisoRefresco("");
      setActas(lista);
    }).catch(() => {
      if (!vigente) return;
      if (actasRef.current !== null) {
        setAvisoRefresco("No se pudieron actualizar las actas en este intento. Se conservan los últimos datos recibidos.");
      } else {
        setErrorCarga("No se pudieron consultar las actas oficiales.");
      }
    });
    return () => { vigente = false; };
  }, [api, edicion.id, recarga, pulso]);

  function abrirEmision() {
    setErrorEmision("");
    setOperationId(globalThis.crypto.randomUUID());
    setConfirmarEmision(true);
  }

  function cerrarEmision() {
    if (enviando) return;
    setConfirmarEmision(false);
    setOperationId(null);
    setErrorEmision("");
  }

  async function ejecutarEmision() {
    if (enviando || !operationId || !calculoId) return;
    setEnviando(true);
    setErrorEmision("");
    try {
      const res = await api.emitirActa(edicion.id, calculoId, operationId);
      if (!res.ok) {
        setErrorEmision(res.cuerpo?.mensaje ?? "No se pudo emitir el acta oficial.");
        return;
      }
      const nueva = res.cuerpo;
      setActas((prev) => [nueva, ...(prev ?? []).filter((a) => a.id !== nueva.id)]);
      setConfirmarEmision(false);
      setOperationId(null);
    } catch {
      setErrorEmision("No se pudo emitir el acta. Revisá la conexión y reintentá con el mismo identificador.");
    } finally {
      setEnviando(false);
    }
  }

  function cambiarEstado(actaId, cambios) {
    setEstados((prev) => ({ ...prev, [actaId]: { ...prev[actaId], ...cambios } }));
  }

  async function descargar(acta, formato) {
    const clave = `${acta.id}:${formato}`;
    if (descargandoRef.current.has(clave)) return;
    descargandoRef.current.add(clave);
    setEstados((prev) => ({
      ...prev,
      [acta.id]: {
        ...prev[acta.id],
        descarga: "",
        errorDescarga: "",
        descargandoFormatos: { ...prev[acta.id]?.descargandoFormatos, [formato]: true },
      },
    }));
    try {
      const res = await api.descargarActa(edicion.id, acta.id, formato);
      if (!res.ok) {
        cambiarEstado(acta.id, { errorDescarga: res.cuerpo?.mensaje ?? `No se pudo descargar el ${formato}.` });
        return;
      }
      const guardado = guardarBlob(
        res.cuerpo?.blob,
        res.cuerpo?.nombreArchivo ?? `acta-v${acta.numero}.${formato.toLowerCase()}`,
      );
      cambiarEstado(acta.id, { descarga: guardado ? `Descarga del ${formato} iniciada.` : `Descarga del ${formato} lista.` });
    } catch {
      cambiarEstado(acta.id, { errorDescarga: `No se pudo descargar el ${formato}. Revisá la conexión.` });
    } finally {
      descargandoRef.current.delete(clave);
      setEstados((prev) => ({
        ...prev,
        [acta.id]: {
          ...prev[acta.id],
          descargandoFormatos: { ...prev[acta.id]?.descargandoFormatos, [formato]: false },
        },
      }));
    }
  }

  async function verificar(acta) {
    if (verificandoRef.current.has(acta.id)) return;
    verificandoRef.current.add(acta.id);
    cambiarEstado(acta.id, { verificando: true, verificacion: null, errorVerificacion: "" });
    try {
      const visibles = representacionesVisibles(acta.representaciones, puedeEmitir);
      const resultados = await Promise.all(visibles.map(async (representacion) => {
        const formato = representacion.formato;
        const res = await api.verificarActa(edicion.id, acta.id, formato);
        if (!res.ok) {
          return { formato, coincide: false, mensaje: res.cuerpo?.mensaje ?? `No se pudo verificar el ${formato}.` };
        }
        return { formato, ...res.cuerpo };
      }));
      cambiarEstado(acta.id, {
        verificacion: { coincide: resultados.every((r) => r.coincide === true), resultados },
      });
    } catch {
      cambiarEstado(acta.id, { errorVerificacion: "No se pudo verificar la integridad. Revisá la conexión." });
    } finally {
      verificandoRef.current.delete(acta.id);
      cambiarEstado(acta.id, { verificando: false });
    }
  }

  return (
    <section aria-label="Actas oficiales" className={styles.bloque}>
      <div className={styles.actaHeader}>
        <div>
          <h4 className={styles.bloqueTitulo}>Actas oficiales</h4>
          <p className={styles.bloqueSubtitulo}>
            Descargá las actas emitidas. Cada versión se conserva para su consulta y comprobación.
          </p>
        </div>
        {puedeEmitir && calculoId && (
          <button type="button" disabled={enviando} onClick={abrirEmision}>
            Emitir acta
          </button>
        )}
      </div>

      {avisoRefresco && !errorCarga && (
        <p role="status" className={styles.bloqueSubtitulo}>{avisoRefresco}</p>
      )}
      {errorCarga ? (
        <div className={styles.acciones}>
          <p role="alert">{errorCarga}</p>
          <button type="button" onClick={() => setRecarga((n) => n + 1)}>Reintentar</button>
        </div>
      ) : !actas ? <p role="status">Cargando actas oficiales…</p> : actas.length === 0 ? (
        <p>Todavía no hay actas oficiales emitidas para esta edición.</p>
      ) : (
        <ul className={styles.listaActas}>
          {actas.map((acta) => {
            const estado = estados[acta.id] ?? {};
            const formatos = (estado.verificacion?.resultados ?? []).map((r) => r.formato).join(" y ");
            return (
              <li key={acta.id} className={styles.acta}>
                <div className={styles.actaHeader}>
                  <div>
                    <h5 className={styles.actaTitulo}>Acta #{acta.numero}</h5>
                    <p className={styles.bloqueSubtitulo}>Generada: {formatearFecha(acta.generadaEn)}</p>
                  </div>
                  <button type="button" disabled={Boolean(estado.verificando)} onClick={() => void verificar(acta)}>
                    {estado.verificando ? "Verificando…" : "Verificar integridad"}
                  </button>
                </div>
                <ul className={styles.listaRepresentaciones}>
                  {representacionesVisibles(acta.representaciones, puedeEmitir).map((representacion) => (
                    <li key={representacion.formato} className={styles.representacion}>
                      <div>
                        <strong>{ETIQUETAS_FORMATOS_ACTA[representacion.formato] ?? representacion.formato}</strong>
                        <span className={styles.representacionContentType}>{representacion.contentType}</span>
                        <details><summary>Detalles de verificación</summary><code className={styles.hash}>SHA-256: {representacion.sha256}</code></details>
                        <span className={styles.bloqueSubtitulo}>{representacion.tamanioBytes} bytes</span>
                      </div>
                      <button
                        type="button"
                        disabled={Boolean(estado.descargandoFormatos?.[representacion.formato])}
                        onClick={() => void descargar(acta, representacion.formato)}
                      >
                        {estado.descargandoFormatos?.[representacion.formato]
                          ? "Descargando…"
                          : etiquetaBotonDescarga(representacion.formato)}
                      </button>
                    </li>
                  ))}
                </ul>
                {estado.descarga && <p role="status">{estado.descarga}</p>}
                {estado.errorDescarga && <p role="alert">{estado.errorDescarga}</p>}
                {estado.errorVerificacion && <p role="alert">{estado.errorVerificacion}</p>}
                {estado.verificacion && (
                  <p
                    role={estado.verificacion.coincide ? "status" : "alert"}
                    className={estado.verificacion.coincide ? styles.verificacionOk : styles.verificacionError}
                  >
                    <span>
                      {estado.verificacion.coincide
                        ? `Integridad verificada: ${formatos} coinciden con su SHA-256.`
                        : `Integridad no verificada: ${formatos} no coinciden con su SHA-256.`}
                    </span>
                    {estado.verificacion.resultados.map((resultado) => (
                      <code key={resultado.formato} className={styles.hash}>
                        {resultado.formato} · almacenado: {resultado.hashAlmacenado ?? "—"} · recalculado: {resultado.hashRecalculado ?? "—"}
                        {resultado.mensaje ? ` · ${resultado.mensaje}` : ""}
                      </code>
                    ))}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {confirmarEmision && (
        <Modal title="Emitir acta oficial" onClose={cerrarEmision}>
          <div className={styles.modalCuerpo}>
            <p>
              Se generará una nueva versión inmutable del acta oficial de <strong>{edicion.nombre} ({edicion.anio})</strong>,
              con representaciones PDF y CSV y su hash SHA-256. Las actas ya emitidas no se modifican ni se sobrescriben.
            </p>
            {errorEmision && <p role="alert">{errorEmision}</p>}
            <div className={styles.modalAcciones}>
              <button type="button" disabled={enviando} onClick={cerrarEmision}>Cancelar</button>
              <button type="button" disabled={enviando} onClick={() => void ejecutarEmision()}>
                {enviando ? "Emitiendo…" : errorEmision ? "Reintentar emisión" : "Confirmar emisión"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}

export function VistaResultadosEdicion({ api, edicion, puedeOperar = false, alVolver, onEscrutinioAbierto }) {
  const [datos, setDatos] = useState(null);
  const [calculoSeleccionado, setCalculoSeleccionado] = useState("");
  const [errorCarga, setErrorCarga] = useState("");
  const [avisoRefresco, setAvisoRefresco] = useState("");
  const [recarga, setRecarga] = useState(0);

  const [confirmarCalculo, setConfirmarCalculo] = useState(false);
  const [pendienteApertura, setPendienteApertura] = useState(false);
  const [escrutinioLocalAbierto, setEscrutinioLocalAbierto] = useState(false);
  const [forzarConsulta, setForzarConsulta] = useState(false);
  const [confirmarApertura, setConfirmarApertura] = useState(false);
  const [confirmarPublicar, setConfirmarPublicar] = useState(false);
  const [empateActivo, setEmpateActivo] = useState(null);
  const [ganadorId, setGanadorId] = useState("");
  const [motivoResolucion, setMotivoResolucion] = useState("");
  const [referenciaActa, setReferenciaActa] = useState("");
  const [errorModal, setErrorModal] = useState("");
  const [enviando, setEnviando] = useState(false);

  const [puntajes, setPuntajes] = useState(null);
  const [cargandoPuntajes, setCargandoPuntajes] = useState(false);
  const [errorPuntajes, setErrorPuntajes] = useState("");
  const datosRef = useRef(null);
  const esperaAperturaConocida = esReglamentoModerno(edicion)
    && edicion.escrutinioAbierto === false
    && !escrutinioLocalAbierto
    && !forzarConsulta;
  const { pulso } = useActualizacionEnVivo({
    intervaloMs: 15_000,
    pausado: esperaAperturaConocida || confirmarApertura || confirmarCalculo || confirmarPublicar || empateActivo !== null || enviando || datos?.activo?.estado === "PUBLICADO",
  });

  useEffect(() => {
    datosRef.current = null;
    setDatos(null);
    setPuntajes(null);
    setPendienteApertura(false);
    setEscrutinioLocalAbierto(false);
    setForzarConsulta(false);
    setConfirmarApertura(false);
    setAvisoRefresco("");
  }, [edicion.id]);

  useEffect(() => {
    let vigente = true;
    if (esperaAperturaConocida) {
      datosRef.current = null;
      setDatos(null);
      setPuntajes(null);
      setPendienteApertura(true);
      setErrorCarga("La votación está cerrada. El Escribano debe abrir el escrutinio para habilitar las notas y los resultados.");
      return undefined;
    }
    api.obtenerResultadosEdicion(edicion.id, calculoSeleccionado || undefined).then(({ ok, cuerpo }) => {
      if (!vigente) return;
      setPendienteApertura(!ok && cuerpo?.error === "escrutinio_no_abierto");
      if (!ok) {
        if (["escrutinio_no_abierto", "edicion_no_cerrada", "sin_permiso", "no_autenticado"].includes(cuerpo?.error)) {
          datosRef.current = null;
          setDatos(null);
          setPuntajes(null);
          setErrorCarga(cuerpo.mensaje ?? "No hay acceso al escrutinio.");
        } else if (datosRef.current !== null) {
          setAvisoRefresco("No se pudieron actualizar los resultados en este intento. Se conservan los últimos datos recibidos.");
        } else {
          setErrorCarga(cuerpo?.mensaje ?? "No se pudieron consultar los resultados.");
        }
        return;
      }
      datosRef.current = cuerpo;
      setErrorCarga("");
      setAvisoRefresco("");
      setDatos(cuerpo);
    }).catch(() => {
      if (!vigente) return;
      if (datosRef.current !== null) {
        setAvisoRefresco("No se pudieron actualizar los resultados en este intento. Se conservan los últimos datos recibidos.");
      } else {
        setErrorCarga("No se pudieron consultar los resultados.");
      }
    });
    return () => { vigente = false; };
  }, [api, edicion.id, calculoSeleccionado, recarga, pulso, esperaAperturaConocida]);

  const activo = datos?.activo ?? null;
  async function ejecutarApertura() {
    if (enviando || !puedeOperar || !pendienteApertura) return;
    setEnviando(true);
    setErrorModal("");
    try {
      const res = await api.abrirEscrutinio(edicion.id);
      if (!res.ok) {
        setErrorModal(res.cuerpo?.mensaje ?? "No se pudo abrir el escrutinio.");
        return;
      }
      setEscrutinioLocalAbierto(true);
      setForzarConsulta(false);
      setConfirmarApertura(false);
      setPendienteApertura(false);
      setErrorCarga("");
      setRecarga((n) => n + 1);
      onEscrutinioAbierto?.();
    } catch {
      setErrorModal("No se pudo confirmar la apertura. Revisá la conexión y reintentá.");
    } finally {
      setEnviando(false);
    }
  }
  const snapshots = datos?.snapshots ?? [];
  const hayEmpatesPendientes = Boolean(activo?.empates?.some((e) => e.estado === "PENDIENTE"));

  async function ejecutarCalculo() {
    if (enviando) return;
    setEnviando(true);
    setErrorModal("");
    try {
      const res = await api.calcularResultados(edicion.id);
      if (!res.ok) {
        setErrorModal(res.cuerpo?.mensaje ?? "No se pudo calcular el resultado.");
        return;
      }
      const nuevo = res.cuerpo;
      setDatos((prev) => ({
        edicion: prev?.edicion ?? edicion,
        snapshots: [nuevo, ...(prev?.snapshots ?? []).filter((s) => s.id !== nuevo.id)],
        activo: nuevo,
        ...(prev?.impedimentosCalculo ? { impedimentosCalculo: prev.impedimentosCalculo } : {}),
      }));
      setCalculoSeleccionado(nuevo.id);
      setConfirmarCalculo(false);
    } catch {
      setErrorModal("No se pudo confirmar el cálculo.");
    } finally {
      setEnviando(false);
    }
  }

  async function ejecutarResolucionEmpate() {
    if (enviando || !empateActivo || !activo) return;
    const m = motivoResolucion.trim();
    const a = referenciaActa.trim();
    if (!ganadorId || !m || !a) {
      setErrorModal("Seleccioná el ganador e ingresá motivo y referencia de acta.");
      return;
    }
    setEnviando(true);
    setErrorModal("");
    try {
      const res = await api.resolverEmpate(edicion.id, activo.id, empateActivo.id, {
        ganadorId, motivoResolucion: m, referenciaActa: a,
      });
      if (!res.ok) {
        setErrorModal(res.cuerpo?.mensaje ?? "No se pudo resolver el empate.");
        return;
      }
      setDatos((prev) => ({
        ...prev,
        activo: {
          ...prev.activo,
          empates: prev.activo.empates.map((e) => (e.id === res.cuerpo.id ? res.cuerpo : e)),
        },
      }));
      setEmpateActivo(null);
      setMotivoResolucion("");
      setReferenciaActa("");
    } catch {
      setErrorModal("No se pudo confirmar la resolución del empate.");
    } finally {
      setEnviando(false);
    }
  }

  async function ejecutarPublicacion() {
    if (enviando || !activo) return;
    setEnviando(true);
    setErrorModal("");
    try {
      const res = await api.publicarResultados(edicion.id, activo.id);
      if (!res.ok) {
        setErrorModal(res.cuerpo?.mensaje ?? "No se pudieron publicar los resultados.");
        return;
      }
      setDatos((prev) => ({
        ...prev,
        snapshots: (prev?.snapshots ?? []).map((s) => (s.id === res.cuerpo.id ? { ...s, estado: "PUBLICADO", publicadoEn: res.cuerpo.publicadoEn } : s)),
        activo: res.cuerpo,
      }));
      setConfirmarPublicar(false);
    } catch {
      setErrorModal("No se pudo confirmar la publicación oficial.");
    } finally {
      setEnviando(false);
    }
  }

  async function cargarPuntajesDetallados() {
    if (cargandoPuntajes || typeof api.obtenerPuntajesDetallados !== "function") return;
    setCargandoPuntajes(true);
    setErrorPuntajes("");
    try {
      const res = await api.obtenerPuntajesDetallados(edicion.id);
      if (!res.ok) {
        setErrorPuntajes(res.cuerpo?.mensaje ?? "No se pudieron consultar los puntajes detallados.");
        return;
      }
      setPuntajes(res.cuerpo.items);
    } catch {
      setErrorPuntajes("No se pudieron consultar los puntajes detallados.");
    } finally {
      setCargandoPuntajes(false);
    }
  }

  function abrirEmpate(emp) {
    setErrorModal("");
    setGanadorId("");
    setMotivoResolucion("");
    setReferenciaActa("");
    setEmpateActivo(emp);
  }

  return (
    <div className={styles.planilla}>
      <header className={styles.cabecera}>
        <h3 className={styles.cabeceraTitulo}>Resultados · {edicion.nombre} ({edicion.anio})</h3>
        <div className={styles.cabeceraMeta}>
          {activo?.estado === "PUBLICADO" && <span className={`${styles.badge} ${styles.badgePublicado}`}>Publicado</span>}
          {activo?.estado === "CALCULADO" && <span className={`${styles.badge} ${styles.badgeCalculado}`}>Snapshot #{activo.numero}</span>}
          {hayEmpatesPendientes && <span className={`${styles.badge} ${styles.badgeAlerta}`}>Empates pendientes</span>}
        </div>
        {alVolver && <button type="button" className={styles.volver} onClick={alVolver}>Volver a ediciones</button>}
      </header>

      {errorCarga ? (
        <>
          <p role={pendienteApertura ? "status" : "alert"}>{errorCarga}</p>
          {pendienteApertura && puedeOperar && (
            <button type="button" onClick={() => { setErrorModal(""); setConfirmarApertura(true); }}>Abrir escrutinio</button>
          )}
          <button
            type="button"
            onClick={() => {
              if (pendienteApertura) {
                setForzarConsulta(true);
                onEscrutinioAbierto?.();
              }
              setRecarga((n) => n + 1);
            }}
          >
            {pendienteApertura ? "Actualizar estado" : "Reintentar"}
          </button>
        </>
      ) : !datos ? (
        <p role="status">Cargando resultados…</p>
      ) : (
        <div className={styles.vista}>
          {avisoRefresco && (
            <p role="status" className={styles.bloqueSubtitulo}>{avisoRefresco}</p>
          )}
          <div className={styles.barraEstado}>
            <EstadoSnapshot activo={activo} hayEmpatesPendientes={hayEmpatesPendientes} />
            {snapshots.length > 1 && (
              <SelectorSnapshot
                snapshots={snapshots}
                activo={activo}
                onChange={setCalculoSeleccionado}
              />
            )}
          </div>

          {puedeOperar && activo?.estado !== "PUBLICADO" && datos.impedimentosCalculo?.length > 0 && (
            <div role="status">
              <strong>No se pueden calcular resultados</strong>
              <ul>{datos.impedimentosCalculo.map((motivo) => <li key={motivo}>{motivo.startsWith("C1:") ? "La organización debe aprobar cómo se elige al nominado y cómo se combinan sus notas de las distintas noches." : motivo}</li>)}</ul>
            </div>
          )}
          <div className={styles.acciones}>
            {puedeOperar && activo?.estado !== "PUBLICADO" && (
              <button type="button" disabled={enviando || datos.impedimentosCalculo?.length > 0} onClick={() => { setErrorModal(""); setConfirmarCalculo(true); }}>
                {activo ? "Recalcular nuevo snapshot" : "Calcular resultados"}
              </button>
            )}
            {puedeOperar && activo?.estado === "CALCULADO" && (
              <button
                type="button"
                disabled={enviando || hayEmpatesPendientes || datos.impedimentosCalculo?.length > 0}
                onClick={() => { setErrorModal(""); setConfirmarPublicar(true); }}
              >
                Publicar resultados oficiales
              </button>
            )}
          </div>

          {datos.simulacionDisponible && typeof api.simularResultados === "function" && (
            <SimulacionResultados key={`simulacion-${edicion.id}`} api={api} edicionId={edicion.id} />
          )}
          <BloqueEmpates activo={activo} puedeOperar={puedeOperar} onResolver={abrirEmpate} />

          <BloqueIncidenciasAsistencia api={api} edicion={edicion} puedeOperar={puedeOperar} />

          {activo && (
            <>
              <Podio activo={activo} />
              <PremiacionInversa api={api} edicion={edicion} calculoId={activo.id} />
              <TablaRanking comparsas={activo.comparsas} activo={activo} />
              <TablaRubros rubros={activo.rubros} activo={activo} />
            </>
          )}

          <Escrutinio
            api={api}
            edicion={edicion}
            onCargar={() => void cargarPuntajesDetallados()}
            cargando={cargandoPuntajes}
            error={errorPuntajes}
            puntajes={puntajes}
          />

          {typeof api.listarActas === "function" && (
            <ActasOficiales
              key={edicion.id}
              api={api}
              edicion={edicion}
              calculoId={activo?.id}
              puedeEmitir={puedeOperar}
            />
          )}
        </div>
      )}

      {confirmarApertura && pendienteApertura && puedeOperar && (
        <Modal title="Abrir escrutinio" onClose={() => { if (!enviando) setConfirmarApertura(false); }}>
          <div className={styles.modalCuerpo}>
            <p>Vas a abrir el escrutinio de <strong>{edicion.nombre}</strong>. El Escribano y Administración podrán consultar las notas. La apertura es irreversible y quedará registrada.</p>
            {errorModal && <p role="alert">{errorModal}</p>}
            <div className={styles.modalAcciones}>
              <button type="button" disabled={enviando} onClick={() => setConfirmarApertura(false)}>Cancelar</button>
              <button type="button" disabled={enviando} onClick={ejecutarApertura}>Confirmar apertura</button>
            </div>
          </div>
        </Modal>
      )}
      {confirmarCalculo && (
        <Modal title="Confirmar cálculo de resultados" onClose={() => { if (!enviando) { setErrorModal(""); setConfirmarCalculo(false); } }}>
          <div className={styles.modalCuerpo}>
            <p>Se generará un nuevo snapshot inmutable de resultados usando las planillas oficiales y penalizaciones activas de las noches puntuables.</p>
            {errorModal && <p role="alert">{errorModal}</p>}
            <div className={styles.modalAcciones}>
              <button type="button" disabled={enviando} onClick={() => { setErrorModal(""); setConfirmarCalculo(false); }}>Cancelar</button>
              <button type="button" disabled={enviando} onClick={() => void ejecutarCalculo()}>Confirmar cálculo</button>
            </div>
          </div>
        </Modal>
      )}

      {empateActivo && (
        <Modal title="Resolver empate" onClose={() => { if (!enviando) { setErrorModal(""); setEmpateActivo(null); } }}>
          <div className={styles.modalCuerpo}>
            <p>Registrá la resolución oficial del empate sin modificar los puntajes ni votos originales.</p>
            <label>
              Ganador oficial
              <select name="ganadorEmpateId" value={ganadorId} onChange={(e) => setGanadorId(e.target.value)} required disabled={enviando}>
                <option value="">Seleccione una candidatura…</option>
                {empateActivo.candidatos.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select>
            </label>
            <label>
              Motivo de resolución
              <input name="motivoResolucionEmpate" value={motivoResolucion} onChange={(e) => setMotivoResolucion(e.target.value)} required disabled={enviando} />
            </label>
            <label>
              Referencia de acta
              <input name="referenciaActaEmpate" value={referenciaActa} onChange={(e) => setReferenciaActa(e.target.value)} required disabled={enviando} />
            </label>
            {errorModal && <p role="alert">{errorModal}</p>}
            <div className={styles.modalAcciones}>
              <button type="button" disabled={enviando} onClick={() => { setErrorModal(""); setEmpateActivo(null); }}>Cancelar</button>
              <button type="button" disabled={enviando} onClick={() => void ejecutarResolucionEmpate()}>Confirmar resolución</button>
            </div>
          </div>
        </Modal>
      )}

      {confirmarPublicar && (
        <Modal title="Confirmar publicación oficial" onClose={() => { if (!enviando) { setErrorModal(""); setConfirmarPublicar(false); } }}>
          <div className={styles.modalCuerpo}>
            <p>Vas a publicar oficialmente el snapshot #{activo?.numero} de <strong>{edicion.nombre} ({edicion.anio})</strong>. Esta acción es definitiva.</p>
            {errorModal && <p role="alert">{errorModal}</p>}
            <div className={styles.modalAcciones}>
              <button type="button" disabled={enviando} onClick={() => { setErrorModal(""); setConfirmarPublicar(false); }}>Cancelar</button>
              <button type="button" disabled={enviando} onClick={() => void ejecutarPublicacion()}>Confirmar publicación</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
