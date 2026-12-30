import { useEffect, useState } from "react";
import { Button } from "../../../../../components/Button/Button.jsx";
import { Modal } from "../../../../../components/Modal/Modal.jsx";
import { IndicadorEnVivo } from "../../../../../components/IndicadorEnVivo/IndicadorEnVivo.jsx";
import { useActualizacionEnVivo } from "../../../../../shared/hooks/use-actualizacion-en-vivo.js";
import styles from "./PanelAsignaciones.module.css";

// Muestra el mensaje de la API junto con su código para que se pueda identificar
// el motivo; si no llega ninguno, usa uno genérico.
function mensajeDeError(resultado) {
  const mensaje = resultado.cuerpo?.mensaje ?? "No se pudo completar la operación. Intentá de nuevo.";
  const codigo = resultado.cuerpo?.error;
  return codigo ? `${mensaje} (${codigo})` : mensaje;
}

// Identificador legible de una fila, para que la confirmación diga qué se va a cambiar.
function nombreDe(asignacion) {
  return `${asignacion.jurado.nombre} · ${asignacion.noche.nombre} · ${asignacion.especialidad.nombre}`;
}

// Los catálogos traen la edición de cada noche y especialidad; las asignaciones no,
// pero se puede derivar por el id de la noche. El evento siempre se elige antes que
// la noche, para no repetir nombres entre ediciones con el mismo nombre.
function claveEdicion(edicion, fallback = "") {
  return edicion?.id ?? edicion?.nombre ?? fallback;
}

function etiquetaEdicion(edicion) {
  return [edicion?.nombre, edicion?.anio]
    .filter((parte) => parte !== null && parte !== undefined && parte !== "")
    .join(" ");
}

