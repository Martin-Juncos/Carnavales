import { useEffect, useRef, useState } from "react";
import { Modal } from "../../../../components/Modal/Modal.jsx";
import { useActualizacionEnVivo } from "../../../../shared/hooks/use-actualizacion-en-vivo.js";
import styles from "../../PanelEscribano.module.css";
import { InformesComisario } from "./InformesComisario.jsx";
import { ConsolidadoIncidencias } from "../PanelEscribano/ConsolidadoIncidencias.jsx";

const etiquetasTipo = {
  RETRASO_INGRESO: "Retraso de ingreso",
  RETRASO_SALIDA: "Retraso de salida",
  EXCESO_SHOW_BATERIA: "Exceso en show de batería",
  MINIMO_INTEGRANTES: "Incumplimiento de mínimo de integrantes",
};

function formatearPuntos(valor) {
  return `${Number(valor).toFixed(2).replace(".", ",")} pts`;
}

// Solo sugerir si toda la descripción coincide con un tipo y una duración explícitos.
function sugerencia(descripcion) {
  const texto = descripcion.trim().replace(/\s+/g, " ").toLowerCase();
  if (texto === etiquetasTipo.MINIMO_INTEGRANTES.toLowerCase()) return { tipo: "MINIMO_INTEGRANTES" };
  const partes = texto.match(/^(.+?)(?: de |: )([1-9]\d{0,3}) (?:minutos?|min)\.?$/);
  if (!partes) return null;
  const tipo = Object.keys(etiquetasTipo).find(codigo =>
    codigo !== "MINIMO_INTEGRANTES" && etiquetasTipo[codigo].toLowerCase() === partes[1]);
  return tipo ? { tipo, minutos: partes[2] } : null;
}

function esBateria(rubro) {
  return String(rubro.codigo ?? "").toLowerCase() === "bateria"
    || /^(?:show de )?bater[ií]a$/i.test(rubro.nombre.trim())
    || /bater[ií]a/i.test(rubro.nombre);
}

function tiempoReal(segundos) {
  return `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, "0")}`;
}

function describirEfecto(tipo, minutosTexto, esV23 = false, duracionRealSegundos) {
  if (!tipo) return "Seleccioná el tipo de penalización para calcular el efecto.";
  if (tipo === "MINIMO_INTEGRANTES") {
    if (esV23) return "Requiere resolución con acta e incumplimientos en tres jornadas. Excluye del campeonato, no de los premios individuales.";
    return "Sin descuento numérico · Impide premios de comparsa (mantiene individuales).";
  }
  const minutos = Number(minutosTexto);
  if (esV23 && tipo === "EXCESO_SHOW_BATERIA" && duracionRealSegundos > 0) {
    if (duracionRealSegundos < 300) return "Show inferior a 5 min: alerta sin descuento.";
    if (minutos <= 0) return "No hay minutos completos de exceso sobre los 8 minutos.";
  }
  if (!Number.isInteger(minutos) || minutos <= 0) {
    return "Ingresá minutos enteros positivos para calcular el descuento (0,50 pts/min).";
  }
  if (tipo === "RETRASO_INGRESO") {
    if (esV23) {
      const pts = formatearPuntos(minutos * 0.5);
      return duracionRealSegundos > 1800
        ? `Descuento calculado: ${pts} (sin tope · cede turno y desfila al final).`
        : `Descuento calculado: ${pts}.`;
    }
    const aplicados = Math.min(minutos, 30);
    const pts = formatearPuntos(aplicados * 0.5);
    return minutos > 30
      ? `Descuento calculado: ${pts} (tope 30 min · cede turno y desfila al final).`
      : `Descuento calculado: ${pts}.`;
  }
  const pts = formatearPuntos(minutos * 0.5);
  return tipo === "EXCESO_SHOW_BATERIA"
    ? `Descuento calculado sobre el rubro elegido: ${pts}.`
    : `Descuento calculado: ${pts}.`;
}

