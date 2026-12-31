import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { AceptarInvitacion } from "./features/auth/components/AceptarInvitacion/AceptarInvitacion.jsx";
import { crearClienteApi } from "./shared/api/cliente-api.js";
import { esErrorTransitorioHttp } from "./shared/api/http.js";
import {
  limpiarSnapshotsSincronizados,
  olvidarAcceso,
  recuperarAcceso,
  tienePendientesComisario,
} from "./features/comisario/jornada-local.js";
import {
  cacheOfflinePorDefecto,
  guardarAccesoJurado,
  guardarPlanillaLocal as almacenamientoJurado,
  limpiarCacheOfflineUsuario,
  olvidarAccesoJurado,
  recuperarAccesoJurado,
  tienePlanillasPendientes,
} from "./features/jurado/utils/planilla-local.js";
import { ErrorBoundary } from "./components/ErrorBoundary/ErrorBoundary.jsx";
import { AvisoActualizacion } from "./components/AvisoActualizacion/AvisoActualizacion.jsx";
import { coordinadorSwPorDefecto } from "./shared/pwa/actualizacion-sw.js";
import { RecuperarContrasena } from "./features/auth/components/RecuperarContrasena/RecuperarContrasena.jsx";
import { RestablecerContrasena } from "./features/auth/components/RestablecerContrasena/RestablecerContrasena.jsx";
import { SelectorRol } from "./components/SelectorRol/SelectorRol.jsx";
import { ThemeToggle } from "./components/ThemeToggle/ThemeToggle.jsx";
import { Modal } from "./components/Modal/Modal.jsx";
import { Button } from "./components/Button/Button.jsx";
import { borrarRolGuardado, elegirRolInicial, guardarRol, leerRolGuardado, puedeCambiarRol } from "./shared/utils/rol-activo.js";
import { etiquetaDeRol } from "./shared/utils/roles.js";
import {
  esRutaAceptarInvitacion,
  esRutaRestablecerContrasena,
  limpiarTokenDeLaUrl,
  tokenDeBusqueda,
  volverAlInicio,
} from "./features/auth/utils/ruta-invitacion.js";
import { LoginPage } from "./features/auth/components/LoginPage/LoginPage.jsx";
import { ProveedorAccionesHeader } from "./shared/layout/acciones-header.jsx";
import { AppHeader } from "./components/AppHeader/AppHeader.jsx";
import { useConectividadDispositivo } from "./shared/hooks/use-conectividad-dispositivo.js";

const PanelComisario = lazy(() => import("./features/comisario/PanelComisario.jsx"));
const PanelAdministracion = lazy(() =>
  import("./features/admin/components/PanelAdministracion/PanelAdministracion.jsx").then((m) => ({
    default: m.PanelAdministracion,
  })),
);
const PanelJurado = lazy(() =>
  import("./features/jurado/components/PanelJurado/PanelJurado.jsx").then((m) => ({
    default: m.PanelJurado,
  })),
);
const PanelEscribano = lazy(() =>
  import("./features/escribano/components/PanelEscribano/PanelEscribano.jsx").then((m) => ({
    default: m.PanelEscribano,
  })),
);

// Cliente único para toda la aplicación: una referencia estable evita repetir efectos en cada render.
const apiPorDefecto = crearClienteApi();

// Envoltorio común de las pantallas que no son el acceso: encabezado y landmark principal.
// El panel activo monta su menú en el espacio de acciones del encabezado.
function Pantalla({ children, nombre, rol, compactoHeader = false, estadoConexion }) {
  const [acciones, setAcciones] = useState(null);
  const [accionesIzquierda, setAccionesIzquierda] = useState(null);
  const institucional = Boolean(nombre || rol);
  return (
    <ProveedorAccionesHeader contenedor={acciones} contenedorIzquierda={accionesIzquierda}>
      <main>
        {institucional ? (
          <div className="app-header app-header--institucional">
            <AppHeader
              variante="global"
              titulo="Carnavales Goyanos 2027"
              identidad={null}
              tituloComoH1
              nombre={nombre}
              rol={rol}
              compacto={compactoHeader}
              contenedorAcciones={setAcciones}
              contenedorAccionesIzquierda={setAccionesIzquierda}
              estadoConexion={estadoConexion}
            />
          </div>
        ) : (
          <div className="app-header">
            <div ref={setAcciones} className="app-header-actions" />
            <h1 className="app-header-title">Carnavales · Votación</h1>
          </div>
        )}
        {children}
      </main>
    </ProveedorAccionesHeader>
  );
}

