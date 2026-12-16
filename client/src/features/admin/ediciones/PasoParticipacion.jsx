import { useEffect, useState } from "react";
import { Modal } from "../../../components/Modal/Modal.jsx";
import {
  aceptaNominacion, claveParticipacion, cuerpoNominacion, cuerpoSujetoComparsa,
  cupoNominados, filasPorComparsaRubro, jerarquiaRubros, nombreSujeto,
  participacionDesdePlanilla, sujetosDelTipo,
} from "./participacion.js";
import styles from "./PasoParticipacion.module.css";

function resultado(res) {
  if (!res.ok) {
    const mensajes = {
      nominados_comparsa_excedidos: "La comparsa alcanzó el máximo de nominados del rubro.",
      nominados_excedidos: "El rubro alcanzó su máximo de nominados.",
      fila_existente: "Ese sujeto ya está nominado en esta especialidad.",
    };
    throw new Error(mensajes[res.cuerpo?.error] ?? res.cuerpo?.mensaje ?? "No se pudo completar la operación.");
  }
  return res.cuerpo;
}

async function cargarDatos(api, id, version, signal) {
  const [comparsas, participantes, rubros, filas] = await Promise.all([
    api.listarComparsas(id, signal), api.listarParticipantes(id, signal),
    api.listarRubros(id, version, signal), api.listarPlanillaVersion(id, version, signal),
  ].map(async solicitud => resultado(await solicitud).items));
  const activas = comparsas.filter(c => c.activa !== false);
  const sujetos = await Promise.all(activas.map(async c => [
    c.id, resultado(await api.listarSujetosComparsa(id, c.id, signal)).items,
  ]));
  return { comparsas: activas, participantes, rubros, filas, sujetos: new Map(sujetos) };
}

