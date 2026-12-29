import { useEffect, useRef, useState } from "react";
import { abrirJornada, historial, olvidarAcceso, recuperarAcceso, resumenLocal } from "./jornada-local.js";
import { AccionesCuentaMenu, MenuLateral } from "../../components/MenuLateral/MenuLateral.jsx";
import { Cronometro, Marcas } from "./Cronometro.jsx";
import { Conteo, ControlDimensiones, Incidentes, RegistroRapido } from "./Controles.jsx";
import { Documentos } from "./Documentos.jsx";
import { EstadoVacio, Icono } from "./Icono.jsx";
import styles from "./Comisario.module.css";

const estados = { DRAFT: "Sin abrir", OPEN: "Abierta", CLOSED: "Cerrada", SUSPENDED: "Suspendida" };
const horario = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Cordoba", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

const SECCIONES = [
  { id: "programa", texto: "Programa", corto: "Programa", icono: "programa" },
  { id: "comparsa", texto: "Comparsa en curso", corto: "Comparsa", icono: "comparsa" },
  { id: "incidentes", texto: "Incidentes", corto: "Incidentes", icono: "incidentes" },
  { id: "informe", texto: "Informe nocturno", corto: "Informe", icono: "informe" },
  { id: "equipo", texto: "Equipo", corto: "Equipo", icono: "equipo" },
];

const BORRADOR_VACIO = { valores: {}, lista: false, notas: "" };

function iniciales(texto) {
  const partes = String(texto || "").trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return "?";
  return partes.slice(0, 2).map((parte) => parte[0]?.toUpperCase() ?? "").join("");
}

function estadoBadge(estado) {
  if (estado === "OPEN") return { texto: "Abierta", clase: styles.badgeOpen };
  if (estado === "SUSPENDED") return { texto: "Suspendida", clase: styles.badgeClosed };
  return { texto: estados[estado] ?? "Sin abrir", clase: styles.badgeClosed };
}

