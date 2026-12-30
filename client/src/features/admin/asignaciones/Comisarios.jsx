import { useEffect, useState } from "react";
import { Button } from "../../../components/Button/Button.jsx";
import { Modal } from "../../../components/Modal/Modal.jsx";
import styles from "./components/PanelAsignaciones/PanelAsignaciones.module.css";
import equipo from "./Comisarios.module.css";

function evento(noche) {
  return [noche.edicion, noche.anio].filter(Boolean).join(" ");
}

function normalizar(texto) {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

function Equipo({ api, noche, comisarios, alGuardar, actualizar, cerrar }) {
  const [usuarioId, seleccionar] = useState("");
  const [texto, escribir] = useState("");
  const [pedido, revisar] = useState(null);
  const [enviando, enviar] = useState(false);
  const [error, informar] = useState("");
  const usuario = comisarios.find(c => c.id === usuarioId);
  const ayudantes = texto.split("\n").map(n => n.normalize().trim().replace(/\s+/g, " ")).filter(Boolean);
  const repetidos = new Set(ayudantes.map(n => n.toLowerCase())).size !== ayudantes.length;

  function preparar(evento) {
    evento.preventDefault();
    if (!usuario || ayudantes.length < 3 || repetidos) return;
    informar("");
    revisar({ usuarioId, ayudantes, confirmar: true, operationId: crypto.randomUUID() });
  }

  async function confirmar() {
    enviar(true);
    informar("");
    try {
      const resultado = await api.designarComisario(noche.edicionId, noche.id, pedido);
      if (resultado.ok) {
        alGuardar({ nombre: usuario.nombre, ayudantes });
      } else if ([404, 409, 422].includes(resultado.status)) {
        actualizar("Cambió la jornada o el acceso del Comisario. Revisá la designación actual.");
      } else {
        informar("No se pudo registrar la designación. Revisá los datos y tus permisos.");
      }
    } catch {
      informar("No se recibió respuesta. Podés volver a confirmar con la misma operación.");
    } finally {
      enviar(false);
    }
  }

  const designacion = noche.designacion;
  const titulo = pedido ? "Designar Comisario" : designacion ? "Equipo" : "Asignar comisario";
  return (
    <Modal key={pedido ? "revision" : "equipo"} title={<>{titulo} — {noche.nombre}<small className={styles.contexto}>{evento(noche)}</small></>}
      showCloseButton closeDisabled={enviando} onClose={pedido ? () => revisar(null) : cerrar}
      footer={pedido ? <>
        <Button variant="secondary" disabled={enviando} onClick={() => revisar(null)}>Cancelar</Button>
        <Button className={equipo.confirmar} disabled={enviando} onClick={confirmar}>{enviando ? "Enviando…" : "Confirmar designación"}</Button>
      </> : <Button variant="secondary" onClick={cerrar}>Listo / Cerrar</Button>}>
      <div className={styles.gestion}>
        {designacion || pedido ? <>
          <strong>Comisario de Corsos</strong>
          <div className={styles.persona}>{designacion?.nombre ?? `${usuario.nombre} · ${usuario.correo}`}</div>
          <div className={styles.alta}>
            <strong>Ayudantes ({(designacion ?? pedido).ayudantes.length})</strong>
            <ul className={equipo.lista}>
              {(designacion ?? pedido).ayudantes.map(nombre => <li key={nombre}>{nombre}</li>)}
            </ul>
          </div>
          {pedido && <p>Esta cuenta tendrá acceso a la jornada. Solo puede haber un Comisario activo.</p>}
          {error && <p role="alert">{error}</p>}
        </> : !comisarios.length ? (
          <p className={styles.vacio}>Asigná el rol Comisario desde Personas y accesos para habilitar la selección.</p>
        ) : <Formulario {...{ preparar, usuarioId, seleccionar, comisarios, texto, escribir, repetidos, ayudantes }} />}
      </div>
    </Modal>
  );
}

function Formulario({ preparar, usuarioId, seleccionar, comisarios, texto, escribir, repetidos, ayudantes }) {
  return (
    <form onSubmit={preparar}>
      <strong>Equipo de la jornada</strong>
      <label className={styles.campo}>Comisario
        <select className={styles.select} name="comisarioUsuarioId" value={usuarioId} onChange={e => seleccionar(e.target.value)} required>
          <option value="">Elegí una cuenta</option>
          {comisarios.map(c => <option key={c.id} value={c.id}>{c.nombre} · {c.correo}</option>)}
        </select>
      </label>
      <label className={styles.campo}>Ayudantes (mínimo tres, uno por línea)
        <textarea className={`${styles.select} ${equipo.nombres}`} name="ayudantes" rows={4}
          placeholder="Nombre y apellido" value={texto} onChange={e => escribir(e.target.value)} required />
      </label>
      <p>Los ayudantes se registran por nombre y no reciben acceso al sistema.</p>
      {repetidos && <p role="alert">Hay nombres repetidos. Identificá a cada ayudante por separado.</p>}
      <button type="submit" className={styles.primario} disabled={!usuarioId || ayudantes.length < 3 || repetidos}>
        Revisar designación
      </button>
    </form>
  );
}

export function Comisarios({ api }) {
  const [contexto, cargar] = useState(null);
  const [nocheId, elegir] = useState("");
  const [edicionId, cambiarEvento] = useState("");
  const [jornada, filtrar] = useState("");
  const [busqueda, buscar] = useState("");
  const [aviso, avisar] = useState("");
  const [revision, recargar] = useState(0);
  const noche = contexto?.noches?.find(n => n.id === nocheId);
  const noches = contexto?.noches ?? [];
  const eventos = new Map(noches.map(n => [n.edicionId, evento(n)]));
  const actual = eventos.has(edicionId) ? edicionId : noches[0]?.edicionId;
  const jornadas = noches.filter(n => n.edicionId === actual);
  const asignadas = jornadas.filter(n => n.designacion).length;
  const porcentaje = jornadas.length ? Math.round(100 * asignadas / jornadas.length) : 0;
  const visibles = jornadas.filter(n => (!jornada || jornada === n.id)
    && normalizar(`${n.nombre} ${n.designacion?.nombre ?? ""}`).includes(normalizar(busqueda)));

  useEffect(() => {
    let vigente = true;
    api.contextoComisarios().then(res => {
      if (vigente) cargar(res.ok ? res.cuerpo : false);
    }).catch(() => { if (vigente) cargar(false); });
    return () => { vigente = false; };
  }, [api, revision]);

  function actualizar(mensaje) {
    avisar(mensaje);
    cargar(null);
    elegir("");
    filtrar("");
    buscar("");
    recargar(n => n + 1);
  }

  function guardar(designacion) {
    cargar({ ...contexto, noches: contexto.noches.map(n => n.id === nocheId ? { ...n, designacion } : n) });
    elegir("");
    avisar("Designación registrada.");
  }

  return (
    <section className={styles.panel}>
      <div className={styles.encabezado}><h2>Comisario de Corsos</h2></div>
      {aviso && <p role="status">{aviso}</p>}
      {contexto === null && <p role="status">Cargando jornadas…</p>}
      {contexto === false && <p role="alert">No se pudieron consultar las jornadas.</p>}
      {contexto && !contexto.noches.length && <p>Todavía no hay jornadas disponibles.</p>}
      {jornadas.length > 0 && <>
        <div className={styles.filtros}>
          <label>Evento
            <select value={actual} onChange={e => {
              cambiarEvento(e.target.value); filtrar(""); buscar(""); avisar("");
            }}>
              {[...eventos].map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
            </select>
          </label>
          <label>Jornada
            <select name="jornadaComisarioId" value={jornada} onChange={e => { filtrar(e.target.value); avisar(""); }}>
              <option value="">Todas</option>
              {jornadas.map(n => <option key={n.id} value={n.id}>{n.nombre}{n.tipo === "PREMIACION" && " (premiación)"}</option>)}
            </select>
          </label>
          <label>Buscar jornada o comisario
            <span className={styles.buscar}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" />
              </svg>
              <input type="search" placeholder="Ej. Noche 1, María…" value={busqueda} onChange={e => buscar(e.target.value)} />
            </span>
          </label>
        </div>
        <div className={styles.noche}>
          <div className={styles.resumen}>
            <div>
              <strong>Cobertura: {asignadas} de {jornadas.length} {jornadas.length === 1 ? "jornada" : "jornadas"} con comisario</strong>
              <small>Cada jornada requiere un comisario y al menos tres ayudantes.</small>
            </div>
            <span><progress aria-label="Cobertura del evento" max="100" value={porcentaje} />{porcentaje}%</span>
          </div>
          {!visibles.length && <p className={styles.vacio}>No hay jornadas que coincidan con los filtros.</p>}
          <div className={styles.grilla}>
            {visibles.map(n => {
              const estado = n.designacion ? "Completo" : "Sin asignar";
              const accion = n.designacion ? "Ver equipo" : "Asignar comisario";
              return (
                <article key={n.id} className={styles.tarjeta} data-estado={estado}>
                  <div className={styles.linea}>
                    <div><h3>{n.nombre}</h3><small>{n.tipo === "PREMIACION" ? "Premiación" : "Competencia"}</small></div>
                    <span className={styles.estado}>{estado}</span>
                  </div>
                  <div className={styles.filas}>
                    <div>Comisario{n.designacion ? <b>{n.designacion.nombre}</b> : <em>Sin asignar</em>}</div>
                    <div>Ayudantes{n.designacion ? <b>{n.designacion.ayudantes.length} registrados</b> : <em>Sin asignar</em>}</div>
                  </div>
                  <button type="button" className={n.designacion ? styles.secundario : styles.primario}
                    aria-label={`${accion} — ${n.nombre}`} onClick={() => { elegir(n.id); avisar(""); }}>
                    {!n.designacion && <svg width="14" height="14" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M2 8h12M8 2v12" /></svg>}
                    {accion}
                    {n.designacion && <svg width="14" height="14" viewBox="0 0 16 16" stroke="currentColor" fill="none" aria-hidden="true"><path d="M2 8h12m-5-5 5 5-5 5" /></svg>}
                  </button>
                </article>
              );
            })}
          </div>
        </div>
      </>}
      {noche && <Equipo key={noche.id} api={api} noche={noche} comisarios={contexto.comisarios}
        alGuardar={guardar} actualizar={actualizar} cerrar={() => elegir("")} />}
      {contexto === false && <Button onClick={() => actualizar("")}>Reintentar</Button>}
    </section>
  );
}
