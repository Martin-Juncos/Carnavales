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
  const [especialidadSeleccionada, setEspecialidadSeleccionada] = useState("");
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
    setEspecialidadSeleccionada("");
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
  const asignacionesVisibles = datosPanel
    ? asignacionesDeEdicion.filter(
        (asignacion) => (!nocheEnVista || asignacion.noche.id === nocheEnVista)
          && (!especialidadSeleccionada || asignacion.especialidad.id === especialidadSeleccionada),
      )
    : [];
  const opcionesJurado = (datosPanel?.jurados ?? []).map((jurado) => ({ value: jurado.id, texto: jurado.nombre }));
  const ocupadosEnNoche = new Set(asignacionesDeEdicion
    .filter(({ noche, estado }) => noche.id === alta.nocheId && estado === "ACTIVA")
    .map(({ jurado }) => jurado.id));
  const opcionesAlta = opcionesJurado.filter(({ value }) => !ocupadosEnNoche.has(value));
  const juradoAlta = opcionesAlta.find(({ value }) => value === alta.juradoId);
  const puedeAsignar = !actualizandoAlta && !errorCarga && juradoAlta && alta.nocheId && alta.especialidadId;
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
    setMensaje(resultado.ok ? exito : mensajeDeError(resultado));
    if (resultado.ok) {
      setActualizandoAlta(true);
      setAlta({ juradoId: "", nocheId: confirmacion.tipo === "alta" ? alta.nocheId : "", especialidadId: "" });
      setRecargar((n) => n + 1);
    }
  }

  return (
    <section>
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
          <div className="admin-filtros">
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
            <Selector
              etiqueta="Especialidad en vista"
              valor={especialidadSeleccionada}
              onChange={setEspecialidadSeleccionada}
              opciones={especialidadesDeEdicion.map(({ id, nombre, codigo }) => ({
                value: id, texto: `${nombre} (${codigo})`,
              }))}
              placeholder="Todas"
            />
          </div>

          <h3>Nueva asignación</h3>
          <form
            onSubmit={(evento) => {
              evento.preventDefault();
              if (puedeAsignar) setConfirmacion({ tipo: "alta" });
            }}
          >
            <Selector
              etiqueta="Noche"
              valor={alta.nocheId}
              onChange={(nocheId) => {
                const juradoOcupado = datosPanel.asignaciones.some(
                  ({ jurado, noche, estado }) => jurado.id === alta.juradoId && noche.id === nocheId && estado === "ACTIVA",
                );
                setAlta((valores) => ({ ...valores, nocheId, juradoId: juradoOcupado ? "" : valores.juradoId }));
              }}
              opciones={opcionesNoche}
              placeholder="Elegir noche"
            />
            <Selector
              etiqueta="Jurado"
              valor={juradoAlta?.value ?? ""}
              onChange={(juradoId) => setAlta((valores) => ({ ...valores, juradoId }))}
              opciones={actualizandoAlta ? [] : opcionesAlta}
              placeholder={actualizandoAlta ? "Actualizando jurados…" : "Elegir jurado"}
            />
            <Selector
              etiqueta="Especialidad"
              valor={alta.especialidadId}
              onChange={(especialidadId) => setAlta((valores) => ({ ...valores, especialidadId }))}
              opciones={opcionesEspecialidad}
              placeholder="Elegir especialidad"
            />
            <button type="submit" disabled={!puedeAsignar}>
              Asignar jurado
            </button>
          </form>
          {!actualizandoAlta && opcionesAlta.length === 0 && (
            <p>{alta.nocheId && opcionesJurado.length
              ? "No hay jurados disponibles para esta noche."
              : "No hay usuarios con el rol Jurado."}</p>
          )}

          <h3>Cobertura</h3>
          <p>
            Jurados asignados a {etiquetaEdicion(edicionEnVistaDatos)}. Cambiá el evento arriba para revisar otra edición.
          </p>
          {asignacionesVisibles.length === 0 ? (
            <p>No hay asignaciones con los filtros seleccionados.</p>
          ) : (
            <div className="admin-tabla" role="region" aria-label="Cobertura de jurados" tabIndex={0}><table>
              <thead>
                <tr>
                  <th scope="col">Jurado</th>
                  <th scope="col">Noche</th>
                  <th scope="col">Especialidad</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {asignacionesVisibles.map((asignacion) => (
                  <tr key={asignacion.id}>
                    <td>{asignacion.jurado.nombre}</td>
                    <td>{asignacion.noche.nombre}</td>
                    <td>{asignacion.especialidad.nombre}</td>
                    <td>{asignacion.estado}</td>
                    <td>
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
                          <button
                            type="button"
                            aria-label={`Registrar suplentes para ${nombreDe(asignacion)}`}
                            onClick={() => {
                              setSuplentes(["", ""]);
                              setConfirmacion({ tipo: "registroSuplentes", asignacion });
                            }}
                          >
                            Registrar suplentes
                          </button>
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
                    </td>
                  </tr>
                ))}
              </tbody>
            </table></div>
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
            const opciones = opcionesJurado.filter(({ value }) => value !== asignacion.jurado.id
              && (registrar || asignacion.suplencia.suplenteIds.includes(value)));
            return (
              <ModalConfirmacion
                titulo={registrar ? "Registrar suplentes" : "Activar suplente"}
                alConfirmar={confirmar}
                alCancelar={() => setConfirmacion(null)}
                enviando={enviando}
                deshabilitar={!suplentes[0] || (registrar && (!suplentes[1] || suplentes[0] === suplentes[1]))}
              >
                <p>{nombreDe(asignacion)}</p>
                <Selector etiqueta={registrar ? "Primer suplente" : "Suplente"} valor={suplentes[0]}
                  onChange={(id) => setSuplentes(([_, segundo]) => [id, segundo])}
                  opciones={opciones} placeholder="Elegir suplente" />
                {registrar && <Selector etiqueta="Segundo suplente" valor={suplentes[1]}
                  onChange={(id) => setSuplentes(([primero]) => [primero, id])}
                  opciones={opciones.filter(({ value }) => value !== suplentes[0])} placeholder="Elegir suplente" />}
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
