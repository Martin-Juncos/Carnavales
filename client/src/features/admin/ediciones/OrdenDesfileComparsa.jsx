import { useEffect, useRef, useState } from "react";
import { Modal } from "../../../components/Modal/Modal.jsx";
import { Button } from "../../../components/Button/Button.jsx";
import { moverElemento } from "../../../shared/utils/reordenar-lista.js";
import styles from "./OrdenDesfileComparsa.module.css";
import { diagnosticoOrdenComparsa, sincronizarPlanillaEdicion } from "./sincronizar-planilla.js";
import {
  construirSecuenciaDesdeDatos,
  EditorPasadasBloques,
  serializarSecuencia,
  validarSecuenciaPasadas,
} from "./EditorPasadasBloques.jsx";

function firmaOrden(items) {
  return (items ?? []).map((item) => `${item.sujetoId}:${item.rubroId}`).join(",");
}

function etiquetaRubro(item) {
  return item.rubroPadreNombre ? `${item.rubroPadreNombre} › ${item.rubroNombre}` : item.rubroNombre;
}

function textoRepresentacion(valor) {
  if (!valor) return "";
  return valor.length > 90 ? `${valor.slice(0, 87)}…` : valor;
}

function agruparEnBloques(items) {
  const porPersona = new Map();
  for (const item of items ?? []) {
    if (item.tipoSujeto !== "PERSONA") continue;
    if (!porPersona.has(item.sujetoId)) porPersona.set(item.sujetoId, []);
    porPersona.get(item.sujetoId).push(item);
  }
  const bloques = [];
  const emitidas = new Set();
  for (const item of items ?? []) {
    if (item.tipoSujeto !== "PERSONA") {
      bloques.push({
        clave: `${item.sujetoId}:${item.rubroId}`,
        esGrupoPersona: false,
        sujetoId: item.sujetoId,
        sujetoNombre: item.sujetoNombre,
        tipoSujeto: item.tipoSujeto,
        representacion: item.representacion,
        items: [item],
      });
      continue;
    }
    if (emitidas.has(item.sujetoId)) continue;
    emitidas.add(item.sujetoId);
    const grupoItems = porPersona.get(item.sujetoId);
    bloques.push({
      clave: `persona:${item.sujetoId}`,
      esGrupoPersona: true,
      sujetoId: item.sujetoId,
      sujetoNombre: item.sujetoNombre,
      tipoSujeto: "PERSONA",
      representacion: item.representacion ?? grupoItems.find((i) => i.representacion)?.representacion ?? null,
      items: grupoItems,
    });
  }
  return bloques;
}

function aplanarBloques(bloques) {
  return (bloques ?? []).flatMap((bloque) => bloque.items);
}