function describirItem(item, esV23 = false) {
  if (item.impidePremiosComparsa) return "Impide premios de comparsa (mantiene individuales)";
  const pts = formatearPuntos(item.puntosDescuento);
  if (esV23 && item.duracionRealSegundos != null) {
    return `${pts} (${tiempoReal(item.duracionRealSegundos)} reales · ${item.minutos} min de descuento${item.cedioTurno ? " · cedió turno" : ""}${item.rubro ? ` · ${item.rubro.nombre}` : ""})`;
  }
  if (item.cedioTurno) {
    return esV23
      ? `${pts} (${item.minutos} min · sin tope · cedió turno)`
      : `${pts} (${item.minutos} min · tope 30 min · cedió turno)`;
  }
  if (item.rubro) return `${pts} (${item.minutos} min · ${item.rubro.nombre})`;
  return `${pts} (${item.minutos} min)`;
}

// Sección de penalizaciones del evento elegido en el panel del Escribano.
export function PenalizacionesEscribano({ api, edicion, revisionEdiciones = 0 }) {
  return (
    <section aria-labelledby="titulo-penalizaciones" className={styles.stageCard}>
      <div className={styles.stageHeader}>
        <div>
          <h3 id="titulo-penalizaciones" className={styles.stageTitle}>Penalizaciones</h3>
          <p className={styles.stageDesc}>
            Descuentos reglamentarios independientes de la evaluación artística, con constancia de acta.
          </p>
        </div>
      </div>
      {edicion
        ? <DetallePenalizaciones key={edicion.id} api={api} edicion={edicion} revisionEdiciones={revisionEdiciones} />
        : <p>Elegí un evento para registrar penalizaciones.</p>}
    </section>
  );
}