function Programa({ jornada, copia, abrir }) {
  const ingresos = jornada.pasadas
    .map((pasada) => ({
      ...pasada,
      ingresoEn: historial(copia, "marcas", pasada.id).marcas.find((marca) => marca.tipo === "INGRESO")?.observadaEn,
    }))
    .filter((pasada) => pasada.ingresoEn)
    .sort((a, b) => Date.parse(a.ingresoEn) - Date.parse(b.ingresoEn));

  return (
    <>
      <div className={styles.secHead}>
        <div>
          <h1 className={styles.secTitle}>Programa · {jornada.nombre}</h1>
          <p className={styles.secSub}>{jornada.edicion.nombre} · {estados[jornada.estado] ?? jornada.estado}</p>
        </div>
      </div>

      {jornada.pasadas.length === 0 ? (
        <div className={styles.card}>
          <EstadoVacio
            tipo="programa"
            titulo="No hay comparsas programadas"
            texto="Cuando la organización publique el orden de la jornada, las comparsas van a aparecer acá."
          />
        </div>
      ) : (
        <div className={styles.progList}>
          {jornada.pasadas.map((pasada) => {
            const marcas = historial(copia, "marcas", pasada.id).marcas;
            const ingreso = marcas.some((marca) => marca.tipo === "INGRESO");
            const salida = marcas.some((marca) => marca.tipo === "SALIDA");
            const situacion = salida
              ? { texto: "Finalizada", clase: styles.badgeFinalizada }
              : ingreso
                ? { texto: "En curso", clase: styles.badgeCurso }
                : { texto: "Pendiente", clase: styles.badgePendiente };
            return (
              <article
                key={pasada.id}
                className={`${styles.card} ${styles.progRow} ${ingreso && !salida ? styles.progRowCurrent : ""}`}
              >
                <span className={styles.progNum}>{pasada.orden}</span>
                <div className={styles.progInfo}>
                  <div className={styles.progNombre}>{pasada.comparsa}</div>
                  <div className={styles.progMeta}>
                    <Icono nombre="reloj" clase={styles.iconSm} />
                    <span>
                      {pasada.programadoEn
                        ? `${horario.format(new Date(pasada.programadoEn))} h`
                        : "Sin horario"}
                    </span>
                  </div>
                </div>
                <span className={`${styles.badge} ${situacion.clase}`}>{situacion.texto}</span>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnSecondary} ${styles.btnCompact}`}
                  aria-label={`Abrir ${pasada.comparsa}`}
                  onClick={() => abrir(pasada.id)}
                >
                  Abrir
                </button>
              </article>
            );
          })}
        </div>
      )}

      <section className={styles.ordenObs} aria-label="Orden observado">
        <h2 className={styles.subTitle}>
          <Icono nombre="bandera" clase={styles.iconSm} />
          <span>Orden observado</span>
          {ingresos.length > 0 && <span className={styles.count}>{ingresos.length}</span>}
        </h2>
        {ingresos.length === 0 ? (
          <p className={styles.inlineEmpty}>
            <Icono nombre="reloj" clase={styles.iconSm} />
            <span>Todavía no hay ingresos observados en esta jornada.</span>
          </p>
        ) : (
          <div className={styles.card}>
            <div className={styles.obsList}>
              {ingresos.map((pasada, indice) => (
                <div key={pasada.id} className={styles.obsRow}>
                  <span className={styles.obsPos}>{indice + 1}</span>
                  <span className={styles.obsNombre}>{pasada.comparsa}</span>
                  <span className={styles.obsHora}>
                    <Icono nombre="reloj" clase={styles.iconSm} />
                    <time dateTime={pasada.ingresoEn}>{horario.format(new Date(pasada.ingresoEn))} h</time>
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </>
  );
}

function VistaComparsa({
  jornada,
  copia,
  pasadas,
  pasada,
  onElegir,
  sinRed,
  conflicto,
  soloLectura,
  registrarMarca,
  registrarControl,
  borrador,
  onCambiarBorrador,
}) {
  if (!pasada) {
    return (
      <>
        <div className={styles.secHead}>
          <div>
            <h1 className={styles.secTitle}>Comparsa en curso · {jornada.nombre}</h1>
          </div>
        </div>
        <div className={styles.card}>
          <EstadoVacio
            tipo="programa"
            titulo="No hay comparsas para cronometrar"
            texto="Cuando la jornada tenga comparsas programadas, vas a poder registrar marcas y conteos acá."
          />
        </div>
      </>
    );
  }

  const datosMarcas = historial(copia, "marcas", pasada.id);
  const datosItems = historial(copia, "items", pasada.id);

  return (
    <>
      <div className={styles.secHead}>
        <div>
          <h1 className={styles.secTitle}>Comparsa en curso · {jornada.nombre}</h1>
          <p className={styles.secSub}>Marcas de desfile, show de batería, conteo e incidentes de la comparsa.</p>
        </div>
      </div>

      <div className={styles.split}>
        <aside className={`${styles.card} ${styles.compList}`} aria-label="Comparsas de la jornada">
          <div className={styles.compListTitle}>
            <span>Comparsas</span>
            <span>{pasadas.length}</span>
          </div>
          <div className={styles.compListItems}>
            {pasadas.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`${styles.compItem} ${item.id === pasada.id ? styles.compItemActive : ""}`}
                onClick={() => onElegir(item.id)}
              >
                <span className={styles.compOrd}>{item.orden}</span>
                <span className={styles.compName}>{item.comparsa}</span>
                <span className={styles.compState}>
                  {item.id === pasada.id ? "En foco" : "Ver"}
                </span>
              </button>
            ))}
          </div>
        </aside>

        <div className={styles.compDetail}>
          <div className={styles.compSelect}>
            <div className={styles.compSelectRow}>
              <div className={styles.compSelectLabel}>
                <span className={styles.eyebrow}>Comparsa en foco</span>
                <strong>{pasada.comparsa}</strong>
              </div>
              <span className={`${styles.selectWrap} ${styles.grow}`}>
                <select
                  className={styles.select}
                  aria-label="Elegir comparsa"
                  value={pasada.id}
                  onChange={(evento) => onElegir(evento.target.value)}
                >
                  {pasadas.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.orden}. {item.comparsa}
                    </option>
                  ))}
                </select>
                <Icono nombre="chevron" clase={styles.iconSm} />
              </span>
            </div>
          </div>

          <Cronometro
            jornada={jornada}
            pasada={pasada}
            datos={datosMarcas}
            sinConexion={sinRed}
            conflicto={conflicto}
            soloLectura={soloLectura}
            registrar={(registro) => registrarMarca(pasada.id, registro)}
          />

          <div className={styles.bottomGrid}>
            <Conteo
              pasada={pasada}
              datos={datosItems}
              limites={jornada.limites}
              conflicto={conflicto}
              soloLectura={soloLectura}
              registrar={(tipo, datos, observadaEn) => registrarControl(tipo, datos, observadaEn, pasada.id)}
              borrador={borrador}
              onCambiarBorrador={onCambiarBorrador}
            />
            <RegistroRapido
              pasada={pasada}
              conflicto={conflicto}
              soloLectura={soloLectura}
              registrar={registrarControl}
            />
          </div>

          <ControlDimensiones
            pasada={pasada}
            datos={datosItems}
            conflicto={conflicto}
            soloLectura={soloLectura}
            registrar={(tipo, datos, observadaEn) => registrarControl(tipo, datos, observadaEn, pasada.id)}
          />

          <Marcas datos={datosMarcas} sinConexion={sinRed} />
        </div>
      </div>
    </>
  );
}

function VistaInforme({
  api,
  jornada,
  pasadas,
  alcanceId,
  onCambiarAlcance,
  cola,
  soloLectura,
  sinRed,
}) {
  const pasada = pasadas.find((item) => item.id === alcanceId) ?? null;
  return (
    <>
      <div className={styles.secHead}>
        <div>
          <h1 className={styles.secTitle}>Informe nocturno · {jornada.nombre}</h1>
          <p className={styles.secSub}>Emití planillas por comparsa o el informe completo de la jornada.</p>
        </div>
        <div className={styles.secActions}>
          <span className={styles.selectWrap}>
            <select
              className={styles.select}
              aria-label="Alcance del documento"
              value={alcanceId}
              onChange={(evento) => onCambiarAlcance(evento.target.value)}
            >
              <option value="">Jornada completa</option>
              {pasadas.map((item) => (
                <option key={item.id} value={item.id}>{item.comparsa}</option>
              ))}
            </select>
            <Icono nombre="chevron" clase={styles.iconSm} />
          </span>
        </div>
      </div>

      <Documentos
        key={alcanceId || "jornada"}
        api={api}
        jornada={jornada}
        pasada={pasada}
        cola={cola}
        soloLectura={soloLectura}
        sinRed={sinRed}
      />
    </>
  );
}

function VistaEquipo({ jornada, nombre }) {
  const ayudantes = jornada.ayudantes ?? [];
  return (
    <>
      <div className={styles.secHead}>
        <div>
          <h1 className={styles.secTitle}>Equipo · {jornada.nombre}</h1>
          <p className={styles.secSub}>Personas habilitadas para cubrir esta jornada.</p>
        </div>
      </div>

      <div className={styles.teamGrid}>
        <section className={styles.card} aria-label="Comisario">
          <div className={styles.cardHead}>
            <h2 className={styles.cardTitle}>
              <Icono nombre="usuario" />
              <span>Comisario</span>
            </h2>
          </div>
          <div className={styles.member}>
            <span className={`${styles.avatar} ${styles.avatarLead}`}>{iniciales(nombre)}</span>
            <div className={styles.memberInfo}>
              <div className={styles.memberName}>{nombre || "Sin nombre registrado"}</div>
              <div className={styles.memberRole}>Comisario de Corsos</div>
            </div>
          </div>
        </section>

        <section className={styles.card} aria-label="Ayudantes">
          <div className={styles.cardHead}>
            <h2 className={styles.cardTitle}>
              <Icono nombre="grupo" />
              <span>Ayudantes</span>
              {ayudantes.length > 0 && <span className={styles.count}>{ayudantes.length}</span>}
            </h2>
          </div>
          {ayudantes.length === 0 ? (
            <p className={styles.hint}>No hay ayudantes asignados para esta jornada.</p>
          ) : (
            <div>
              {ayudantes.map((ayudante, indice) => (
                <div key={`${ayudante}-${indice}`} className={styles.member}>
                  <span className={styles.avatar}>{iniciales(ayudante)}</span>
                  <div className={styles.memberInfo}>
                    <div className={styles.memberName}>{ayudante}</div>
                    <div className={styles.memberRole}>Ayudante de control</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}

function Jornada({ api, acceso, nombre, recuperar, onVolver, onCerrarSesion, onActualizar }) {
  const [estadoJornada, mostrar] = useState(null);
  const [seccion, setSeccion] = useState("programa");
  const [pasadaId, setPasadaId] = useState(null);
  const [expandida, setExpandida] = useState(false);
  const [conteos, setConteos] = useState({});
  const [alcanceInforme, setAlcanceInforme] = useState("");
  const gestor = useRef(null);

  useEffect(() => {
    const local = abrirJornada(api, acceso, mostrar, recuperar);
    gestor.current = local;
    return local.cerrar;
  }, [api, acceso, recuperar]);

  if (!estadoJornada) {
    return (
      <div className={styles.jornadas}>
        <div className={styles.jornadasBody}>
          <p role="status" aria-label="Preparando la jornada" className={styles.card}>
            Preparando la jornada para trabajar sin conexión…
          </p>
        </div>
      </div>
    );
  }

  const { copia, sinRed, enviando, status } = estadoJornada;
  if (!copia) {
    const mensajes = {
      401: "La sesión venció o cambió la cuenta. Volvé a iniciar sesión.",
      403: "Tu cuenta ya no tiene permiso para consultar esta jornada.",
      404: "La jornada o una pasada ya no está disponible. Verificá la designación.",
      ocupada: "La jornada está abierta en otra pestaña. Cerrala y actualizá.",
      sinBloqueo: "No se pudo reservar la jornada en una sola pestaña. Para evitar perder registros, la edición está bloqueada. Verificá los permisos de almacenamiento y la conexión HTTPS.",
      almacenamiento: "No se pudo leer o guardar la copia local. Verificá el espacio y actualizá antes de continuar.",
    };
    return (
      <div className={styles.jornadas}>
        <div className={styles.jornadasBody}>
          <div className={styles.jornadasHero}>
            <h1>Comisario de Corsos</h1>
          </div>
          <div className={`${styles.card} ${styles.secStack}`}>
            <p role="alert">{mensajes[status] ?? "No se pudo preparar la jornada. Verificá la conexión."}</p>
            {onCerrarSesion && (
              <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={onCerrarSesion}>
                Cerrar sesión
              </button>
            )}
            {onVolver && (
              <div>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnSecondary}`}
                  onClick={onVolver}
                >
                  <Icono nombre="atras" clase={styles.iconSm} />
                  Volver a jornadas
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const { jornada, cola, conflicto } = copia;
  const cerrada = jornada.estado === "CLOSED" || jornada.estado === "SUSPENDED";
  const suspendida = jornada.estado === "SUSPENDED";
  const pasadaSeleccionada = jornada.pasadas.find((pasada) => pasada.id === pasadaId)
    ?? jornada.pasadas[0]
    ?? null;

  function registrarMarca(id, registro) {
    return gestor.current.registrar("marcas", id, registro);
  }

  function registrarControl(tipo, datos, observadaEn, id) {
    const pasadaDestino = id ?? null;
    const version = historial(copia, "items", pasadaDestino).items.length;
    return gestor.current.registrar("items", pasadaDestino, {
      tipo,
      datos,
      observadaEn: observadaEn ?? new Date().toISOString(),
      version,
      operationId: crypto.randomUUID(),
    });
  }

  function elegirPasada(id) {
    setPasadaId(id);
    setSeccion("comparsa");
  }

  const comparsaConflicto = jornada.pasadas.find((pasada) => pasada.id === cola[0]?.pasadaId)?.comparsa;
  const etiquetaReintento = seccion === "comparsa" && cola.length
    ? "Reintentar marca"
    : seccion === "incidentes" && cola.length
      ? "Reintentar registro"
      : "Sincronizar jornada";
  const estadoJornadaBadge = estadoBadge(jornada.estado);

  let contenido;
  if (seccion === "comparsa") {
    contenido = (
      <VistaComparsa
        jornada={jornada}
        copia={copia}
        pasadas={jornada.pasadas}
        pasada={pasadaSeleccionada}
        onElegir={(id) => setPasadaId(id)}
        sinRed={sinRed}
        conflicto={conflicto}
        soloLectura={cerrada}
        registrarMarca={registrarMarca}
        registrarControl={registrarControl}
        borrador={conteos[pasadaSeleccionada?.id] ?? BORRADOR_VACIO}
        onCambiarBorrador={(borrador) => {
          if (!pasadaSeleccionada) return;
          setConteos((prev) => ({ ...prev, [pasadaSeleccionada.id]: borrador }));
        }}
      />
    );
  } else if (seccion === "incidentes") {
    contenido = (
      <Incidentes
        jornada={jornada}
        copia={copia}
        pasadas={jornada.pasadas}
        soloLectura={cerrada}
        conflicto={conflicto}
        registrar={registrarControl}
        onIrAComparsa={elegirPasada}
      />
    );
  } else if (seccion === "informe") {
    contenido = (
      <VistaInforme
        api={api}
        jornada={jornada}
        pasadas={jornada.pasadas}
        alcanceId={alcanceInforme}
        onCambiarAlcance={setAlcanceInforme}
        cola={cola.length}
        soloLectura={cerrada}
        sinRed={sinRed}
      />
    );
  } else if (seccion === "equipo") {
    contenido = <VistaEquipo jornada={jornada} nombre={nombre} />;
  } else {
    contenido = <Programa jornada={jornada} copia={copia} abrir={elegirPasada} />;
  }

  return (
    <div className={styles.ws}>
      <aside className={`${styles.wsSidebar} ${expandida ? styles.wsSidebarExpanded : ""}`}>
        <div className={styles.sideTop}>
          <span className={styles.brandMark}>CG</span>
          <div className={styles.sideBrandText}>
            <strong>Carnavales Goyanos</strong>
            <span>Comisario de Corsos</span>
          </div>
          <button
            type="button"
            className={`${styles.iconBtn} ${styles.sideToggle}`}
            aria-label={expandida ? "Contraer menú" : "Expandir menú"}
            aria-expanded={expandida}
            onClick={() => setExpandida((valor) => !valor)}
          >
            <Icono nombre={expandida ? "contraer" : "expandir"} />
          </button>
        </div>

        <nav className={styles.sideNav} aria-label="Secciones de la jornada">
          {SECCIONES.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`${styles.sideItem} ${seccion === item.id ? styles.sideItemActive : ""}`}
              aria-label={item.texto}
              aria-current={seccion === item.id ? "page" : undefined}
              onClick={() => setSeccion(item.id)}
            >
              <Icono nombre={item.icono} />
              <span className={styles.sideLabelShort} aria-hidden="true">{item.corto}</span>
              <span className={styles.sideLabelFull} aria-hidden="true">{item.texto}</span>
              {cola.length > 0 && (item.id === "incidentes" || item.id === "informe") && (
                <span className={styles.sideBadge} aria-label={`${cola.length} pendientes`}>
                  {cola.length}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className={styles.sideBottom}>
          {onVolver && (
            <button
              type="button"
              className={styles.sideItem}
              aria-label="Volver a jornadas"
              onClick={onVolver}
            >
              <Icono nombre="atras" />
              <span className={styles.sideLabelShort} aria-hidden="true">Jornadas</span>
              <span className={styles.sideLabelFull} aria-hidden="true">Volver a jornadas</span>
            </button>
          )}
          {onCerrarSesion && (
            <button
              type="button"
              className={styles.sideItem}
              aria-label="Cerrar sesión"
              onClick={onCerrarSesion}
            >
              <Icono nombre="salir" />
              <span className={styles.sideLabelShort} aria-hidden="true">Salir</span>
              <span className={styles.sideLabelFull} aria-hidden="true">Cerrar sesión</span>
            </button>
          )}
        </div>
      </aside>

      <div className={styles.wsMain}>
        <header className={styles.wsHeader}>
          {onVolver && (
            <button
              type="button"
              className={`${styles.iconBtn} ${styles.hdrBack}`}
              aria-label="Volver a jornadas"
              onClick={onVolver}
            >
              <Icono nombre="atras" />
            </button>
          )}

          <div className={styles.hdrTitle}>
            <span className={styles.hdrEdicion}>{jornada.edicion.nombre}</span>
            <div className={styles.hdrJornada}>
              <span className={styles.hdrNombre}>{jornada.nombre}</span>
              <span className={`${styles.badge} ${estadoJornadaBadge.clase}`}>
                {estadoJornadaBadge.texto}
              </span>
            </div>
          </div>

          <div className={styles.hdrRight}>
            {sinRed && (
              <span aria-live="polite" className={`${styles.chip} ${styles.chipOffline}`}>
                <Icono nombre="offline" clase={styles.iconSm} />
                Sin conexión
              </span>
            )}
            {cola.length > 0 && (
              <span aria-live="polite" className={`${styles.chip} ${styles.chipPending}`}>
                <Icono nombre="pendiente" clase={styles.iconSm} />
                {cola.length === 1 ? "1 pendiente de envío" : `${cola.length} pendientes de envío`}
              </span>
            )}
            {!sinRed && cola.length === 0 && (
              <span aria-live="polite" className={`${styles.chip} ${styles.chipSync}`}>
                <Icono nombre="sync" clase={styles.iconSm} />
                Sincronizado
              </span>
            )}

            <button
              type="button"
              className={styles.iconBtn}
              aria-label="Actualizar"
              onClick={onActualizar}
            >
              <Icono nombre="actualizar" />
            </button>

            {!conflicto && (sinRed || cola.length > 0) && (
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSecondary} ${styles.btnCompact}`}
                disabled={enviando}
                onClick={() => gestor.current.reintentar()}
              >
                {etiquetaReintento}
              </button>
            )}
          </div>
        </header>

        {cerrada && (
          <div className={styles.wsBanner} role="status">
            <Icono nombre="candado" clase={styles.iconSm} />
            <span>{suspendida ? "Jornada suspendida · solo consulta" : "Jornada cerrada · solo consulta"}</span>
          </div>
        )}

        {conflicto && (
          <div className={styles.conflictBanner} role="alert">
            <Icono nombre="incidentes" clase={styles.iconSm} />
            <span>
              Conflicto en {comparsaConflicto ?? "la jornada"} ({cola[0]?.registro.tipo}).
              {" "}Se detuvo el envío. Conservá el dispositivo y consultá a la organización.
            </span>
          </div>
        )}

        <div className={styles.wsContent}>{contenido}</div>
      </div>
    </div>
  );
}

function Consulta({ api, elegir, usuarioId, nombre, onCambiarRol, onCerrarSesion }) {
  const [respuesta, setRespuesta] = useState(null);

  useEffect(() => {
    let vigente = true;
    const pedido = api.listarNochesComisario();
    pedido.then((resultado) => {
      if (!vigente) return;
      const anterior = recuperarAcceso();
      if (anterior?.usuarioId === usuarioId && ([401, 403].includes(resultado.status)
          || (resultado.ok && !resultado.cuerpo.items.some((n) => n.id === anterior.nocheId)))) olvidarAcceso();
      setRespuesta(resultado);
    }).catch(() => {
      if (vigente) setRespuesta({ ok: false });
    });
    return () => { vigente = false; };
  }, [api, usuarioId]);

  return (
    <div className={styles.jornadas}>
      <header className={styles.jornadasTop}>
        <div className={styles.brand}>
          <MenuLateral
            titulo="Menú del comisario"
            descripcion={nombre ? `${nombre} · Comisario` : "Rol Comisario"}
            disparadorEnLinea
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
          <div className={styles.brandText}>
            <strong>Carnavales Goyanos</strong>
            <span>Comisario de Corsos</span>
          </div>
        </div>
        <div className={styles.jornadasUser}>
          <div className={styles.jornadasUserInfo}>
            <strong>{nombre ?? "Comisario"}</strong>
            <span>Comisario</span>
          </div>
        </div>
      </header>

      <div className={styles.jornadasBody}>
        <div className={styles.jornadasHero}>
          <h1>Mis jornadas</h1>
          <p>Elegí la jornada que vas a cubrir. Podés seguir registrando marcas aunque se corte la conexión.</p>
        </div>

        {!respuesta && <p className={`${styles.card} ${styles.hint}`} role="status">Consultando jornadas…</p>}

        {respuesta && !respuesta.ok && (
          <p className={`${styles.notice} ${styles.noticeWarn}`} role="alert">
            <Icono nombre="incidentes" clase={styles.iconSm} />
            <span>
              {{
                401: "La sesión venció. Volvé a iniciar sesión.",
                403: "Tu cuenta no tiene permiso para consultar estas jornadas.",
                404: "La jornada ya no está disponible. Volvé a la lista de jornadas.",
              }[respuesta.status] ?? "No se pudo cargar la información. Probá actualizar."}
            </span>
          </p>
        )}

        {respuesta?.ok && respuesta.cuerpo.items.length === 0 && (
          <div className={styles.card}>
            <EstadoVacio
              tipo="programa"
              titulo="No tenés jornadas asignadas. Consultá con la organización."
              texto="Cuando te asignen una jornada, va a aparecer acá para empezar a trabajar."
            />
          </div>
        )}

        {respuesta?.ok && respuesta.cuerpo.items.length > 0 && (
          <div className={styles.jornadasGrid}>
            {respuesta.cuerpo.items.map((noche) => {
              const badge = estadoBadge(noche.estado);
              const pendiente = resumenLocal({ usuarioId, nocheId: noche.id, edicionId: noche.edicion.id });
              const abierta = noche.estado === "OPEN";
              return (
                <article
                  key={noche.id}
                  className={`${styles.jornadaCard} ${abierta ? styles.jornadaCardToday : styles.jornadaCardClosed}`}
                >
                  <div className={styles.jornadaTopline}>
                    <span className={styles.jornadaEdicion}>{noche.edicion.nombre}</span>
                    <span className={`${styles.badge} ${badge.clase}`}>{badge.texto}</span>
                  </div>
                  <h2 className={styles.jornadaNombre}>{noche.nombre}</h2>
                  {noche.fecha && (
                    <div className={styles.jornadaFecha}>
                      <Icono nombre="calendario" clase={styles.iconSm} />
                      <span>{String(noche.fecha)}</span>
                    </div>
                  )}
                  <div className={styles.jornadaFoot}>
                    <span className={styles.jornadaEstadoTexto}>
                      {pendiente || (abierta ? "Lista para registrar" : "Solo consulta")}
                    </span>
                    <button
                      type="button"
                      className={`${styles.btn} ${abierta ? styles.btnPrimary : styles.btnSecondary} ${styles.btnCompact}`}
                      aria-label={`Entrar a ${noche.edicion.nombre} ${noche.nombre}`}
                      onClick={() => elegir(noche)}
                    >
                      Entrar
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default function PanelComisario({
  api,
  usuarioId,
  nombre,
  onCambiarRol,
  onCerrarSesion,
  recuperada = null,
}) {
  const [acceso, elegir] = useState(recuperada);
  const [revision, actualizar] = useState(0);

  function volverAJornadas() {
    olvidarAcceso();
    elegir(null);
  }

  return (
    <div className={`${styles.comisarioRoot} ${styles.screen}`}>
      {acceso ? (
        <Jornada
          key={revision}
          api={api}
          acceso={acceso}
          nombre={nombre}
          recuperar={!!recuperada && !revision}
          onVolver={recuperada ? null : volverAJornadas}
          onCerrarSesion={onCerrarSesion}
          onActualizar={() => actualizar((valor) => valor + 1)}
        />
      ) : (
        <Consulta
          key={revision}
          api={api}
          usuarioId={usuarioId}
          nombre={nombre}
          onCambiarRol={onCambiarRol}
          onCerrarSesion={onCerrarSesion}
          elegir={(noche) => elegir({ usuarioId, nocheId: noche.id, edicionId: noche.edicion.id })}
        />
      )}
    </div>
  );
}