function normalizar(texto) {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

function suplentesRestantes(asignacion) {
  return (asignacion?.suplencia?.suplenteIds ?? []).filter((id) => id !== asignacion.jurado.id);
}

function Cobertura({ noche, especialidades, asignaciones, nombres, busqueda, gestionar }) {
  const porId = new Map(especialidades.map(e => [e.id, e]));
  const activas = new Map();
  for (const a of asignaciones) {
    if (!porId.has(a.especialidad.id)) porId.set(a.especialidad.id, { ...a.especialidad, activa: false });
    if (a.estado !== "ACTIVA") continue;
    if (!activas.has(a.especialidad.id)) activas.set(a.especialidad.id, []);
    activas.get(a.especialidad.id).push(a);
  }
  const coincide = e => normalizar(`${e.nombre} ${e.codigo}`).includes(normalizar(busqueda));
  const historial = asignaciones.filter(a => a.estado !== "ACTIVA" && coincide(a.especialidad));
  const grupos = [...porId.values()].filter(e => e.activa || activas.has(e.id)).map(e => {
    const lista = activas.get(e.id) ?? [];
    const completa = lista.length > 0 && lista.every(a => a.suplencia?.suplenteIds.length === 2);
    return { e, lista, completa };
  });
  const total = grupos.filter(g => g.e.activa).length;
  const completas = grupos.filter(g => g.e.activa && g.completa).length;
  const porcentaje = total ? Math.round(100 * completas / total) : 0;
  const visibles = grupos.filter(g => coincide(g.e));
  return (
    <div className={styles.noche}>
      <div className={styles.resumen}>
        <div>
          <strong>Cobertura {noche.nombre}: {completas} de {total} especialidades completas</strong>
          <small>Cada especialidad necesita al menos un titular y dos suplentes por titular.</small>
        </div>
        <span><progress aria-label={`Cobertura ${noche.nombre}`} max="100" value={porcentaje} />{porcentaje}%</span>
      </div>
      {!visibles.length && <p>{busqueda ? "No hay especialidades que coincidan con la búsqueda." : "No hay especialidades activas."}</p>}
      <div className={styles.grilla}>
        {visibles.map(({ e, lista, completa }) => {
          const estado = completa ? "Completo" : lista.length ? "Incompleto" : "Sin asignar";
          const accion = lista.length ? "Gestionar" : noche.estado === "DRAFT" ? "Asignar jurados" : "Ver detalle";
          return (
            <article className={styles.tarjeta} key={e.id} data-estado={estado}>
              <div className={styles.linea}>
                <div><h3>{e.nombre}</h3><small>{e.codigo}{!e.activa && " · Inactiva"}</small></div>
                <span className={styles.estado}>{estado}</span>
              </div>
              {(lista.length ? lista : [null]).map((a) => {
                const restantes = suplentesRestantes(a);
                return (
                  <div className={styles.filas} key={a?.id ?? "vacia"}>
                    <div>Titular{a ? <b>{a.jurado.nombre}</b> : <em>Sin asignar</em>}</div>
                    <div>Suplentes{a?.suplencia ? (restantes.length ? <b>{restantes.map(id => nombres.get(id) ?? "Fuera del catálogo").join(" · ")}</b> : <em>Sin suplentes disponibles</em>) : <em>Sin asignar</em>}</div>
                  </div>
                );
              })}
              <button type="button" className={accion === "Asignar jurados" ? styles.primario : styles.secundario}
                aria-label={`${accion} — ${e.nombre} · ${noche.nombre}`} onClick={() => gestionar(noche, e, lista)}>
                {accion === "Asignar jurados" && <Mas />}{accion}
                {lista.length > 0 && <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" stroke="currentColor" fill="none"><path d="M2 8h12m-5-5 5 5-5 5" /></svg>}
              </button>
            </article>
          );
        })}
      </div>
      {historial.length > 0 && <details className={styles.historial}>
        <summary>Historial de asignaciones ({historial.length})</summary>
        {historial.map(a => <p key={a.id}><span>{a.jurado.nombre}</span> · {a.especialidad.nombre} · {a.estado}</p>)}
      </details>}
    </div>
  );
}

function Mas() {
  return <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="2"><path d="M2 8h12M8 2v12" /></svg>;
}

function Selector({ etiqueta, valor, onChange, opciones, placeholder }) {
  return (
    <label className={styles.campo}>
      {etiqueta}
      <select name={etiqueta} className={styles.select} value={valor} onChange={(evento) => onChange(evento.target.value)}>
        {placeholder && <option value="">{placeholder}</option>}
        {opciones.map((opcion) => (
          <option key={opcion.value} value={opcion.value}>
            {opcion.texto}
          </option>
        ))}
      </select>
    </label>
  );
}

// Modal de confirmación compartido por las operaciones sensibles. El tono cambia según
// el riesgo (info, warning); mientras se envía, mantiene el diálogo abierto y deshabilita
// las acciones como feedback.
function ModalConfirmacion({ titulo, tono = "info", alConfirmar, alCancelar, enviando, deshabilitar = false, children }) {
  return (
    <Modal
      title={titulo}
      tone={tono}
      showCloseButton
      closeDisabled={enviando}
      onClose={enviando ? () => {} : alCancelar}
      footer={(
        <>
          <Button variant="secondary" onClick={alCancelar} disabled={enviando}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={alConfirmar} disabled={enviando || deshabilitar}>
            {enviando ? "Enviando…" : titulo}
          </Button>
        </>
      )}
    >
      {children}
    </Modal>
  );
}

// Panel administrativo de asignaciones. La API es la autoridad: si responde 403
// no se muestra nada. Toda operación sensible pasa por un modal de confirmación;
// cancelar no produce ninguna petición.
export function PanelAsignaciones({ api, revisionCatalogos, activo = true }) {
  const [datosPanel, setDatosPanel] = useState(null);
  const [sinPermiso, setSinPermiso] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [errorCarga, setErrorCarga] = useState("");
  const [actualizandoAlta, setActualizandoAlta] = useState(false);
  // null = aún no eligió (se usa la edición más reciente); "" = ver todas.
  const [edicionSeleccionada, setEdicionSeleccionada] = useState("");
  // null = aún no eligió (se muestra la primera noche de la edición); "" = ver todas.
  const [nocheSeleccionada, setNocheSeleccionada] = useState(null);
  const [busqueda, setBusqueda] = useState("");
  const [reservaPara, setReservaPara] = useState("");
  const [alta, setAlta] = useState({ juradoId: "", nocheId: "", especialidadId: "" });
  const [confirmacion, setConfirmacion] = useState(null);
  const [reemplazo, setReemplazo] = useState({ juradoId: "", especialidadId: "" });
  const [suplentes, setSuplentes] = useState(["", ""]);
  const [enviando, setEnviando] = useState(false);
  const [recargar, setRecargar] = useState(0);
  // Se vuelve a consultar solo, para ver cambios hechos desde otro dispositivo; se pausa
  // mientras hay una confirmación abierta o un envío en curso.
  const { pulso, enLinea } = useActualizacionEnVivo({ pausado: !activo || confirmacion !== null || enviando });

  // Las cuatro consultas son independientes, así que van en paralelo.
  useEffect(() => {
    let cancelado = false;
    // Un 403 pudo ser transitorio: cada recarga vuelve a consultar al API.
    setSinPermiso(false);
    Promise.all([api.listarJurados(), api.listarNoches(), api.listarEspecialidades(), api.listarAsignaciones()])
      .then(([jurados, noches, especialidades, asignaciones]) => {
        if (cancelado) return;
        const respuestas = [jurados, noches, especialidades, asignaciones];
        if (respuestas.some((respuesta) => respuesta.status === 403)) {
          setSinPermiso(true);
          return;
        }
        const fallida = respuestas.find((respuesta) => !respuesta.ok);
        if (fallida) {
          setErrorCarga(mensajeDeError(fallida));
          return;
        }
        setErrorCarga("");
        setDatosPanel({
          jurados: jurados.cuerpo.items,
          noches: noches.cuerpo.items,
          especialidades: especialidades.cuerpo.items,
          asignaciones: asignaciones.cuerpo.items,
        });
      })
      .catch(() => {
        if (!cancelado) setErrorCarga("No se pudo cargar el catálogo de asignaciones.");
      })
      .finally(() => {
        if (!cancelado) setActualizandoAlta(false);
      });
    return () => {
      cancelado = true;
    };
  }, [api, recargar, revisionCatalogos, pulso]);

  if (sinPermiso) {
    return null;
  }

  const ediciones = datosPanel
    ? [...new Map(datosPanel.noches.map((noche) => {
        const edicion = noche.edicion ?? {};
        const id = claveEdicion(edicion);
        return [id, { id, nombre: edicion.nombre ?? "Sin evento", anio: edicion.anio ?? null }];
      })).values()].sort((a, b) => (b.anio ?? 0) - (a.anio ?? 0))
    : [];
  const edicionEnVista = ediciones.some((edicion) => edicion.id === edicionSeleccionada)
    ? edicionSeleccionada
    : (ediciones[0]?.id ?? "");
  const edicionEnVistaDatos = ediciones.find((edicion) => edicion.id === edicionEnVista);

  function cambiarEdicion(id) {
    setEdicionSeleccionada(id);
    setNocheSeleccionada(null);
    setBusqueda("");
    setAlta({ juradoId: "", nocheId: "", especialidadId: "" });
  }

  const nochesDeEdicion = datosPanel
    ? datosPanel.noches.filter((noche) => claveEdicion(noche.edicion) === edicionEnVista)
    : [];
  const especialidadesDeEdicion = datosPanel
    ? datosPanel.especialidades.filter(
        (especialidad) => claveEdicion(especialidad.edicion, edicionEnVista) === edicionEnVista,
      )
    : [];
  const idEdicionDeNoche = new Map((datosPanel?.noches ?? []).map((noche) => [noche.id, claveEdicion(noche.edicion)]));
  const asignacionesDeEdicion = (datosPanel?.asignaciones ?? [])
    .filter((asignacion) => idEdicionDeNoche.get(asignacion.noche.id) === edicionEnVista);

  // La noche en vista se deriva de la selección o de la primera de la edición: no
  // se duplica en estado ni se sincroniza con un efecto.
  const nocheEnVista = nocheSeleccionada === null
    ? (nochesDeEdicion[0]?.id ?? "")
    : nocheSeleccionada === "" || nochesDeEdicion.some((noche) => noche.id === nocheSeleccionada)
      ? nocheSeleccionada
      : (nochesDeEdicion[0]?.id ?? "");
  const nochesVisibles = nochesDeEdicion.filter(({ id }) => !nocheEnVista || nocheEnVista === id);
  const nocheActual = nochesVisibles.find(({ id }) => id === alta.nocheId);
  const titulares = asignacionesDeEdicion.filter(a => a.estado === "ACTIVA"
    && a.noche.id === alta.nocheId && a.especialidad.id === alta.especialidadId);
  const especialidadActual = especialidadesDeEdicion.find(({ id }) => id === alta.especialidadId)
    ?? (titulares.length ? { ...titulares[0].especialidad, activa: false } : null);
  const pendientes = titulares.filter(a => !a.suplencia);
  const destino = pendientes.find(a => a.id === reservaPara);
  const editable = nocheActual?.estado === "DRAFT" && especialidadActual?.activa;
  const nombres = new Map((datosPanel?.jurados ?? []).map(j => [j.id, j.nombre]));

  function gestionar(noche, especialidad, activas) {
    setAlta({ juradoId: "", nocheId: noche.id, especialidadId: especialidad.id });
    setReservaPara(activas.find(a => !a.suplencia)?.id ?? "");
    setSuplentes(["", ""]);
    setMensaje("");
  }
  const opcionesJurado = (datosPanel?.jurados ?? []).map((jurado) => ({ value: jurado.id, texto: jurado.nombre }));
  const opcionesReserva = opcionesJurado.filter(o => o.value !== destino?.jurado.id);
  const puedeRegistrar = editable && destino && !errorCarga && !actualizandoAlta
    && suplentes[0] !== suplentes[1] && suplentes.every(id => opcionesReserva.some(o => o.value === id));

  function cambiarDestino(id) {
    setReservaPara(id);
    setSuplentes(["", ""]);
  }

  function cerrar() {
    setAlta({ juradoId: "", nocheId: "", especialidadId: "" });
  }
  const ocupadosEnNoche = new Set(asignacionesDeEdicion
    .filter(({ noche, estado }) => noche.id === alta.nocheId && estado === "ACTIVA")
    .map(({ jurado }) => jurado.id));
  const opcionesAlta = opcionesJurado.filter(({ value }) => !ocupadosEnNoche.has(value));
  const juradoAlta = opcionesAlta.find(({ value }) => value === alta.juradoId);
  const puedeAsignar = editable && !actualizandoAlta && !errorCarga && !!juradoAlta;
  const opcionesNoche = nochesDeEdicion.map((noche) => ({
    value: noche.id,
    texto: `${noche.nombre} · ${etiquetaEdicion(noche.edicion)}`,
  }));
  const opcionesEspecialidad = especialidadesDeEdicion
    .filter((especialidad) => especialidad.activa)
    .map((especialidad) => ({ value: especialidad.id, texto: `${especialidad.nombre} (${especialidad.codigo})` }));

  function abrirReemplazo(asignacion) {
    // Si el jurado perdió el rol o la especialidad está inactiva, no están en el
    // catálogo: se deja el campo vacío para obligar a elegir una opción válida.
    setReemplazo({
      juradoId: opcionesJurado.some((opcion) => opcion.value === asignacion.jurado.id)
        ? asignacion.jurado.id
        : "",
      especialidadId: opcionesEspecialidad.some((opcion) => opcion.value === asignacion.especialidad.id)
        ? asignacion.especialidad.id
        : "",
    });
    setConfirmacion({ tipo: "reemplazo", asignacion });
  }

  async function confirmar() {
    if (enviando || !confirmacion || (confirmacion.tipo === "alta" && !puedeAsignar)) return;
    if (confirmacion.tipo === "registroSuplentes" && !puedeRegistrar) return;
    setEnviando(true);
    setMensaje("");
    let resultado;
    let exito;
    try {
      if (confirmacion.tipo === "alta") {
        resultado = await api.crearAsignacion(alta.juradoId, alta.nocheId, alta.especialidadId);
        exito = "Asignación creada.";
      } else if (confirmacion.tipo === "revocacion") {
        resultado = await api.revocarAsignacion(confirmacion.asignacion.id);
        exito = "Asignación revocada.";
      } else if (confirmacion.tipo === "registroSuplentes") {
        resultado = await api.registrarSuplentes(confirmacion.asignacion.id, suplentes);
        exito = "Suplentes registrados.";
      } else if (confirmacion.tipo === "activarSuplente") {
        resultado = await api.activarSuplente(confirmacion.asignacion.id, suplentes[0]);
        exito = "Suplente activado.";
      } else {
        resultado = await api.reemplazarAsignacion(
          confirmacion.asignacion.id,
          reemplazo.juradoId,
          reemplazo.especialidadId,
        );
        exito = "Asignación reemplazada.";
      }
    } catch {
      resultado = { ok: false };
    }
    setEnviando(false);
    setConfirmacion(null);
    cerrar();
    setMensaje(resultado.ok ? exito : mensajeDeError(resultado));
    if (resultado.ok) {
      setActualizandoAlta(true);
      setRecargar((n) => n + 1);
    }
  }

  return (
    <section className={styles.panel}>
      <div className={styles.encabezado}>
        <h2>Asignaciones de jurado</h2>
        <IndicadorEnVivo enLinea={enLinea} />
      </div>

      {datosPanel === null && !errorCarga && <p role="status">Cargando asignaciones…</p>}
      {errorCarga && (
        <div className="admin-aviso">
          <p role="alert">{errorCarga}</p>
          <button type="button" onClick={() => {
            setErrorCarga("");
            setRecargar((n) => n + 1);
          }}>Reintentar</button>
        </div>
      )}
      {mensaje && <p role="status">{mensaje}</p>}

      {datosPanel && opcionesNoche.length === 0 && <p>Todavía no hay noches para asignar jurados.</p>}
      {datosPanel && opcionesNoche.length > 0 && (
        <>
          <div className={styles.filtros}>
            <label>
              Evento
              <select name="eventoFiltro" value={edicionEnVista} onChange={(evento) => cambiarEdicion(evento.target.value)}>
                {ediciones.map((edicion) => (
                  <option key={edicion.id} value={edicion.id}>
                    {etiquetaEdicion(edicion)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Noche en vista
              <select name="nocheFiltro" value={nocheEnVista} onChange={(evento) => setNocheSeleccionada(evento.target.value)}>
                <option value="">Todas</option>
                {opcionesNoche.map((opcion) => (
                  <option key={opcion.value} value={opcion.value}>
                    {opcion.texto}
                  </option>
                ))}
              </select>
            </label>
            <label>Buscar especialidad
              <span className={styles.buscar}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" />
                </svg>
                <input type="search" placeholder="Ej. Baile, Vestuario…" value={busqueda}
                  onChange={e => setBusqueda(e.target.value)} />
              </span>
            </label>
          </div>
          <div role="region" aria-label="Cobertura de jurados">
            {nochesVisibles.map(noche => (
              <Cobertura key={noche.id} noche={noche} especialidades={especialidadesDeEdicion}
                asignaciones={asignacionesDeEdicion.filter(a => a.noche.id === noche.id)}
                nombres={nombres} busqueda={busqueda} gestionar={gestionar} />
            ))}
          </div>

          {activo && nocheActual && especialidadActual && !confirmacion && (
            <Modal title={<>Gestionar jurados — {especialidadActual.nombre}
              <small className={styles.contexto}>{etiquetaEdicion(edicionEnVistaDatos)} · {nocheActual.nombre}</small></>}
              showCloseButton onClose={cerrar}
              footer={<Button variant="secondary" onClick={cerrar}>Listo / Cerrar</Button>}>
              <div className={styles.gestion}>
                <div className={styles.linea}>
                  <strong>Jurados asignados</strong>
                  <span>{titulares.length} {titulares.length === 1 ? "titular" : "titulares"}</span>
                </div>
                {!titulares.length && <div className={styles.vacio}>Todavía no hay jurados asignados a esta especialidad.</div>}
                {titulares.map(asignacion => (
                  <div className={styles.persona} key={asignacion.id}>
                    <div><b>Titular</b> {asignacion.jurado.nombre}
                      {suplentesRestantes(asignacion).map(id => (
                        <div key={id}><b>Suplente</b> {nombres.get(id) ?? "Fuera del catálogo"}</div>
                      ))}
                    </div>
                    <div className={styles.acciones}>
                      {asignacion.estado === "ACTIVA" && !asignacion.suplencia && asignacion.noche.estado === "DRAFT" && (
                        <>
                          <button
                            type="button"
                            aria-label={`Reemplazar asignación de ${nombreDe(asignacion)}`}
                            onClick={() => abrirReemplazo(asignacion)}
                          >
                            Reemplazar
                          </button>{" "}
                          <button
                            type="button"
                            aria-label={`Revocar asignación de ${nombreDe(asignacion)}`}
                            onClick={() => setConfirmacion({ tipo: "revocacion", asignacion })}
                          >
                            Revocar
                          </button>{" "}
                        </>
                      )}
                      {asignacion.estado === "ACTIVA" && asignacion.suplencia && (
                        asignacion.suplencia.abiertaParaEditar && !asignacion.suplencia.borradorGuardado
                          ? <span>Planilla abierta para editar. Relevo directo bloqueado.</span>
                          : asignacion.noche.estado !== "CLOSED" && (
                            <button
                              type="button"
                              aria-label={`Activar suplente para ${nombreDe(asignacion)}`}
                              onClick={() => {
                                setSuplentes(["", ""]);
                                setConfirmacion({ tipo: "activarSuplente", asignacion });
                              }}
                            >
                              Activar suplente
                            </button>
                          )
                      )}
                    </div>
                  </div>
                ))}
                {editable && (
                  <div className={styles.alta}>
                    <strong>Agregar nuevo jurado</strong>
                    {destino ? <>
                      {pendientes.length > 1 && <Selector etiqueta="Titular" valor={destino.id} onChange={cambiarDestino}
                        opciones={pendientes.map(a => ({ value: a.id, texto: a.jurado.nombre }))} />}
                      <p>Registrá dos suplentes distintos para {destino.jurado.nombre}.</p>
                      <Selector etiqueta="Primer suplente" valor={suplentes[0]} placeholder="Elegir suplente"
                        opciones={opcionesReserva} onChange={id => setSuplentes([id, id === suplentes[1] ? "" : suplentes[1]])} />
                      <Selector etiqueta="Segundo suplente" valor={suplentes[1]} placeholder="Elegir suplente"
                        opciones={opcionesReserva.filter(o => o.value !== suplentes[0])}
                        onChange={id => setSuplentes([suplentes[0], id])} />
                    </> : <>
                      <Selector etiqueta="Seleccionar jurado disponible" valor={juradoAlta?.value ?? ""}
                        onChange={juradoId => setAlta({ ...alta, juradoId })}
                        opciones={opcionesAlta} placeholder="Elegir jurado" />
                      {!opcionesAlta.length && <p>No hay jurados disponibles para esta noche.</p>}
                    </>}
                    <fieldset className={styles.roles}>
                      <legend>Rol para esta especialidad</legend>
                      <label><input type="radio" name="rol" checked={!destino} onChange={() => cambiarDestino("")} />
                        <span>Titular<small>Evalúa oficialmente en la planilla.</small></span></label>
                      <label><input type="radio" name="rol" checked={!!destino} disabled={!pendientes.length}
                        onChange={() => cambiarDestino(pendientes[0].id)} />
                        <span>Suplentes<small>{pendientes.length ? "En reserva ante una ausencia." : "Requiere un titular sin suplentes."}</small></span></label>
                    </fieldset>
                    <button type="button" className={styles.primario}
                      disabled={destino ? !puedeRegistrar : !puedeAsignar}
                      onClick={() => setConfirmacion(destino ? { tipo: "registroSuplentes", asignacion: destino } : { tipo: "alta" })}>
                      <Mas />{destino ? "Registrar suplentes" : "Agregar a esta especialidad"}
                    </button>
                  </div>
                )}
              </div>
            </Modal>
          )}

          {confirmacion?.tipo === "alta" && (
            <ModalConfirmacion
              titulo="Confirmar alta"
              alConfirmar={confirmar}
              alCancelar={() => setConfirmacion(null)}
              enviando={enviando}
              deshabilitar={!puedeAsignar}
            >
              <p>
                Asignar a {juradoAlta?.texto} en{" "}
                {opcionesNoche.find((opcion) => opcion.value === alta.nocheId)?.texto} con{" "}
                {opcionesEspecialidad.find((opcion) => opcion.value === alta.especialidadId)?.texto}.
              </p>
            </ModalConfirmacion>
          )}

          {confirmacion?.tipo === "revocacion" && (
            <ModalConfirmacion
              titulo="Confirmar revocación"
              tono="warning"
              alConfirmar={confirmar}
              alCancelar={() => setConfirmacion(null)}
              enviando={enviando}
            >
              <p>Revocar la asignación de {nombreDe(confirmacion.asignacion)}.</p>
            </ModalConfirmacion>
          )}

          {["registroSuplentes", "activarSuplente"].includes(confirmacion?.tipo) && (() => {
            const { asignacion, tipo } = confirmacion;
            const registrar = tipo === "registroSuplentes";
            const opciones = registrar ? [] : opcionesJurado.filter(({ value }) => value !== asignacion.jurado.id
              && asignacion.suplencia.suplenteIds.includes(value));
            return (
              <ModalConfirmacion
                titulo={registrar ? "Registrar suplentes" : "Activar suplente"}
                alConfirmar={confirmar}
                alCancelar={() => setConfirmacion(null)}
                enviando={enviando}
                deshabilitar={registrar ? !puedeRegistrar : !suplentes[0]}
              >
                <p>{nombreDe(asignacion)}</p>
                {registrar ? <p>Suplentes: {suplentes.map(id => nombres.get(id)).join(" y ")}.</p> :
                <Selector etiqueta="Suplente" valor={suplentes[0]}
                  onChange={(id) => setSuplentes(([_, segundo]) => [id, segundo])}
                  opciones={opciones} placeholder="Elegir suplente" />}
              </ModalConfirmacion>
            );
          })()}

          {confirmacion?.tipo === "reemplazo" && (
            <ModalConfirmacion
              titulo="Confirmar reemplazo"
              alConfirmar={confirmar}
              alCancelar={() => setConfirmacion(null)}
              enviando={enviando}
              deshabilitar={!reemplazo.juradoId || !reemplazo.especialidadId}
            >
              <p>Reemplazar la asignación de {nombreDe(confirmacion.asignacion)}.</p>
              <Selector
                etiqueta="Jurado"
                valor={reemplazo.juradoId}
                onChange={(juradoId) => setReemplazo((valores) => ({ ...valores, juradoId }))}
                opciones={opcionesJurado}
                placeholder="Elegir jurado"
              />
              <Selector
                etiqueta="Especialidad"
                valor={reemplazo.especialidadId}
                onChange={(especialidadId) => setReemplazo((valores) => ({ ...valores, especialidadId }))}
                opciones={opcionesEspecialidad}
                placeholder="Elegir especialidad"
              />
            </ModalConfirmacion>
          )}
        </>
      )}
    </section>
  );
}
