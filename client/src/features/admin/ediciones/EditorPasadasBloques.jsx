import { useMemo, useRef } from "react";
import { moverElemento } from "../../../shared/utils/reordenar-lista.js";
import styles from "./OrdenDesfileComparsa.module.css";

const TIPOS_BLOQUE = [
  { valor: "BLOQUE", etiqueta: "Bloque" },
  { valor: "INICIO_BLOQUE", etiqueta: "Inicio de bloque" },
  { valor: "FIN_BLOQUE", etiqueta: "Fin de bloque" },
  { valor: "SEPARADOR", etiqueta: "Separador informativo" },
];

export function construirPasadasDesdeItems(items = []) {
  return items.map((item, idx) => ({
    id: `pas-${idx + 1}-${item.sujetoId}-${item.rubroId}`,
    elemento: "PASADA",
    sujetoId: item.sujetoId,
    sujetoNombre: item.sujetoNombre,
    tipoSujeto: item.tipoSujeto,
    representacion: item.representacion ?? "",
    bloqueId: null,
    esInformativa: false,
    criterios: [
      {
        rubroId: item.rubroId,
        rubroNombre: item.rubroNombre,
        rubroPadreNombre: item.rubroPadreNombre ?? null,
        esObligacion: true,
        especialidades: item.especialidades ?? [],
      },
    ],
  }));
}

export function construirSecuenciaDesdeDatos(datos) {
  if (Array.isArray(datos?.elementos) && datos.elementos.length > 0) {
    return datos.elementos.map((el) => (
      el.elemento === "BLOQUE"
        ? {
            id: el.id,
            elemento: "BLOQUE",
            titulo: el.titulo,
            descripcion: el.descripcion ?? "",
            tipo: el.tipo ?? "BLOQUE",
          }
        : {
            id: el.id,
            elemento: "PASADA",
            sujetoId: el.sujetoId,
            sujetoNombre: el.sujetoNombre,
            tipoSujeto: el.tipoSujeto,
            representacion: el.representacion ?? "",
            bloqueId: el.bloqueId ?? null,
            esInformativa: Boolean(el.esInformativa),
            criterios: (el.criterios ?? []).map((c) => ({
              rubroId: c.rubroId,
              rubroNombre: c.rubroNombre,
              rubroPadreNombre: c.rubroPadreNombre ?? null,
              esObligacion: c.esObligacion !== false,
              especialidades: c.especialidades ?? [],
            })),
          }
    ));
  }
  return construirPasadasDesdeItems(datos?.items ?? []);
}

export function serializarSecuencia(secuencia = []) {
  const bloques = [];
  const pasadas = [];
  let ordenPasada = 0;

  secuencia.forEach((el, idx) => {
    const posicionDesfile = idx + 1;
    if (el.elemento === "BLOQUE") {
      bloques.push({
        id: el.id,
        titulo: el.titulo.trim() || "Bloque informativo",
        descripcion: el.descripcion?.trim() || null,
        tipo: el.tipo ?? "BLOQUE",
        posicionDesfile,
      });
    } else {
      ordenPasada += 1;
      pasadas.push({
        id: el.id,
        orden: ordenPasada,
        posicionDesfile,
        sujetoId: el.sujetoId,
        bloqueId: el.bloqueId ?? null,
        representacion: el.representacion?.trim() || null,
        esInformativa: Boolean(el.esInformativa),
        criterios: (el.criterios ?? []).map((c, cIdx) => ({
          rubroId: c.rubroId,
          esObligacion: el.esInformativa ? false : c.esObligacion !== false,
          orden: cIdx + 1,
        })),
      });
    }
  });

  return { bloques, pasadas };
}

