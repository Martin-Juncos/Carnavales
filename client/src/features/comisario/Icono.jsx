// Iconografía e ilustraciones del módulo Comisario de Corsos.
// Trazos tomados del sistema de diseño aprobado; sin dependencias externas.

import styles from "./Comisario.module.css";

const TRAZOS = {
  programa: <><rect x="3" y="4" width="18" height="18" rx="3" /><path d="M16 2v4M8 2v4M3 10h18" /></>,
  comparsa: <><circle cx="12" cy="12" r="10" /><path d="M10 8l6 4-6 4z" /></>,
  incidentes: <><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /><path d="M12 9v4" /><path d="M12 17h.01" /></>,
  informe: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8" /></>,
  equipo: <><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
  atras: <><path d="M19 12H5" /><path d="M12 19l-7-7 7-7" /></>,
  salir: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5M21 12H9" /></>,
  actualizar: <><path d="M23 4v6h-6" /><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" /></>,
  sync: <><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><path d="M22 4 12 14.01l-3-3" /></>,
  offline: <><path d="M1 1l22 22" /><path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55" /><path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39" /><path d="M10.71 5.05A16 16 0 0 1 22.58 9" /><path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88" /><path d="M8.53 16.11a6 6 0 0 1 6.95 0" /><path d="M12 20h.01" /></>,
  pendiente: <><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></>,
  candado: <><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></>,
  reloj: <><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></>,
  cronometro: <><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2.5M9 2h6M12 2v3M19 5l1.5 1.5" /></>,
  bateria: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2.5" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3" /></>,
  play: <path d="M7 4.5 19 12 7 19.5z" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="2" />,
  sonido: <><path d="M11 5 6 9H2v6h4l5 4z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a9 9 0 0 1 0 14" /></>,
  integrantes: <><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
  orden: <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />,
  otro: <><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /><circle cx="5" cy="12" r="1" /></>,
  mas: <path d="M12 5v14M5 12h14" />,
  cerrar: <path d="M18 6 6 18M6 6l12 12" />,
  check: <path d="M20 6 9 17l-5-5" />,
  chevron: <path d="m6 9 6 6 6-6" />,
  chevronDer: <path d="m9 18 6-6-6-6" />,
  expandir: <path d="m13 17 5-5-5-5M6 17l5-5-5-5" />,
  contraer: <path d="m11 17-5-5 5-5M18 17l-5-5 5-5" />,
  editar: <><path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z" /></>,
  documento: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M16 13H8M16 17H8" /></>,
  info: <><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></>,
  calendario: <><rect x="3" y="4" width="18" height="18" rx="3" /><path d="M16 2v4M8 2v4M3 10h18" /></>,
  usuario: <><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></>,
  bandera: <path d="M4 22V4M4 4h12l-2 4 2 4H4" />,
  grupo: <><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
};

export function Icono({ nombre, clase = "" }) {
  return (
    <svg
      className={`${styles.icon} ${clase}`.trim()}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {TRAZOS[nombre]}
    </svg>
  );
}

const ESTILO_TRAZO_SUAVE = { stroke: "var(--comisario-border-strong)" };
const ESTILO_SUPERFICIE = { fill: "var(--comisario-surface-2)" };
const ESTILO_ACENTO = { stroke: "var(--comisario-magenta)" };
const ESTILO_AVISO = { stroke: "var(--comisario-yellow)" };
const ESTILO_SOMBRA = { fill: "var(--comisario-fill-white)" };
const ESTILO_BRILLO = { fill: "var(--comisario-magenta-soft)" };

export function Ilustracion({ tipo = "marcas" }) {
  return (
    <svg className={styles.emptyArt} viewBox="0 0 120 96" fill="none" aria-hidden="true">
      <ellipse cx="60" cy="88" rx="40" ry="5" style={ESTILO_SOMBRA} />
      <circle cx="60" cy="44" r="34" style={ESTILO_BRILLO} />
      {tipo === "marcas" && (
        <>
          <rect x="36" y="18" width="44" height="58" rx="10" style={ESTILO_SUPERFICIE} strokeWidth="2" {...ESTILO_TRAZO_SUAVE} />
          <rect x="48" y="11" width="20" height="13" rx="5" fill="var(--comisario-surface-3)" strokeWidth="2" {...ESTILO_ACENTO} />
          <path d="M46 38h24M46 48h16M46 58h20" strokeWidth="3" strokeLinecap="round" {...ESTILO_TRAZO_SUAVE} />
          <circle cx="86" cy="66" r="16" fill="var(--comisario-bg)" strokeWidth="2.5" {...ESTILO_AVISO} />
          <path d="M86 57v9l6 4" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" {...ESTILO_AVISO} />
        </>
      )}
      {tipo === "incidentes" && (
        <>
          <path d="M60 16 94 76H26z" style={ESTILO_SUPERFICIE} strokeWidth="2.5" strokeLinejoin="round" {...ESTILO_TRAZO_SUAVE} />
          <path d="M60 38v16" strokeWidth="4" strokeLinecap="round" {...ESTILO_AVISO} />
          <circle cx="60" cy="63" r="3" fill="var(--comisario-yellow)" />
        </>
      )}
      {tipo === "programa" && (
        <>
          <rect x="34" y="22" width="52" height="52" rx="12" style={ESTILO_SUPERFICIE} strokeWidth="2.5" {...ESTILO_TRAZO_SUAVE} />
          <path d="M34 40h52" strokeWidth="2.5" {...ESTILO_TRAZO_SUAVE} />
          <path d="M48 16v12M72 16v12" strokeWidth="4" strokeLinecap="round" {...ESTILO_ACENTO} />
          <path d="M46 52h28M46 62h18" strokeWidth="3" strokeLinecap="round" {...ESTILO_TRAZO_SUAVE} />
        </>
      )}
      {tipo === "buscar" && (
        <>
          <circle cx="54" cy="42" r="22" style={ESTILO_SUPERFICIE} strokeWidth="3" {...ESTILO_TRAZO_SUAVE} />
          <path d="M70 58l16 16" strokeWidth="5" strokeLinecap="round" {...ESTILO_ACENTO} />
          <path d="M47 42h14" strokeWidth="3.5" strokeLinecap="round" {...ESTILO_AVISO} />
        </>
      )}
    </svg>
  );
}

export function EstadoVacio({ tipo, titulo, texto, compacto = false }) {
  return (
    <div className={`${styles.empty} ${compacto ? styles.emptyCompact : ""}`.trim()}>
      <Ilustracion tipo={tipo} />
      <p className={styles.emptyTitle}>{titulo}</p>
      <p className={styles.emptyText}>{texto}</p>
    </div>
  );
}
