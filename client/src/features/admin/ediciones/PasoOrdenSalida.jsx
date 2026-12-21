import { useEffect, useId, useRef, useState } from "react";
import { Modal } from "../../../components/Modal/Modal.jsx";
import { useActualizacionEnVivo } from "../../../shared/hooks/use-actualizacion-en-vivo.js";
import { esLogoDataUrlSeguro } from "../../../shared/utils/logo-comparsa.js";
import { moverElemento } from "../../../shared/utils/reordenar-lista.js";
import styles from "./ConfiguracionEdicion.module.css";

export function PasoOrdenSalida({
  edicion,
  noche = null,
  noches = [],
  api,
  soloLectura = false,
  alGuardarOrden,
}) {
  const idTitulo = useId();
  const nochesLista = noche ? [noche] : noches;
  const [nocheId, setNocheId] = useState(() => noche?.id ?? noches[0]?.id ?? "");
  const [comparsas, setComparsas] = useState([]);
  const [ordenIds, setOrdenIds] = useState(null);
  const [confirmar, setConfirmar] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [arrastrandoIdx, setArrastrandoIdx] = useState(null);
  const [destinoIdx, setDestinoIdx] = useState(null);
  const [anuncioOrden, setAnuncioOrden] = useState("");
  const ayudaOrdenId = useId();
  const asasRef = useRef(new Map());
  const enfocarIdRef = useRef(null);

  // Solo la lista de comparsas se refresca sola, para ofrecer las que agregue otro administrador.
  // El orden que se está editando nunca se pisa: se relee al cambiar de noche o al guardar.
  const { pulso } = useActualizacionEnVivo({ pausado: confirmar || guardando });

  useEffect(() => {
    if (noche?.id) {
      setNocheId(noche.id);
      return;
    }
    if (!nocheId && noches.length > 0) setNocheId(noches[0].id);
  }, [noche?.id, noches, nocheId]);

  useEffect(() => {
    if (typeof api.listarComparsas !== "function") return;
    const controlador = new AbortController();
    api.listarComparsas(edicion.id, controlador.signal).then((res) => {
      if (!controlador.signal.aborted && res.ok) {
        setComparsas((res.cuerpo.items ?? []).filter((c) => c.activa !== false));
      }
    }).catch(() => {});
    return () => controlador.abort();
  }, [api, edicion.id, pulso]);

  useEffect(() => {
    if (!nocheId || typeof api.obtenerOrdenNoche !== "function") return;
    const controlador = new AbortController();
    setOrdenIds(null);
    setError("");
    api.obtenerOrdenNoche(edicion.id, nocheId, controlador.signal).then((res) => {
      if (controlador.signal.aborted) return;
      if (res.ok) {
        const ordenados = [...(res.cuerpo.items ?? [])].sort((a, b) => a.orden - b.orden);
        setOrdenIds(ordenados.map((item) => item.comparsaId));
      } else {
        setError(res.cuerpo?.mensaje ?? "No se pudo consultar el orden de salida.");
        setOrdenIds([]);
      }
    }).catch(() => {
      if (!controlador.signal.aborted) {
        setError("No se pudo consultar el orden de salida. Revisá la conexión.");
        setOrdenIds([]);
      }
    });
    return () => controlador.abort();
  }, [api, edicion.id, nocheId]);

  const nocheSeleccionada = noche ?? nochesLista.find((n) => n.id === nocheId) ?? null;
  const editable = !soloLectura && nocheSeleccionada?.estado === "DRAFT";
  const mapaComparsas = new Map(comparsas.map((c) => [c.id, c]));
  const disponibles = comparsas.filter((c) => !(ordenIds ?? []).includes(c.id));

  function moverAPosicion(desde, hasta, nombre, { enfocar = false } = {}) {
    if (desde === null || hasta === null || desde === hasta) return;
    const idMovido = ordenIds?.[desde] ?? null;
    if (enfocar && idMovido) enfocarIdRef.current = idMovido;
    setOrdenIds((prev) => moverElemento(prev, desde, hasta));
    if (nombre) {
      setAnuncioOrden(`${nombre} pasó a la posición ${hasta + 1}.`);
    }
  }

  useEffect(() => {
    const idMovido = enfocarIdRef.current;
    if (!idMovido) return;
    enfocarIdRef.current = null;
    asasRef.current.get(idMovido)?.focus?.();
  }, [ordenIds]);

  function manejarTeclaOrden(evento, idx, nombre) {
    if (!editable || guardando) return;
    if (evento.key === "ArrowUp" && idx > 0) {
      evento.preventDefault();
      moverAPosicion(idx, idx - 1, nombre, { enfocar: true });
    } else if (evento.key === "ArrowDown" && idx < (ordenIds?.length ?? 0) - 1) {
      evento.preventDefault();
      moverAPosicion(idx, idx + 1, nombre, { enfocar: true });
    }
  }

  function limpiarArrastre() {
    setArrastrandoIdx(null);
    setDestinoIdx(null);
  }

  function quitar(id) {
    setOrdenIds((prev) => prev.filter((item) => item !== id));
  }

  function agregar(id) {
    if (!id) return;
    setOrdenIds((prev) => [...(prev ?? []), id]);
  }

  function agregarTodas() {
    if (disponibles.length === 0) return;
    setOrdenIds((prev) => [...(prev ?? []), ...disponibles.map((c) => c.id)]);
  }

  async function guardarOrden() {
    if (guardando || !nocheId || typeof api.guardarOrdenNoche !== "function") return;
    const items = (ordenIds ?? []).map((comparsaId, idx) => ({ comparsaId, orden: idx + 1 }));
    setGuardando(true);
    setError("");
    setAviso("");
    try {
      const res = await api.guardarOrdenNoche(edicion.id, nocheId, items);
      if (res.ok) {
        setAviso("Orden guardado.");
        await alGuardarOrden?.(nocheSeleccionada, items);
      } else {
        setError(res.cuerpo?.mensaje ?? "No se pudo guardar el orden de salida.");
      }
    } catch {
      setError("No se pudo guardar el orden de salida. Revisá la conexión.");
    } finally {
      setGuardando(false);
      setConfirmar(false);
    }
  }

  const etiquetaConteo = ordenIds !== null && comparsas.length > 0
    ? `${ordenIds.length} de ${comparsas.length} comparsas programadas`
    : ordenIds !== null
      ? `${ordenIds.length} ${ordenIds.length === 1 ? "comparsa programada" : "comparsas programadas"}`
      : "Cargando orden…";

  return (
    <section
      aria-labelledby={noche ? undefined : idTitulo}
      aria-label={noche ? `Orden de pasada de ${noche.nombre}` : undefined}
      className={noche ? styles.ordenInlinePanel : "admin-configuracion-grupo"}
    >
      {noche ? (
        <div className={styles.ordenPanelHeader}>
          <p className={styles.ordenResumen}>
            <strong>Orden de pasada</strong>
            <span className={styles.ordenResumenMeta}>· {etiquetaConteo}</span>
          </p>
          {!editable && (
            <span className={styles.itemMeta}>Orden bloqueado al abrir la jornada.</span>
          )}
        </div>
      ) : (
        <h3 id={idTitulo}>Orden de salida por jornada</h3>
      )}

      {nochesLista.length === 0 ? (
        <p>Primero agregá al menos una jornada en el paso 1.</p>
      ) : (
        <>
          {!noche && (
            <label style={{ maxWidth: "24rem", marginBottom: "1rem" }}>
              Jornada
              <select name="jornadaOrdenId" value={nocheId} onChange={(e) => { setNocheId(e.target.value); setAviso(""); }}>
                {nochesLista.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.orden}. {n.nombre}
                  </option>
                ))}
              </select>
            </label>
          )}

          {error && <p className="admin-aviso" role="alert">{error}</p>}
          {aviso && <p role="status">{aviso}</p>}

          {ordenIds === null ? (
            <p role="status" className={styles.itemMeta}>Cargando orden de salida…</p>
          ) : (
            <>
              {ordenIds.length === 0 ? (
                <p className={styles.itemMeta}>
                  {comparsas.length === 0
                    ? "Todavía no hay comparsas activas cargadas en el paso 3."
                    : "Todavía no hay comparsas programadas para esta jornada. Agregalas abajo en su orden de pasada."}
                </p>
              ) : (
                <>
                  {editable && ordenIds.length > 1 && (
                    <p id={ayudaOrdenId} className={styles.itemMeta}>
                      Arrastrá las comparsas, usá las flechas ↑/↓ con el teclado o los botones Subir y Bajar para definir el orden de pasada.
                    </p>
                  )}
                  <p className={styles.srOnly} aria-live="polite">{anuncioOrden}</p>
                  <ol className={styles.ordenList}>
                    {ordenIds.map((comparsaId, idx) => {
                      const comparsa = mapaComparsas.get(comparsaId);
                      const nombre = comparsa?.nombre ?? comparsaId;
                      const puedeArrastrar = editable && !guardando;
                      const arrastrando = arrastrandoIdx === idx;
                      const sobreDestino = destinoIdx === idx && arrastrandoIdx !== null && arrastrandoIdx !== idx;
                      return (
                        <li
                          key={comparsaId}
                          draggable={puedeArrastrar}
                          onDragStart={(e) => {
                            if (!puedeArrastrar) return;
                            setArrastrandoIdx(idx);
                            setDestinoIdx(idx);
                            if (e.dataTransfer) {
                              e.dataTransfer.effectAllowed = "move";
                              e.dataTransfer.setData("text/plain", String(idx));
                            }
                          }}
                          onDragOver={(e) => {
                            if (!puedeArrastrar) return;
                            e.preventDefault();
                            if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
                            if (destinoIdx !== idx) setDestinoIdx(idx);
                          }}
                          onDrop={(e) => {
                            if (!puedeArrastrar || arrastrandoIdx === null) return;
                            e.preventDefault();
                            const compOrigen = mapaComparsas.get(ordenIds[arrastrandoIdx]);
                            moverAPosicion(arrastrandoIdx, idx, compOrigen?.nombre ?? ordenIds[arrastrandoIdx]);
                            limpiarArrastre();
                          }}
                          onDragEnd={limpiarArrastre}
                          className={[
                            styles.ordenRow,
                            puedeArrastrar ? styles.ordenRowDraggable : "",
                            arrastrando ? styles.ordenRowDragging : "",
                            sobreDestino ? styles.ordenRowDropTarget : "",
                          ].filter(Boolean).join(" ")}
                        >
                          <div className={styles.ordenRowIdentity}>
                            {puedeArrastrar && (
                              <span
                                ref={(el) => {
                                  if (el) asasRef.current.set(comparsaId, el);
                                  else asasRef.current.delete(comparsaId);
                                }}
                                role="button"
                                tabIndex={0}
                                className={styles.dragHandle}
                                aria-label={`Reordenar ${nombre} (posición ${idx + 1} de ${ordenIds.length})`}
                                aria-describedby={ordenIds.length > 1 ? ayudaOrdenId : undefined}
                                onKeyDown={(e) => manejarTeclaOrden(e, idx, nombre)}
                              >
                                <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                                  <circle cx="5.5" cy="3.5" r="1.3" />
                                  <circle cx="10.5" cy="3.5" r="1.3" />
                                  <circle cx="5.5" cy="8" r="1.3" />
                                  <circle cx="10.5" cy="8" r="1.3" />
                                  <circle cx="5.5" cy="12.5" r="1.3" />
                                  <circle cx="10.5" cy="12.5" r="1.3" />
                                </svg>
                              </span>
                            )}
                            <span className={styles.ordenPos} aria-hidden="true">{idx + 1}</span>
                            {esLogoDataUrlSeguro(comparsa?.logoDataUrl) && (
                              <img src={comparsa.logoDataUrl} alt="" className={styles.ordenMiniLogo} />
                            )}
                            <span className={styles.ordenNombre}>
                              {idx + 1}. {nombre}
                            </span>
                          </div>
                          {editable && (
                            <div className={styles.inlineActions}>
                              {ordenIds.length > 1 && (
                                <>
                                  <button
                                    type="button"
                                    aria-label={`Subir ${nombre}`}
                                    disabled={guardando || idx === 0}
                                    onClick={() => moverAPosicion(idx, idx - 1, nombre)}
                                  >
                                    Subir
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Bajar ${nombre}`}
                                    disabled={guardando || idx === ordenIds.length - 1}
                                    onClick={() => moverAPosicion(idx, idx + 1, nombre)}
                                  >
                                    Bajar
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                aria-label={`Quitar ${nombre}`}
                                disabled={guardando}
                                onClick={() => quitar(comparsaId)}
                              >
                                Quitar
                              </button>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </>
              )}

              {editable && disponibles.length > 0 && (
                <div className={styles.ordenDisponiblesBox}>
                  <div className={styles.ordenDisponiblesHeader}>
                    <span>
                      Comparsas activas sin ubicar ({disponibles.length})
                    </span>
                    {disponibles.length > 1 && (
                      <button type="button" disabled={guardando} onClick={agregarTodas}>
                        Agregar todas
                      </button>
                    )}
                  </div>
                  <div className={styles.inlineActions}>
                    {disponibles.map((c) => (
                      <button key={c.id} type="button" disabled={guardando} onClick={() => agregar(c.id)}>
                        + Agregar {c.nombre}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {editable && typeof api.guardarOrdenNoche === "function" && (
                <div className={styles.ordenFooter}>
                  <button type="button" disabled={guardando} onClick={() => setConfirmar(true)}>
                    Guardar orden
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}

      {confirmar && (
        <Modal
          title="Guardar orden de salida"
          closeDisabled={guardando}
          onClose={() => { if (!guardando) setConfirmar(false); }}
        >
          <p>
            Guardar el orden de salida de <strong>{nocheSeleccionada?.nombre}</strong> con{" "}
            {ordenIds?.length ?? 0} {(ordenIds?.length ?? 0) === 1 ? "comparsa" : "comparsas"}.{" "}
            Al guardar en una jornada en borrador, también se resincronizan sus selecciones de planilla.
          </p>
          <button type="button" disabled={guardando} onClick={() => setConfirmar(false)}>Cancelar</button>{" "}
          <button type="button" disabled={guardando} onClick={guardarOrden}>
            {guardando ? "Guardando…" : "Confirmar orden"}
          </button>
        </Modal>
      )}
    </section>
  );
}
