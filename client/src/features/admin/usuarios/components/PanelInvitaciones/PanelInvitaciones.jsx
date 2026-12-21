import { useEffect, useRef, useState } from "react";
import { etiquetaDeRol, roles } from "../../../../../shared/utils/roles.js";
import { paginasTotales } from "../../../../../shared/utils/paginacion.js";
import styles from "../../PersonasYAccesos.module.css";
import { useActualizacionEnVivo } from "../../../../../shared/hooks/use-actualizacion-en-vivo.js";
import { IndicadorEnVivo } from "../../../../../components/IndicadorEnVivo/IndicadorEnVivo.jsx";
import { Modal } from "../../../../../components/Modal/Modal.jsx";

// Tamaño de página del listado. Debe respetar el máximo de la API (100).
const limite = 20;
const estados = [
  { valor: "", etiqueta: "Todos" },
  { valor: "pendiente", etiqueta: "Pendiente" },
  { valor: "vencida", etiqueta: "Vencida" },
  { valor: "aceptada", etiqueta: "Aceptada" },
  { valor: "revocada", etiqueta: "Revocada" },
];

const ESTILO_ESTADO = {
  pendiente: styles.estadoAmbar,
  aceptada: styles.estadoVerde,
  vencida: styles.estadoNeutro,
  revocada: styles.estadoRojo,
};

// Mensajes de la API (campo mensaje) para errores de negocio; si no llega ninguno, uno genérico.
function mensajeDeError(resultado) {
  return resultado.cuerpo?.mensaje ?? "No se pudo completar la operación. Intentá de nuevo.";
}

