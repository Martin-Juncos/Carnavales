import isotipo from "../../assets/icons/isotipo.webp";
import logotipo from "../../assets/icons/logotipo.webp";
import { IndicadorEnVivo } from "../IndicadorEnVivo/IndicadorEnVivo.jsx";
import styles from "./AppHeader.module.css";

// Encabezado de vista compartido por los paneles con menú lateral tipo riel.
// Reproduce la barra de título y subtítulo usada en Administración para que
// cada rol cambie solo sus datos y acciones, no la apariencia.
export function AppHeader({
  titulo,
  subtitulo,
  tituloId,
  acciones,
  identidad = "Carnavales Goyanos 2027",
  nombre,
  rol,
  contexto,
  contenedorAcciones,
  contenedorAccionesIzquierda,
  variante = "tarjeta",
  tituloComoH1 = false,
  compacto = false,
  estadoConexion,
}) {
  const Titulo = tituloComoH1 ? "h1" : "h2";
  const esGlobal = variante === "global";
  const claseHeader = esGlobal
    ? `${styles.header} ${styles.global}${compacto ? ` ${styles.globalCompacto}` : ""}`
    : styles.header;
  const hayUsuario = Boolean(nombre || rol);
  const hayAcciones = Boolean(acciones || contenedorAcciones);

  return (
    <header className={claseHeader}>
      <div className={styles.lead}>
        {esGlobal && contenedorAccionesIzquierda ? (
          <div ref={contenedorAccionesIzquierda} className={`${styles.actions} ${styles.actionsLead} app-header-actions app-header-actions-left`} />
        ) : null}
        <img
          src={esGlobal ? logotipo : isotipo}
          alt=""
          aria-hidden="true"
          className={esGlobal ? `${styles.logotipo}${compacto ? ` ${styles.logotipoCompacto}` : ""}` : styles.isoti}
        />
        {estadoConexion !== undefined ? (
          <IndicadorEnVivo enLinea={estadoConexion} variante="conexion" className={styles.estadoConexion} />
        ) : null}
        <div className={styles.copy}>
          {identidad ? <p className={styles.identidad}>{identidad}</p> : null}
          <Titulo id={tituloId} className={esGlobal ? styles.srOnly : styles.title}>{titulo}</Titulo>
          {subtitulo ? <p className={styles.subtitle}>{subtitulo}</p> : null}
          {contexto ? <div className={styles.contexto}>{contexto}</div> : null}
        </div>
      </div>
      {hayUsuario || hayAcciones || esGlobal ? (
        <div className={styles.right}>
          {hayUsuario ? (
            <p className={styles.usuario}>
              {nombre ? <strong className={styles.usuarioNombre}>{nombre}</strong> : null}
              {rol ? <span className={styles.usuarioRol}>{rol}</span> : null}
            </p>
          ) : null}
          {hayAcciones ? (
            <div ref={contenedorAcciones} className={`${styles.actions} app-header-actions`}>
              {acciones}
            </div>
          ) : null}
        </div>
      ) : null}
    </header>
  );
}
