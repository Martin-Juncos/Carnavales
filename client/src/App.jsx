import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { AceptarInvitacion } from "./features/auth/components/AceptarInvitacion/AceptarInvitacion.jsx";
import { crearClienteApi } from "./shared/api/cliente-api.js";
import { olvidarAcceso, recuperarAcceso } from "./features/comisario/jornada-local.js";
import {
  cacheOfflinePorDefecto,
  guardarPlanillaLocal as almacenamientoJurado,
  tienePlanillasPendientes,
} from "./features/jurado/utils/planilla-local.js";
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
function Pantalla({ children }) {
  const [acciones, setAcciones] = useState(null);
  return (
    <ProveedorAccionesHeader contenedor={acciones}>
      <main>
        <div className="app-header">
          <div ref={setAcciones} className="app-header-actions" />
          <h1 className="app-header-title">Carnavales · Votación</h1>
        </div>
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
}) {
  // cargando: true mientras se consulta la sesión inicial.
  const [cargando, setCargando] = useState(true);
  // usuario: datos de la persona con sesión, o null si no hay sesión.
  const [usuario, setUsuario] = useState(null);
  const [recuperada, recuperar] = useState(null);
  // roles: códigos asignados a la persona; null mientras se cargan.
  const [roles, setRoles] = useState(null);
  const [errorRoles, setErrorRoles] = useState("");
  const [intentoRoles, setIntentoRoles] = useState(0);
  // rolActivo: rol con el que entró; null si todavía debe elegir.
  const [rolActivo, setRolActivo] = useState(null);
  const [confirmarCierreConPendientes, setConfirmarCierreConPendientes] = useState(false);
  const cancelarCierreRef = useRef(null);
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
    api
      .obtenerSesion()
      .then((resultado) => {
        if (!vigente) return;
        if (resultado.status >= 500) return recuperar(recuperarAcceso());
        const cuenta = resultado.cuerpo?.user ?? null;
        if (!cuenta || recuperarAcceso()?.usuarioId !== cuenta.id) olvidarAcceso();
        setUsuario(cuenta);
      })
      .catch(() => {
        if (vigente) recuperar(recuperarAcceso());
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
    setErrorRoles("");
    api.obtenerMisRoles()
      .then((resultado) => {
        if (cancelado) return;
        if (!resultado?.ok) {
          if ([401, 403].includes(resultado?.status)) olvidarAcceso();
          setErrorRoles("No se pudieron cargar tus roles. Revisá la conexión e intentá nuevamente.");
          return;
        }
        const lista = resultado.cuerpo?.roles ?? [];
        if (!lista.includes("COMISARIO")) olvidarAcceso();
        setRoles(lista);
        setRolActivo(elegirRolInicial({ roles: lista, guardado: leerRolGuardado() }));
      })
      .catch(() => {
        if (!cancelado) {
          setErrorRoles("No se pudieron cargar tus roles. Revisá la conexión e intentá nuevamente.");
        }
      });
    return () => {
      cancelado = true;
    };
  }, [api, usuario, intentoRoles]);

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
    olvidarAcceso();
    recuperar(null);
    setConfirmarCierreConPendientes(false);
    await api.cerrarSesion().catch(() => null);
    borrarRolGuardado();
    setRolActivo(null);
    setRoles(null);
    setErrorRoles("");
    setUsuario(null);
  }

  async function solicitarCerrarSesion() {
    const esJurado = roles?.includes("JURADO") || rolActivo === "JURADO";
    if (usuario?.id && esJurado) {
      try {
        const hayPendientes = await verificarPlanillasPendientes(usuario.id);
        if (hayPendientes) {
          setConfirmarCierreConPendientes(true);
          return;
        }
      } catch {
        // Si falla la inspección local, continúa el cierre normal.
      }
    }
    await ejecutarCerrarSesion();
  }

  if (cargando) {
    return <main><p role="status">Cargando…</p></main>;
  }

  if (recuperada) {
    return <Pantalla><Suspense fallback={<p role="status">Recuperando jornada…</p>}>
      <PanelComisario api={api} usuarioId={recuperada.usuarioId} nombre="Cuenta del dispositivo"
        recuperada={recuperada} onCerrarSesion={ejecutarCerrarSesion} />
    </Suspense></Pantalla>;
  }
  if (usuario) {
    // La elección de rol ocupa la pantalla completa, sin el encabezado interno
    // de los paneles, para que la composición quede centrada.
    if (roles !== null && roles.length > 0 && rolActivo === null) {
      return (
        <SelectorRol
          roles={roles}
          nombre={usuario.name || usuario.email}
          onElegir={elegirRol}
          onCerrarSesion={solicitarCerrarSesion}
        />
      );
    }
    return (
      <Pantalla>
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
        />
        {confirmarCierreConPendientes && (
          <Modal
            title="Planilla pendiente de recepción"
            tone="warning"
            initialFocusRef={cancelarCierreRef}
            onClose={() => setConfirmarCierreConPendientes(false)}
            footer={(
              <>
                <Button
                  ref={cancelarCierreRef}
                  variant="secondary"
                  onClick={() => setConfirmarCierreConPendientes(false)}
                >
                  Cancelar
                </Button>
                <Button variant="error" onClick={ejecutarCerrarSesion}>
                  Cerrar sesión igualmente
                </Button>
              </>
            )}
          >
            <p>
              Tenés una o más planillas confirmadas localmente que todavía no recibieron confirmación oficial del servidor.
            </p>
            <p>
              Los votos guardados en este dispositivo no se borrarán al salir, pero necesitarás volver a iniciar sesión para enviarlos.
            </p>
          </Modal>
        )}
      </Pantalla>
    );
  }
  if (recuperando) {
    return (
      <RecuperarContrasena api={api} onVolver={() => setRecuperando(false)} />
    );
  }
  if (restableciendo) {
    return (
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
    );
  }
  if (enInvitacion) {
    return (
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
    );
  }

  // Acceso: la pantalla trae su propio landmark principal.
  return <LoginPage api={api} onSesionIniciada={setUsuario} onRecuperar={() => setRecuperando(true)} />;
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
      <Suspense fallback={<p role="status">Cargando panel…</p>}>
        <PanelAdministracion
          api={api}
          nombre={usuario.name || usuario.email}
          onCambiarRol={puedeCambiarRol(roles) ? onCambiarRol : undefined}
          onCerrarSesion={onCerrarSesion}
        />
      </Suspense>
    );
  }
  if (rolActivo === "JURADO") {
    return (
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
        />
      </Suspense>
    );
  }
  if (rolActivo === "COMISARIO" || rolActivo === "ESCRIBANO") {
    const Panel = rolActivo === "COMISARIO" ? PanelComisario : PanelEscribano;
    return (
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