// Panel administrativo de invitaciones: invitar, filtrar, reenviar y revocar.
// La API decide quién es administrador: si responde 403, el panel no se muestra.
export function PanelInvitaciones({ api, activo = true }) {
  const [pagina, setPagina] = useState(1);
  const [estado, setEstado] = useState("");
  const [correo, setCorreo] = useState("");
  const [consulta, setConsulta] = useState({ estado: "", correo: "" });
  const [recargar, setRecargar] = useState(0);
  const [datos, setDatos] = useState(null);
  const [sinPermiso, setSinPermiso] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");
  const [nuevoCorreo, setNuevoCorreo] = useState("");
  const [nuevoRol, setNuevoRol] = useState(roles[1].codigo);
  const [confirmacion, setConfirmacion] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const cancelarRef = useRef(null);
  // El listado se vuelve a pedir solo mientras está activo y sin confirmaciones ni envíos en curso.
  const { pulso, enLinea } = useActualizacionEnVivo({ pausado: !activo || confirmacion !== null || enviando });

  // Cada cambio de página, filtro, acción o pulso en vivo vuelve a pedir el listado a la API.
  useEffect(() => {
    let cancelado = false;
    api.listarInvitaciones({ pagina, limite, estado: consulta.estado, correo: consulta.correo })
      .then((resultado) => {
        if (cancelado) return;
        if (resultado.status === 403) {
          setSinPermiso(true);
          return;
        }
        if (resultado.ok) {
          setDatos(resultado.cuerpo);
          setError("");
        } else {
          setMensaje("");
          setError(mensajeDeError(resultado));
        }
      })
      .catch(() => {
        if (!cancelado) {
          setMensaje("");
          setError("No se pudo cargar el listado de invitaciones. Intentá de nuevo.");
        }
      });
    return () => {
      cancelado = true;
    };
  }, [api, pagina, consulta, recargar, pulso]);

  // Sin permiso de administrador no se muestra nada de administración.
  if (sinPermiso) {
    return null;
  }

  // Muestra el resultado de una alta o reenvío: si el correo no salió, la invitación queda y se puede reenviar.
  function informarEntrega(resultado) {
    if (resultado.ok && resultado.cuerpo?.entrega === "enviada") {
      setError("");
      setMensaje("Invitación enviada.");
    } else if (resultado.status === 502) {
      setMensaje("");
      setError("La invitación se creó, pero el correo no se pudo enviar. Podés reenviarla desde la lista.");
    } else {
      setMensaje("");
      setError(mensajeDeError(resultado));
    }
  }

  function invitar(evento) {
    evento.preventDefault();
    if (enviando) return;
    const correoLimpio = nuevoCorreo.trim();
    if (!correoLimpio) return;
    setConfirmacion({ tipo: "invitar", correo: correoLimpio, rol: nuevoRol });
  }

  async function confirmarOperacion() {
    if (!confirmacion || enviando) return;
    const { tipo, invitacion } = confirmacion;
    setEnviando(true);
    try {
      if (tipo === "invitar") {
        const resultado = await api.crearInvitacion(confirmacion.correo, confirmacion.rol);
        informarEntrega(resultado);
        if (resultado.ok || resultado.status === 502) {
          setNuevoCorreo("");
          setRecargar((n) => n + 1);
        }
      } else if (tipo === "reenviar") {
        informarEntrega(await api.reenviarInvitacion(invitacion.id));
        setRecargar((n) => n + 1);
      } else if (tipo === "revocar") {
        const resultado = await api.revocarInvitacion(invitacion.id);
        if (resultado.ok) {
          setError("");
          setMensaje("Invitación revocada.");
        } else {
          setMensaje("");
          setError(mensajeDeError(resultado));
        }
        setRecargar((n) => n + 1);
      }
    } catch {
      setMensaje("");
      setError("No se pudo completar la operación. Revisá la conexión.");
    } finally {
      setEnviando(false);
      setConfirmacion(null);
    }
  }

  // Aplica los filtros y vuelve a la primera página.
  function filtrar(evento) {
    evento.preventDefault();
    setPagina(1);
    setConsulta({ estado, correo });
  }

  const totalPaginas = datos ? paginasTotales(datos.total, limite) : 1;

  return (
    <section>
      <div className={styles.cabecera}>
        <div className={styles.cabeceraTexto}>
          <h2 className={styles.titulo}>Invitaciones</h2>
          <p className={styles.subtitulo}>
            Enviá enlaces de alta por correo y revisá el estado de las invitaciones emitidas.
          </p>
        </div>
        <div className={styles.cabeceraEstado}>
          <IndicadorEnVivo enLinea={enLinea} />
          {datos && (
            <span className={styles.contador}>
              {datos.total} {datos.total === 1 ? "invitación" : "invitaciones"}
            </span>
          )}
        </div>
      </div>

      <div className={styles.bloqueAlta}>
        <h3 className={styles.bloqueAltaTitulo}>Enviar nueva invitación</h3>
        <p className={styles.bloqueAltaAyuda}>
          La persona recibirá un enlace por correo para crear su contraseña con el rol inicial elegido.
        </p>
        <form className={styles.formBarra} onSubmit={invitar}>
          <label className={styles.campoCrece}>
            Correo
            <input
              type="email"
              name="nuevoCorreoInvitacion"
              placeholder="nombre@ejemplo.com"
              value={nuevoCorreo}
              onChange={(e) => setNuevoCorreo(e.target.value)}
              required
            />
          </label>
          <label className={styles.campoFijo}>
            Rol inicial
            <select name="nuevoRolInvitacion" value={nuevoRol} onChange={(e) => setNuevoRol(e.target.value)}>
              {roles.map((rol) => (
                <option key={rol.codigo} value={rol.codigo}>{rol.etiqueta}</option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={enviando}>Invitar</button>
        </form>
      </div>

      <form className={styles.formBarra} onSubmit={filtrar}>
        <label className={styles.campoFijo}>
          Estado
          <select name="filtroEstadoInvitacion" value={estado} onChange={(e) => setEstado(e.target.value)}>
            {estados.map((opcion) => (
              <option key={opcion.valor || "todos"} value={opcion.valor}>{opcion.etiqueta}</option>
            ))}
          </select>
        </label>
        <label className={styles.campoCrece}>
          Correo
          <input
            name="filtroCorreoInvitacion"
            placeholder="Filtrar por dirección de correo"
            value={correo}
            onChange={(e) => setCorreo(e.target.value)}
          />
        </label>
        <button type="submit">Filtrar</button>
      </form>

      {error && <p className={styles.avisoError} role="alert">{error}</p>}
      {mensaje && <p className={styles.avisoExito} role="status">{mensaje}</p>}

      {datos && (
        <>
          {datos.items.length > 0 && (
            <div className="admin-tabla" role="region" aria-label="Listado de invitaciones" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Correo</th>
                    <th scope="col">Rol</th>
                    <th scope="col">Estado</th>
                    <th scope="col">Vence</th>
                    <th scope="col">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {datos.items.map((invitacion) => {
                    const claseEstado = ESTILO_ESTADO[invitacion.estado] ?? styles.estadoNeutro;
                    return (
                      <tr key={invitacion.id}>
                        <td>
                          <span className={styles.personaNombre}>{invitacion.correo}</span>
                        </td>
                        <td>
                          <span className={styles.rolChipSimple}>{etiquetaDeRol(invitacion.rol)}</span>
                        </td>
                        <td>
                          <span className={`${styles.estadoBadge} ${claseEstado}`}>
                            <span className={styles.estadoPunto} aria-hidden="true" />
                            {invitacion.estado}
                          </span>
                        </td>
                        <td>
                          <span className={styles.fechaTexto}>
                            {new Date(invitacion.venceEn).toLocaleString()}
                          </span>
                        </td>
                        <td>
                          <div className={styles.grupoAsignar}>
                            {(invitacion.estado === "pendiente" || invitacion.estado === "vencida") && (
                              <button
                                type="button"
                                className={styles.btnAccion}
                                aria-label={`Reenviar invitación a ${invitacion.correo}`}
                                disabled={enviando}
                                onClick={() => setConfirmacion({ tipo: "reenviar", invitacion })}
                              >
                                Reenviar
                              </button>
                            )}
                            {invitacion.estado === "pendiente" && (
                              <button
                                type="button"
                                className={styles.btnPeligroSuave}
                                aria-label={`Revocar invitación de ${invitacion.correo}`}
                                disabled={enviando}
                                onClick={() => setConfirmacion({ tipo: "revocar", invitacion })}
                              >
                                Revocar
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {datos.items.length === 0 && (
            <p className={styles.vacio}>No hay invitaciones para mostrar.</p>
          )}
          <nav className={styles.paginacion} aria-label="Paginación de invitaciones">
            <button type="button" onClick={() => setPagina((p) => p - 1)} disabled={pagina <= 1}>
              Anterior
            </button>
            <span className={styles.paginacionTexto}> Página {pagina} de {totalPaginas} </span>
            <button type="button" onClick={() => setPagina((p) => p + 1)} disabled={pagina >= totalPaginas}>
              Siguiente
            </button>
          </nav>
        </>
      )}
      {confirmacion && (
        <Modal
          title={
            confirmacion.tipo === "invitar"
              ? "Enviar invitación"
              : confirmacion.tipo === "reenviar"
                ? "Reenviar invitación"
                : "Revocar invitación"
          }
          tone={confirmacion.tipo === "revocar" ? "danger" : "warning"}
          closeDisabled={enviando}
          initialFocusRef={cancelarRef}
          onClose={() => { if (!enviando) setConfirmacion(null); }}
          footer={(
            <>
              <button
                ref={cancelarRef}
                type="button"
                className={styles.btnAccion}
                disabled={enviando}
                onClick={() => setConfirmacion(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className={confirmacion.tipo === "revocar" ? styles.btnPeligroFuerte : styles.btnAccion}
                disabled={enviando}
                onClick={confirmarOperacion}
              >
                {confirmacion.tipo === "invitar"
                  ? "Confirmar envío"
                  : confirmacion.tipo === "reenviar"
                    ? "Confirmar reenvío"
                    : "Confirmar revocación"}
              </button>
            </>
          )}
        >
          {confirmacion.tipo === "invitar" ? (
            <p>
              Se enviará una invitación por correo a <strong>{confirmacion.correo}</strong> con el rol inicial{" "}
              <strong>{roles.find((r) => r.codigo === confirmacion.rol)?.etiqueta ?? confirmacion.rol}</strong>.
            </p>
          ) : confirmacion.tipo === "reenviar" ? (
            <p>
              Se invalidará el enlace anterior y se enviará uno nuevo por 72 horas a{" "}
              <strong>{confirmacion.invitacion.correo}</strong>.
            </p>
          ) : (
            <p>
              El enlace enviado a <strong>{confirmacion.invitacion.correo}</strong> dejará de funcionar de inmediato.
            </p>
          )}
        </Modal>
      )}
    </section>
  );
}
