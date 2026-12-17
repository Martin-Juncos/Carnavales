// Controles de campo del Comisario: conteo de integrantes, registro rápido
// de incidentes, ampliaciones e historial filtrado por comparsa y estado.
// No inventa sanciones ni completa datos: solo envía lo que se registra.

import { useState } from "react";
import { historial } from "./jornada-local.js";
import { EstadoVacio, Icono } from "./Icono.jsx";
import styles from "./Comisario.module.css";

const grupos = {
  total: "Total",
  bailarines: "Bailarines",
  menores: "Bailarines de 4 a 11 años",
  ritmistas: "Ritmistas",
  mayores11: "Mayores de 11 entre ritmistas",
};
const resumenGrupos = {
  total: "Total",
  bailarines: "Bailarines",
  menores: "Menores de 4 a 11",
  ritmistas: "Ritmistas",
  mayores11: "Mayores de 11",
};
const campos = {
  participantes: "Participantes involucrados",
  evidencia: "Referencia de evidencia",
  servicio: "Comunicación al servicio técnico",
  coc: "Comunicación a la COC",
  descargo: "Descargo",
  resolucion: "Resolución de la COC",
};
const fecha = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Cordoba",
  dateStyle: "short",
  timeStyle: "medium",
});
const hora = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Cordoba",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function diferencia(valor) {
  if (valor == null) return "—";
  return valor < 0 ? `−${-valor}` : valor > 0 ? `+${valor}` : "0";
}

function borradorVacio() {
  return { valores: {}, lista: false, notas: "" };
}

