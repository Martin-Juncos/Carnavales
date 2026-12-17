import { useEffect, useRef, useState } from "react";
import { abrirJornada, historial, olvidarAcceso, recuperarAcceso, resumenLocal } from "./jornada-local.js";
import { Button } from "../../components/Button/Button.jsx";
import { AccionesCuentaMenu, MenuLateral } from "../../components/MenuLateral/MenuLateral.jsx";
import { Cronometro } from "./Cronometro.jsx";
import { Controles } from "./Controles.jsx";
import { Documentos } from "./Documentos.jsx";
import styles from "./PanelComisario.module.css";

const estados = { DRAFT: "Sin abrir", OPEN: "Abierta", CLOSED: "Cerrada", SUSPENDED: "Suspendida" };
const horario = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Cordoba", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function Programa({ jornada, nombre, abrir }) {
  const ingresos = jornada.pasadas.filter(p => p.ingresoEn).sort((a, b) => Date.parse(a.ingresoEn) - Date.parse(b.ingresoEn));
  return (
    <>
      <h3>{jornada.edicion.nombre} · {jornada.nombre}</h3>
      <p>Jornada: {estados[jornada.estado]}</p>
      <Button variant="secondary" onClick={() => abrir({ control: true })}>Incidentes de la jornada</Button>
      <Button variant="secondary" onClick={() => abrir({ documentos: true })}>Informe nocturno</Button>
      <h4>Orden programado</h4>
      {jornada.pasadas.length === 0 ? <p>No hay comparsas programadas.</p> : (
        <ol className={styles.lista}>
          {jornada.pasadas.map(({ id, orden, comparsa, programadoEn }) => (
            <li key={id} value={orden}>
              <div className={styles.fila}>
                <strong>{comparsa}</strong>
                {programadoEn ? <time dateTime={programadoEn}>{horario.format(new Date(programadoEn))} h</time> : "Sin horario"}
                <div className={styles.fila}>
                  <Button variant="secondary" aria-label={`Cronometraje de ${comparsa}`} onClick={() => abrir({ id })}>Cronometraje</Button>
                  <Button aria-label={`Control de ${comparsa}`} onClick={() => abrir({ id, control: true })}>Conteo e incidentes</Button>
                  <Button variant="secondary" aria-label={`Planilla de ${comparsa}`} onClick={() => abrir({ id, documentos: true })}>Planilla</Button>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
      <p>Orden observado: {ingresos.map(p => p.comparsa).join(" → ") || "sin registrar"}.</p>
      <h4>Equipo de control</h4>
      <p>Comisario: {nombre}</p>
      <p>Ayudantes: {jornada.ayudantes.join(", ")}</p>
    </>
  );
}

function Jornada({ api, acceso, nombre, recuperar }) {
  const [vista, abrir] = useState(null);
  const [estado, mostrar] = useState(null);
  const gestor = useRef(null);
  useEffect(() => {
    const local = abrirJornada(api, acceso, mostrar, recuperar);
    gestor.current = local;
    return local.cerrar;
  }, [api, acceso, recuperar]);
  if (!estado) return <p role="status">Preparando la jornada para trabajar sin conexión…</p>;
  const { copia, sinRed, enviando, status } = estado;
  if (!copia) {
    const mensajes = {
      401: "La sesión venció o cambió la cuenta. Volvé a iniciar sesión.",
      403: "Tu cuenta ya no tiene permiso para consultar esta jornada.",
      404: "La jornada o una pasada ya no está disponible. Verificá la designación.",
      ocupada: "La jornada está abierta en otra pestaña. Cerrala y actualizá.",
      almacenamiento: "No se pudo leer o guardar la copia local. Verificá el espacio y actualizá antes de continuar.",
    };
    return <p role="alert">{mensajes[status] ?? "No se pudo preparar la jornada. Verificá la conexión."}</p>;
  }
  const { jornada, cola, conflicto } = copia;
  const serie = vista?.control ? "items" : "marcas";
  const id = vista?.id ?? null;
  const Pantalla = vista?.control ? Controles : Cronometro;
  const programa = { ...jornada, pasadas: jornada.pasadas.map(p => ({
    ...p, ingresoEn: historial(copia, "marcas", p.id).marcas.find(m => m.tipo === "INGRESO")?.observadaEn ?? p.ingresoEn,
  })) };
  return <>
    <p role="status">{sinRed ? "Sin conexión verificada" : "Jornada preparada para trabajar sin conexión"} ·
      {" "}Pendientes de recepción: {cola.length}. {enviando && "Sincronizando…"}
    </p>
    {cola.length > 0 && <p>El informe queda pendiente de verificación. La copia local no es oficial.</p>}
    {conflicto ? <p role="alert">Conflicto en {jornada.pasadas.find(p => p.id === cola[0]?.pasadaId)?.comparsa ?? "la jornada"}
      {" "}({cola[0]?.registro.tipo}). Se detuvo el envío. Conservá el dispositivo y consultá a la organización.</p>
      : (sinRed || cola.length > 0) && <Button disabled={enviando} onClick={() => gestor.current.reintentar()}>
        {vista && cola.length ? (vista.control ? "Reintentar registro" : "Reintentar marca") : "Sincronizar jornada"}
      </Button>}
    {vista?.documentos ? <Documentos api={api} jornada={jornada}
      pasada={jornada.pasadas.find(p => p.id === vista.id) ?? null}
      cola={cola.length} volver={() => abrir(null)} />
      : vista ? <Pantalla jornada={jornada} pasada={jornada.pasadas.find(p => p.id === id)}
        volver={() => abrir(null)} datos={historial(copia, serie, id)} sinConexion={sinRed} conflicto={conflicto}
        registrar={registro => gestor.current.registrar(serie, id, registro)} />
        : <Programa jornada={programa} nombre={nombre} abrir={abrir} />}
  </>;
}

function Consulta({ api, elegir, usuarioId }) {
  const [respuesta, setRespuesta] = useState(null);
  useEffect(() => {
    let vigente = true;
    const pedido = api.listarNochesComisario();
    pedido.then((resultado) => {
      if (!vigente) return;
      const anterior = recuperarAcceso();
      if (anterior?.usuarioId === usuarioId && ([401, 403].includes(resultado.status)
          || (resultado.ok && !resultado.cuerpo.items.some(n => n.id === anterior.nocheId)))) olvidarAcceso();
      setRespuesta(resultado);
    }).catch(() => {
      if (vigente) setRespuesta({ ok: false });
    });
    return () => { vigente = false; };
  }, [api, usuarioId]);

  if (!respuesta) return <p role="status">Consultando jornadas…</p>;
  if (!respuesta.ok) {
    const mensajes = {
      401: "La sesión venció. Volvé a iniciar sesión.",
      403: "Tu cuenta no tiene permiso para consultar estas jornadas.",
      404: "La jornada ya no está disponible. Volvé a la lista de jornadas.",
    };
    return <p role="alert">{mensajes[respuesta.status] ?? "No se pudo cargar la información. Probá actualizar."}</p>;
  }
  if (!respuesta.cuerpo.items.length) return <p>No tenés jornadas asignadas. Consultá con la organización.</p>;
  return (
    <>
      <h3>Elegí una jornada</h3>
      <div className={styles.opciones}>
        {respuesta.cuerpo.items.map((noche) => (
          <button type="button" key={noche.id} onClick={() => elegir(noche)}>
            <span>{noche.edicion.nombre}</span>
            <strong>{noche.nombre}</strong>
            <span>{estados[noche.estado]}</span>
            <span>{resumenLocal({ usuarioId, nocheId: noche.id, edicionId: noche.edicion.id })}</span>
          </button>
        ))}
      </div>
    </>
  );
}

export default function PanelComisario({ api, usuarioId, nombre, onCambiarRol, onCerrarSesion, recuperada = null }) {
  const [acceso, elegir] = useState(recuperada);
  const [revision, actualizar] = useState(0);
  return (
    <section className={styles.panel}>
      <MenuLateral
        titulo="Menú del comisario"
        descripcion={nombre ? `${nombre} · Comisario` : "Rol Comisario"}
        footer={({ expandido }) => (
          <AccionesCuentaMenu
            expandido={expandido}
            onCambiarRol={onCambiarRol}
            onCerrarSesion={onCerrarSesion}
          />
        )}
      >
        <p className={styles.menuTexto}>
          Consultá tus jornadas asignadas y trabajá sin conexión durante el evento.
        </p>
      </MenuLateral>
      <div className={styles.fila}>
        <h2>Comisario de Corsos</h2>
      </div>
      <div className={styles.fila}>
        {acceso && !recuperada && <Button variant="secondary" onClick={() => { olvidarAcceso(); elegir(null); }}>Volver a jornadas</Button>}
        <Button onClick={() => actualizar((valor) => valor + 1)}>Actualizar</Button>
      </div>
      {acceso ? <Jornada key={revision} api={api} acceso={acceso} nombre={nombre} recuperar={!!recuperada && !revision} />
        : <Consulta key={revision} api={api} usuarioId={usuarioId}
          elegir={n => elegir({ usuarioId, nocheId: n.id, edicionId: n.edicion.id })} />}
    </section>
  );
}