export function PasoParticipacion({ edicion, versionActiva, api, soloLectura, especialidades = [] }) {
  const id = edicion.id;
  const version = versionActiva?.id;
  const editable = !soloLectura && versionActiva?.estado === "BORRADOR";
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [recarga, setRecarga] = useState(0);
  const [ocupado, setOcupado] = useState(true);
  const [confirmacion, setConfirmacion] = useState(null);
  const [abiertos, setAbiertos] = useState(new Set());
  const [seleccion, setSeleccion] = useState("");

  useEffect(() => {
    if (!version) return;
    const control = new AbortController();
    cargarDatos(api, id, version, control.signal).then(nuevos => {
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
  }, [api, id, version, recarga]);

  async function ejecutar(accion) {
    if (!editable || ocupado) return false;
    setOcupado(true);
    setError("");
    setMensaje("");
    try {
      setMensaje(await accion());
      return true;
    } catch (e) {
      setError(e.message || "Revisá la conexión y volvé a intentar.");
      return false;
    } finally {
      setConfirmacion(null);
      setRecarga(n => n + 1);
    }
  }

  if (!version) return <p>La edición necesita una versión de reglamento.</p>;
  const { comparsas = [], participantes = [], rubros = [], filas = [], sujetos } = datos ?? {};
  const { raices, hijosPorPadre } = jerarquiaRubros(rubros);
  const porClave = filasPorComparsaRubro(filas);
  const activas = participacionDesdePlanilla(filas);
  const comparsa = comparsas.find(c => c.id === seleccion) ?? comparsas[0];
  const nombres = new Map(especialidades.map(e => [e.id, e.nombre]));

  function alternar(clave, propias, participa, nombre) {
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
    const siguientes = new Set(abiertos);
    if (participa) siguientes.delete(clave);
    else siguientes.add(clave);
    setAbiertos(siguientes);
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

  function generar() {
    setConfirmacion({
      titulo: "Generar planilla", boton: "Generar planilla",
      detalle: "Se crearán las filas automáticas para todas las comparsas activas y sus sujetos registrados. Las nominaciones y exclusiones existentes se conservan.",
      accion: async () => {
        if (rubros.some(r => !hijosPorPadre.has(r.id) && r.tipoSujeto === "COMPARSA" && !aceptaNominacion(r))) {
          for (const c of comparsas) {
            if (!sujetos.get(c.id).some(s => s.tipoSujeto === "COMPARSA")) {
              resultado(await api.crearSujetoComparsa(id, c.id, { tipoSujeto: "COMPARSA", nombre: c.nombre }));
            }
          }
        }
        const { insertadas } = resultado(await api.generarPlanillaVersion(id, version));
        return `Planilla generada: ${insertadas} ${insertadas === 1 ? "fila nueva" : "filas nuevas"}. Revisá los rubros sin nominados.`;
      },
    });
  }

  function nominar(rubro, { sujetoId, especialidadId, participanteId, nombre, esMenor }) {
    const tope = cupoNominados({ filas, comparsaId: comparsa.id, rubroId: rubro.id, maximo: rubro.nominadosMaximosPorComparsa });
    const yaNomina = filas.some(f => f.rubroId === rubro.id && f.sujetoId === sujetoId && !f.excluida);
    if (tope.excedido && !yaNomina) {
      setError(`«${comparsa.nombre}» ya tiene ${tope.cantidad} nominados y el cupo es ${tope.maximo}.`);
      return false;
    }
    return ejecutar(async () => {
      if (!sujetoId) {
        if (rubro.tipoSujeto === "PERSONA" && !participanteId) {
          participanteId = resultado(await api.crearParticipante(id, { nombreCompleto: nombre, esMenor })).id;
        }
        const cuerpo = cuerpoSujetoComparsa({ tipoSujeto: rubro.tipoSujeto, participanteId, nombre });
        sujetoId = resultado(await api.crearSujetoComparsa(id, comparsa.id, cuerpo)).id;
      }
      resultado(await api.nominarEnRubro(id, version, rubro.id, cuerpoNominacion({ sujetoId, especialidadId })));
      return `Nominado agregado al rubro «${rubro.nombre}».`;
    });
  }

  return (
    <section className={styles.paso} aria-label="Participación por comparsa">
      <div className={styles.encabezado}>
        <div>
          <h3 className={styles.titulo}>Participación por comparsa</h3>
          <p className={styles.ayuda}>Elegí una comparsa y marcá un rubro para cargar nombres. La nominación se guarda al enviarla. Generá las filas automáticas antes de excluirlas.</p>
        </div>
        <button type="button" className={styles.botonGenerar} disabled={!editable || ocupado || !comparsa} onClick={generar}>Generar planilla</button>
      </div>
      {error && <p className={styles.mensajeError} role="alert">{error}</p>}
      {mensaje && <p className={styles.mensajeOk} role="status">{mensaje}</p>}
      {!datos && (ocupado ? <p>Cargando participación…</p> :
        <button type="button" onClick={() => { setOcupado(true); setError(""); setRecarga(n => n + 1); }}>Reintentar carga</button>)}
      {datos && !comparsa && <p>Cargá una comparsa activa en «Comparsas y figuras».</p>}
      {comparsa && (
        <div className={styles.comparsas}>
          <label>Comparsa
            <select value={comparsa.id} disabled={ocupado} onChange={e => { setSeleccion(e.target.value); setMensaje(""); setError(""); }}>
              {comparsas.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </label>
          {!raices.length && <p>Cargá primero las categorías y los rubros.</p>}
          <div className={styles.comparsa} key={comparsa.id}>
            {raices.map(rubro => {
              const clave = claveParticipacion(comparsa.id, rubro.id);
              const propias = porClave.get(clave) ?? [];
              const hijos = hijosPorPadre.get(rubro.id) ?? [];
              const hojas = hijos.length ? hijos : [rubro];
              const manuales = hojas.filter(aceptaNominacion);
              const participa = propias.length ? activas.has(clave) : abiertos.has(clave);
              const cantidad = new Set(propias.filter(f => !f.excluida).map(f => f.sujetoId)).size;
              const automaticos = [...new Set(hojas.filter(h => !aceptaNominacion(h)).map(h => h.tipoSujeto))];
              return (
                <section key={clave} className={styles.rubro} aria-label={`${rubro.nombre} en ${comparsa.nombre}`}>
                  <div className={styles.rubroCabecera}>
                    <label className={styles.participacion}>
                      <input type="checkbox" checked={participa}
                        disabled={!editable || ocupado || (!propias.length && !manuales.length)}
                        onChange={() => alternar(clave, propias, participa, rubro.nombre)} />
                      Participa / No compite
                    </label>
                    <p className={styles.rubroNombre}>{rubro.nombre}</p>
                    <p className={styles.meta}>
                      {rubro.nominadosMaximosPorComparsa ? `${cantidad}/${rubro.nominadosMaximosPorComparsa} nominados` :
                        `${propias.filter(f => !f.excluida).length} filas activas`}
                      {!propias.length && !manuales.length && " · Pendiente de generación"}
                    </p>
                    {hijos.length > 0 && <p className={styles.subrubros}>Subrubros (se suman al padre): {hijos.map(h => h.nombre).join(", ")}</p>}
                  </div>
                  {automaticos.filter(tipo => tipo !== "COMPARSA").map(tipo => (
                    <div key={tipo}>
                      <p className={styles.campoAyuda}>{sujetosDelTipo(sujetos.get(comparsa.id), tipo).map(nombreSujeto).join(", ") || "Sin nombres cargados"}</p>
                      {editable && <form className={styles.formulario} onSubmit={async e => {
                        e.preventDefault();
                        const form = e.currentTarget;
                        const nombre = form.elements.nombre.value.trim();
                        if (nombre && await ejecutar(async () => {
                          resultado(await api.crearSujetoComparsa(id, comparsa.id, { tipoSujeto: tipo, nombre }));
                          return `${nombre} guardado. Generá la planilla para incluirlo.`;
                        })) form.reset();
                      }}>
                        <label>Nombre · {rubro.nombre}<input name="nombre" required disabled={ocupado} /></label>
                        <button disabled={ocupado}>Agregar nombre</button>
                      </form>}
                    </div>
                  ))}
                  {participa && manuales.length > 0 && (
                    <div className={styles.rubroDetalle}>
                      {propias.length > 0 && <ul className={styles.nominados}>
                        {propias.map(f => <li key={f.id}>
                          <span>{f.sujetoNombre} · {f.rubroNombre} · {f.especialidadCodigo}{f.excluida && " (excluida)"}</span>
                          {editable && f.origen === "MANUAL" &&
                            <button type="button" aria-label={`Quitar a ${f.sujetoNombre} de ${f.rubroNombre}`} disabled={ocupado} onClick={() => quitar(f)}>Quitar</button>}
                        </li>)}
                      </ul>}
                      {editable && manuales.map(hoja => <FormularioNominado key={hoja.id} rubro={hoja}
                        sujetos={sujetos.get(comparsa.id)} participantes={participantes} nombres={nombres}
                        ocupado={ocupado} nominar={nominar} />)}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      )}
      {confirmacion && <Modal title={confirmacion.titulo} closeDisabled={ocupado} onClose={() => setConfirmacion(null)}>
        <p>{confirmacion.detalle}</p>
        <button type="button" disabled={ocupado} onClick={() => setConfirmacion(null)}>Cancelar</button>
        <button type="button" disabled={ocupado || !editable} onClick={() => ejecutar(confirmacion.accion)}>{confirmacion.boton ?? "Confirmar"}</button>
      </Modal>}
    </section>
  );
}

function FormularioNominado({ rubro, sujetos, participantes, nombres, ocupado, nominar }) {
  const [modo, setModo] = useState("existente");
  const [error, setError] = useState("");
  const persona = rubro.tipoSujeto === "PERSONA";
  const opciones = rubro.especialidadIds ?? [];
  if (!opciones.length) return <p>Asigná especialidades a {rubro.nombre} en el paso 2.</p>;

  async function enviar(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const datos = Object.fromEntries(new FormData(form));
    if (modo === "existente" && !datos.sujetoId) return setError("Seleccioná un nominado existente.");
    if (modo === "nuevo" && persona && !datos.participanteId) return setError("Seleccioná un participante.");
    if (datos.nombre !== undefined && !datos.nombre.trim()) return setError("Escribí el nombre del nominado.");
    setError("");
    if (await nominar(rubro, { ...datos, nombre: datos.nombre?.trim(), esMenor: datos.menor === "on" })) {
      form.reset();
      setModo("existente");
    }
  }

  return (
    <form className={styles.formulario} onSubmit={enviar} aria-label={`Cargar nominado en ${rubro.nombre}`}>
      {rubro.padreId && <strong>{rubro.nombre}</strong>}
      <div className={styles.formCabecera}>
        <label>Especialidad
          <select name="especialidadId" disabled={ocupado}>
            {opciones.map((esp, i) => <option key={esp} value={esp}>{nombres.get(esp) ?? `Especialidad ${i + 1}`}</option>)}
          </select>
        </label>
        <label>Origen del nominado
          <select value={modo} disabled={ocupado} onChange={e => { setModo(e.target.value); setError(""); }}>
            <option value="existente">Sujeto existente</option>
            <option value="nuevo">{persona ? "Elegir participante del padrón" : "Crear nuevo sujeto"}</option>
            {persona && <option value="persona">Escribir nombre nuevo</option>}
          </select>
        </label>
      </div>
      {modo === "existente" ? (
        <label>Nominado
          <select name="sujetoId" disabled={ocupado}>
            <option value="">Seleccionar nominado…</option>
            {sujetosDelTipo(sujetos, rubro.tipoSujeto).map(s => <option key={s.id} value={s.id}>{nombreSujeto(s)}</option>)}
          </select>
        </label>
      ) : modo === "nuevo" && persona ? (
        <label>Participante
          <select name="participanteId" disabled={ocupado}>
            <option value="">Seleccionar participante…</option>
            {participantes.filter(p => p.activo !== false && !sujetos.some(s => s.participanteId === p.id))
              .map(p => <option key={p.id} value={p.id}>{p.nombreCompleto}</option>)}
          </select>
        </label>
      ) : (
        <>
          <label>{persona ? "Nombre completo" : rubro.tipoSujeto === "PAREJA" ? "Nombres de ambos integrantes" : "Nombre del nominado"}
            <input name="nombre" disabled={ocupado} autoComplete="off" />
          </label>
          {persona && <label><input type="checkbox" name="menor" disabled={ocupado} /> Es menor</label>}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <button disabled={ocupado}>Cargar nominado</button>
    </form>
  );
}