// Raíz de la aplicación. Según la ruta muestra la aceptación de invitación o el acceso.
// Con sesión, carga los roles de la persona y muestra el rol activo, con selector si tiene varios.
export function App({
  api = apiPorDefecto,
  guardarPlanillaLocal = almacenamientoJurado,
  cacheOffline = cacheOfflinePorDefecto,
  verificarPlanillasPendientes = tienePlanillasPendientes,
  actualizacionSw = coordinadorSwPorDefecto,
}) {
  const { enLinea: enLineaDispositivo } = useConectividadDispositivo();
  // cargando: true mientras se consulta la sesión inicial.
  const [cargando, setCargando] = useState(true);
  // usuario: datos de la persona con sesión, o null si no hay sesión.
  const [usuario, setUsuario] = useState(null);
  const [recuperada, recuperar] = useState(null);
  const [recuperadoJurado, setRecuperadoJurado] = useState(null);
  // roles: códigos asignados a la persona; null mientras se cargan.
  const [roles, setRoles] = useState(null);
  const [errorRoles, setErrorRoles] = useState("");
  const [intentoRoles, setIntentoRoles] = useState(0);
  // rolActivo: rol con el que entró; null si todavía debe elegir.
  const [rolActivo, setRolActivo] = useState(null);
  // null | "jurado" | "comisario" | "ambos" | "no-verificable"
  const [confirmarCierreConPendientes, setConfirmarCierreConPendientes] = useState(null);
  const [confirmarActualizacion, setConfirmarActualizacion] = useState(null);
  const [estadoActualizacion, setEstadoActualizacion] = useState(() => actualizacionSw?.obtenerEstado?.() ?? {
    disponible: false,
    actualizando: false,
    activadaEnOtraPestana: false,
    error: "",
  });
  const [votacionEnCurso, setVotacionEnCurso] = useState(false);
  const cancelarCierreRef = useRef(null);
  const cancelarActualizacionRef = useRef(null);
  const solicitandoCierreRef = useRef(false);
  const solicitandoActualizacionRef = useRef(false);
  const ejecutandoCierreRef = useRef(false);
  const revalidandoJuradoRef = useRef(false);
  const cargandoRolesRef = useRef(false);
  const recuperadoJuradoRef = useRef(recuperadoJurado);
  const usuarioRef = useRef(usuario);
  const rolesRef = useRef(roles);
  recuperadoJuradoRef.current = recuperadoJurado;
  usuarioRef.current = usuario;
  rolesRef.current = roles;

  useEffect(() => {
    if (!actualizacionSw || typeof actualizacionSw.suscribir !== "function") return undefined;
    return actualizacionSw.suscribir(setEstadoActualizacion);
  }, [actualizacionSw]);
  // Tras crear una cuenta por invitación se vuelve al acceso.
  const [enInvitacion, setEnInvitacion] = useState(() => esRutaAceptarInvitacion(window.location.pathname));
  // Pantalla de solicitud de recuperación de contraseña, abierta desde el acceso.
  const [recuperando, setRecuperando] = useState(false);
  const [token] = useState(() => tokenDeBusqueda(window.location.search));
  // Ruta del enlace de restablecimiento de contraseña, leída una vez al cargar.
  const [restableciendo, setRestableciendo] = useState(() => esRutaRestablecerContrasena(window.location.pathname));

  useEffect(() => {
    limpiarTokenDeLaUrl();
  }, []);

  // Al cargar, consulta si ya hay una sesión validada por la API.
  useEffect(() => {
    let vigente = true;
    function activarRecuperacionOffline() {
      const accesoComisario = recuperarAcceso();
      if (accesoComisario) {
        recuperar(accesoComisario);
        return;
      }
      const accesoJurado = recuperarAccesoJurado();
      if (accesoJurado) {
        setRecuperadoJurado(accesoJurado);
      }
    }
    api
      .obtenerSesion()
      .then((resultado) => {
        if (!vigente) return;
        if (esErrorTransitorioHttp(resultado.status)) {
          activarRecuperacionOffline();
          return;
        }
        const cuenta = resultado.cuerpo?.user ?? null;
        if (!cuenta || recuperarAcceso()?.usuarioId !== cuenta.id) olvidarAcceso();
        if (!cuenta || recuperarAccesoJurado()?.usuarioId !== cuenta.id) olvidarAccesoJurado();
        setUsuario(cuenta);
      })
      .catch(() => {
        if (vigente) activarRecuperacionOffline();
      })
      .finally(() => {
        if (vigente) setCargando(false);
      });
    return () => {
      vigente = false;
    };
  }, [api]);

  // Con sesión, carga los roles y decide el rol activo: el guardado si sigue asignado,
  // el único rol si tiene uno, o ninguno si debe elegir.
  useEffect(() => {
    if (!usuario) return;
    let cancelado = false;
    function recuperarJuradoDeEstaCuenta() {
      const acceso = recuperarAccesoJurado();
      if (acceso?.usuarioId !== usuario.id) return false;
      setRecuperadoJurado(acceso);
      return true;
    }
    setErrorRoles("");
    cargandoRolesRef.current = true;
    api.obtenerMisRoles()
      .then((resultado) => {
        if (cancelado) return;
        if (!resultado?.ok) {
          if ([401, 403].includes(resultado?.status)) {
            const veniaDeRecuperacionJurado = Boolean(recuperadoJuradoRef.current);
            olvidarAcceso();
            olvidarAccesoJurado();
            setRecuperadoJurado(null);
            if (resultado?.status === 401 && veniaDeRecuperacionJurado) setUsuario(null);
          } else if (esErrorTransitorioHttp(resultado?.status)) {
            recuperarJuradoDeEstaCuenta();
          }
          setErrorRoles("No se pudieron cargar tus roles. Revisá la conexión e intentá nuevamente.");
          return;
        }
        const lista = resultado.cuerpo?.roles ?? [];
        if (!lista.includes("COMISARIO")) olvidarAcceso();
        if (!lista.includes("JURADO")) {
          olvidarAccesoJurado();
          setRecuperadoJurado(null);
        }
        setRoles(lista);
        if (lista.includes("JURADO") && recuperadoJuradoRef.current) {
          guardarAccesoJurado({ usuarioId: usuario.id, nombre: usuario.name || usuario.email || "" });
          guardarRol("JURADO");
          setRolActivo("JURADO");
        } else {
          setRolActivo(elegirRolInicial({ roles: lista, guardado: leerRolGuardado() }));
        }
      })
      .catch(() => {
        if (!cancelado) {
          if (!recuperarJuradoDeEstaCuenta()) {
            setErrorRoles("No se pudieron cargar tus roles. Revisá la conexión e intentá nuevamente.");
          }
        }
      })
      .finally(() => {
        if (!cancelado) cargandoRolesRef.current = false;
      });
    return () => {
      cancelado = true;
      cargandoRolesRef.current = false;
    };
  }, [api, usuario, intentoRoles]);

  const manejarSesionRevalidadaJurado = useCallback(async (cuentaRevalidada) => {
    const activo = recuperadoJuradoRef.current;
    if (!activo || revalidandoJuradoRef.current) return;
    if (cuentaRevalidada?.id === activo.usuarioId) {
      if (usuarioRef.current?.id === cuentaRevalidada.id) {
        if (rolesRef.current === null && !cargandoRolesRef.current) setIntentoRoles((n) => n + 1);
      } else {
        cargandoRolesRef.current = true;
        setUsuario(cuentaRevalidada);
      }
      return;
    }
    if (usuarioRef.current?.id === activo.usuarioId) {
      if (rolesRef.current === null && !cargandoRolesRef.current) setIntentoRoles((n) => n + 1);
      return;
    }
    if (typeof api?.obtenerSesion !== "function") return;
    revalidandoJuradoRef.current = true;
    try {
      const resultado = await api.obtenerSesion();
      if (!recuperadoJuradoRef.current || recuperadoJuradoRef.current.usuarioId !== activo.usuarioId) return;
      if (esErrorTransitorioHttp(resultado?.status)) return;
      const cuenta = resultado?.cuerpo?.user ?? null;
      if (!resultado?.ok || cuenta?.id !== activo.usuarioId) {
        olvidarAccesoJurado();
        setRecuperadoJurado(null);
        setUsuario(null);
        return;
      }
      cargandoRolesRef.current = true;
      setUsuario(cuenta);
    } catch {
      // Fallo de red transitorio: se conserva el acceso offline hasta revalidar.
    } finally {
      revalidandoJuradoRef.current = false;
    }
  }, [api]);

  // Guarda la elección del selector y entra con ese rol.
  function elegirRol(rol) {
    if (rol !== "COMISARIO") olvidarAcceso();
    guardarRol(rol);
    setRolActivo(rol);
  }

  // Vuelve al selector sin cerrar la sesión.
  function cambiarRol() {
    olvidarAcceso();
    setRolActivo(null);
  }

  // Cierra la sesión en el servidor y descarta el rol activo, aunque la petición falle.
  async function ejecutarCerrarSesion() {
    if (ejecutandoCierreRef.current) return;
    ejecutandoCierreRef.current = true;
    const idPrevio = usuario?.id ?? recuperada?.usuarioId ?? recuperadoJurado?.usuarioId ?? null;
    if (idPrevio) {
      limpiarSnapshotsSincronizados(idPrevio);
      await limpiarCacheOfflineUsuario(idPrevio);
    }
    olvidarAcceso();
    olvidarAccesoJurado();
    recuperar(null);
    setRecuperadoJurado(null);
    setConfirmarCierreConPendientes(null);
    try {
      await api.cerrarSesion().catch(() => null);
    } finally {
      borrarRolGuardado();
      setRolActivo(null);
      setRoles(null);
      setErrorRoles("");
      setUsuario(null);
      ejecutandoCierreRef.current = false;
    }
  }

  async function consultarEstadoPendientes() {
    const idActivo = usuario?.id ?? recuperada?.usuarioId ?? recuperadoJurado?.usuarioId ?? null;
    const revisarJurado = Boolean(
      idActivo && (
        roles?.includes("JURADO")
        || rolActivo === "JURADO"
        || recuperadoJurado
        || (roles === null && recuperarAccesoJurado()?.usuarioId === idActivo)
      ),
    );
    const revisarComisario = Boolean(
      idActivo && (roles?.includes("COMISARIO") || rolActivo === "COMISARIO" || recuperada),
    );
    let pendientesJurado = false;
    let pendientesComisario = false;
    let noVerificable = false;

    if (revisarJurado) {
      try {
        const resultado = await verificarPlanillasPendientes(idActivo);
        pendientesJurado = resultado === true || resultado === "PENDIENTES";
        noVerificable ||= resultado === "NO_VERIFICABLE";
      } catch {
        noVerificable = true;
      }
    }
    if (revisarComisario) {
      try {
        const resultado = tienePendientesComisario(idActivo);
        pendientesComisario = resultado === "PENDIENTES";
        noVerificable ||= resultado === "NO_VERIFICABLE";
      } catch {
        noVerificable = true;
      }
    }

    return { pendientesJurado, pendientesComisario, noVerificable };
  }

  async function solicitarCerrarSesion() {
    if (solicitandoCierreRef.current || ejecutandoCierreRef.current) return;
    solicitandoCierreRef.current = true;
    try {
      const { pendientesJurado, pendientesComisario, noVerificable } = await consultarEstadoPendientes();

      if (noVerificable) {
        setConfirmarCierreConPendientes("no-verificable");
      } else if (pendientesJurado && pendientesComisario) {
        setConfirmarCierreConPendientes("ambos");
      } else if (pendientesJurado) {
        setConfirmarCierreConPendientes("jurado");
      } else if (pendientesComisario) {
        setConfirmarCierreConPendientes("comisario");
      } else {
        await ejecutarCerrarSesion();
      }
    } finally {
      solicitandoCierreRef.current = false;
    }
  }

  async function solicitarActualizacion() {
    if (solicitandoActualizacionRef.current || estadoActualizacion.actualizando) return;
    solicitandoActualizacionRef.current = true;
    try {
      const estado = await consultarEstadoPendientes();
      if (votacionEnCurso || estado.pendientesJurado || estado.pendientesComisario || estado.noVerificable) {
        setConfirmarActualizacion({ votacionEnCurso, ...estado });
        return;
      }
      await actualizacionSw.aplicarActualizacion();
    } finally {
      solicitandoActualizacionRef.current = false;
    }
  }

  async function confirmarYActualizar() {
    setConfirmarActualizacion(null);
    await actualizacionSw.aplicarActualizacion();
  }

  const modalCierreConPendientes = confirmarCierreConPendientes ? (
    <Modal
      title={
        confirmarCierreConPendientes === "comisario"
          ? "Registros pendientes de envío"
          : confirmarCierreConPendientes === "ambos"
            ? "Datos locales pendientes de envío"
            : confirmarCierreConPendientes === "no-verificable"
              ? "No se pudo verificar el almacenamiento"
            : "Planilla pendiente de recepción"
      }
      tone="warning"
      initialFocusRef={cancelarCierreRef}
      onClose={() => setConfirmarCierreConPendientes(null)}
      footer={(
        <>
          <Button
            ref={cancelarCierreRef}
            variant="secondary"
            onClick={() => setConfirmarCierreConPendientes(null)}
          >
            Cancelar
          </Button>
          <Button variant="error" onClick={ejecutarCerrarSesion}>
            Cerrar sesión igualmente
          </Button>
        </>
      )}
    >
      {(confirmarCierreConPendientes === "jurado" || confirmarCierreConPendientes === "ambos") && (
        <p>
          Tenés una o más planillas confirmadas localmente que todavía no recibieron confirmación oficial del servidor.
        </p>
      )}
      {(confirmarCierreConPendientes === "comisario" || confirmarCierreConPendientes === "ambos") && (
        <p>
          Tenés marcas o controles del Comisario pendientes de sincronizar con el servidor.
        </p>
      )}
      {confirmarCierreConPendientes === "no-verificable" && (
        <p>
          No se pudo comprobar si hay planillas o registros pendientes. Puede haber datos guardados que todavía no llegaron al servidor. Cancelá y volvé a intentarlo cuando el almacenamiento local esté disponible. Si elegís cerrar sesión igualmente, los datos locales no se borrarán.
        </p>
      )}
      <p>
        Los datos guardados en este dispositivo no se borrarán al salir, pero necesitarás volver a iniciar sesión con conexión para enviarlos.
      </p>
    </Modal>
  ) : null;

  const modalConfirmarActualizacion = confirmarActualizacion ? (
    <Modal
      title="Actualización disponible"
      tone="warning"
      initialFocusRef={cancelarActualizacionRef}
      onClose={() => setConfirmarActualizacion(null)}
      footer={(
        <>
          <Button
            ref={cancelarActualizacionRef}
            variant="secondary"
            onClick={() => setConfirmarActualizacion(null)}
          >
            Seguir trabajando
          </Button>
          <Button variant="primary" onClick={confirmarYActualizar}>
            Actualizar igualmente
          </Button>
        </>
      )}
    >
      {confirmarActualizacion.votacionEnCurso && (
        <p>
          Tenés una planilla abierta en edición. Si actualizás ahora, la pantalla se recargará.
        </p>
      )}
      {confirmarActualizacion.pendientesJurado && (
        <p>
          Tenés planillas confirmadas localmente pendientes de recepción oficial del servidor.
        </p>
      )}
      {confirmarActualizacion.pendientesComisario && (
        <p>
          Tenés marcas o controles del Comisario pendientes de sincronizar con el servidor.
        </p>
      )}
      {confirmarActualizacion.noVerificable && (
        <p>
          No se pudo verificar si hay planillas o registros pendientes en este dispositivo.
        </p>
      )}
      <p>
        Tus datos guardados localmente no se borrarán al actualizar, pero conviene terminar y confirmar lo que estés haciendo antes de recargar.
      </p>
    </Modal>
  ) : null;

  const avisoActualizacion = (
    <>
      <AvisoActualizacion
        estado={estadoActualizacion}
        votacionEnCurso={votacionEnCurso}
        onActualizar={solicitarActualizacion}
      />
      {modalConfirmarActualizacion}
    </>
  );

  if (cargando) {
    return <main><p role="status">Cargando…</p></main>;
  }

  if (recuperada) {
    return (
      <>
        <Pantalla><ErrorBoundary><Suspense fallback={<p role="status">Recuperando jornada…</p>}>
          <PanelComisario api={api} usuarioId={recuperada.usuarioId} nombre="Cuenta del dispositivo"
            recuperada={recuperada} onCerrarSesion={solicitarCerrarSesion} />
        </Suspense></ErrorBoundary></Pantalla>
        {modalCierreConPendientes}
        {avisoActualizacion}
      </>
    );
  }
  if (recuperadoJurado) {
    return (
      <>
        <Pantalla><ErrorBoundary><Suspense fallback={<p role="status">Recuperando planilla…</p>}>
          <PanelJurado
            key={recuperadoJurado.usuarioId}
            api={api}
            juradoId={recuperadoJurado.usuarioId}
            guardar={guardarPlanillaLocal}
            cacheOffline={cacheOffline}
            nombre={usuario?.name || usuario?.email || recuperadoJurado.nombre || "Jurado (modo offline)"}
            iniciarSinConexion
            onCambiarRol={puedeCambiarRol(roles ?? []) ? () => {
              setRecuperadoJurado(null);
              cambiarRol();
            } : undefined}
            onCerrarSesion={solicitarCerrarSesion}
            onReautenticar={ejecutarCerrarSesion}
            onSesionRevalidada={manejarSesionRevalidadaJurado}
            onCambioVotacionEnCurso={setVotacionEnCurso}
          />
        </Suspense></ErrorBoundary></Pantalla>
        {modalCierreConPendientes}
        {avisoActualizacion}
      </>
    );
  }
  if (usuario) {
    // La elección de rol ocupa la pantalla completa, sin el encabezado interno
    // de los paneles, para que la composición quede centrada.
    if (roles !== null && roles.length > 0 && rolActivo === null) {
      return (
        <>
          <SelectorRol
            roles={roles}
            nombre={usuario.name || usuario.email}
            onElegir={elegirRol}
            onCerrarSesion={solicitarCerrarSesion}
          />
          {modalCierreConPendientes}
          {avisoActualizacion}
        </>
      );
    }
    return (
      <>
        <Pantalla
          nombre={rolActivo === "ADMINISTRADOR" ? usuario.name || usuario.email : undefined}
          rol={rolActivo === "ADMINISTRADOR" ? etiquetaDeRol(rolActivo) : undefined}
          compactoHeader={rolActivo === "ADMINISTRADOR"}
          estadoConexion={rolActivo === "ADMINISTRADOR" ? enLineaDispositivo : undefined}
        >
          <Panel
            usuario={usuario}
            roles={roles}
            errorRoles={errorRoles}
            onReintentarRoles={() => setIntentoRoles((n) => n + 1)}
            rolActivo={rolActivo}
            api={api}
            guardarPlanillaLocal={guardarPlanillaLocal}
            cacheOffline={cacheOffline}
            onCambiarRol={cambiarRol}
            onCerrarSesion={solicitarCerrarSesion}
            onReautenticar={ejecutarCerrarSesion}
            onCambioVotacionEnCurso={setVotacionEnCurso}
          />
          {modalCierreConPendientes}
        </Pantalla>
        {avisoActualizacion}
      </>
    );
  }
  if (recuperando) {
    return (
      <>
        <RecuperarContrasena api={api} onVolver={() => setRecuperando(false)} />
        {avisoActualizacion}
      </>
    );
  }
  if (restableciendo) {
    return (
      <>
        <RestablecerContrasena
          api={api}
          token={token}
          onListo={() => {
            volverAlInicio();
            setRestableciendo(false);
          }}
          onSolicitarNueva={() => {
            volverAlInicio();
            setRestableciendo(false);
            setRecuperando(true);
          }}
          onVolver={() => {
            volverAlInicio();
            setRestableciendo(false);
          }}
        />
        {avisoActualizacion}
      </>
    );
  }
  if (enInvitacion) {
    return (
      <>
        <AceptarInvitacion
          api={api}
          token={token}
          onCuentaCreada={() => {
            volverAlInicio();
            setEnInvitacion(false);
          }}
          onVolver={() => {
            volverAlInicio();
            setEnInvitacion(false);
          }}
        />
        {avisoActualizacion}
      </>
    );
  }

  // Acceso: la pantalla trae su propio landmark principal.
  return (
    <>
      <LoginPage api={api} onSesionIniciada={setUsuario} onRecuperar={() => setRecuperando(true)} />
      {avisoActualizacion}
    </>
  );
}