export function validarSecuenciaPasadas(secuencia = [], itemsBase = []) {
  const errores = [];
  const esperadas = new Set(itemsBase.map((i) => `${i.sujetoId}:${i.rubroId}`));
  const vistas = new Set();

  for (const el of secuencia) {
    if (el.elemento === "BLOQUE") {
      if (!el.titulo?.trim()) {
        errores.push("Hay un bloque o separador informativo sin título.");
      }
      continue;
    }
    for (const c of el.criterios ?? []) {
      const clave = `${el.sujetoId}:${c.rubroId}`;
      if (el.esInformativa && c.esObligacion) {
        errores.push(`La pasada informativa de ${el.sujetoNombre ?? "participante"} no puede tener criterios obligatorios.`);
      }
      if (!el.esInformativa && c.esObligacion) {
        if (vistas.has(clave)) {
          errores.push(`Obligación duplicada: ${c.rubroNombre} (${el.sujetoNombre ?? "participante"}).`);
        }
        vistas.add(clave);
        if (!esperadas.has(clave)) {
          errores.push(`Criterio incompatible o ajeno: ${c.rubroNombre} (${el.sujetoNombre ?? "participante"}).`);
        }
        if (!Array.isArray(c.especialidades) || c.especialidades.length === 0) {
          errores.push(`Criterio sin especialidad asignada: ${c.rubroNombre}.`);
        }
      }
    }
  }

  for (const item of itemsBase) {
    const clave = `${item.sujetoId}:${item.rubroId}`;
    if (!vistas.has(clave)) {
      errores.push(`Falta ubicar en una pasada: ${item.rubroNombre} (${item.sujetoNombre ?? item.tipoSujeto}).`);
    }
  }

  return errores;
}