export function OrdenDesfileComparsa({
  edicion,
  versionActiva,
  comparsa,
  especialidades = [],
  api,
  editable: editableProp = true,
  alCerrar,
  alGuardar,
}) {
  const versionId = versionActiva?.id ?? null;
  const [datos, setDatos] = useState(null);
  const [items, setItems] = useState([]);
  const [modoPasadas, setModoPasadas] = useState(false);
  const [secuencia, setSecuencia] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [recarga, setRecarga] = useState(0);
  const [especialidadFiltro, setEspecialidadFiltro] = useState("TODAS");
  const [arrastrandoIdx, setArrastrandoIdx] = useState(null);
  const [destinoIdx, setDestinoIdx] = useState(null);
  const [anuncioOrden, setAnuncioOrden] = useState("");
  const [confirmar, setConfirmar] = useState(false);
  const [confirmarGenerar, setConfirmarGenerar] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [generando, setGenerando] = useState(false);
  const [pendientes, setPendientes] = useState([]);
  const [sinRegistrar, setSinRegistrar] = useState([]);
  const cancelarRef = useRef(null);
  const cancelarGenerarRef = useRef(null);
  const generandoRef = useRef(false);
  const ayudaOrdenId = useRef(`ayuda-orden-${comparsa.id}`).current;
  const asasRef = useRef(new Map());
  const enfocarClaveRef = useRef(null);

  useEffect(() => {
    if (!versionId || typeof api.obtenerOrdenDesfileComparsa !== "function") {
      setCargando(false);
      setError("La edición necesita una versión de reglamento para definir el orden de desfile.");
      return undefined;
    }
    const controlador = new AbortController();
    setCargando(true);
    setError("");
    api.obtenerOrdenDesfileComparsa(edicion.id, versionId, comparsa.id, controlador.signal)
      .then(async (res) => {
        if (controlador.signal.aborted) return;
        if (!res.ok) {
          setDatos(null);
          setItems([]);
          setError(res.cuerpo?.mensaje ?? "No se pudo cargar el orden de desfile.");
          return;
        }
        const revisar = editableProp && res.cuerpo.editable !== false && versionActiva?.estado === "BORRADOR"
          && api.generarPlanillaVersion && api.listarRubros && api.listarSujetosComparsa && api.listarPlanillaVersion;
        const diagnostico = revisar
          ? await diagnosticoOrdenComparsa(api, edicion.id, versionId, comparsa.id, { versionMotor: edicion?.versionMotor })
          : { pendientes: [], sinRegistrar: [] };
        if (controlador.signal.aborted) return;
        setPendientes(diagnostico.pendientes);
        setSinRegistrar(diagnostico.sinRegistrar);
        setDatos(res.cuerpo);
        setItems(aplanarBloques(agruparEnBloques(res.cuerpo?.items ?? [])));
        const usaPasadas = Boolean(res.cuerpo?.usaPasadas || (res.cuerpo?.bloques?.length > 0));
        setModoPasadas(usaPasadas);
        setSecuencia(construirSecuenciaDesdeDatos(res.cuerpo));
      })
      .catch(() => {
        if (!controlador.signal.aborted) {
          setDatos(null);
          setItems([]);
          setError("No se pudo cargar el orden de desfile. Revisá la conexión.");
        }
      })
      .finally(() => {
        if (!controlador.signal.aborted) setCargando(false);
      });
    return () => controlador.abort();
  }, [api, edicion.id, edicion?.versionMotor, versionId, versionActiva?.estado, editableProp, comparsa.id, recarga]);

  const editable = Boolean(editableProp) && (datos?.editable ?? true);
  const huboCambios = Boolean(datos) && firmaOrden(items) !== firmaOrden(aplanarBloques(agruparEnBloques(datos.items)));

  const mapaEspecialidades = new Map();
  for (const esp of especialidades) {
    if (esp?.id && esp.activa !== false) {
      mapaEspecialidades.set(esp.id, { id: esp.id, codigo: esp.codigo, nombre: esp.nombre });
    }
  }
  for (const item of items) {
    for (const esp of item.especialidades ?? []) {
      if (esp?.id && !mapaEspecialidades.has(esp.id)) {
        mapaEspecialidades.set(esp.id, esp);
      }
    }
  }
  const opcionesEspecialidades = [...mapaEspecialidades.values()];

  const vistaTodas = especialidadFiltro === "TODAS";
  const bloques = agruparEnBloques(items);
  const bloquesVisibles = vistaTodas
    ? bloques
    : bloques
      .map((bloque) => ({
        ...bloque,
        items: bloque.items.filter((item) => (item.especialidades ?? []).some((e) => e.id === especialidadFiltro)),
      }))
      .filter((bloque) => bloque.items.length > 0);
  const puedeArrastrar = editable && vistaTodas && !guardando && !generando && !pendientes.length;

  function moverAPosicion(desde, hasta, bloque, { enfocar = false } = {}) {
    if (desde === null || hasta === null || desde === hasta) return;
    if (enfocar && bloque?.clave) enfocarClaveRef.current = bloque.clave;
    setItems((prev) => aplanarBloques(moverElemento(agruparEnBloques(prev), desde, hasta)));
    setAviso("");
    const nombre = bloque
      ? (bloque.items.length > 1
        ? `${bloque.sujetoNombre || "La persona"} (${bloque.items.length} rubros)`
        : `${etiquetaRubro(bloque.items[0])}${bloque.items[0].sujetoNombre ? ` (${bloque.items[0].sujetoNombre})` : ""}`)
      : "El elemento";
    setAnuncioOrden(`${nombre} pasó a la posición ${hasta + 1}.`);
  }

  useEffect(() => {
    const clave = enfocarClaveRef.current;
    if (!clave) return;
    enfocarClaveRef.current = null;
    asasRef.current.get(clave)?.focus?.();
  }, [items]);

  function manejarTeclaOrden(evento, idx, bloque) {
    if (!puedeArrastrar) return;
    if (evento.key === "ArrowUp" && idx > 0) {
      evento.preventDefault();
      moverAPosicion(idx, idx - 1, bloque, { enfocar: true });
    } else if (evento.key === "ArrowDown" && idx < bloques.length - 1) {
      evento.preventDefault();
      moverAPosicion(idx, idx + 1, bloque, { enfocar: true });
    } else if (evento.key === "Home" && idx > 0) {
      evento.preventDefault();
      moverAPosicion(idx, 0, bloque, { enfocar: true });
    } else if (evento.key === "End" && idx < bloques.length - 1) {
      evento.preventDefault();
      moverAPosicion(idx, bloques.length - 1, bloque, { enfocar: true });
    }
  }

  function limpiarArrastre() {
    setArrastrandoIdx(null);
    setDestinoIdx(null);
  }

  async function generarFilasAutomaticas() {
    if (generandoRef.current || generando || guardando || !versionId || typeof api.generarPlanillaVersion !== "function") return;
    generandoRef.current = true;
    setGenerando(true);
    setError("");
    setAviso("");
    try {
      const res = await sincronizarPlanillaEdicion({ edicionId: edicion.id, versionActiva, api, soloBase: true });
      if (!res.ok) {
        setError(res.mensaje ?? "No se pudieron generar las filas automáticas.");
        return;
      }
      const insertadas = res.filasGeneradas;
      setAviso(
        insertadas > 0
          ? `Se generaron ${insertadas} filas automáticas en la planilla base.`
          : "No había nuevas filas automáticas pendientes.",
      );
      setRecarga((n) => n + 1);
    } catch {
      setError("No se pudieron generar las filas automáticas. Revisá la conexión.");
    } finally {
      generandoRef.current = false;
      setGenerando(false);
      setConfirmarGenerar(false);
    }
  }

  async function confirmarGuardado() {
    if (guardando || !editable || !versionId || typeof api.guardarOrdenDesfileComparsa !== "function") return;
    setGuardando(true);
    setError("");
    setAviso("");
    try {
      const payload = modoPasadas
        ? serializarSecuencia(secuencia)
        : items.map(({ sujetoId, rubroId }) => ({ sujetoId, rubroId }));
      const res = await api.guardarOrdenDesfileComparsa(edicion.id, versionId, comparsa.id, payload);
      if (!res.ok) {
        setError(res.cuerpo?.mensaje ?? "No se pudo guardar el orden de desfile.");
        return;
      }
      setDatos(res.cuerpo);
      setItems(aplanarBloques(agruparEnBloques(res.cuerpo?.items ?? [])));
      if (modoPasadas) {
        setSecuencia(construirSecuenciaDesdeDatos(res.cuerpo));
      }
      const nochesAct = res.cuerpo?.nochesActualizadas ?? 0;
      setAviso(
        nochesAct > 0
          ? `Orden de desfile guardado y aplicado a ${nochesAct} ${nochesAct === 1 ? "jornada en borrador" : "jornadas en borrador"}.`
          : "Orden de desfile guardado.",
      );
      alGuardar?.(res.cuerpo);
    } catch {
      setError("No se pudo guardar el orden de desfile. Revisá la conexión.");
    } finally {
      setGuardando(false);
      setConfirmar(false);
    }
  }

  const tituloTexto = `${comparsa.nombre} — Orden de desfile`;

  return (
    <>
      <Modal
        size="drawer"
        dialogLabel={tituloTexto}
        showCloseButton
        closeDisabled={guardando || generando}
        onClose={() => { if (!guardando && !generando) alCerrar?.(); }}
        title={(
          <span className={styles.titulo} style={{ "--comparsa": comparsa.colorPrimario }}>
            {tituloTexto}
            <small>
              {editable
                ? "Arrastrá cada elemento para definir en qué orden pasa frente al palco."
                : "Orden bloqueado porque todas las jornadas competitivas ya salieron de borrador."}
            </small>
          </span>
        )}
      >
        <section className={styles.contenido} aria-label={`Orden de desfile de ${comparsa.nombre}`}>
          {error && (
            <div className={styles.mensajeError} role="alert">
              <p style={{ margin: 0 }}>{error}</p>
              {!datos && !cargando && versionId && (
                <button
                  type="button"
                  style={{ marginTop: "0.5rem" }}
                  onClick={() => setRecarga((n) => n + 1)}
                >
                  Reintentar
                </button>
              )}
            </div>
          )}
          {aviso && <p className={styles.mensajeOk} role="status">{aviso}</p>}

          {cargando ? (
            <p role="status" className={styles.ayuda}>Cargando orden de desfile…</p>
          ) : datos && (
            <>
              <div className={styles.barraSuperior}>
                {opcionesEspecialidades.length > 0 && (
                  <label className={styles.filtroLabel}>
                    Vista previa por especialidad
                    <select
                      className={styles.filtroSelect}
                      value={especialidadFiltro}
                      onChange={(e) => setEspecialidadFiltro(e.target.value)}
                    >
                      <option value="TODAS">Todas ({items.length})</option>
                      {opcionesEspecialidades.map((esp) => (
                        <option key={esp.id} value={esp.id}>
                          {esp.nombre}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {editable && versionActiva?.estado === "BORRADOR" && typeof api.generarPlanillaVersion === "function" && (
                  <Button
                    variant="secondary"
                    disabled={generando || guardando || huboCambios}
                    onClick={() => setConfirmarGenerar(true)}
                  >
                    {generando ? "Generando…" : "Generar filas automáticas"}
                  </Button>
                )}
                {items.length > 0 && (
                  <Button
                    variant="secondary"
                    disabled={generando || guardando}
                    onClick={() => {
                      if (!modoPasadas) {
                        setSecuencia(construirSecuenciaDesdeDatos({ ...datos, items }));
                      }
                      setModoPasadas((prev) => !prev);
                    }}
                  >
                    {modoPasadas ? "Volver a vista simple" : "Modo pasadas y bloques"}
                  </Button>
                )}
              </div>

              {pendientes.length > 0 && (
                <p className={styles.ayuda} role="status">
                  Falta preparar: {pendientes.join(", ")}. Generá las filas automáticas antes de ordenar.
                </p>
              )}
              {sinRegistrar.length > 0 && (
                <p className={styles.ayuda} role="status">
                  Sin registrar en Participación (si corresponde): {sinRegistrar.join(", ")}.
                </p>
              )}
              {!vistaTodas && (
                <p className={styles.ayuda}>
                  Vista previa filtrada por especialidad. Volvé a «Todas» para reordenar el desfile.
                </p>
              )}
              {modoPasadas && editable && (
                <p className={styles.ayuda}>
                  Elegí la misma posición para agrupar criterios del mismo sujeto o «Nueva pasada» para separarlos.
                  Si la última obligación cambia de posición y la representación o el bloque son distintos, la aparición original queda como informativa.
                </p>
              )}
              {!modoPasadas && puedeArrastrar && bloques.length > 1 && (
                <p id={ayudaOrdenId} className={styles.ayuda}>
                  Arrastrá las filas, usá las teclas ↑/↓/Inicio/Fin con el teclado o los botones Subir y Bajar para ordenar el desfile. Los rubros de una misma persona se mueven juntos en un solo bloque. El mismo orden se proyectará a todas las especialidades y jornadas en borrador.
                </p>
              )}

              <p className={styles.srOnly} aria-live="polite">{anuncioOrden}</p>

              {modoPasadas ? (
                <EditorPasadasBloques
                  secuencia={secuencia}
                  itemsBase={items}
                  opcionesEspecialidades={opcionesEspecialidades}
                  especialidadFiltro={especialidadFiltro}
                  editable={editable}
                  guardando={guardando}
                  onChangeSecuencia={setSecuencia}
                />
              ) : bloquesVisibles.length === 0 ? (
                <p className={styles.ayuda}>
                  {items.length === 0
                    ? "Esta comparsa todavía no tiene filas activas en la planilla base. Cargá participantes o generá filas automáticas para ordenar su desfile."
                    : "No hay elementos evaluados por esta especialidad."}
                </p>
              ) : (
                <ol className={styles.lista}>
                  {bloquesVisibles.map((bloque, idx) => {
                    const esMultiple = bloque.items.length > 1;
                    const itemUnico = bloque.items[0];
                    const nombrePrincipal = esMultiple
                      ? (bloque.sujetoNombre || bloque.tipoSujeto)
                      : etiquetaRubro(itemUnico);
                    const rep = textoRepresentacion(esMultiple ? bloque.representacion : itemUnico.representacion);
                    const arrastrando = arrastrandoIdx === idx;
                    const sobreDestino = destinoIdx === idx && arrastrandoIdx !== null && arrastrandoIdx !== idx;
                    const ariaReordenar = esMultiple
                      ? `Reordenar ${bloque.sujetoNombre || "persona"} (${bloque.items.length} rubros) (posición ${idx + 1} de ${bloques.length})`
                      : `Reordenar ${etiquetaRubro(itemUnico)}${itemUnico.sujetoNombre ? ` de ${itemUnico.sujetoNombre}` : ""} (posición ${idx + 1} de ${bloques.length})`;
                    return (
                      <li
                        key={bloque.clave}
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
                          moverAPosicion(arrastrandoIdx, idx, bloques[arrastrandoIdx]);
                          limpiarArrastre();
                        }}
                        onDragEnd={limpiarArrastre}
                        className={[
                          styles.fila,
                          puedeArrastrar ? styles.filaArrastrable : "",
                          arrastrando ? styles.filaArrastrando : "",
                          sobreDestino ? styles.filaDestino : "",
                        ].filter(Boolean).join(" ")}
                      >
                        <div className={styles.filaIdentidad}>
                          {puedeArrastrar && (
                            <span
                              ref={(el) => {
                                if (el) asasRef.current.set(bloque.clave, el);
                                else asasRef.current.delete(bloque.clave);
                              }}
                              role="button"
                              tabIndex={0}
                              className={styles.asa}
                              aria-label={ariaReordenar}
                              aria-describedby={bloques.length > 1 ? ayudaOrdenId : undefined}
                              onKeyDown={(e) => manejarTeclaOrden(e, idx, bloque)}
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
                          <span className={styles.posicion} aria-hidden="true">{idx + 1}</span>
                          <div className={styles.filaTexto}>
                            {bloque.items.some(item => item.pendiente) && (
                              <span className={styles.espBadge}>Pendiente de ordenar</span>
                            )}
                            {esMultiple ? (
                              <>
                                <p className={styles.filaRubro}>
                                  {idx + 1}. {nombrePrincipal}{" "}
                                  <span className={styles.pillCantidad}>{bloque.items.length} rubros</span>
                                </p>
                                {rep && <p className={styles.filaSujeto}>{rep}</p>}
                                <ul className={styles.subListaRubros}>
                                  {bloque.items.map((subItem) => (
                                    <li key={`${subItem.sujetoId}:${subItem.rubroId}`} className={styles.subRubro}>
                                      <span>{etiquetaRubro(subItem)}</span>
                                      {subItem.especialidades?.length > 0 && (
                                        <span className={styles.especialidades}>
                                          {subItem.especialidades.map((esp) => (
                                            <span key={esp.id} className={styles.espBadge} title={esp.nombre}>
                                              {esp.codigo ?? esp.nombre}
                                            </span>
                                          ))}
                                        </span>
                                      )}
                                    </li>
                                  ))}
                                </ul>
                              </>
                            ) : (
                              <>
                                <p className={styles.filaRubro}>
                                  {idx + 1}. {nombrePrincipal}
                                </p>
                                <p className={styles.filaSujeto}>
                                  {itemUnico.sujetoNombre || itemUnico.tipoSujeto}
                                  {rep ? ` · ${rep}` : ""}
                                </p>
                              </>
                            )}
                          </div>
                        </div>
                        <div className={styles.filaAcciones}>
                          {!esMultiple && itemUnico.especialidades?.length > 0 && (
                            <div className={styles.especialidades}>
                              {itemUnico.especialidades.map((esp) => (
                                <span key={esp.id} className={styles.espBadge} title={esp.nombre}>
                                  {esp.codigo ?? esp.nombre}
                                </span>
                              ))}
                            </div>
                          )}
                          {puedeArrastrar && bloques.length > 1 && (
                            <div className={styles.botonesOrden}>
                              <button
                                type="button"
                                aria-label={`Subir ${nombrePrincipal}`}
                                disabled={idx === 0 || guardando || generando}
                                onClick={() => moverAPosicion(idx, idx - 1, bloque)}
                              >
                                Subir
                              </button>
                              <button
                                type="button"
                                aria-label={`Bajar ${nombrePrincipal}`}
                                disabled={idx === bloques.length - 1 || guardando || generando}
                                onClick={() => moverAPosicion(idx, idx + 1, bloque)}
                              >
                                Bajar
                              </button>
                            </div>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}

              <div className={styles.pieAcciones}>
                <Button variant="secondary" disabled={guardando || generando} onClick={alCerrar}>
                  Cerrar
                </Button>
                {editable && (
                  <Button
                    variant="primary"
                    disabled={
                      guardando
                      || generando
                      || pendientes.length > 0
                      || items.length === 0
                      || (modoPasadas && validarSecuenciaPasadas(secuencia, items).length > 0)
                    }
                    onClick={() => setConfirmar(true)}
                  >
                    Guardar orden de desfile
                  </Button>
                )}
              </div>
            </>
          )}
        </section>
      </Modal>

      {confirmar && (
        <Modal
          title="Confirmar orden de desfile"
          closeDisabled={guardando}
          initialFocusRef={cancelarRef}
          onClose={() => { if (!guardando) setConfirmar(false); }}
          footer={(
            <>
              <Button ref={cancelarRef} variant="secondary" disabled={guardando} onClick={() => setConfirmar(false)}>
                Cancelar
              </Button>
              <Button variant="primary" disabled={guardando} onClick={confirmarGuardado}>
                {guardando ? "Guardando…" : "Confirmar guardado"}
              </Button>
            </>
          )}
        >
          <p>
            Vas a guardar el orden de desfile de <strong>{comparsa.nombre}</strong> ({items.length}{" "}
            {items.length === 1 ? "elemento" : "elementos"}). Las jornadas ya abiertas o cerradas conservan su orden
            congelado; las jornadas en borrador adoptarán este orden.
          </p>
        </Modal>
      )}
      {confirmarGenerar && (
        <Modal
          title="Generar filas automáticas"
          closeDisabled={generando}
          initialFocusRef={cancelarGenerarRef}
          onClose={() => { if (!generando) setConfirmarGenerar(false); }}
          footer={(
            <>
              <Button ref={cancelarGenerarRef} variant="secondary" disabled={generando} onClick={() => setConfirmarGenerar(false)}>
                Cancelar
              </Button>
              <Button variant="primary" disabled={generando} onClick={generarFilasAutomaticas}>
                {generando ? "Generando…" : "Confirmar generación"}
              </Button>
            </>
          )}
        >
          <p>
            Esta acción genera las filas automáticas pendientes en la planilla base para{" "}
            <strong>todas las comparsas activas</strong> de la versión borrador {versionActiva?.numero}.
            Se completarán los datos generales y la escala de 1 a 5 si faltan. Las selecciones por noche se conservan.
          </p>
        </Modal>
      )}
    </>
  );
}