// Vista de la persona con sesión: rol activo y panel correspondiente.
// La pantalla de elección de rol se resuelve antes, a nivel de App.
function Panel({
  usuario,
  roles,
  errorRoles,
  onReintentarRoles,
  rolActivo,
  api,
  guardarPlanillaLocal,
  cacheOffline,
  onCambiarRol,
  onCerrarSesion,
  onReautenticar,
  onCambioVotacionEnCurso,
}) {
  if (roles === null) {
    if (errorRoles) {
      return (
        <section>
          <p role="alert">{errorRoles}</p>
          <button type="button" onClick={onReintentarRoles}>Reintentar</button>{" "}
          <button type="button" onClick={onCerrarSesion}>Cerrar sesión</button>
        </section>
      );
    }
    return <p role="status">Cargando roles…</p>;
  }
  if (roles.length === 0) {
    return (
      <section>
        <p>Bienvenido, {usuario.name || usuario.email}</p>
        <p>Tu cuenta no tiene roles asignados. Consultá con el administrador.</p>
        <ThemeToggle />
        <button type="button" onClick={onCerrarSesion}>Cerrar sesión</button>
      </section>
    );
  }
  if (rolActivo === "ADMINISTRADOR") {
    return (
      <ErrorBoundary>
        <Suspense fallback={<p role="status">Cargando panel…</p>}>
          <PanelAdministracion
            api={api}
            nombre={usuario.name || usuario.email}
            onCambiarRol={puedeCambiarRol(roles) ? onCambiarRol : undefined}
            onCerrarSesion={onCerrarSesion}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }
  if (rolActivo === "JURADO") {
    return (
      <ErrorBoundary>
        <Suspense fallback={<p role="status">Cargando panel…</p>}>
          <PanelJurado
            key={usuario.id}
            api={api}
            juradoId={usuario.id}
            guardar={guardarPlanillaLocal}
            cacheOffline={cacheOffline}
            nombre={usuario.name || usuario.email}
            onCambiarRol={puedeCambiarRol(roles) ? onCambiarRol : undefined}
            onCerrarSesion={onCerrarSesion}
            onReautenticar={onReautenticar}
            onCambioVotacionEnCurso={onCambioVotacionEnCurso}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }
  if (rolActivo === "COMISARIO" || rolActivo === "ESCRIBANO") {
    const Panel = rolActivo === "COMISARIO" ? PanelComisario : PanelEscribano;
    return (
      <ErrorBoundary>
        <Suspense fallback={<p role="status">Cargando panel…</p>}>
          <Panel
            key={usuario.id}
            api={api}
            usuarioId={usuario.id}
            nombre={usuario.name || usuario.email}
            onCambiarRol={puedeCambiarRol(roles) ? onCambiarRol : undefined}
            onCerrarSesion={onCerrarSesion}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }
  return (
    <section>
      <p>Bienvenido, {usuario.name || usuario.email} - {etiquetaDeRol(rolActivo)}</p>
      {puedeCambiarRol(roles) && <button type="button" onClick={onCambiarRol}>Cambiar rol</button>}{" "}
      <button type="button" onClick={onCerrarSesion}>Cerrar sesión</button>
    </section>
  );
}