function DetallePenalizaciones({ api, edicion, revisionEdiciones }) {
  const [contexto, setContexto] = useState(null);
  const [items, setItems] = useState(null);
  const [consolidado, setConsolidado] = useState(null);
  const [errorConsolidado, setErrorConsolidado] = useState("");
  const [errorCarga, setErrorCarga] = useState("");
  const [recarga, setRecarga] = useState(0);

  const [nocheId, setNocheId] = useState("");
  const [comparsaId, setComparsaId] = useState("");
  const [origen, setOrigen] = useState("");
  const selectorTipo = useRef(null);
  const [tipo, setTipo] = useState("RETRASO_INGRESO");
  const [minutos, setMinutos] = useState("1");
  const [segundos, setSegundos] = useState("0");
  const [rubroVersionId, setRubroVersionId] = useState("");
  const [motivo, setMotivo] = useState("");
  const [referenciaActa, setReferenciaActa] = useState("");
  const [pendienteRegistro, setPendienteRegistro] = useState(null);
  const [errorForm, setErrorForm] = useState("");
  const [errorModalRegistro, setErrorModalRegistro] = useState("");
  const [enviando, setEnviando] = useState(false);

  const [aAnular, setAAnular] = useState(null);
  const [motivoAnulacion, setMotivoAnulacion] = useState("");
  const [actaAnulacion, setActaAnulacion] = useState("");
  const [errorAnulacion, setErrorAnulacion] = useState("");
  // Las penalizaciones se vuelven a consultar solas (por ejemplo, las que registra otro escribano).
  // Se pausa mientras se confirma un registro o una anulación.
  const { pulso } = useActualizacionEnVivo({ pausado: pendienteRegistro !== null || aAnular !== null || enviando });

  useEffect(() => {
    let vigente = true;
    Promise.all([
      api.obtenerContextoPenalizaciones(edicion.id),
      api.listarPenalizaciones(edicion.id),
    ]).then(([resCtx, resLista]) => {
      if (!vigente) return;
      if (!resCtx.ok || !resLista.ok) throw new Error();
      setErrorCarga("");
      setContexto(resCtx.cuerpo);
      setItems(resLista.cuerpo.items);
      const primeraNoche = resCtx.cuerpo.noches[0];
      setNocheId((actual) => actual || primeraNoche?.id || "");
      setComparsaId((actual) => actual || primeraNoche?.comparsas[0]?.id || "");
    }).catch(() => {
      if (vigente) setErrorCarga("No se pudieron consultar las penalizaciones de la edición.");
    });
    return () => { vigente = false; };
  }, [api, edicion.id, recarga, revisionEdiciones, pulso]);

  useEffect(() => {
    if (typeof api.consultarIncidenciasDesfile !== "function") return undefined;
    let vigente = true;
    api.consultarIncidenciasDesfile(edicion.id).then((res) => {
      if (!vigente) return;
      if (res?.ok) {
        setErrorConsolidado("");
        setConsolidado(res.cuerpo);
      } else {
        setErrorConsolidado("No se pudo actualizar el consolidado de incidencias.");
      }
    }).catch(() => {
      if (vigente) setErrorConsolidado("No se pudo actualizar el consolidado de incidencias.");
    });
    return () => { vigente = false; };
  }, [api, edicion.id, recarga, revisionEdiciones, pulso]);

  const estadoEdicion = contexto?.edicion?.estado ?? edicion.estado;
  const esV23 = (contexto?.edicion?.versionMotor ?? edicion?.versionMotor) === "GOYA_2027_V2_3";
  const conTiempoReal = esV23 && tipo && tipo !== "MINIMO_INTEGRANTES";
  const duracionRealSegundos = Number(minutos) * 60 + Number(segundos);
  const minutosDescuento = Number(minutos) - (esV23 && tipo === "EXCESO_SHOW_BATERIA" ? 8 : 0);
  const tiempoInvalido = conTiempoReal && (
    segundos === "" || !Number.isInteger(Number(segundos)) || Number(segundos) < 0 || Number(segundos) > 59
    || !Number.isInteger(minutosDescuento) || minutosDescuento < 1 || duracionRealSegundos > 599940
  );
  const alertasShowBateria = contexto?.alertasShowBateria ?? [];
  const cerrada = estadoEdicion === "CLOSED";
  const abierta = estadoEdicion === "OPEN";
  const noches = contexto?.noches ?? [];
  const rubrosBase = [...(contexto?.rubros ?? [])].sort((a, b) => Number(esBateria(b)) - Number(esBateria(a)));
  const rubros = esV23 && tipo === "EXCESO_SHOW_BATERIA"
    ? rubrosBase.filter(esBateria)
    : rubrosBase;
  const rubro = rubros.find(r => r.id === rubroVersionId);
  const nocheActual = noches.find((n) => n.id === nocheId);
  const comparsas = nocheActual?.comparsas ?? [];
  const informes = contexto?.informes ?? [];
  const comparsa = comparsas.find(c => c.id === comparsaId);
  const incidentes = informes.flatMap(informe => informe.pasadas.flatMap(({ pasada, incidentes }) =>
    incidentes.map(i => ({
      nocheId: informe.nocheId, pasadaId: pasada.id,
      clave: `${informe.id}:${i.operacionId}`, informeId: informe.id, incidenteId: i.operacionId,
      texto: `Informe v${informe.version} · #${i.version} · ${i.descripcion}`,
    }))));
  const referencias = new Map(incidentes.map(i => [i.clave, i.texto]));
  const opciones = incidentes.filter(i => i.nocheId === nocheId && i.pasadaId === comparsa?.pasadaId);
  const seleccion = opciones.find(o => o.clave === origen);
  const vinculadas = seleccion ? items.filter(p => p.incidenteId === seleccion.incidenteId) : [];
  const destinoInvalido = !comparsa || (origen && !seleccion) || (tipo === "EXCESO_SHOW_BATERIA" && !rubro);

  function cambiarTipo(nuevoTipo) {
    setTipo(nuevoTipo);
    setMinutos("");
    setSegundos("0");
    setRubroVersionId("");
    setErrorForm("");
  }

  function registrarDesdePasada(informe, pasadaId) {
    const noche = noches.find(n => n.id === informe.nocheId);
    const destino = noche?.comparsas.find(c => c.pasadaId === pasadaId);
    if (!destino) return null;
    return incidente => {
      const propuesta = sugerencia(incidente.descripcion);
      setNocheId(noche.id);
      setComparsaId(destino.id);
      setOrigen(`${informe.id}:${incidente.operacionId}`);
      cambiarTipo(propuesta?.tipo ?? "");
      // El incidente describe el exceso, no la duración real del show.
      if (!esV23 || propuesta?.tipo !== "EXCESO_SHOW_BATERIA") setMinutos(propuesta?.minutos ?? "");
      setMotivo("");
      setReferenciaActa("");
      selectorTipo.current?.focus();
    };
  }

  function cambiarOrigen(nuevoOrigen) {
    if (origen) cambiarTipo("");
    setOrigen(nuevoOrigen);
  }

  function cambiarNoche(nuevoId) {
    cambiarOrigen("");
    setNocheId(nuevoId);
    const encontrada = noches.find((n) => n.id === nuevoId);
    setComparsaId(encontrada?.comparsas[0]?.id ?? "");
  }

  function prepararRegistro(evento) {
    evento.preventDefault();
    setErrorForm("");
    if (tiempoInvalido) return;
    const motivoLimpio = motivo.trim();
    const actaLimpia = referenciaActa.trim();
    if (origen && !seleccion) {
      setErrorForm("Revisá el incidente seleccionado antes de continuar.");
      return;
    }
    if (!comparsa || !tipo || !motivoLimpio || !actaLimpia) {
      setErrorForm("Completá noche, comparsa, tipo, motivo y referencia de acta.");
      return;
    }
    const payload = {
      operationId: globalThis.crypto.randomUUID(),
      nocheId,
      comparsaId,
      tipo,
      motivo: motivoLimpio,
      referenciaActa: actaLimpia,
      ...(seleccion ? { informeId: seleccion.informeId, incidenteId: seleccion.incidenteId } : {}),
      ...(tipo !== "MINIMO_INTEGRANTES" ? { minutos: minutosDescuento } : {}),
      ...(conTiempoReal ? { duracionRealSegundos } : {}),
      ...(tipo === "EXCESO_SHOW_BATERIA" ? { rubroVersionId } : {}),
    };
    if (tipo !== "MINIMO_INTEGRANTES" && (!Number.isInteger(payload.minutos) || payload.minutos <= 0 || payload.minutos > 9999)) {
      setErrorForm("Los minutos deben ser un número entero entre 1 y 9999.");
      return;
    }
    if (tipo === "EXCESO_SHOW_BATERIA" && !rubro) {
      setErrorForm("Seleccioná el rubro correspondiente al show de batería.");
      return;
    }
    setErrorModalRegistro("");
    setPendienteRegistro(payload);
  }

  async function confirmarRegistro() {
    if (enviando || !pendienteRegistro || destinoInvalido) return;
    setEnviando(true);
    setErrorModalRegistro("");
    try {
      const res = await api.registrarPenalizacion(edicion.id, pendienteRegistro);
      if (!res.ok) {
        setErrorModalRegistro(res.cuerpo?.mensaje ?? "No se pudo registrar la penalización.");
        return;
      }
      setItems((prev) => [res.cuerpo, ...(prev ?? []).filter((x) => x.id !== res.cuerpo.id)]);
      setPendienteRegistro(null);
      setErrorModalRegistro("");
      setMinutos("");
      setSegundos("0");
      setRubroVersionId("");
      setMotivo("");
      setReferenciaActa("");
      setOrigen("");
    } catch {
      setErrorModalRegistro("No se pudo confirmar el registro. Podés volver a intentar sin duplicar la penalización.");
    } finally {
      setEnviando(false);
    }
  }

  async function confirmarAnulacion() {
    if (enviando || !aAnular) return;
    const m = motivoAnulacion.trim();
    const a = actaAnulacion.trim();
    if (!m || !a) {
      setErrorAnulacion("Ingresá motivo y referencia de acta de anulación.");
      return;
    }
    setEnviando(true);
    setErrorAnulacion("");
    try {
      const res = await api.anularPenalizacion(edicion.id, aAnular.id, {
        motivoAnulacion: m,
        referenciaActaAnulacion: a,
      });
      if (!res.ok) {
        setErrorAnulacion(res.cuerpo?.mensaje ?? "No se pudo anular la penalización.");
        return;
      }
      setItems((prev) => (prev ?? []).map((x) => (x.id === res.cuerpo.id ? res.cuerpo : x)));
      setAAnular(null);
      setMotivoAnulacion("");
      setActaAnulacion("");
    } catch {
      setErrorAnulacion("No se pudo confirmar la anulación.");
    } finally {
      setEnviando(false);
    }
  }

  if (errorCarga) {
    return (
      <div className={styles.actionsRow}>
        <p role="alert" className={`${styles.statusBanner} ${styles.statusDanger}`}>{errorCarga}</p>
        <button type="button" className={styles.btnSecondary} onClick={() => setRecarga((n) => n + 1)}>Reintentar</button>
      </div>
    );
  }

  if (!contexto || !items) {
    return <p role="status">Cargando penalizaciones…</p>;
  }

  return (
    <div className={styles.stageBody}>
      <InformesComisario informes={informes} penalizaciones={items}
        registrarDesdePasada={abierta && !enviando ? registrarDesdePasada : undefined} />
      {errorConsolidado && <p role="status" className={`${styles.statusBanner} ${styles.statusWarn}`}>{errorConsolidado}</p>}
      <ConsolidadoIncidencias datos={consolidado} />
      {alertasShowBateria.length > 0 && (
        <p role="status" className={`${styles.statusBanner} ${styles.statusWarn}`}>
          Show de batería inferior a 5 min (alerta informativa sin descuento automático):{" "}
          {alertasShowBateria.map((a) => `${a.comparsaNombre} (${a.nocheNombre}, ${a.duracionSegundos} s)`).join(" · ")}.
        </p>
      )}
      {cerrada && <p role="status" className={`${styles.statusBanner} ${styles.statusNeutral}`}>Las penalizaciones quedaron congeladas por el cierre total.</p>}
      {!cerrada && !abierta && <p role="status" className={`${styles.statusBanner} ${styles.statusWarn}`}>La edición todavía no está abierta para registrar penalizaciones.</p>}

      {abierta && (noches.length === 0 ? (
        <p>Todavía no hay noches competitivas abiertas o cerradas para registrar penalizaciones.</p>
      ) : (
        <form onSubmit={prepararRegistro} className={styles.formGrid}>
          <label>
            Noche
            <select name="penalizacionNocheId" value={nocheActual?.id ?? ""} onChange={(e) => cambiarNoche(e.target.value)} disabled={enviando}>
              {!nocheActual && <option value="">Seleccionar noche...</option>}
              {noches.map((n) => <option key={n.id} value={n.id}>{n.nombre}</option>)}
            </select>
          </label>
          <label>
            Comparsa
            <select name="penalizacionComparsaId" value={comparsa?.id ?? ""} onChange={(e) => { setComparsaId(e.target.value); cambiarOrigen(""); }} disabled={enviando}>
              {!comparsa && <option value="">Seleccionar comparsa...</option>}
              {comparsas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </label>
          {!!opciones.length && (
            <label className={styles.formFull}>
              Incidente del informe (opcional)
              <select name="penalizacionIncidenteOrigen" value={origen} onChange={e => cambiarOrigen(e.target.value)} disabled={enviando}>
                <option value="">Solo referencia de acta</option>
                {opciones.map(o => <option key={o.clave} value={o.clave}>{o.texto}</option>)}
              </select>
            </label>
          )}
          {vinculadas.length > 0 && (
            <p role="status" className={`${styles.formFull} ${styles.statusBanner} ${styles.statusWarn}`}>
              Este incidente ya tiene penalizaciones vinculadas: {vinculadas.map(p =>
                `${p.referenciaActa} (${p.estado.toLowerCase()})`).join(", ")}.
            </p>
          )}
          <label>
            Tipo
            <select name="penalizacionTipo" ref={selectorTipo} value={tipo} required onChange={(e) => cambiarTipo(e.target.value)} disabled={enviando}>
              <option value="">Seleccionar tipo...</option>
              {Object.entries(etiquetasTipo).map(([codigo, nombre]) => (
                <option key={codigo} value={codigo}>{nombre}</option>
              ))}
            </select>
          </label>
          {tipo !== "MINIMO_INTEGRANTES" && (
            <label>
              Minutos
              <input name="penalizacionMinutos" type="number" min="1" max="9999" step="1" value={minutos} onChange={(e) => setMinutos(e.target.value)} required disabled={enviando} />
            </label>
          )}
          {conTiempoReal && (
            <>
              <label>
                Segundos
                <input name="penalizacionSegundos" type="number" min="0" max="59" step="1" value={segundos} onChange={e => setSegundos(e.target.value)} required disabled={enviando} />
              </label>
              <p className={styles.formFull}>
                {tipo === "EXCESO_SHOW_BATERIA" ? "Ingresá la duración total del show, no solo el exceso." : "Ingresá el retraso real."}
                {" "}El descuento usa minutos completos (criterio provisional C4).
              </p>
            </>
          )}
          {tipo === "EXCESO_SHOW_BATERIA" && (
            <label>
              Rubro afectado
              <select name="penalizacionRubroVersionId" value={rubro?.id ?? ""} required onChange={(e) => setRubroVersionId(e.target.value)} disabled={enviando}>
                <option value="">Seleccionar rubro afectado...</option>
                {rubros.map((r) => <option key={r.id} value={r.id}>{r.codigo} · {r.nombre}</option>)}
              </select>
            </label>
          )}
          <p className={`${styles.formFull} ${styles.statusBanner} ${styles.statusWarn}`}>{describirEfecto(tipo, minutosDescuento, esV23, duracionRealSegundos)}</p>
          <label>
            Motivo
            <input name="penalizacionMotivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} required disabled={enviando} />
          </label>
          <label>
            Referencia de acta
            <input name="penalizacionReferenciaActa" value={referenciaActa} onChange={(e) => setReferenciaActa(e.target.value)} required disabled={enviando} />
          </label>
          {errorForm && <p role="alert" className={`${styles.formFull} ${styles.statusBanner} ${styles.statusDanger}`}>{errorForm}</p>}
          <div className={styles.formFull}>
            <button type="submit" className={styles.btnPrimary} disabled={enviando || !comparsas.length || tiempoInvalido}>
              Registrar penalización
            </button>
          </div>
        </form>
      ))}

      {items.length === 0 ? <p>Todavía no hay penalizaciones registradas.</p> : (
        <div className={styles.tableWrap} role="region" tabIndex={0} aria-label="Penalizaciones registradas">
          <table>
            <thead>
              <tr>
                <th scope="col">Noche</th>
                <th scope="col">Comparsa</th>
                <th scope="col">Tipo</th>
                <th scope="col">Efecto</th>
                <th scope="col">Motivo y acta</th>
                <th scope="col">Estado</th>
                {abierta && <th scope="col">Acciones</th>}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>{item.noche.nombre}</td>
                  <td>{item.comparsa.nombre}</td>
                  <td>{etiquetasTipo[item.tipo] ?? item.tipo}</td>
                  <td>{describirItem(item, esV23)}</td>
                  <td>
                    <div>{item.motivo}</div>
                    <small>{item.referenciaActa}</small>
                    {item.informeId && <div><small title={item.incidenteId}>
                      {referencias.get(`${item.informeId}:${item.incidenteId}`) ?? `Informe v${item.informeVersion} · Incidente no disponible`}
                    </small></div>}
                    {item.anulacion && (
                      <div><small>Anulación: {item.anulacion.motivo} ({item.anulacion.referenciaActa})</small></div>
                    )}
                  </td>
                  <td>
                    <span className={`${styles.badge} ${item.estado === "ANULADA" ? styles.badgeClosed : styles.badgeWarn}`}>
                      {item.estado === "ANULADA" ? "Anulada" : "Activa"}
                    </span>
                  </td>
                  {abierta && (
                    <td>
                      {item.estado === "ACTIVA" && (
                        <button
                          type="button"
                          className={styles.btnDanger}
                          aria-label={`Anular ${etiquetasTipo[item.tipo] ?? item.tipo} de ${item.comparsa.nombre}`}
                          onClick={() => {
                            setErrorAnulacion("");
                            setMotivoAnulacion("");
                            setActaAnulacion("");
                            setAAnular(item);
                          }}
                        >
                          Anular
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pendienteRegistro && (
        <Modal title="Confirmar penalización" onClose={() => { if (!enviando) { setErrorModalRegistro(""); setPendienteRegistro(null); } }}>
          <p>
            Vas a registrar <strong>{etiquetasTipo[pendienteRegistro.tipo]}</strong> para{" "}
            <strong>{comparsas.find((c) => c.id === pendienteRegistro.comparsaId)?.nombre}</strong>{" "}
            en <strong>{nocheActual?.nombre}</strong>.
          </p>
          {pendienteRegistro.duracionRealSegundos != null && <p>Tiempo real: <strong>{tiempoReal(pendienteRegistro.duracionRealSegundos)}</strong></p>}
          {pendienteRegistro.minutos && <p>{esV23 ? "Minutos de descuento" : "Minutos"}: <strong>{pendienteRegistro.minutos}</strong></p>}
          {pendienteRegistro.rubroVersionId && rubro && <p>Rubro afectado: <strong>{rubro.codigo} · {rubro.nombre}</strong></p>}
          <p>{describirEfecto(pendienteRegistro.tipo, pendienteRegistro.minutos, esV23, pendienteRegistro.duracionRealSegundos)}</p>
          <p>Acta: <strong>{pendienteRegistro.referenciaActa}</strong></p>
          {seleccion && <p>{seleccion.texto}</p>}
          {errorModalRegistro && <p role="alert">{errorModalRegistro}</p>}
          {destinoInvalido && <p role="alert">El destino cambió. Cancelá y revisá la penalización.</p>}
          <button type="button" disabled={enviando || Boolean(destinoInvalido)} onClick={() => void confirmarRegistro()}>Confirmar penalización</button>{" "}
          <button type="button" disabled={enviando} onClick={() => { setErrorModalRegistro(""); setPendienteRegistro(null); }}>Cancelar</button>
        </Modal>
      )}

      {aAnular && (
        <Modal title="Anular penalización" onClose={() => { if (!enviando) setAAnular(null); }}>
          <p>La penalización original se conservará en el historial auditado como anulada.</p>
          <label>
            Motivo de anulación
            <input name="motivoAnulacionPenalizacion" value={motivoAnulacion} onChange={(e) => setMotivoAnulacion(e.target.value)} required disabled={enviando} />
          </label>
          <label>
            Referencia de acta de anulación
            <input name="referenciaActaAnulacion" value={actaAnulacion} onChange={(e) => setActaAnulacion(e.target.value)} required disabled={enviando} />
          </label>
          {errorAnulacion && <p role="alert">{errorAnulacion}</p>}
          <button type="button" disabled={enviando} onClick={() => void confirmarAnulacion()}>Confirmar anulación</button>{" "}
          <button type="button" disabled={enviando} onClick={() => setAAnular(null)}>Cancelar</button>
        </Modal>
      )}
    </div>
  );
}
