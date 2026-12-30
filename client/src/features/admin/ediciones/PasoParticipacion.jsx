import { useEffect, useRef, useState } from "react";
import { Modal } from "../../../components/Modal/Modal.jsx";
import { Button } from "../../../components/Button/Button.jsx";
import { esGoyaV23 } from "../../../shared/version-reglas.js";
import {
  aceptaNominacion, claveParticipacion, cupoNominados, filasPorComparsaRubro, jerarquiaRubros, nombreSujeto,
  nominacionesPersona, participacionDesdePlanilla, sujetosDelTipo,
} from "./participacion.js";
import styles from "./PasoParticipacion.module.css";
import { Sustituciones } from "./Sustituciones.jsx";

const RUBROS_GRUPO_MINIMO_5 = new Set(["comision_de_frente", "evolucion_de_grupos", "mejor_grupo"]);
const MAX_NOMINACIONES_PERSONA_V23 = 3;

function resultado(res) {
  if (!res.ok) {
    const mensajes = {
      nominados_comparsa_excedidos: "La comparsa alcanzó el máximo de nominados del rubro.",
      nominados_excedidos: "El rubro alcanzó su máximo de nominados.",
      nominaciones_persona_excedidas: "La persona alcanzó el máximo de 3 nominaciones en rubros distintos.",
      cantidad_integrantes_invalida: "La cantidad de integrantes no es válida para este tipo de sujeto o competencia.",
      datos_personales_no_permitidos: "El padrón solo registra participantes evaluados, sin DNI ni fecha de nacimiento.",
      rubro_premio_derivado: "Primera y Segunda Princesa son puestos derivados de Reina del Carnaval y no llevan filas propias.",
      fila_existente: "Ese sujeto ya está nominado en esta especialidad.",
    };
    throw new Error(mensajes[res.cuerpo?.error] ?? res.cuerpo?.mensaje ?? "No se pudo completar la operación.");
  }
  return res.cuerpo;
}

async function cargarDatos(api, id, version, comparsaId, signal) {
  const [sujetos, participantes, rubros, filas] = await Promise.all([
    api.listarSujetosComparsa(id, comparsaId, signal),
    api.listarParticipantes(id, { comparsaId, signal }),
    api.listarRubros(id, version, signal),
    api.listarPlanillaVersion(id, version, signal),
  ].map(async solicitud => resultado(await solicitud).items));
  return { participantes, rubros, filas, sujetos: sujetos.filter(s => s.activo !== false && s.tipoSujeto !== "COMPARSA") };
}

