import { useState } from "react";
import { AccionesCuentaMenu, MenuLateral } from "../../../../components/MenuLateral/MenuLateral.jsx";
import { PanelAsignaciones } from "../../asignaciones/components/PanelAsignaciones/PanelAsignaciones.jsx";
import { Comisarios } from "../../asignaciones/Comisarios.jsx";
import { PanelEdiciones } from "../../ediciones/components/PanelEdiciones/PanelEdiciones.jsx";
import { PanelInvitaciones } from "../../usuarios/components/PanelInvitaciones/PanelInvitaciones.jsx";
import { PanelUsuarios } from "../../usuarios/components/PanelUsuarios/PanelUsuarios.jsx";
import styles from "../../PanelAdministracion.module.css";
import "../../../../styles/administracion.css";

function IconoEventos() {
  return (
    <svg className={styles.icon} width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="4" width="18" height="17" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8 2.5v3M16 2.5v3M3 9.5h18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function IconoUsuarios() {
  return (
    <svg className={styles.icon} width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="9" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M2.5 19.5c0-3.2 2.9-5.5 6.5-5.5s6.5 2.3 6.5 5.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M16.5 11.2a3 3 0 1 0 0-6M18 14.5c2 .6 3.5 2.2 3.5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function IconoAsignaciones() {
  return (
    <svg className={styles.icon} width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="5" y="4" width="14" height="17" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M9 3.5h6v2.5H9z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="m8.5 12 2.2 2.2 4.3-4.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const VISTAS = {
  votacion: {
    titulo: "Panel de control",
    subtitulo: "Lo que necesita tu atención y el estado de cada evento.",
  },
  cuentas: {
    titulo: "Personas y accesos",
    subtitulo: "Gestioná el acceso y los roles de las personas que participan en la votación.",
  },
  asignaciones: {
    titulo: "Asignaciones",
    subtitulo: "Asigná jurados por especialidad y designá al Comisario de cada jornada.",
  },
};

const SECCIONES_NAV = [
  { id: "votacion", etiqueta: "Panel de control", Icono: IconoEventos },
  { id: "cuentas", etiqueta: "Personas y accesos", Icono: IconoUsuarios },
  { id: "asignaciones", etiqueta: "Asignaciones", Icono: IconoAsignaciones },
];

const CLAVE_VISTA_ADMIN = "adminVistaActiva";

function leerVistaInicial(almacenamiento = globalThis.sessionStorage) {
  try {
    const guardada = almacenamiento?.getItem(CLAVE_VISTA_ADMIN);
    if (guardada && Object.hasOwn(VISTAS, guardada)) return guardada;
  } catch {
    // Sin sessionStorage se inicia en la vista por defecto.
  }
  return "votacion";
}

function guardarVista(vista, almacenamiento = globalThis.sessionStorage) {
  try {
    almacenamiento?.setItem(CLAVE_VISTA_ADMIN, vista);
  } catch {
    // Si sessionStorage no está disponible, solo se mantiene en memoria.
  }
}

export function PanelAdministracion({ api, nombre, onCambiarRol, onCerrarSesion }) {
  const [vista, setVista] = useState(leerVistaInicial);
  const [verComisarios, setVerComisarios] = useState(false);
  const [cuentasVisitadas, setCuentasVisitadas] = useState(() => leerVistaInicial() === "cuentas");
  const [revisionCatalogos, setRevisionCatalogos] = useState(0);

  function actualizarCatalogos() {
    setRevisionCatalogos((n) => n + 1);
  }

  function cambiarVista(nuevaVista) {
    setVista(nuevaVista);
    guardarVista(nuevaVista);
    if (nuevaVista === "cuentas") {
      setCuentasVisitadas(true);
    }
  }

  return (
    <div className={`admin-contenido ${styles.shell}`}>
      <MenuLateral
        modo="riel"
        variante="admin"
        titulo="Administración"
        descripcion={nombre ? `${nombre} · Administrador` : "Rol Administrador"}
        perfilNombre={nombre ?? ""}
        perfilRol="Administrador"
        footer={({ expandido }) => (
          <AccionesCuentaMenu
            expandido={expandido}
            mostrarTema
            varianteTema="menu"
            onCambiarRol={onCambiarRol}
            onCerrarSesion={onCerrarSesion}
          />
        )}
      >
        {({ cerrar, expandido }) => (
          <nav aria-label="Vistas de administración" className={styles.navGroup}>
            {SECCIONES_NAV.map(({ id, etiqueta, Icono }) => (
              <button
                key={id}
                type="button"
                className={`${styles.navItem} ${vista === id ? styles.navItemActive : ""}`}
                aria-current={vista === id ? "page" : undefined}
                data-tooltip={!expandido ? etiqueta : undefined}
                onClick={() => { cambiarVista(id); cerrar(); }}
              >
                <span className={styles.navIcon} aria-hidden="true">
                  <Icono />
                </span>
                <span className={expandido ? styles.navLabel : styles.visualmenteOculto}>
                  {etiqueta}
                </span>
              </button>
            ))}
          </nav>
        )}
      </MenuLateral>

      <div className={`admin-area-trabajo ${styles.workspace}`}>
        <header className={styles.vista}>
          <h2 id="titulo-vista" className={styles.vistaTitulo}>
            {VISTAS[vista].titulo}
          </h2>
          <p className={styles.vistaSubtitulo}>
            {VISTAS[vista].subtitulo}
          </p>
        </header>

        <div className="admin-paneles" hidden={vista !== "votacion"}>
          <PanelEdiciones api={api} alAgregarConfiguracion={actualizarCatalogos} activo={vista === "votacion"} />
        </div>

        <div className="admin-paneles" hidden={vista !== "asignaciones"}>
          <div className="admin-vistas" role="group" aria-label="Tipo de asignación">
            <button type="button" aria-pressed={!verComisarios} onClick={() => setVerComisarios(false)}>Jurados</button>
            <button type="button" aria-pressed={verComisarios} onClick={() => setVerComisarios(true)}>Comisarios</button>
          </div>
          {verComisarios
            ? vista === "asignaciones" && <Comisarios api={api} />
            : <PanelAsignaciones api={api} revisionCatalogos={revisionCatalogos} activo={vista === "asignaciones"} />}
        </div>

        {cuentasVisitadas && (
          <div className={`admin-paneles ${styles.cuentasPaneles}`} hidden={vista !== "cuentas"}>
            <PanelUsuarios api={api} alCambiarJurados={actualizarCatalogos} activo={vista === "cuentas"} />
            <PanelInvitaciones api={api} activo={vista === "cuentas"} />
          </div>
        )}
      </div>
    </div>
  );
}