export function Conteo({
  datos,
  pasada,
  limites,
  soloLectura = false,
  conflicto = false,
  registrar,
  borrador = borradorVacio(),
  onCambiarBorrador = () => {},
}) {
  const [abierto, abrir] = useState(false);
  const [error, avisar] = useState("");
  const items = datos?.items ?? [];
  const ultimo = items.findLast((item) => item.tipo === "CONTEO") ?? null;
  const bloqueado = soloLectura || conflicto;

  function cambiarValor(clave, valor) {
    onCambiarBorrador({
      ...borrador,
      valores: { ...(borrador.valores ?? {}), [clave]: valor },
    });
  }

  function enviar(evento) {
    evento.preventDefault();
    const datosControl = { listaConsultada: Boolean(borrador.lista) };
    for (const columna of ["declarado", "observado"]) {
      const grupo = Object.fromEntries(
        Object.keys(grupos).map((clave) => [clave, Number(borrador.valores?.[`${clave}-${columna}`])]),
      );
      if (
        grupo.bailarines + grupo.ritmistas > grupo.total
        || grupo.menores > grupo.bailarines
        || grupo.mayores11 > grupo.ritmistas
      ) {
        avisar(
          `Revisá el grupo ${columna}: los subgrupos no pueden superar su grupo ni la suma de bailarines y ritmistas superar el total.`,
        );
        return;
      }
      datosControl[columna] = grupo;
    }
    const notas = (borrador.notas ?? "").trim();
    if (notas) datosControl.observaciones = notas;
    avisar("");
    const ok = registrar("CONTEO", datosControl);
    if (ok) {
      abrir(false);
      onCambiarBorrador(borradorVacio());
    }
  }

  return (
    <section className={styles.card} aria-label="Conteo de integrantes">
      <div className={styles.cardHead}>
        <h2 className={styles.cardTitle}>
          <Icono nombre="integrantes" />
          <span>Conteo de integrantes</span>
        </h2>
        {ultimo && <span className={`${styles.tag} ${styles.tagOk}`}>Conteo registrado</span>}
      </div>

      {!abierto && !ultimo && (
        <EstadoVacio
          tipo="marcas"
          titulo="Aún no hay conteo registrado"
          texto="Se registra durante el desfile, desde el pitido de salida hasta el ingreso del último integrante."
          compacto
        />
      )}

      {!abierto && ultimo && (
        <>
          <div className={styles.countGrid}>
            {Object.entries(grupos).map(([clave, nombre]) => {
              const declarado = ultimo.datos?.declarado?.[clave] ?? 0;
              const observado = ultimo.datos?.observado?.[clave] ?? 0;
              const dif = observado - declarado;
              return (
                <div
                  key={clave}
                  className={`${styles.countRow} ${dif !== 0 ? styles.countRowDiff : ""}`}
                >
                  <span>{resumenGrupos[clave] ?? nombre}</span>
                  <span className={styles.countVals}>
                    <b>{observado}</b>
                    <small>de {declarado}</small>
                  </span>
                </div>
              );
            })}
          </div>
          <p className={styles.hint}>
            Observado vs. declarado. La diferencia es informativa y no genera sanciones.
            {" "}
            Lista de buena fe: {ultimo.datos?.listaConsultada ? "consultada" : "sin consultar"}.
          </p>
          {!!ultimo.alertas?.length && (
            <p className={styles.hint} role="status">
              Revisar composición: {ultimo.alertas.map((clave) => grupos[clave] ?? clave).join(", ")}.
              Sin sanción automática.
            </p>
          )}
          {ultimo.datos?.observaciones && (
            <p className={styles.hint}>{ultimo.datos.observaciones}</p>
          )}
        </>
      )}

      {abierto && (
        <form onSubmit={enviar}>
          <p className={styles.hint}>
            Contá desde el pitido de salida hasta el ingreso del último integrante. Incluí al
            grupo musical en batería.
          </p>
          <div className={`${styles.countTable} ${styles.countTableHead}`}>
            <span>Grupo</span>
            <span>Declarado</span>
            <span>Observado</span>
            <span>Dif.</span>
          </div>
          {Object.entries(grupos).map(([clave, nombre]) => {
            const a = borrador.valores?.[`${clave}-declarado`];
            const b = borrador.valores?.[`${clave}-observado`];
            return (
              <div key={clave} className={styles.countTable}>
                <span>
                  {nombre}
                  {limites && (
                    <small>
                      {clave === "menores" ? "Máximo" : "Mínimo"}: {limites[clave]}
                    </small>
                  )}
                </span>
                {["declarado", "observado"].map((columna) => {
                  const id = `${clave}-${columna}`;
                  return (
                    <input
                      key={id}
                      id={id}
                      name={id}
                      aria-label={`${nombre} ${columna}`}
                      required
                      type="number"
                      min="0"
                      step="1"
                      inputMode="numeric"
                      value={borrador.valores?.[id] ?? ""}
                      onChange={(evento) => cambiarValor(id, evento.target.value)}
                    />
                  );
                })}
                <strong>{a !== undefined && b !== undefined && a !== "" && b !== "" ? diferencia(Number(b) - Number(a)) : "—"}</strong>
              </div>
            );
          })}
          <label className={styles.checkboxLabel}>
            <input
              name="lista"
              type="checkbox"
              checked={Boolean(borrador.lista)}
              onChange={(evento) => onCambiarBorrador({ ...borrador, lista: evento.target.checked })}
            />
            Consulté la lista de buena fe
          </label>
          <label className={styles.fieldLabel}>
            Observaciones
            <textarea
              className={styles.textarea}
              name="notas"
              maxLength={2000}
              value={borrador.notas ?? ""}
              onChange={(evento) => onCambiarBorrador({ ...borrador, notas: evento.target.value })}
            />
          </label>
          {error && <p role="alert" className={styles.tagDanger}>{error}</p>}
          <div className={`${styles.formActions} ${styles.hintTop}`}>
            <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`}>
              Registrar conteo
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSecondary}`}
              onClick={() => { abrir(false); avisar(""); }}
            >
              Cancelar
            </button>
          </div>
        </form>
      )}

      {!abierto && (
        <>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSecondary} ${styles.btnBlock} ${ultimo ? styles.hintTop : ""}`}
            disabled={bloqueado || !pasada}
            onClick={() => { avisar(""); abrir(true); }}
          >
            Registrar conteo
          </button>
          {!pasada && <p className={`${styles.hint} ${styles.hintTop}`}>Disponible cuando ingrese la comparsa.</p>}
        </>
      )}
    </section>
  );
}

export function FormularioIncidente({
  origen = null,
  etiqueta = "",
  permitirAmbito = false,
  pasadas = [],
  ambito = null,
  onCambiarAmbito = () => {},
  registrar,
  onCancelar,
  onExito,
}) {
  const [error, avisar] = useState("");

  function enviar(evento) {
    evento.preventDefault();
    const formulario = new FormData(evento.currentTarget);
    const datos = {};
    for (const clave of Object.keys(campos)) {
      const valor = String(formulario.get(clave) ?? "").trim();
      if (valor) datos[clave] = valor;
    }
    if (origen) {
      if (!Object.keys(datos).length) {
        avisar("Completá al menos un dato para ampliar el incidente.");
        return;
      }
      datos.incidenteId = origen.operationId;
    } else {
      datos.descripcion = String(formulario.get("descripcion") ?? "").trim();
      if (!datos.descripcion) {
        avisar("Describí lo ocurrido.");
        return;
      }
    }
    const momento = formulario.get("momento");
    const instante = momento ? new Date(`${momento}-03:00`) : new Date();
    if (!Number.isFinite(instante.getTime())) {
      avisar("Revisá la fecha y la hora del hecho.");
      return;
    }
    avisar("");
    const ok = registrar(
      origen ? "AMPLIACION" : "INCIDENTE",
      datos,
      instante.toISOString(),
      origen ? origen.ambitoId : ambito,
    );
    if (!ok) {
      avisar("No se pudo guardar el registro en el dispositivo. Revisá el estado de la jornada.");
      return;
    }
    evento.currentTarget.reset();
    onExito?.();
  }

  return (
    <form className={styles.formCard} onSubmit={enviar}>
      <h4>
        {origen
          ? `Ampliar: ${origen.datos.descripcion}`
          : `Nuevo incidente${etiqueta ? ` · ${etiqueta}` : ""}`}
      </h4>
      {permitirAmbito && !origen && (
        <label className={styles.fieldLabel}>
          Ámbito
          <select
            className={styles.select}
            aria-label="Ámbito del incidente"
            value={ambito ?? ""}
            onChange={(evento) => onCambiarAmbito(evento.target.value || null)}
          >
            <option value="">Jornada general</option>
            {pasadas.map((pasada) => (
              <option key={pasada.id} value={pasada.id}>
                {pasada.comparsa}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className={styles.fieldLabel}>
        Momento en Goya (vacío: hora actual)
        <input className={styles.input} type="datetime-local" name="momento" />
      </label>
      {!origen && (
        <label className={styles.fieldLabel}>
          Descripción
          <textarea className={styles.textarea} required name="descripcion" maxLength={2000} />
        </label>
      )}
      <div className={styles.formGrid}>
        {Object.entries(campos).map(([clave, nombre]) => (
          <label key={clave}>
            {nombre}
            <textarea className={styles.textarea} name={clave} maxLength={2000} />
          </label>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className={styles.formActions}>
        <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`}>
          {origen ? "Guardar ampliación" : "Registrar incidente"}
        </button>
        {origen && onCancelar && (
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSecondary}`}
            onClick={onCancelar}
          >
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}

const RAPIDOS = [
  { id: "sonido", etiqueta: "Sonido", icono: "sonido" },
  { id: "demora", etiqueta: "Demora", icono: "reloj" },
  { id: "integrantes", etiqueta: "Integrantes", icono: "integrantes" },
  { id: "orden", etiqueta: "Orden", icono: "orden" },
  { id: "otro", etiqueta: "Otro", icono: "otro" },
];

export function RegistroRapido({
  pasada,
  soloLectura = false,
  conflicto = false,
  registrar,
}) {
  const [formulario, setFormulario] = useState(null);
  const bloqueado = soloLectura || conflicto;

  return (
    <section className={styles.card} aria-label="Registro rápido de incidentes">
      <div className={styles.cardHead}>
        <h2 className={styles.cardTitle}>
          <Icono nombre="incidentes" />
          <span>Registro rápido</span>
        </h2>
      </div>
      <div className={styles.quickGrid}>
        {RAPIDOS.map((rapido) => (
          <button
            key={rapido.id}
            type="button"
            className={`${styles.quickBtn} ${rapido.id === "otro" ? styles.quickBtnWide : ""}`}
            disabled={bloqueado}
            onClick={() => setFormulario({ ...rapido, clave: crypto.randomUUID?.() ?? rapido.id })}
          >
            <Icono nombre={rapido.icono} clase={styles.iconSm} />
            <span>{rapido.etiqueta}</span>
          </button>
        ))}
      </div>
      <p className={`${styles.hint} ${styles.hintTop}`}>
        Se guarda en el dispositivo y se envía al sincronizar. No aplica sanciones.
      </p>
      {formulario && !bloqueado && (
        <FormularioIncidente
          key={formulario.clave}
          etiqueta={`${pasada.comparsa} · ${formulario.etiqueta}`}
          registrar={(tipo, datos, observadaEn) => registrar(tipo, datos, observadaEn, pasada.id)}
          onCancelar={() => setFormulario(null)}
        />
      )}
    </section>
  );
}

function comparsaDeIncidente(incidente) {
  return incidente.ambitoId ? incidente.ambitoNombre : "Jornada general";
}

function recolectarIncidentes(copia, pasadas) {
  const ambitos = [
    { id: null, nombre: "Jornada general", items: historial(copia, "items", null).items },
    ...pasadas.map((pasada) => ({
      id: pasada.id,
      nombre: pasada.comparsa,
      items: historial(copia, "items", pasada.id).items,
    })),
  ];
  const incidentes = [];
  for (const ambito of ambitos) {
    const ampliaciones = ambito.items.filter((item) => item.tipo === "AMPLIACION");
    for (const item of ambito.items) {
      if (item.tipo !== "INCIDENTE") continue;
      const relacionadas = ampliaciones.filter(
        (ampliacion) => ampliacion.datos.incidenteId === item.operationId,
      );
      incidentes.push({
        ...item,
        ambitoId: ambito.id,
        ambitoNombre: ambito.nombre,
        ampliaciones: relacionadas,
        resuelto: relacionadas.some((ampliacion) => Boolean(ampliacion.datos.resolucion?.trim())),
      });
    }
  }
  return incidentes.sort((a, b) => Date.parse(b.observadaEn) - Date.parse(a.observadaEn));
}

function DetalleIncidente({ datos }) {
  return (
    <>
      {Object.entries(campos).map(([clave, nombre]) =>
        datos[clave] ? (
          <p key={clave} className={styles.incDetail}>
            {nombre}: {datos[clave]}
          </p>
        ) : null,
      )}
    </>
  );
}

export function Incidentes({
  jornada,
  copia,
  pasadas,
  soloLectura = false,
  conflicto = false,
  registrar,
  onIrAComparsa,
}) {
  const [filtroComp, setFiltroComp] = useState("todas");
  const [filtroEstado, setFiltroEstado] = useState("todos");
  const [formulario, setFormulario] = useState(null);
  const [errorScope, avisarScope] = useState("");

  const todos = recolectarIncidentes(copia, pasadas);
  const bloqueado = soloLectura || conflicto;
  const filtrados = todos.filter((incidente) => {
    const cumpleComp = filtroComp === "todas"
      || (filtroComp === "general" && incidente.ambitoId === null)
      || incidente.ambitoId === filtroComp;
    const cumpleEstado = filtroEstado === "todos"
      || (filtroEstado === "resueltos" && incidente.resuelto)
      || (filtroEstado === "sin_resolver" && !incidente.resuelto);
    return cumpleComp && cumpleEstado;
  });

  function cerrarFormulario() {
    setFormulario(null);
    avisarScope("");
  }

  function registrarIncidente(tipo, datos, observadaEn, pasadaId) {
    if (tipo === "INCIDENTE" && pasadaId && !pasadas.some((pasada) => pasada.id === pasadaId)) {
      avisarScope("La comparsa elegida ya no está disponible en esta jornada.");
      return false;
    }
    return registrar(tipo, datos, observadaEn, pasadaId ?? null);
  }

  const abrirNuevo = !bloqueado
    ? (
      <button
        type="button"
        className={`${styles.btn} ${styles.btnPrimary}`}
        disabled={bloqueado}
        onClick={() => {
          avisarScope("");
          setFormulario({ modo: "nuevo", ambito: null });
        }}
      >
        <Icono nombre="mas" clase={styles.iconSm} />
        Registrar incidente
      </button>
    )
    : (
      <button type="button" className={`${styles.btn} ${styles.btnPrimary}`} disabled>
        <Icono nombre="mas" clase={styles.iconSm} />
        Registrar incidente
      </button>
    );

  return (
    <>
      <div className={styles.secHead}>
        <div>
          <h1 className={styles.secTitle}>Incidentes · {jornada.nombre}</h1>
          <p className={styles.secSub}>
            {filtrados.length} de {todos.length} registros · {soloLectura ? "solo consulta" : "historial de la jornada"}
          </p>
        </div>
        <div className={styles.secActions}>
          {formulario?.modo === "nuevo" ? null : abrirNuevo}
        </div>
      </div>

      <div className={styles.secStack}>
        {formulario?.modo === "nuevo" && (
          <div className={styles.card}>
            <FormularioIncidente
              permitirAmbito
              pasadas={pasadas}
              ambito={formulario.ambito}
              onCambiarAmbito={(ambito) => setFormulario({ ...formulario, ambito })}
              registrar={registrarIncidente}
              onCancelar={cerrarFormulario}
              onExito={cerrarFormulario}
            />
            {errorScope && <p role="alert">{errorScope}</p>}
          </div>
        )}

        {todos.length === 0 ? (
          <div className={styles.card}>
            <EstadoVacio
              tipo="incidentes"
              titulo="No hay incidentes registrados"
              texto="Cuando se registre un incidente en la jornada, va a aparecer acá con su comparsa, tipo y estado."
            />
          </div>
        ) : (
          <>
            <div className={styles.filters}>
              <label>
                <span className={styles.filterLabel}>Comparsa</span>
                <span className={styles.selectWrap}>
                  <select
                    className={styles.select}
                    aria-label="Filtrar por comparsa"
                    value={filtroComp}
                    onChange={(evento) => setFiltroComp(evento.target.value)}
                  >
                    <option value="todas">Todas las comparsas</option>
                    <option value="general">Jornada general</option>
                    {pasadas.map((pasada) => (
                      <option key={pasada.id} value={pasada.id}>{pasada.comparsa}</option>
                    ))}
                  </select>
                  <Icono nombre="chevron" clase={styles.iconSm} />
                </span>
              </label>
              <label>
                <span className={styles.filterLabel}>Estado</span>
                <span className={styles.selectWrap}>
                  <select
                    className={styles.select}
                    aria-label="Filtrar por estado"
                    value={filtroEstado}
                    onChange={(evento) => setFiltroEstado(evento.target.value)}
                  >
                    <option value="todos">Todos los estados</option>
                    <option value="sin_resolver">Sin resolver</option>
                    <option value="resueltos">Resueltos</option>
                  </select>
                  <Icono nombre="chevron" clase={styles.iconSm} />
                </span>
              </label>
            </div>

            {filtrados.length === 0 ? (
              <div className={styles.card}>
                <EstadoVacio
                  tipo="buscar"
                  titulo="No hay incidentes con estos filtros"
                  texto="Probá con otra comparsa u otro estado, o elegí “Todas las comparsas” y “Todos los estados”."
                />
              </div>
            ) : (
              <div className={styles.incList}>
                {filtrados.map((incidente) => {
                  const ampliando = formulario?.modo === "ampliar"
                    && formulario.origen.operationId === incidente.operationId
                    && formulario.origen.ambitoId === incidente.ambitoId;
                  return (
                    <article key={`${incidente.ambitoId ?? "general"}:${incidente.operationId}`} className={`${styles.card} ${styles.incCard}`}>
                      <div className={styles.incTop}>
                        <span className={styles.incHora}>
                          <Icono nombre="reloj" clase={styles.iconSm} />
                          {hora.format(new Date(incidente.observadaEn))} h
                        </span>
                        <span className={styles.incComparsa}>{comparsaDeIncidente(incidente)}</span>
                        <span className={styles.incTags}>
                          <span className={`${styles.tag} ${styles.tagAccent}`}>Incidente</span>
                          <span className={`${styles.tag} ${incidente.resuelto ? styles.tagOk : styles.tagDanger}`}>
                            {incidente.resuelto ? "Resuelto" : "Sin resolver"}
                          </span>
                          {incidente.pendiente && (
                            <span className={`${styles.tag} ${styles.tagWarn}`}>Pendiente de envío</span>
                          )}
                        </span>
                      </div>
                      <p className={styles.incDesc}>{incidente.datos.descripcion}</p>
                      <DetalleIncidente datos={incidente.datos} />
                      {incidente.ampliaciones.length > 0 && (
                        <div className={styles.incAmpliaciones}>
                          {incidente.ampliaciones.map((ampliacion) => (
                            <div key={ampliacion.operationId} className={styles.incAmpliacion}>
                              <strong>
                                Ampliación · {fecha.format(new Date(ampliacion.observadaEn))}
                                {ampliacion.pendiente ? " · Pendiente de envío" : ""}
                              </strong>
                              <DetalleIncidente datos={ampliacion.datos} />
                            </div>
                          ))}
                        </div>
                      )}
                      {!bloqueado && !ampliando && formulario?.modo !== "ampliar" && (
                        <div className={styles.formActions}>
                          <button
                            type="button"
                            className={`${styles.btn} ${styles.btnSecondary} ${styles.btnCompact}`}
                            onClick={() => {
                              avisarScope("");
                              setFormulario({
                                modo: "ampliar",
                                origen: incidente,
                                pasadaId: incidente.ambitoId,
                              });
                            }}
                          >
                            Agregar información
                          </button>
                          {incidente.ambitoId && onIrAComparsa && (
                            <button
                              type="button"
                              className={styles.linkBtn}
                              onClick={() => onIrAComparsa(incidente.ambitoId)}
                            >
                              Ir a la comparsa
                              <Icono nombre="chevronDer" clase={styles.iconSm} />
                            </button>
                          )}
                        </div>
                      )}
                      {ampliando && (
                        <FormularioIncidente
                          origen={incidente}
                          registrar={(tipo, datos, observadaEn) => registrarIncidente(tipo, datos, observadaEn, incidente.ambitoId)}
                          onCancelar={cerrarFormulario}
                          onExito={cerrarFormulario}
                        />
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