export function PasoParticipacion({ edicion, versionActiva, api, soloLectura, especialidades = [], categorias = [], comparsa, alActualizar, revision, alCerrar, guardando, children }) {
  const id = edicion.id;
  const version = versionActiva?.id;
  const editable = !soloLectura && versionActiva?.estado === "BORRADOR";
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [recarga, setRecarga] = useState(0);
  const [ocupado, setOcupado] = useState(true);
  const [confirmacion, setConfirmacion] = useState(null);
  const panel = useRef(null);

  useEffect(() => {
    if (mensaje || error) panel.current.scrollTop = 0;
  }, [mensaje, error]);

  useEffect(() => {
    if (!version) return;
    const control = new AbortController();
    cargarDatos(api, id, version, comparsa.id, control.signal).then(nuevos => {
      if (!control.signal.aborted) setDatos(nuevos);
    }).catch(() => {
      if (!control.signal.aborted) {
        setDatos(null);
        setError("No se pudo cargar la participación. Revisá la conexión.");
      }
    }).finally(() => {
      if (!control.signal.aborted) setOcupado(false);
    });
    return () => control.abort();
  }, [api, id, version, recarga, comparsa.id, revision]);

  async function ejecutar(accion) {
    if (!editable || ocupado) return false;
    setOcupado(true);
    setError("");
    setMensaje("");
    try {
      setMensaje(await accion());
      alActualizar?.();
      return true;
    } catch (e) {
      setError(e.message || "Revisá la conexión y volvé a intentar.");
      return false;
    } finally {
      setConfirmacion(null);
      setRecarga(n => n + 1);
    }
  }

  const { participantes = [], rubros = [], filas = [], sujetos } = datos ?? {};
  const { raices, hijosPorPadre } = jerarquiaRubros(rubros);
  const porClave = filasPorComparsaRubro(filas);
  const activas = participacionDesdePlanilla(filas);
  const nombres = new Map(especialidades.map(e => [e.id, e.nombre]));

  function alternar(propias, participa, nombre) {
    if (propias.length) {
      setConfirmacion({
        titulo: "Cambiar participación",
        detalle: `${comparsa.nombre} · ${nombre}: ¿${participa ? "excluir" : "incluir"} las ${propias.length} filas de la planilla base?`,
        accion: async () => {
          resultado(await api.guardarParticipacion(id, version, { filaIds: propias.map(f => f.id), excluida: participa }));
          return "Participación actualizada.";
        },
      });
      return;
    }
  }

  function quitar(fila) {
    setConfirmacion({
      titulo: "Quitar nominado",
      detalle: `¿Quitar a ${fila.sujetoNombre} de ${fila.rubroNombre} en ${fila.especialidadCodigo}?`,
      accion: async () => {
        resultado(await api.eliminarFilaPlanilla(id, version, fila.id));
        return "Nominado quitado.";
      },
    });
  }

  async function guardarCandidatura(cuerpo) {
    if (!editable || ocupado) return false;
    setOcupado(true);
    setError("");
    setMensaje("");
    try {
      const res = await api.registrarCandidatura(id, version, comparsa.id, cuerpo);
      if (!res.ok) {
        const mensaje = {
          nominados_comparsa_excedidos: "La comparsa alcanzó el cupo de esa competencia.",
          nominados_excedidos: "La competencia alcanzó el cupo total.",
          nominaciones_persona_excedidas: "La persona alcanzó el máximo de 3 nominaciones en rubros distintos.",
          cantidad_integrantes_invalida: "La cantidad de integrantes no es válida para este tipo de sujeto o competencia.",
          datos_personales_no_permitidos: "El padrón solo registra participantes evaluados, sin DNI ni fecha de nacimiento.",
          rubro_premio_derivado: "Primera y Segunda Princesa son puestos derivados de Reina del Carnaval y no llevan filas propias.",
          rubro_sin_especialidad: "Asigná una especialidad a la competencia en el paso de rubros.",
        }[res.cuerpo?.error] ?? res.cuerpo?.mensaje ?? "No se pudo guardar la fila.";
        throw new Error(mensaje);
      }
      setMensaje(
        cuerpo.rubroIds?.length
          ? `Fila guardada. Competencias: ${cuerpo.rubroIds.length}. Filas de planilla creadas: ${res.cuerpo.filasCreadas}.`
          : "Elemento guardado. Se incluirá automáticamente al sincronizar las planillas.",
      );
      alActualizar?.();
      setRecarga(n => n + 1);
      return true;
    } catch (e) {
      setError(e.message || "No se pudo guardar la fila. Revisá la conexión.");
      setOcupado(false);
      return false;
    }
  }

  const titulo = `${comparsa.nombre} — ${editable ? "Cargar participante" : "Participantes"}`;
  const bloquearCierre = guardando || (ocupado && Boolean(datos));
  return (
    <Modal size="drawer" dialogLabel={titulo} showCloseButton onClose={alCerrar} closeDisabled={bloquearCierre}
      title={<span className={styles.titulo} style={{ "--comparsa": comparsa.colorPrimario }}>
        {titulo}
        {editable && <small>Registrá cada persona, pareja, grupo o elemento una sola vez y marcá sus competencias.</small>}
      </span>}>
      <section ref={panel} className={styles.paso} aria-label="Participantes y competencias">
      {error && <p className={styles.mensajeError} role="alert">{error}</p>}
      {mensaje && <p className={styles.mensajeOk} role="status">{mensaje}</p>}
      {!version ? <p>La edición necesita una versión de reglamento.</p> : !datos && (ocupado ? <p>Cargando participación…</p> :
        <button type="button" onClick={() => { setOcupado(true); setError(""); setRecarga(n => n + 1); }}>Reintentar carga</button>)}
      {datos && (
        <div className={styles.comparsas}>
          {!raices.length && <p>Cargá primero las categorías y los rubros.</p>}
          {raices.length > 0 && (
            <CargadorCandidaturas
              edicion={edicion}
              categorias={categorias}
              alCerrar={alCerrar}
              guardando={guardando}
              alLimpiar={() => { setMensaje(""); setError(""); panel.current.scrollTop = 0; }}
              rubros={rubros}
              sujetos={sujetos}
              participantes={participantes}
              filas={filas}
              comparsaId={comparsa.id}
              comparsaNombre={comparsa.nombre}
              editable={editable}
              ocupado={ocupado}
              nombresEspecialidades={nombres}
              alGuardar={guardarCandidatura}
            />
          )}
          <details className={styles.legado}>
            <summary>Participación base y exclusiones (opcional)</summary>
            <p>Usá esta sección para revisar o excluir en bloque filas ya generadas.</p>
          <div className={styles.comparsa} key={comparsa.id}>
            {raices.map(rubro => {
              const clave = claveParticipacion(comparsa.id, rubro.id);
              const propias = porClave.get(clave) ?? [];
              const hijos = hijosPorPadre.get(rubro.id) ?? [];
              const hojas = hijos.length ? hijos : [rubro];
              const manuales = hojas.filter(aceptaNominacion);
              const participa = activas.has(clave);
              const cantidad = new Set(propias.filter(f => !f.excluida).map(f => f.sujetoId)).size;
              return (
                <section key={clave} className={styles.rubro} aria-label={`${rubro.nombre} en ${comparsa.nombre}`}>
                  <div className={styles.rubroCabecera}>
                    <label className={styles.participacion}>
                      <input type="checkbox" name={`participa_${rubro.id}`} checked={participa}
                        disabled={!editable || ocupado || !propias.length}
                        onChange={() => alternar(propias, participa, rubro.nombre)} />
                      Participa / No compite
                    </label>
                    <p className={styles.rubroNombre}>{rubro.nombre}</p>
                    <p className={styles.meta}>
                      {(rubro.cupoColectivoPorComparsa ?? rubro.nominadosMaximosPorComparsa)
                        ? `${cantidad}/${rubro.cupoColectivoPorComparsa ?? rubro.nominadosMaximosPorComparsa} ${rubro.cupoColectivoPorComparsa ? "colectivos" : "nominados"}`
                        : `${propias.filter(f => !f.excluida).length} filas activas`}
                      {!propias.length && !manuales.length && " · Pendiente de generación"}
                    </p>
                    {hijos.length > 0 && <p className={styles.subrubros}>Subrubros (se suman al padre): {hijos.map(h => h.nombre).join(", ")}</p>}
                  </div>
                  {participa && manuales.length > 0 && (
                    <div className={styles.rubroDetalle}>
                      {propias.length > 0 && <ul className={styles.nominados}>
                        {propias.map(f => <li key={f.id}>
                          <span>{f.sujetoNombre} · {f.rubroNombre} · {f.especialidadCodigo}{f.excluida && " (excluida)"}</span>
                          {editable && f.origen === "MANUAL" &&
                            <button type="button" aria-label={`Quitar a ${f.sujetoNombre} de ${f.rubroNombre}`} disabled={ocupado} onClick={() => quitar(f)}>Quitar</button>}
                        </li>)}
                      </ul>}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
          </details>
          {esGoyaV23(edicion) && <Sustituciones key={`${id}:${version}:${comparsa.id}`}
            api={api} edicionId={id} comparsa={comparsa} soloLectura={soloLectura}
            sujetos={sujetos} filas={filas} rubros={rubros} />}
          {sujetos.length > 0 && children}
        </div>
      )}
      {confirmacion && <Modal title={confirmacion.titulo} closeDisabled={ocupado} onClose={() => setConfirmacion(null)}
        footer={<>
          <Button variant="secondary" disabled={ocupado} onClick={() => setConfirmacion(null)}>Cancelar</Button>
          <Button disabled={ocupado || !editable} onClick={() => ejecutar(confirmacion.accion)}>{confirmacion.boton ?? "Confirmar"}</Button>
        </>}>
        <p>{confirmacion.detalle}</p>
      </Modal>}
    </section>
    </Modal>
  );
}

const TIPOS_UNICOS = new Set(["BATERIA", "BANDA_MUSICAL", "TEMA_INEDITO", "CARROZA_REINA"]);

function CargadorCandidaturas({
  edicion, rubros, sujetos, participantes, filas, comparsaId, comparsaNombre, editable,
  ocupado, nombresEspecialidades, alGuardar, categorias, alCerrar, alLimpiar, guardando,
}) {
  const v23 = esGoyaV23(edicion);
  const padres = new Set(rubros.map(r => r.padreId).filter(Boolean));
  const hojas = rubros.filter(r => !padres.has(r.id));
  const tipos = [...new Set(hojas.map(r => r.tipoSujeto).filter(t => t && t !== "COMPARSA"))];
  const [tipo, setTipo] = useState(tipos.includes("PERSONA") ? "PERSONA" : tipos[0]);
  const [pendiente, setPendiente] = useState(null);
  const porId = new Map(rubros.map(r => [r.id, r]));
  const trajes = new Set(hojas.filter(r => porId.get(r.padreId)?.reinaInfantil).map(r => r.id));
  const candidata = filas.find(f => f.comparsaId === comparsaId && !f.excluida && trajes.has(f.rubroId));
  const [modo, setModo] = useState("nuevo");
  const [sujetoExistente, setSujetoExistente] = useState("");
  const [participanteExistente, setParticipanteExistente] = useState("");
  const [personaParaTraje, setPersonaParaTraje] = useState("");
  const [nombreTexto, setNombreTexto] = useState("");
  const [representacionTexto, setRepresentacionTexto] = useState("");
  const [cantidadGrupo, setCantidadGrupo] = useState("5");
  const [error, setError] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState("Todos");
  const [seleccion, setSeleccion] = useState([]);
  const categoriasPorId = new Map(categorias.map(c => [c.id, c.nombre]));
  const sujetosDeTipo = sujetosDelTipo(sujetos, tipo);
  const personasComparsa = sujetosDelTipo(sujetos, "PERSONA");
  const duplicadoUnico = modo === "nuevo" && TIPOS_UNICOS.has(tipo) && sujetosDeTipo.length > 0;
  const hojasDeTipo = hojas.filter(r => r.tipoSujeto === tipo);
  const nominables = hojasDeTipo.filter(aceptaNominacion);
  const visibles = nominables.filter(r => {
    const padre = porId.get(r.padreId);
    const nombre = `${padre?.nombre ?? ""} ${r.nombre}`;
    const categoria = categoriasPorId.get(r.categoriaId ?? padre?.categoriaId);
    const infantil = Boolean(padre?.reinaInfantil || r.reinaInfantil || /infantil/i.test(`${categoria} ${nombre}`));
    return (filtro === "Todos" || infantil === (filtro === "Infantiles"))
      && normalizar(nombre).includes(normalizar(busqueda));
  });
  const automaticos = hojasDeTipo.filter(r => !aceptaNominacion(r));
  const participantesUsados = new Set(sujetos.filter(s => s.participanteId).map(s => s.participanteId));
  const participantesLibres = participantes.filter(p => p.activo !== false && !participantesUsados.has(p.id));
  const rubrosActualesPersona = v23 && tipo === "PERSONA" && modo === "existente" && sujetoExistente
    ? nominacionesPersona({ filas, sujetoId: sujetoExistente })
    : 0;
  const totalNominacionesPersona = rubrosActualesPersona + seleccion.length;
  const topePersonaAlcanzado = v23 && tipo === "PERSONA" && totalNominacionesPersona >= MAX_NOMINACIONES_PERSONA_V23;
  const filasPorSujeto = new Map();
  for (const fila of filas.filter(f => f.comparsaId === comparsaId)) {
    if (!filasPorSujeto.has(fila.sujetoId)) filasPorSujeto.set(fila.sujetoId, []);
    filasPorSujeto.get(fila.sujetoId).push(fila);
  }

  async function enviar(evento) {
    evento.preventDefault();
    if (duplicadoUnico) {
      return setError(`Esta comparsa ya tiene ${etiquetaTipo(tipo).toLowerCase()} cargado. Editá o quitá el existente antes de agregar otro.`);
    }
    const form = evento.currentTarget;
    const datos = new FormData(form);
    const rubroIds = seleccion;
    if (modo === "existente" && !sujetoExistente) return setError("Seleccioná un sujeto existente.");
    if (modo === "existente" && !rubroIds.length) return setError("Marcá al menos una competencia nueva.");
    if (modo === "nuevo" && !automaticos.length && !rubroIds.length) {
      return setError("Marcá al menos una competencia para esta fila.");
    }
    if (tipo === "PERSONA" && modo === "nuevo" && !participanteExistente
        && !String(datos.get("nombreCompleto") ?? "").trim()) return setError("Escribí el nombre de la persona.");
    if (tipo !== "PERSONA" && modo === "nuevo" && !String(datos.get("nombre") ?? "").trim()) {
      return setError(tipo === "PAREJA" && !v23 ? "Escribí los nombres de ambos integrantes." : "Escribí el nombre del sujeto.");
    }

    if (tipo === "PAREJA" && modo === "nuevo" && !v23 && !datos.get("segundo")?.trim()) {
      return setError("Escribí el nombre del segundo integrante.");
    }
    let cantidadGrupoNum = null;
    if (v23 && tipo === "GRUPO" && modo === "nuevo") {
      cantidadGrupoNum = Number(cantidadGrupo);
      if (!Number.isInteger(cantidadGrupoNum) || cantidadGrupoNum < 2 || cantidadGrupoNum > 500) {
        return setError("Indicá una cantidad entera de integrantes entre 2 y 500.");
      }
      const requiereMinimo5 = rubroIds.some((id) => RUBROS_GRUPO_MINIMO_5.has(porId.get(id)?.codigo));
      if (requiereMinimo5 && cantidadGrupoNum < 5) {
        return setError("Comisión de Frente y los grupos de pasistas requieren al menos 5 integrantes.");
      }
    }
    const sujeto = modo === "existente"
      ? { sujetoId: sujetoExistente }
      : tipo === "PERSONA"
        ? participanteExistente
          ? { tipoSujeto: tipo, participanteId: participanteExistente }
          : { tipoSujeto: tipo, nombreCompleto: String(datos.get("nombreCompleto")).trim(), esMenor: datos.has("esMenor") }
        : {
          tipoSujeto: tipo,
          nombre: tipo === "PAREJA" && !v23
            ? `${datos.get("nombre").trim()} y ${datos.get("segundo").trim()}`
            : datos.get("nombre").trim(),
          representacion: String(datos.get("representacion") ?? "").trim() || null,
          ...(v23 && tipo === "PAREJA" ? { cantidadIntegrantes: 2 } : {}),
          ...(v23 && tipo === "GRUPO" ? { cantidadIntegrantes: cantidadGrupoNum } : {}),
          ...(!v23 && tipo === "GRUPO" ? {
            integrantes: String(datos.get("integrantes") ?? "").split(/\r?\n/).map(n => n.trim()).filter(Boolean),
          } : {}),
        };
    if (tipo === "PERSONA" && datos.get("representacion")?.trim()) sujeto.representacion = datos.get("representacion").trim();
    setError("");
    if (modo === "existente") {
      setPendiente({ form, sujeto, rubroIds });
      return;
    }
    await guardar(form, sujeto, rubroIds);
  }

  async function guardar(form, sujeto, rubroIds) {
    const guardada = await alGuardar({ sujeto, rubroIds });
    setPendiente(null);
    if (guardada) limpiar(form, { conservarFiltro: true });
  }

  function limpiar(form, { conservarFiltro = false } = {}) {
    form.reset();
    setModo("nuevo");
    setSujetoExistente("");
    setParticipanteExistente("");
    setPersonaParaTraje("");
    setNombreTexto("");
    setRepresentacionTexto("");
    setCantidadGrupo("5");
    setError("");
    setSeleccion([]);
    setBusqueda("");
    if (!conservarFiltro) setFiltro("Todos");
  }

  return (
    <section className={styles.carga} aria-label={`Carga de participantes de ${comparsaNombre}`}>
      {!tipos.length && <p>Los rubros de comparsa se generan en Planilla y apertura. Configurá los demás tipos en Categorías y rubros.</p>}
      {v23 && (
        <p className={styles.avisoUnico}>
          Solo se registran participantes evaluados (sin DNI ni fecha de nacimiento).
          La lista de buena fe, las edades (infantiles 4–11, Reina mayor de 18) y las incompatibilidades de Mejor Pareja se verifican externamente.
          Primera y Segunda Princesa son puestos derivados de Reina del Carnaval y no llevan filas propias.
        </p>
      )}
      {editable && tipo && <form key={`${tipo}:${modo}`} className={styles.formularioCandidatura} onSubmit={enviar} aria-busy={ocupado}>
        <h4><span>1</span>Datos básicos</h4>
        <div className={styles.formCabecera}>
          <label>Tipo
            <select name="tipo" value={tipo} disabled={ocupado} onChange={e => { setTipo(e.target.value); limpiar(e.target.form); }}>
              {tipos.map(t => <option key={t} value={t}>{etiquetaTipo(t)}</option>)}
            </select>
          </label>
          {sujetosDeTipo.length > 0 && nominables.length > 0 && <label>Fila
            <select name="modo" value={modo} disabled={!editable || ocupado} onChange={e => { setModo(e.target.value); setSeleccion([]); setError(""); }}>
              <option value="nuevo">Agregar nuevo</option>
              <option value="existente">Agregar competencias a uno cargado</option>
            </select>
          </label>}
        {modo === "existente" ? (
          <label>Sujeto
            <select name="sujetoExistente" value={sujetoExistente} disabled={ocupado} onChange={e => { setSujetoExistente(e.target.value); setSeleccion([]); }}>
              <option value="">Seleccionar…</option>
              {sujetosDeTipo.map(s => <option key={s.id} value={s.id}>{nombreSujeto(s)}</option>)}
            </select>
          </label>
        ) : tipo === "PERSONA" ? (
          <>
            <label>Persona ya cargada (opcional)
              <select name="participanteExistente" value={participanteExistente} disabled={ocupado} onChange={e => setParticipanteExistente(e.target.value)}>
                <option value="">Escribir nombre nuevo</option>
                {participantesLibres.map(p => <option key={p.id} value={p.id}>{p.nombreCompleto}</option>)}
              </select>
            </label>
            <div className={styles.datosPersona}>
              {!participanteExistente && <label><span>Nombre completo</span><input required placeholder="Ej. Sofía Gómez" name="nombreCompleto" autoComplete="off" disabled={ocupado} /></label>}
              {!participanteExistente && <label className={styles.casillaMenor}><input type="checkbox" name="esMenor" disabled={ocupado} /> Es menor</label>}
              <label className={styles.campoAncho}>Representa / observaciones
                <textarea name="representacion" rows={3} maxLength={1000} placeholder="Ej. Diosa del río / alegoría principal" autoComplete="off" disabled={ocupado} />
              </label>
            </div>
          </>
        ) : (
          <>
            {tipo === "TRAJE" && personasComparsa.length > 0 && (
              <label>Tomar datos de una persona cargada (opcional)
                <select
                  name="personaParaTraje"
                  value={personaParaTraje}
                  disabled={ocupado}
                  onChange={e => {
                    const idSeleccionado = e.target.value;
                    setPersonaParaTraje(idSeleccionado);
                    const elegida = personasComparsa.find(p => p.id === idSeleccionado);
                    if (elegida) {
                      setNombreTexto(nombreSujeto(elegida));
                      setRepresentacionTexto(elegida.representacion ?? "");
                    }
                  }}
                >
                  <option value="">Escribir nombre manual</option>
                  {personasComparsa.map(p => <option key={p.id} value={p.id}>{nombreSujeto(p)}</option>)}
                </select>
              </label>
            )}
            <label>{tipo === "PAREJA" ? (v23 ? "Nombre de la pareja" : "Primer integrante") : tipo === "GRUPO" && v23 ? "Nombre del grupo" : "Nombre"}
              <input
                name="nombre"
                autoComplete="off"
                value={nombreTexto}
                onChange={e => setNombreTexto(e.target.value)}
                disabled={ocupado}
              />
            </label>
            {tipo === "PAREJA" && !v23 && <label>Segundo integrante<input name="segundo" disabled={ocupado} /></label>}
            {tipo === "PAREJA" && v23 && (
              <label>Cantidad de integrantes
                <input type="number" name="cantidadIntegrantes" value={2} readOnly disabled={ocupado} />
              </label>
            )}
            {tipo === "GRUPO" && v23 && (
              <label>Cantidad de integrantes
                <input
                  type="number"
                  name="cantidadIntegrantes"
                  min={2}
                  max={500}
                  value={cantidadGrupo}
                  onChange={e => setCantidadGrupo(e.target.value)}
                  disabled={ocupado}
                />
              </label>
            )}
            {tipo === "GRUPO" && !v23 && (
              <label className={styles.campoAncho}>Integrantes (opcional, uno por línea)
                <textarea name="integrantes" rows={3} placeholder="Podés cargarlos ahora o sumarlos después desde «Corregir nombres…»." disabled={ocupado} />
              </label>
            )}
            <label className={styles.campoAncho}>Representa / observaciones
              <textarea
                name="representacion"
                rows={3}
                maxLength={1000}
                autoComplete="off"
                value={representacionTexto}
                onChange={e => setRepresentacionTexto(e.target.value)}
                disabled={ocupado}
              />
            </label>
          </>
        )}
        </div>
        {duplicadoUnico && (
          <p role="status" className={styles.avisoUnico}>
            Esta comparsa ya tiene {etiquetaTipo(tipo).toLowerCase()} cargado («{nombreSujeto(sujetosDeTipo[0])}»).
            Editá o quitá el existente en «Corregir nombres, representaciones e integrantes» si querés reemplazarlo.
          </p>
        )}
        {nominables.length > 0 && <>
          <h4><span>2</span>Competencias nominativas
            <b aria-live="polite">
              {v23 && tipo === "PERSONA"
                ? `${totalNominacionesPersona}/${MAX_NOMINACIONES_PERSONA_V23} nominaciones`
                : `${seleccion.length} ${seleccion.length === 1 ? "seleccionada" : "seleccionadas"}`}
            </b>
            <small>
              {v23 && tipo === "PERSONA"
                ? "Máximo 3 rubros distintos por persona y 4 nominados personales por rubro y comparsa."
                : "Las especialidades se asignan automáticamente desde los rubros."}
            </small>
          </h4>
          <div className={styles.filtros}>
            <label>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
              <input name="busquedaCompetencia" type="search" aria-label="Buscar competencia" placeholder="Buscar competencia…" value={busqueda} onChange={e => setBusqueda(e.target.value)} />
            </label>
            <div>{["Todos", "Mayores", "Infantiles"].map(f =>
              <button type="button" key={f} aria-pressed={filtro === f} onClick={() => setFiltro(f)}>{f}</button>)}</div>
          </div>
          {!visibles.length && <p>No hay competencias para esta búsqueda. Probá con otro nombre o filtro.</p>}
          <div className={styles.competencias}>
          {visibles.map(r => {
            const yaAsignado = modo === "existente" && (filasPorSujeto.get(sujetoExistente) ?? [])
              .some(f => f.rubroId === r.id);
            const cupoRubro = (r.tipoSujeto === "PAREJA" || r.tipoSujeto === "GRUPO")
              ? (r.cupoColectivoPorComparsa ?? r.nominadosMaximosPorComparsa)
              : r.nominadosMaximosPorComparsa;
            const completo = cupoNominados({ filas, comparsaId, rubroId: r.id, maximo: cupoRubro }).excedido;
            const otra = trajes.has(r.id) && candidata && (modo !== "existente" || candidata.sujetoId !== sujetoExistente);
            const fijoUnico = !r.padreId && !trajes.has(r.id) && r.sumaAComparsa
              && r.tipoSujeto !== "CARRO" && r.modalidadCalculo === "FIJO_INDIVIDUAL";
            const titularFijo = fijoUnico
              ? filas.find(f => f.comparsaId === comparsaId && !f.excluida && f.rubroId === r.id
                && (modo !== "existente" || f.sujetoId !== sujetoExistente))
              : null;
            const marcada = seleccion.includes(r.id);
            const bloqueadaPorTopePersona = topePersonaAlcanzado && !marcada;
            return <label key={r.id}>
              <input type="checkbox" name={`rubro_${r.id}`} checked={marcada}
                onChange={e => setSeleccion(e.target.checked ? [...seleccion, r.id] : seleccion.filter(id => id !== r.id))}
                disabled={ocupado || yaAsignado || completo || otra || Boolean(titularFijo) || bloqueadaPorTopePersona || !r.especialidadIds?.length} />
              <span>{r.padreId ? `${porId.get(r.padreId)?.nombre} › ` : ""}{r.nombre}
              <small>{cupoRubro ? `${r.cupoColectivoPorComparsa ? "Cupo colectivo" : "Cupo"} ${cupoRubro} · ` : ""}
              {r.especialidadIds?.length
                ? r.especialidadIds.map(id => nombresEspecialidades.get(id) ?? "Especialidad").join(", ")
                : "Falta asignar especialidad"}
              {yaAsignado ? " · ya registrado" : otra ? ` · solo para ${candidata.sujetoNombre}` : titularFijo ? ` · cubierto por ${titularFijo.sujetoNombre}` : completo ? " · cupo completo" : bloqueadaPorTopePersona ? " · tope de 3 nominaciones por persona" : ""}
              </small></span></label>;
          })}
          </div>
        </>}
        {automaticos.length > 0 && <p className={styles.automaticos}>
          Se incluirá automáticamente en: {automaticos.map(r => r.nombre).join(", ")} al preparar las planillas.
        </p>}
        <footer className={styles.acciones}>
          {error && <p role="alert" className={styles.mensajeError}>{error}</p>}
          <button className={styles.limpiar} type="button" disabled={ocupado} onClick={e => { limpiar(e.currentTarget.form); alLimpiar(); }}>Limpiar</button>
          <Button variant="secondary" disabled={ocupado || guardando} onClick={alCerrar}>Cancelar</Button>
          <Button type="submit" disabled={ocupado || guardando || duplicadoUnico}>Guardar participante</Button>
        </footer>
      </form>}
      {pendiente && <Modal title="Agregar competencias" closeDisabled={ocupado} onClose={() => setPendiente(null)}
        footer={<>
          <Button variant="secondary" disabled={ocupado} onClick={() => setPendiente(null)}>Cancelar</Button>
          <Button disabled={ocupado} onClick={() => guardar(pendiente.form, pendiente.sujeto, pendiente.rubroIds)}>Confirmar</Button>
        </>}>
        <p>{nombreSujeto(sujetosDeTipo.find(s => s.id === sujetoExistente))} · {pendiente.rubroIds.map(id => porId.get(id).nombre).join(", ")}</p>
      </Modal>}
      {sujetos.length > 0 && <details className={styles.tablaCandidaturas} open={!editable}>
        <summary>Participantes y elementos cargados ({sujetos.length})</summary>
          <ul>{sujetos.map(s => {
            const nominaciones = (filasPorSujeto.get(s.id) ?? [])
              .filter(f => !f.excluida).map(f => f.rubroNombre);
            const fijos = hojas.filter(r => r.tipoSujeto === s.tipoSujeto && !aceptaNominacion(r)
              && !filasPorSujeto.get(s.id)?.some(f => f.rubroId === r.id)).map(r => `${r.nombre} (pendiente de generación)`);
            return <li key={s.id}>
              <strong>{nombreSujeto(s)}</strong>
              <span>{etiquetaTipo(s.tipoSujeto)}{s.cantidadIntegrantes ? ` · ${s.cantidadIntegrantes} integrantes` : ""}</span>
              <span>{s.representacion || "Sin representación cargada"}</span>
              <span>{[...new Set([...nominaciones, ...fijos])].join(", ") || "Sin competencia asociada todavía"}</span>
            </li>;
          })}</ul>
      </details>}
    </section>
  );
}

function normalizar(texto) {
  return texto.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

function etiquetaTipo(tipo) {
  const etiquetas = {
    PERSONA: "Persona", PAREJA: "Pareja", GRUPO: "Grupo", TRAJE: "Traje",
    CARRO: "Carro alegórico", CARROZA_REINA: "Carroza de reina",
    BATERIA: "Batería", BANDA_MUSICAL: "Grupo musical", TEMA_INEDITO: "Tema inédito",
  };
  return etiquetas[tipo] ?? tipo;
}
