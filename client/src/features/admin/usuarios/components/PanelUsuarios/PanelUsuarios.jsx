import { useEffect, useRef, useState } from "react";
import { etiquetaDeRol, rolesDisponibles } from "../../../../../shared/utils/roles.js";
import { paginasTotales } from "../../../../../shared/utils/paginacion.js";
import { useActualizacionEnVivo } from "../../../../../shared/hooks/use-actualizacion-en-vivo.js";
import { IndicadorEnVivo } from "../../../../../components/IndicadorEnVivo/IndicadorEnVivo.jsx";
import { Modal } from "../../../../../components/Modal/Modal.jsx";
import styles from "../../PersonasYAccesos.module.css";

// Tamaño de página del listado. Debe respetar el máximo de la API (100).
const limite = 20;

// Mensaje de la API (campo mensaje) para errores de negocio; si no llega ninguno, uno genérico.
function mensajeDeError(resultado) {
  return resultado.cuerpo?.mensaje ?? "No se pudo completar la operación. Intentá de nuevo.";
}

// Listado administrativo de usuarios: búsqueda, paginación, estado de sesión y gestión de roles y cuentas.
// La API decide quién es administrador: si responde 403, el panel no se muestra.
export function PanelUsuarios({ api, alCambiarJurados, activo = true }) {
  const [pagina, setPagina] = useState(1);
  const [buscar, setBuscar] = useState("");
  const [consulta, setConsulta] = useState("");
  const [recargar, setRecargar] = useState(0);
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [sinPermiso, setSinPermiso] = useState(false);
  // Operación pendiente de confirmar en modal ({ tipo: "asignar" | "quitar" | "eliminar", usuario, codigo? }).
  const [confirmacion, setConfirmacion] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const cancelarRef = useRef(null);
  // Rol elegido para asignar, por usuario.
  const [rolElegido, setRolElegido] = useState({});
  // El listado se vuelve a pedir solo cuando el panel está visible y sin confirmaciones ni envíos activos.
  const { pulso, enLinea } = useActualizacionEnVivo({ pausado: !activo || confirmacion !== null || enviando });

  // Cada cambio de página, búsqueda, acción o pulso en vivo vuelve a pedir el listado a la API.
  useEffect(() => {
    let cancelado = false;
    api.listarUsuarios({ pagina, limite, buscar: consulta })
      .then((resultado) => {
        if (cancelado) return;
        if (resultado.status === 403) {
          setSinPermiso(true);
          return;
        }
        if (!resultado.ok) {
          setError("No se pudo cargar el listado. Intentá de nuevo.");
          return;
        }
        setError("");
        setDatos(resultado.cuerpo);
      })
      .catch(() => {
        if (!cancelado) setError("No se pudo cargar el listado. Intentá de nuevo.");
      });
    return () => {
      cancelado = true;
    };
  }, [api, pagina, consulta, recargar, pulso]);

  // Sin permiso de administrador no se muestra nada de administración.
  if (sinPermiso) {
    return null;
  }

  // Buscar reinicia a la primera página.
  function buscarUsuarios(evento) {
    evento.preventDefault();
    setPagina(1);
    setConsulta(buscar);
  }

  function abrirConfirmacionAsignar(usuario) {
    const codigo = rolElegido[usuario.id] ?? rolesDisponibles(usuario.roles)[0]?.codigo;
    if (!codigo || enviando) return;
    setConfirmacion({ tipo: "asignar", usuario, codigo });
  }

  function abrirConfirmacionQuitar(usuario, codigo) {
    if (enviando) return;
    setConfirmacion({ tipo: "quitar", usuario, codigo });
  }

  function abrirConfirmacionEliminar(usuario) {
    if (enviando) return;
    setConfirmacion({ tipo: "eliminar", usuario });
  }

  async function confirmarOperacion() {
    if (!confirmacion || enviando) return;
    const { tipo, usuario, codigo } = confirmacion;
    setEnviando(true);
    setError("");
    try {
      if (tipo === "asignar") {
        const resultado = await api.asignarRol(usuario.id, codigo);
        setMensaje(resultado.ok ? `Rol ${etiquetaDeRol(codigo)} asignado a ${usuario.nombre}.` : mensajeDeError(resultado));
        if (resultado.ok && codigo === "JURADO") alCambiarJurados?.();
      } else if (tipo === "quitar") {
        const resultado = await api.retirarRol(usuario.id, codigo);
        setMensaje(resultado.ok ? `Rol ${etiquetaDeRol(codigo)} quitado a ${usuario.nombre}.` : mensajeDeError(resultado));
        if (resultado.ok && codigo === "JURADO") alCambiarJurados?.();
      } else if (tipo === "eliminar") {
        const resultado = await api.eliminarUsuario(usuario.id);
        setMensaje(resultado.ok ? `Cuenta de ${usuario.nombre} eliminada.` : mensajeDeError(resultado));
        if (resultado.ok && usuario.roles.includes("JURADO")) alCambiarJurados?.();
      }
      setRecargar((n) => n + 1);
    } catch {
      setError("No se pudo completar la operación. Revisá la conexión.");
    } finally {
      setEnviando(false);
      setConfirmacion(null);
    }
  }

  const totalPaginas = datos ? paginasTotales(datos.total, limite) : 1;

  return (
    <section>
      <div className={styles.cabecera}>
        <div className={styles.cabeceraTexto}>
          <h2 className={styles.titulo}>Usuarios</h2>
          <p className={styles.subtitulo}>
            Cuentas activas en el sistema. Asigná o quitá roles según la función que cumpla cada persona.
          </p>
        </div>
        <div className={styles.cabeceraEstado}>
          <IndicadorEnVivo enLinea={enLinea} />
          {datos && (
            <span className={styles.contador}>
              {datos.total} {datos.total === 1 ? "registrado" : "registrados"}
            </span>
          )}
        </div>
      </div>

      <form className={styles.formBarra} onSubmit={buscarUsuarios}>
        <label className={styles.campoCrece}>
          Buscar por nombre o correo
          <input
            name="buscarUsuario"
            placeholder="Ej: Lucía o correo@ejemplo.com"
            value={buscar}
            onChange={(e) => setBuscar(e.target.value)}
          />
        </label>
        <button type="submit">Buscar</button>
      </form>

      {error && <p className={styles.avisoError} role="alert">{error}</p>}
      {mensaje && <p className={styles.avisoExito} role="status">{mensaje}</p>}

      {datos && (
        <>
          {datos.items.length > 0 && (
            <div className="admin-tabla" role="region" aria-label="Listado de usuarios" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Nombre</th>
                    <th scope="col">Correo</th>
                    <th scope="col">Roles</th>
                    <th scope="col">Sesión activa</th>
                    <th scope="col">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {datos.items.map((usuario) => {
                    const disponibles = rolesDisponibles(usuario.roles);
                    return (
                      <tr key={usuario.id}>
                        <td>
                          <span className={styles.personaNombre}>{usuario.nombre}</span>
                        </td>
                        <td>
                          <span className={styles.correoTexto}>{usuario.correo}</span>
                        </td>
                        <td>
                          <div className={styles.rolesLista}>
                            {usuario.roles.length === 0 && (
                              <span className={styles.rolVacio}>Sin roles</span>
                            )}
                            {usuario.roles.map((codigo) => (
                              <span key={codigo} className={styles.rolChip}>
                                {etiquetaDeRol(codigo)}{" "}
                                <button
                                  type="button"
                                  className={styles.btnQuitarRol}
                                  aria-label={`Quitar rol ${etiquetaDeRol(codigo)} a ${usuario.nombre}`}
                                  disabled={enviando}
                                  onClick={() => abrirConfirmacionQuitar(usuario, codigo)}
                                >
                                  Quitar
                                </button>
                              </span>
                            ))}
                          </div>
                        </td>
                        <td>
                          <span
                            className={`${styles.estadoBadge} ${
                              usuario.sesionActiva ? styles.estadoVerde : styles.estadoNeutro
                            }`}
                          >
                            <span className={styles.estadoPunto} aria-hidden="true" />
                            {usuario.sesionActiva ? "Sí" : "No"}
                          </span>
                        </td>
                        <td>
                          <div className={styles.accionesCelda}>
                            {disponibles.length > 0 ? (
                              <div className={styles.grupoAsignar}>
                                <select
                                  name={`rolUsuario_${usuario.id}`}
                                  className={styles.selectCompacto}
                                  aria-label={`Rol para ${usuario.nombre}`}
                                  value={rolElegido[usuario.id] ?? disponibles[0].codigo}
                                  onChange={(e) =>
                                    setRolElegido((previo) => ({ ...previo, [usuario.id]: e.target.value }))
                                  }
                                >
                                  {disponibles.map((rol) => (
                                    <option key={rol.codigo} value={rol.codigo}>{rol.etiqueta}</option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  className={styles.btnAccion}
                                  aria-label={`Asignar rol a ${usuario.nombre}`}
                                  disabled={enviando}
                                  onClick={() => abrirConfirmacionAsignar(usuario)}
                                >
                                  Asignar
                                </button>
                              </div>
                            ) : (
                              <span />
                            )}

                            <button
                              type="button"
                              className={styles.btnPeligroSuave}
                              aria-label={`Eliminar cuenta de ${usuario.nombre}`}
                              disabled={enviando}
                              onClick={() => abrirConfirmacionEliminar(usuario)}
                            >
                              Eliminar
                            </button>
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
            <p className={styles.vacio}>No hay usuarios para mostrar.</p>
          )}
          <nav className={styles.paginacion} aria-label="Paginación de usuarios">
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
            confirmacion.tipo === "asignar"
              ? "Confirmar asignación de rol"
              : confirmacion.tipo === "quitar"
                ? "Confirmar retiro de rol"
                : "Eliminar cuenta"
          }
          tone={confirmacion.tipo === "eliminar" ? "danger" : "warning"}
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
                className={confirmacion.tipo === "eliminar" ? styles.btnPeligroFuerte : styles.btnAccion}
                disabled={enviando}
                onClick={confirmarOperacion}
              >
                {confirmacion.tipo === "asignar"
                  ? "Confirmar asignación"
                  : confirmacion.tipo === "quitar"
                    ? "Confirmar retiro"
                    : "Confirmar eliminación"}
              </button>
            </>
          )}
        >
          {confirmacion.tipo === "asignar" && (
            <p>
              ¿Querés asignar el rol <strong>{etiquetaDeRol(confirmacion.codigo)}</strong> a{" "}
              <strong>{confirmacion.usuario.nombre}</strong> ({confirmacion.usuario.correo})?
            </p>
          )}
          {confirmacion.tipo === "quitar" && (
            <p>
              ¿Querés quitar el rol <strong>{etiquetaDeRol(confirmacion.codigo)}</strong> a{" "}
              <strong>{confirmacion.usuario.nombre}</strong> ({confirmacion.usuario.correo})?
            </p>
          )}
          {confirmacion.tipo === "eliminar" && (
            <p>
              ¿Querés eliminar definitivamente la cuenta de{" "}
              <strong>{confirmacion.usuario.nombre}</strong> ({confirmacion.usuario.correo})? Esta acción no se puede deshacer.
            </p>
          )}
        </Modal>
      )}
    </section>
  );
}