export function EditorPasadasBloques({
  secuencia,
  itemsBase,
  opcionesEspecialidades,
  especialidadFiltro,
  editable,
  guardando,
  onChangeSecuencia,
}) {
  const errores = useMemo(
    () => validarSecuenciaPasadas(secuencia, itemsBase),
    [secuencia, itemsBase],
  );
  const bloquesDisponibles = useMemo(
    () => secuencia.filter((el) => el.elemento === "BLOQUE"),
    [secuencia],
  );
  const enfocarCriterio = useRef(null);
  const porSujeto = new Map();
  secuencia.forEach((el, i) => {
    if (el.elemento !== "PASADA") return;
    if (!porSujeto.has(el.sujetoId)) porSujeto.set(el.sujetoId, []);
    porSujeto.get(el.sujetoId).push({ pasada: el, posicion: i + 1 });
  });

  function moverCriterio(origen, criterio, destinoId) {
    const restantes = origen.criterios.filter((c) => c !== criterio);
    const nueva = destinoId === "nueva";
    const destino = nueva
      ? { ...origen, id: crypto.randomUUID(), criterios: [] }
      : porSujeto.get(origen.sujetoId).find(({ pasada }) => pasada.id === destinoId)?.pasada;
    if (!destino || destino === origen || !criterio.esObligacion) return;

    // Una referencia previa del mismo rubro se convierte en obligación, no se duplica.
    const referencia = destino.criterios.find((c) => c.rubroId === criterio.rubroId);
    if (referencia?.esObligacion) return;
    const llegada = {
      ...destino,
      esInformativa: false,
      criterios: referencia
        ? destino.criterios.map((c) => c === referencia ? criterio : c)
        : [...destino.criterios, criterio],
    };
    enfocarCriterio.current = criterio;
    onChangeSecuencia(secuencia.flatMap((el) => {
      if (el === destino) return [llegada];
      if (el !== origen) return [el];
      if (nueva) return [{ ...origen, criterios: restantes }, llegada];
      if (restantes.some((c) => c.esObligacion)) return [{ ...origen, criterios: restantes }];
      if (!restantes.length && origen.representacion === destino.representacion && origen.bloqueId === destino.bloqueId) {
        return [];
      }
      return [{
        ...origen,
        esInformativa: true,
        criterios: restantes.length ? restantes : [{ ...criterio, esObligacion: false }],
      }];
    }));
  }

  function agregarBloque(tipo = "BLOQUE") {
    const id = `blk-${crypto.randomUUID()}`;
    onChangeSecuencia([
      ...secuencia,
      {
        id,
        elemento: "BLOQUE",
        titulo: tipo === "INICIO_BLOQUE" ? "Inicio bloque infantil" : tipo === "FIN_BLOQUE" ? "Fin bloque infantil" : "Bloque informativo",
        descripcion: "",
        tipo,
      },
    ]);
  }

  function duplicarComoInformativa(idx) {
    const origen = secuencia[idx];
    if (!origen || origen.elemento !== "PASADA") return;
    const copia = {
      id: `pas-info-${crypto.randomUUID()}`,
      elemento: "PASADA",
      sujetoId: origen.sujetoId,
      sujetoNombre: origen.sujetoNombre,
      tipoSujeto: origen.tipoSujeto,
      representacion: `${origen.representacion || "Segunda pasada"} (referencia)`,
      bloqueId: origen.bloqueId ?? null,
      esInformativa: true,
      criterios: (origen.criterios ?? []).map((c) => ({ ...c, esObligacion: false })),
    };
    const siguiente = [...secuencia];
    siguiente.splice(idx + 1, 0, copia);
    onChangeSecuencia(siguiente);
  }

  function actualizarElemento(idx, parche) {
    onChangeSecuencia(secuencia.map((el, i) => (i === idx ? { ...el, ...parche } : el)));
  }

  function eliminarBloqueOInformativa(idx) {
    const target = secuencia[idx];
    if (!target || (target.elemento === "PASADA" && !target.esInformativa)) return;
    const idQuitado = target.id;
    onChangeSecuencia(
      secuencia
        .filter((_, i) => i !== idx)
        .map((el) => (el.elemento === "PASADA" && el.bloqueId === idQuitado ? { ...el, bloqueId: null } : el)),
    );
  }

  return (
    <div className={styles.modoPasadas}>
      {editable && (
        <div className={styles.barraSuperior}>
          <button type="button" disabled={guardando} onClick={() => agregarBloque("BLOQUE")}>
            Agregar bloque informativo
          </button>
          <button type="button" disabled={guardando} onClick={() => agregarBloque("INICIO_BLOQUE")}>
            Inicio bloque infantil
          </button>
          <button type="button" disabled={guardando} onClick={() => agregarBloque("FIN_BLOQUE")}>
            Fin bloque infantil
          </button>
          <button type="button" disabled={guardando} onClick={() => agregarBloque("SEPARADOR")}>
            Agregar separador
          </button>
        </div>
      )}

      {errores.length > 0 ? (
        <div className={styles.mensajeError} role="alert">
          <strong>Validación previa del desfile:</strong>
          <ul>
            {errores.map((msg, i) => <li key={i}>{msg}</li>)}
          </ul>
        </div>
      ) : (
        <p className={styles.mensajeOk} role="status">
          Secuencia válida: todas las obligaciones están ubicadas una sola vez. Los bloques y separadores no generan votos.
        </p>
      )}

      <ol className={styles.lista} aria-label="Secuencia de pasadas y bloques">
        {secuencia.map((el, idx) => {
          if (el.elemento === "BLOQUE") {
            return (
              <li key={el.id} className={styles.fila}>
                <div className={styles.filaIdentidad}>
                  <span className={styles.posicion} aria-hidden="true">{idx + 1}</span>
                  <div className={styles.filaTexto}>
                    <span className={styles.espBadge}>Informativo · {TIPOS_BLOQUE.find((t) => t.valor === el.tipo)?.etiqueta ?? el.tipo}</span>
                    {editable ? (
                      <>
                        <input
                          type="text"
                          aria-label={`Título del bloque ${idx + 1}`}
                          value={el.titulo}
                          disabled={guardando}
                          onChange={(e) => actualizarElemento(idx, { titulo: e.target.value })}
                        />
                        <input
                          type="text"
                          aria-label={`Descripción del bloque ${idx + 1}`}
                          placeholder="Descripción opcional"
                          value={el.descripcion ?? ""}
                          disabled={guardando}
                          onChange={(e) => actualizarElemento(idx, { descripcion: e.target.value })}
                        />
                      </>
                    ) : (
                      <>
                        <p className={styles.filaRubro}>{el.titulo}</p>
                        {el.descripcion && <p className={styles.filaSujeto}>{el.descripcion}</p>}
                      </>
                    )}
                  </div>
                </div>
                {editable && (
                  <div className={styles.botonesOrden}>
                    <button type="button" aria-label={`Subir ${el.titulo}`} disabled={idx === 0 || guardando} onClick={() => onChangeSecuencia(moverElemento(secuencia, idx, idx - 1))}>Subir</button>
                    <button type="button" aria-label={`Bajar ${el.titulo}`} disabled={idx === secuencia.length - 1 || guardando} onClick={() => onChangeSecuencia(moverElemento(secuencia, idx, idx + 1))}>Bajar</button>
                    <button type="button" aria-label={`Quitar ${el.titulo}`} disabled={guardando} onClick={() => eliminarBloqueOInformativa(idx)}>Quitar</button>
                  </div>
                )}
              </li>
            );
          }

          const nombre = el.sujetoNombre || el.tipoSujeto;
          const apariciones = porSujeto.get(el.sujetoId);
          const puedeSeparar = el.criterios.filter((c) => c.esObligacion).length > 1;
          const esFiltroActivo = especialidadFiltro !== "TODAS";
          return (
            <li key={el.id} className={styles.fila}>
              <div className={styles.filaIdentidad}>
                <span className={styles.posicion} aria-hidden="true">{idx + 1}</span>
                <div className={styles.filaTexto}>
                  <p className={styles.filaRubro}>
                    {nombre}{" "}
                    {el.esInformativa && <span className={styles.espBadge}>Segunda pasada (informativa)</span>}
                  </p>
                  {editable ? (
                    <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginTop: "0.25rem" }}>
                      <input
                        type="text"
                        aria-label={`Representación de ${nombre} (posición ${idx + 1})`}
                        placeholder="Representación en esta pasada"
                        value={el.representacion ?? ""}
                        disabled={guardando}
                        onChange={(e) => actualizarElemento(idx, { representacion: e.target.value })}
                      />
                      {bloquesDisponibles.length > 0 && (
                        <select
                          aria-label={`Bloque de ${nombre} (posición ${idx + 1})`}
                          value={el.bloqueId ?? ""}
                          disabled={guardando}
                          onChange={(e) => actualizarElemento(idx, { bloqueId: e.target.value || null })}
                        >
                          <option value="">Sin bloque</option>
                          {bloquesDisponibles.map((b) => (
                            <option key={b.id} value={b.id}>{b.titulo}</option>
                          ))}
                        </select>
                      )}
                    </div>
                  ) : (
                    el.representacion && <p className={styles.filaSujeto}>{el.representacion}</p>
                  )}

                  <ul className={styles.subListaRubros}>
                    {(el.criterios ?? []).map((c) => {
                      const idsEsp = new Set((c.especialidades ?? []).map((e) => e.id));
                      const correspondeFiltro = !esFiltroActivo || (c.esObligacion && idsEsp.has(especialidadFiltro));
                      return (
                        <li key={`${el.id}:${c.rubroId}`} className={styles.subRubro}>
                          <span>
                            {c.rubroPadreNombre ? `${c.rubroPadreNombre} › ` : ""}{c.rubroNombre}
                            {!c.esObligacion ? " (referencia informativa)" : !correspondeFiltro ? " (Gris — no corresponde)" : ""}
                          </span>
                          {editable && c.esObligacion && (apariciones.length > 1 || puedeSeparar) && (
                            <select
                              aria-label={`Pasada de ${c.rubroNombre} para ${nombre} (posición ${idx + 1})`}
                              style={{ maxWidth: "100%", minWidth: 0 }}
                              value={el.id}
                              disabled={guardando}
                              ref={(nodo) => {
                                if (nodo && enfocarCriterio.current === c) {
                                  nodo.focus();
                                  enfocarCriterio.current = null;
                                }
                              }}
                              onChange={(e) => moverCriterio(el, c, e.target.value)}
                            >
                              {apariciones.map(({ pasada, posicion }) => (
                                <option key={pasada.id} value={pasada.id}>
                                  Posición {posicion} · {nombre}{pasada.representacion ? ` · ${pasada.representacion}` : ""}
                                  {pasada.esInformativa ? " (activar)" : ""}
                                </option>
                              ))}
                              {puedeSeparar && <option value="nueva">Nueva pasada</option>}
                            </select>
                          )}
                          <span className={styles.especialidades}>
                            {opcionesEspecialidades.map((esp) => {
                              const evalua = c.esObligacion && idsEsp.has(esp.id);
                              return (
                                <span
                                  key={esp.id}
                                  className={styles.espBadge}
                                  title={`${esp.nombre}: ${evalua ? "Evalúa" : "Gris"}`}
                                >
                                  {esp.codigo ?? esp.nombre}: {evalua ? "Evalúa" : "Gris"}
                                </span>
                              );
                            })}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
              {editable && (
                <div className={styles.botonesOrden}>
                  <button type="button" aria-label={`Subir ${nombre} (${idx + 1})`} disabled={idx === 0 || guardando} onClick={() => onChangeSecuencia(moverElemento(secuencia, idx, idx - 1))}>Subir</button>
                  <button type="button" aria-label={`Bajar ${nombre} (${idx + 1})`} disabled={idx === secuencia.length - 1 || guardando} onClick={() => onChangeSecuencia(moverElemento(secuencia, idx, idx + 1))}>Bajar</button>
                  {!el.esInformativa ? (
                    <button type="button" disabled={guardando} onClick={() => duplicarComoInformativa(idx)}>
                      Duplicar pasada informativa
                    </button>
                  ) : (
                    <button type="button" disabled={guardando} onClick={() => eliminarBloqueOInformativa(idx)}>
                      Quitar
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
