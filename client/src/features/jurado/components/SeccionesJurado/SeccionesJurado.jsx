import { useEffect, useId, useMemo, useState } from "react";
import { cacheOfflinePorDefecto, claveCacheOrdenPasada, claveCacheReglamento } from "../../utils/planilla-local.js";
import styles from "./SeccionesJurado.module.css";

function nochesUnicas(contextos = []) {
  const mapa = new Map();
  for (const contexto of contextos ?? []) {
    const noche = contexto?.noche;
    if (noche?.id && !mapa.has(noche.id)) {
      mapa.set(noche.id, {
        id: noche.id,
        nombre: noche.nombre ?? "Jornada",
        edicion: noche.edicion ?? null,
      });
    }
  }
  return [...mapa.values()];
}

export function ProgresoJurado({ contextos = [] }) {
  const total = contextos.length;
  const recibidas = contextos.filter((c) => Boolean(c.acuse)).length;
  const pendientes = total - recibidas;
  const porcentaje = total > 0 ? Math.round((recibidas / total) * 100) : 0;

  return (
    <section aria-labelledby="titulo-progreso-jurado" className={styles.section}>
      <h2 id="titulo-progreso-jurado" className={styles.title}>Progreso de votación</h2>
      {total === 0 ? (
        <p className={styles.muted}>Todavía no tenés asignaciones activas para consultar.</p>
      ) : (
        <>
          <p className={styles.summary}>
            Planillas recibidas: <strong>{recibidas}</strong> de <strong>{total}</strong>.
            {pendientes > 0 ? ` Quedan ${pendientes} pendientes.` : " Todas fueron recibidas."}
          </p>
          <div
            className={styles.progressTrack}
            role="progressbar"
            aria-label="Progreso de recepción de planillas"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={recibidas}
          >
            <span className={styles.progressFill} style={{ width: `${porcentaje}%` }} />
          </div>
          <ul className={styles.lista}>
            {contextos.map((contexto) => (
              <li key={contexto.asignacionId} className={styles.item}>
                <div>
                  <strong>{contexto.noche?.nombre ?? "Jornada"}</strong>
                  <span className={styles.muted}> · {contexto.especialidad?.nombre ?? "Especialidad"}</span>
                </div>
                <span className={contexto.acuse ? styles.ok : styles.pending}>
                  {contexto.acuse ? "Recibida" : "Pendiente"}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export function OrdenPasadaJurado({ api, contextos = [], juradoId, cacheOffline = cacheOfflinePorDefecto }) {
  const noches = useMemo(() => nochesUnicas(contextos), [contextos]);
  const [nocheId, setNocheId] = useState(noches[0]?.id ?? "");
  const [estado, setEstado] = useState({ cargando: Boolean(noches[0]), error: "", items: [], nocheNombre: "", offline: false });
  const idSelect = useId();

  useEffect(() => {
    if (!nocheId && noches[0]?.id) setNocheId(noches[0].id);
  }, [nocheId, noches]);

  useEffect(() => {
    if (!nocheId) {
      setEstado({ cargando: false, error: "", items: [], nocheNombre: "", offline: false });
      return undefined;
    }
    let vigente = true;
    const clave = juradoId ? claveCacheOrdenPasada(juradoId, nocheId) : null;
    async function cargarDesdeCache() {
      if (!clave || typeof cacheOffline?.leer !== "function") return null;
      try {
        return await cacheOffline.leer(clave);
      } catch {
        return null;
      }
    }
    setEstado((prev) => ({ ...prev, cargando: true, error: "", offline: false }));
    if (typeof api?.obtenerOrdenPasadaJurado !== "function") {
      setEstado({ cargando: false, error: "No se pudo consultar el orden de pasada.", items: [], nocheNombre: "", offline: false });
      return undefined;
    }
    api.obtenerOrdenPasadaJurado(nocheId)
      .then(async (res) => {
        if (!vigente) return;
        if (!res?.ok) {
          const cache = await cargarDesdeCache();
          if (!vigente) return;
          if (cache && Array.isArray(cache.items)) {
            setEstado({
              cargando: false,
              error: "",
              items: cache.items,
              nocheNombre: cache.nocheNombre ?? "",
              offline: true,
            });
            return;
          }
          setEstado({
            cargando: false,
            error: res?.cuerpo?.mensaje ?? "No se pudo consultar el orden de pasada.",
            items: [],
            nocheNombre: "",
            offline: false,
          });
          return;
        }
        if (clave && typeof cacheOffline?.escribir === "function") {
          try {
            await cacheOffline.escribir(clave, res.cuerpo);
          } catch {
            // El caché offline no bloquea la lectura en línea.
          }
        }
        if (vigente) {
          setEstado({
            cargando: false,
            error: "",
            items: res.cuerpo?.items ?? [],
            nocheNombre: res.cuerpo?.nocheNombre ?? "",
            offline: false,
          });
        }
      })
      .catch(async () => {
        if (!vigente) return;
        const cache = await cargarDesdeCache();
        if (!vigente) return;
        if (cache && Array.isArray(cache.items)) {
          setEstado({
            cargando: false,
            error: "",
            items: cache.items,
            nocheNombre: cache.nocheNombre ?? "",
            offline: true,
          });
          return;
        }
        setEstado({
          cargando: false,
          error: "No se pudo consultar el orden de pasada. Revisá la conexión.",
          items: [],
          nocheNombre: "",
          offline: false,
        });
      });
    return () => { vigente = false; };
  }, [api, nocheId, juradoId, cacheOffline]);

  return (
    <section aria-labelledby="titulo-orden-jurado" className={styles.section}>
      <h2 id="titulo-orden-jurado" className={styles.title}>Orden de pasada</h2>
      {estado.offline && (
        <p role="status" className={styles.muted}>Sin conexión: mostrando la última copia guardada del orden de pasada.</p>
      )}
      {noches.length === 0 ? (
        <p className={styles.muted}>No tenés jornadas asignadas para consultar el orden de pasada.</p>
      ) : (
        <>
          <label className={styles.field} htmlFor={idSelect}>
            Jornada
            <select
              id={idSelect}
              name="nocheOrdenJurado"
              value={nocheId}
              onChange={(event) => setNocheId(event.target.value)}
            >
              {noches.map((noche) => (
                <option key={noche.id} value={noche.id}>{noche.nombre}</option>
              ))}
            </select>
          </label>
          {estado.cargando && <p role="status" className={styles.muted}>Consultando orden de pasada…</p>}
          {estado.error && <p role="alert" className={styles.error}>{estado.error}</p>}
          {!estado.cargando && !estado.error && estado.items.length === 0 && (
            <p className={styles.muted}>Todavía no hay comparsas para esta jornada.</p>
          )}
          {!estado.cargando && !estado.error && estado.items.length > 0 && (
            <ol className={styles.lista}>
              {estado.items.map((item) => (
                <li key={item.comparsaId ?? `${item.orden}-${item.nombre}`} className={styles.item}>
                  <div>
                    <strong>{item.orden}. {item.nombre}</strong>
                    {item.categoria ? <span className={styles.muted}> · {item.categoria}</span> : null}
                  </div>
                  {item.ordenPorDefecto ? <span className={styles.pending}>Orden por defecto</span> : null}
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  );
}

export function ReglamentoJurado({ api, contextos = [], juradoId, cacheOffline = cacheOfflinePorDefecto }) {
  const edicion = useMemo(() => {
    const primera = contextos.find((c) => c?.noche?.edicion?.id);
    return primera?.noche?.edicion ?? null;
  }, [contextos]);
  const [estado, setEstado] = useState({ cargando: Boolean(edicion?.id), error: "", datos: null, offline: false });

  useEffect(() => {
    if (!edicion?.id) {
      setEstado({ cargando: false, error: "", datos: null, offline: false });
      return undefined;
    }
    let vigente = true;
    const clave = juradoId ? claveCacheReglamento(juradoId, edicion.id) : null;
    async function cargarDesdeCache() {
      if (!clave || typeof cacheOffline?.leer !== "function") return null;
      try {
        return await cacheOffline.leer(clave);
      } catch {
        return null;
      }
    }
    setEstado({ cargando: true, error: "", datos: null, offline: false });
    if (typeof api?.obtenerReglamentoJurado !== "function") {
      setEstado({ cargando: false, error: "No se pudo consultar el reglamento.", datos: null, offline: false });
      return undefined;
    }
    api.obtenerReglamentoJurado(edicion.id)
      .then(async (res) => {
        if (!vigente) return;
        if (!res?.ok) {
          const cache = await cargarDesdeCache();
          if (!vigente) return;
          if (cache?.version) {
            setEstado({ cargando: false, error: "", datos: cache, offline: true });
            return;
          }
          setEstado({
            cargando: false,
            error: res?.cuerpo?.mensaje ?? "No se pudo consultar el reglamento.",
            datos: null,
            offline: false,
          });
          return;
        }
        if (clave && typeof cacheOffline?.escribir === "function") {
          try {
            await cacheOffline.escribir(clave, res.cuerpo);
          } catch {
            // El caché offline no bloquea la lectura en línea.
          }
        }
        if (vigente) setEstado({ cargando: false, error: "", datos: res.cuerpo, offline: false });
      })
      .catch(async () => {
        if (!vigente) return;
        const cache = await cargarDesdeCache();
        if (!vigente) return;
        if (cache?.version) {
          setEstado({ cargando: false, error: "", datos: cache, offline: true });
          return;
        }
        setEstado({
          cargando: false,
          error: "No se pudo consultar el reglamento. Revisá la conexión.",
          datos: null,
          offline: false,
        });
      });
    return () => { vigente = false; };
  }, [api, edicion?.id, juradoId, cacheOffline]);

  return (
    <section aria-labelledby="titulo-reglamento-jurado" className={styles.section}>
      <h2 id="titulo-reglamento-jurado" className={styles.title}>Reglamento</h2>
      <p className={styles.muted}>Consulta en solo lectura. El reglamento vigente se congela al abrir la jornada.</p>
      {estado.offline && (
        <p role="status" className={styles.muted}>Sin conexión: mostrando la última copia guardada del reglamento.</p>
      )}
      {!edicion?.id && <p className={styles.muted}>No tenés una edición asignada para consultar.</p>}
      {estado.cargando && <p role="status">Consultando reglamento…</p>}
      {estado.error && <p role="alert" className={styles.error}>{estado.error}</p>}
      {estado.datos && !estado.datos.version && (
        <p className={styles.muted}>Todavía no hay una versión publicada del reglamento.</p>
      )}
      {estado.datos?.version && (
        <>
          <div className={styles.card}>
            <p>
              <strong>Versión {estado.datos.version.numero}</strong> · {estado.datos.version.estado}
            </p>
            {estado.datos.escala && (
              <p>
                Escala de puntaje: {estado.datos.escala.minimo} a {estado.datos.escala.maximo} (0 = No se presentó).
              </p>
            )}
            {(estado.datos.especialidadesAsignadas ?? []).length > 0 && (
              <p>
                Especialidades asignadas: {estado.datos.especialidadesAsignadas.map((e) => e.nombre).join(", ")}.
              </p>
            )}
          </div>
          <h3 className={styles.subtitle}>Rubros</h3>
          {(estado.datos.rubros ?? []).length === 0 ? (
            <p className={styles.muted}>Sin rubros cargados.</p>
          ) : (
            <ul className={styles.lista}>
              {(estado.datos.rubros ?? []).map((rubro) => (
                <li key={rubro.id} className={styles.item}>
                  <span>
                    {rubro.nombre}
                    {rubro.evaluable === false ? <span className={styles.muted}> · no puntuable</span> : null}
                  </span>
                  {(rubro.especialidades ?? []).length > 0 && (
                    <span className={styles.muted}>
                      {rubro.especialidades.map((e) => e.nombre).join(", ")}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {(estado.datos.requisitos ?? []).length > 0 && (
            <>
              <h3 className={styles.subtitle}>Requisitos</h3>
              <ul className={styles.lista}>
                {estado.datos.requisitos.map((requisito) => (
                  <li key={requisito.id} className={styles.item}>
                    {requisito.nombre}
                    {requisito.cantidadMinima != null ? ` · mínimo ${requisito.cantidadMinima}` : ""}
                  </li>
                ))}
              </ul>
            </>
          )}
          {(estado.datos.premios ?? []).length > 0 && (
            <>
              <h3 className={styles.subtitle}>Premios</h3>
              <ul className={styles.lista}>
                {estado.datos.premios.map((premio) => (
                  <li key={premio.id} className={styles.item}>{premio.nombre}</li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}

export function ReportarProblemaJurado({ api, contextos = [] }) {
  const noches = useMemo(() => nochesUnicas(contextos), [contextos]);
  const [descripcion, setDescripcion] = useState("");
  const [nocheId, setNocheId] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [confirmacion, setConfirmacion] = useState("");
  const idDescripcion = useId();
  const idNoche = useId();

  async function enviar(event) {
    event.preventDefault();
    const texto = descripcion.trim();
    if (!texto) {
      setError("Describí el problema antes de enviar.");
      setConfirmacion("");
      return;
    }
    if (enviando) return;
    if (typeof api?.reportarProblemaJurado !== "function") {
      setError("No se pudo enviar el reporte.");
      return;
    }
    setEnviando(true);
    setError("");
    setConfirmacion("");
    try {
      const res = await api.reportarProblemaJurado({
        descripcion: texto,
        ...(nocheId ? { nocheId } : {}),
      });
      if (!res?.ok) {
        setError(res?.cuerpo?.mensaje ?? "No se pudo enviar el reporte. Intentá de nuevo.");
        return;
      }
      setDescripcion("");
      setConfirmacion("Tu reporte fue enviado. Gracias por avisar.");
    } catch {
      setError("No se pudo enviar el reporte. Revisá la conexión e intentá de nuevo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section aria-labelledby="titulo-reportar-jurado" className={styles.section}>
      <h2 id="titulo-reportar-jurado" className={styles.title}>Reportar un problema</h2>
      <p className={styles.muted}>Contanos qué ocurrió durante la votación para que la organización pueda ayudarte.</p>
      <form className={styles.form} onSubmit={enviar}>
        {noches.length > 0 && (
          <label className={styles.field} htmlFor={idNoche}>
            Jornada (opcional)
            <select
              id={idNoche}
              name="nocheReporteProblema"
              value={nocheId}
              onChange={(event) => setNocheId(event.target.value)}
              disabled={enviando}
            >
              <option value="">Sin jornada específica</option>
              {noches.map((noche) => (
                <option key={noche.id} value={noche.id}>{noche.nombre}</option>
              ))}
            </select>
          </label>
        )}
        <label className={styles.field} htmlFor={idDescripcion}>
          Descripción del problema
          <textarea
            id={idDescripcion}
            name="descripcionReporteProblema"
            required
            maxLength={2000}
            rows={5}
            value={descripcion}
            disabled={enviando}
            onChange={(event) => {
              setDescripcion(event.target.value);
              if (error) setError("");
            }}
            placeholder="Ej.: la planilla no coincide con el orden de pasada."
          />
        </label>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        {confirmacion && <p role="status" className={styles.success}>{confirmacion}</p>}
        <button type="submit" className={styles.submit} disabled={enviando || !descripcion.trim()}>
          {enviando ? "Enviando…" : "Enviar reporte"}
        </button>
      </form>
    </section>
  );
}
