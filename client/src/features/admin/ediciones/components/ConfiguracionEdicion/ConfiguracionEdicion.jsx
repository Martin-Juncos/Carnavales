import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Modal } from "../../../../../components/Modal/Modal.jsx";
import { Button } from "../../../../../components/Button/Button.jsx";
import { PasoReglamento } from "../../PasoReglamento.jsx";
import { PasoPadron } from "../../PasoPadron.jsx";
import { PasoPlanillaYHabilitacion } from "../../PasoPlanillaYHabilitacion.jsx";
import { crearClientePlanillasNoche } from "../../api/planillas-noche-api.js";
import {
  ETIQUETA_ESTADO_PASO,
  PASOS_EDICION as PASOS,
  cargarResumenEdicion,
  estadosDePasos,
  formatearFechaNoche,
  progresoDeEdicion,
} from "../../resumen-edicion.js";
import styles from "../../ConfiguracionEdicion.module.css";
import { IndicadorEnVivo } from "../../../../../components/IndicadorEnVivo/IndicadorEnVivo.jsx";
import { useActualizacionEnVivo } from "../../../../../shared/hooks/use-actualizacion-en-vivo.js";
import {
  OPCIONES_VERSION_MOTOR,
  esGoyaV23,
  esReglamentoModerno,
  etiquetaVersionMotor,
  etiquetaVersionPlantilla,
} from "../../../../../shared/version-reglas.js";

const planillasPorDefecto = crearClientePlanillasNoche();

const estadoNoche = { DRAFT: "Borrador", OPEN: "Abierta", CLOSED: "Cerrada", SUSPENDED: "Suspendida (no computable)" };
const estadoEdicion = { CONFIGURING: "En preparación", OPEN: "Abierta", CLOSED: "Cerrada" };
const tipoNoche = { COMPETENCIA: "Competitiva", PREMIACION: "Premiación" };

function etiquetaEdicion(edicion) {
  if (!edicion.anio || edicion.nombre.includes(String(edicion.anio))) return edicion.nombre;
  return `${edicion.nombre} ${edicion.anio}`;
}

function camposNoche(campos) {
  const fecha = campos.get("fecha");
  return {
    tipo: campos.get("tipo"),
    cuentaParaPuntaje: true,
    ...(fecha && { fecha }),
  };
}

function camposNocheEdicion(campos) {
  const fecha = campos.get("fecha");
  return {
    tipo: campos.get("tipo"),
    cuentaParaPuntaje: true,
    fecha: fecha || null,
  };
}

function codigoDeEspecialidad(nombre, especialidades) {
  const base = nombre.normalize("NFKD").replace(/\p{M}/gu, "").toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "") || "ESPECIALIDAD";
  const existentes = new Set(especialidades.map(({ codigo }) => codigo.toUpperCase()));
  let codigo = base;
  for (let sufijo = 2; existentes.has(codigo); sufijo += 1) codigo = `${base}-${sufijo}`;
  return codigo;
}

export function ConfiguracionEdicion({ edicion, api, alVolver, alAgregar, planillas = planillasPorDefecto }) {
  const titulo = useId();
  const idVersionMotor = useId();
  const encabezado = useRef(null);
  const [pasoActivo, setPasoActivo] = useState("jornadas");
  const [edicionActual, setEdicionActual] = useState(edicion);
  const [noches, setNoches] = useState([]);
  const [especialidades, setEspecialidades] = useState([]);
  const [resumen, setResumen] = useState({
    noches: null, especialidades: null, comparsas: null, rubros: null, rubrosSinEspecialidad: null,
    planilla: null,
  });
  const [estadoActual, setEstadoActual] = useState(edicion.estado);
  const [versionActiva, setVersionActiva] = useState(edicion.version ?? null);
  const [errorVersion, setErrorVersion] = useState("");
  const [recargaVersion, setRecargaVersion] = useState(0);
  const [confirmarNuevaVersion, setConfirmarNuevaVersion] = useState(false);
  const [creandoVersion, setCreandoVersion] = useState(false);
  const [avisoVersion, setAvisoVersion] = useState("");
  const [motorSeleccionado, setMotorSeleccionado] = useState(edicion.versionMotor ?? "");
  const [confirmarCambioMotor, setConfirmarCambioMotor] = useState(false);
  const [guardandoMotor, setGuardandoMotor] = useState(false);
  const [errorMotor, setErrorMotor] = useState("");
  const [avisoMotor, setAvisoMotor] = useState("");

  useEffect(() => {
    setEdicionActual(edicion);
    setEstadoActual(edicion.estado);
    setMotorSeleccionado(edicion.versionMotor ?? "");
  }, [edicion]);

  // Los listados de noches y especialidades también alimentan el conteo del progreso.
  const registrarNoches = useCallback((items) => {
    setNoches(items);
    setResumen((previo) => ({
      ...previo,
      noches: items.length,
      nochesCompetitivas: items.filter((n) => n.tipo === "COMPETENCIA").length,
      nochesPremiacion: items.filter((n) => n.tipo === "PREMIACION").length,
    }));
  }, []);
  const registrarEspecialidades = useCallback((items) => {
    setEspecialidades(items);
    setResumen((previo) => ({ ...previo, especialidades: items.length }));
  }, []);

  useEffect(() => { encabezado.current?.focus(); }, []);

  // El progreso y el estado del reglamento se releen solos, para reflejar lo que cargan otros
  // administradores. Cada paso refresca además sus propias listas.
  const { pulso, enLinea } = useActualizacionEnVivo({ pausado: confirmarNuevaVersion || creandoVersion });

  // Relee los conteos al cambiar de etapa, para reflejar lo que se cargó en otra etapa (p. ej. comparsas).
  useEffect(() => {
    const controlador = new AbortController();
    cargarResumenEdicion(api, edicion.id, controlador.signal, versionActiva?.id).then((datos) => {
      if (!controlador.signal.aborted) setResumen(datos);
    });
    return () => controlador.abort();
  }, [api, edicion.id, pasoActivo, pulso, versionActiva?.id]);

  // Versión del reglamento: se busca al abrir si la edición no la trae, y se relee en cada pulso
  // para ver si otro administrador la publicó.
  useEffect(() => {
    if (typeof api.listarVersionesEdicion !== "function") return;
    if (edicion.version?.id && pulso === 0) return;
    const controlador = new AbortController();
    setErrorVersion("");
    api.listarVersionesEdicion(edicion.id, controlador.signal).then((res) => {
      if (controlador.signal.aborted) return;
      if (!res.ok) {
        setErrorVersion(res.cuerpo?.mensaje ?? "No se pudo cargar la versión del reglamento.");
        return;
      }
      const items = res.cuerpo?.items ?? [];
      if (items.length === 0) {
        setVersionActiva(null);
        setErrorVersion("La edición no tiene una versión de reglamento. No se puede configurar ni publicar hasta recuperar el borrador.");
        return;
      }
      setVersionActiva((actual) => {
        const siguiente = items.find((v) => v.id === actual?.id) ?? items[0];
        return actual && siguiente.id === actual.id && siguiente.estado === actual.estado ? actual : siguiente;
      });
    }).catch(() => {
      if (!controlador.signal.aborted) setErrorVersion("No se pudo cargar la versión del reglamento. Revisá la conexión y reintentá.");
    });
    return () => controlador.abort();
  }, [api, edicion.id, edicion.version, pulso, recargaVersion]);

  async function crearVersionCorreccion() {
    if (creandoVersion || !versionActiva?.id || typeof api.crearVersionDesdePublicada !== "function") return;
    setCreandoVersion(true);
    setAvisoVersion("");
    setErrorVersion("");
    try {
      const res = await api.crearVersionDesdePublicada(edicion.id, versionActiva.id);
      if (res.ok) {
        setVersionActiva(res.cuerpo);
        setAvisoVersion(`Versión ${res.cuerpo.numero} creada en borrador. Podés corregir y volver a sincronizar.`);
        setRecargaVersion((n) => n + 1);
      } else {
        setErrorVersion(res.cuerpo?.mensaje ?? "No se pudo crear la versión nueva.");
      }
    } catch {
      setErrorVersion("No se pudo crear la versión nueva. Revisá la conexión.");
    } finally {
      setCreandoVersion(false);
      setConfirmarNuevaVersion(false);
    }
  }

  async function confirmarCambioVersionMotor() {
    if (guardandoMotor || !motorSeleccionado || typeof api.actualizarEdicion !== "function") return;
    setGuardandoMotor(true);
    setErrorMotor("");
    setAvisoMotor("");
    try {
      const res = await api.actualizarEdicion(edicionActual.id, { versionMotor: motorSeleccionado });
      if (res.ok && res.cuerpo) {
        setEdicionActual((prev) => ({ ...prev, ...res.cuerpo }));
        setMotorSeleccionado(res.cuerpo.versionMotor ?? motorSeleccionado);
        setAvisoMotor("Versión de reglas actualizada.");
        alAgregar?.();
      } else {
        setErrorMotor(res.cuerpo?.mensaje ?? "No se pudo cambiar la versión de reglas.");
      }
    } catch {
      setErrorMotor("No se pudo cambiar la versión de reglas. Revisá la conexión.");
    } finally {
      setGuardandoMotor(false);
      setConfirmarCambioMotor(false);
    }
  }

  const soloLectura = estadoActual === "CLOSED";
  const congelado = noches.some((n) => n.estado !== "DRAFT");
  const versionCongelada = estadoActual !== "CONFIGURING" || congelado;
  const esV23 = esGoyaV23(edicionActual);
  const nochesCompetitivas = noches.filter((n) => n.tipo === "COMPETENCIA");
  const limiteTresAlcanzado = esV23 && nochesCompetitivas.length >= 3;
  const puedeEditarOrdenDesfile = !soloLectura
    && (nochesCompetitivas.length === 0 || nochesCompetitivas.some((n) => n.estado === "DRAFT"));
  const puedeCrearVersion = !soloLectura && !congelado && versionActiva?.id
    && versionActiva.estado !== "BORRADOR"
    && typeof api.crearVersionDesdePublicada === "function";
  const puedeEditarMotor = !versionCongelada && typeof api.actualizarEdicion === "function";
  const pasos = estadosDePasos({
    estado: estadoActual, ...resumen,
    requiereTresJornadas: esV23,
    exigirModalidad: esReglamentoModerno(edicionActual) && versionActiva?.estado === "BORRADOR",
  });
  const progreso = pasos ? progresoDeEdicion(pasos) : null;
  const indicePaso = PASOS.findIndex((p) => p.id === pasoActivo);

  return (
    <section className="admin-configuracion" aria-labelledby={titulo}>
      <div className={styles.headerRow}>
        <div>
          <button type="button" className={styles.backBtn} onClick={alVolver}>
            ← Volver a mis eventos
          </button>
          <h2 id={titulo} ref={encabezado} tabIndex={-1} className={styles.title}>
            {etiquetaEdicion(edicion)}
          </h2>
          <p className={styles.subtitle}>
            <strong>{estadoEdicion[estadoActual] ?? estadoActual}.</strong>{" "}
            {soloLectura
              ? "La votación completa está cerrada; la configuración queda en solo lectura."
              : congelado
                ? "El reglamento y las comparsas están congelados; gestioná las jornadas pendientes desde el paso 4."
                : estadoActual === "OPEN"
                  ? "La operación está habilitada. Completá el reglamento y las planillas antes de abrir la primera jornada."
                  : "Completá los pasos en orden. Cuando estén todos, podrás abrir la votación."}
          </p>
        </div>
        <IndicadorEnVivo enLinea={enLinea} />
      </div>

      {errorVersion && (
        <div className={styles.freezeBanner} role="alert">
          <p>{errorVersion}</p>
          <button type="button" onClick={() => setRecargaVersion((n) => n + 1)}>
            Reintentar carga del reglamento
          </button>
        </div>
      )}

      {avisoVersion && <p className="admin-aviso" role="status">{avisoVersion}</p>}

      {puedeCrearVersion && (
        <div className={styles.freezeBanner} role="status">
          <p>
            El reglamento está publicado. Si falta completar la planilla base, creá una versión
            nueva en borrador: la publicada se conserva y podés volver a sincronizar.
          </p>
          <button type="button" onClick={() => setConfirmarNuevaVersion(true)}>
            Crear versión nueva para corregir
          </button>
        </div>
      )}

      {congelado && !soloLectura && (
        <div className={styles.freezeBanner} role="status">
          Desde que se abrió la primera noche, el reglamento y las comparsas quedan en solo lectura. Todavía podés definir el orden de pasada y abrir las jornadas pendientes.
        </div>
      )}

      <div className={styles.etapasLayout}>
        <nav className={styles.stepperWrap} aria-label="Etapas de la edición">
          <div className={styles.stepperProgressHeader}>
            <span>{progreso ? `${progreso.completos} de ${progreso.total} pasos completos` : "Cargando progreso…"}</span>
          </div>
          <div className={styles.progressTrack} aria-hidden="true">
            <div
              className={styles.progressFill}
              style={{ width: `${progreso ? Math.round((progreso.completos / progreso.total) * 100) : 0}%` }}
            />
          </div>
          <ol className={styles.stepperList}>
            {PASOS.map((paso) => {
              const activo = paso.id === pasoActivo;
              const estado = pasos?.find((p) => p.id === paso.id)?.estado;
              return (
                <li key={paso.id}>
                  <button
                    type="button"
                    className={`${styles.stepBtn} ${activo ? styles.stepBtnActive : ""}`}
                    aria-current={activo ? "step" : undefined}
                    onClick={() => setPasoActivo(paso.id)}
                  >
                    <span className={styles.stepNum}>{estado === "completo" ? "✓" : paso.numero}</span>
                    <span className={styles.stepTexto}>
                      <span className={styles.stepNombre}>{paso.etiqueta}</span>
                      <span className={styles.stepEstado}>{estado ? ETIQUETA_ESTADO_PASO[estado] : "…"}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <div className={styles.etapaContenido}>
          <div className={styles.etapaCabecera}>
            <p className={styles.etapaNumero}>Paso {indicePaso + 1} de {PASOS.length}</p>
            <h3 className={styles.etapaTitulo}>{PASOS[indicePaso]?.etiqueta}</h3>
            <p className={styles.etapaDescripcion}>{PASOS[indicePaso]?.descripcion}</p>
          </div>

      {pasoActivo === "jornadas" && (
        <>
          <section className="admin-configuracion-grupo" aria-label="Versión de reglas y motor">
            <h3>Versión de reglas y motor</h3>
            <p>
              <strong>{etiquetaVersionMotor(edicionActual.versionMotor, edicionActual.anio)}</strong>
              {edicionActual.versionPlantilla && ` · ${etiquetaVersionPlantilla(edicionActual.versionPlantilla)}`}
              {versionCongelada && " · Versión congelada"}
            </p>
            {puedeEditarMotor && (
              <div className={styles.formularioEdicion}>
                <label htmlFor={idVersionMotor}>
                  Versión de motor y reglas
                  <select
                    id={idVersionMotor}
                    name="versionMotor"
                    value={motorSeleccionado || edicionActual.versionMotor || "GOYA_2027_V1"}
                    disabled={guardandoMotor}
                    onChange={(e) => setMotorSeleccionado(e.target.value)}
                  >
                    {OPCIONES_VERSION_MOTOR.map((op) => (
                      <option key={op.valor} value={op.valor}>{op.etiqueta}</option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  disabled={guardandoMotor || !motorSeleccionado || motorSeleccionado === edicionActual.versionMotor}
                  onClick={() => { setErrorMotor(""); setConfirmarCambioMotor(true); }}
                >
                  Guardar versión de reglas
                </button>
              </div>
            )}
            {errorMotor && <p className="admin-aviso" role="alert">{errorMotor}</p>}
            {avisoMotor && <p role="status">{avisoMotor}</p>}
          </section>

          <Coleccion
            edicionId={edicion.id} titulo="Noches" nombreColeccion="noches" accion="Agregar noche"
            listar={api.listarNochesEdicion} crear={api.crearNocheEdicion}
            actualizar={api.actualizarNocheEdicion} tituloEdicion="Editar noche"
            alAgregar={alAgregar} alCargar={registrarNoches}
            ordenAutomatico soloLectura={soloLectura} ocultarAlta={limiteTresAlcanzado} placeholderNombre="Ej: Noche 1"
            avisoCabecera={esV23
              ? `${nochesCompetitivas.length} de 3 jornadas competitivas programadas. No se requiere jornada de premiación.`
              : ""}
            avisoLimite={limiteTresAlcanzado
              ? "Ya están programadas las 3 jornadas competitivas."
              : ""}
            puedeEditarItem={(noche) => noche.estado === "DRAFT"}
            columnas={["Orden", "Nombre", "Fecha", "Tipo", "Estado"]}
            celdas={(noche) => [noche.orden, noche.nombre, formatearFechaNoche(noche.fecha), tipoNoche[noche.tipo] ?? noche.tipo,
              estadoNoche[noche.estado] ?? noche.estado]}
            construir={camposNoche}
            construirEdicion={camposNocheEdicion}
            camposEdicion={(noche) => (
              <>
                <label>Fecha (opcional)<input name="fecha" type="date" defaultValue={noche.fecha ?? ""} /></label>
                <label>Tipo
                  <select name="tipo" defaultValue={noche.tipo}>
                    <option value="COMPETENCIA">Competitiva</option>
                    {!esV23 && <option value="PREMIACION">Premiación</option>}
                  </select>
                </label>
              </>
            )}
          >
            <label>Fecha (opcional)<input name="fecha" type="date" /></label>
            <label>Tipo
              <select name="tipo">
                <option value="COMPETENCIA">Competitiva</option>
                {!esV23 && <option value="PREMIACION">Premiación</option>}
              </select>
            </label>
          </Coleccion>

          <Coleccion
            edicionId={edicion.id} titulo="Especialidades" nombreColeccion="especialidades" accion="Agregar especialidad"
            listar={api.listarEspecialidadesEdicion} crear={api.crearEspecialidadEdicion}
            actualizar={api.actualizarEspecialidadEdicion} tituloEdicion="Editar especialidad"
            alAgregar={alAgregar} alCargar={registrarEspecialidades}
            ordenAutomatico
            soloLectura={soloLectura || congelado} placeholderNombre="Ej: Baile, Batería, Vestuario"
            columnas={["Orden", "Nombre", "Código", "Estado"]}
            celdas={(especialidad) => [especialidad.orden, especialidad.nombre, especialidad.codigo, especialidad.activa ? "Activa" : "Inactiva"]}
            construir={(_campos, nombre, items) => ({ codigo: codigoDeEspecialidad(nombre, items) })}
            camposEdicion={(especialidad) => (
              <>
                <label>Código<input name="codigo" defaultValue={especialidad.codigo} placeholder="Ej: BATERIA" required /></label>
                <label className="admin-casilla">
                  <input name="activa" type="checkbox" defaultChecked={especialidad.activa} />
                  Activa
                </label>
              </>
            )}
            construirEdicion={(campos) => ({
              codigo: campos.get("codigo").trim(),
              activa: campos.has("activa"),
            })}
          />
        </>
      )}

      {pasoActivo === "evaluacion" && (
        <PasoReglamento
          alCargarEspecialidades={registrarEspecialidades}
          edicion={edicionActual}
          versionActiva={versionActiva}
          especialidades={especialidades}
          api={api}
          soloLectura={soloLectura || congelado}
          errorVersion={errorVersion}
        />
      )}

      {pasoActivo === "comparsas" && (
        <PasoPadron key={versionActiva?.id} edicion={edicionActual} versionActiva={versionActiva}
          api={api} especialidades={especialidades} soloLectura={soloLectura || congelado}
          puedeEditarOrdenDesfile={puedeEditarOrdenDesfile} />
      )}

      {pasoActivo === "habilitacion" && (
        <PasoPlanillaYHabilitacion
          edicion={edicionActual}
          estadoEdicionActual={estadoActual}
          versionActiva={versionActiva}
          noches={noches}
          especialidades={especialidades}
          api={api}
          planillas={planillas}
          soloLectura={soloLectura}
          alPublicar={(publicada) => {
            if (publicada) setVersionActiva(publicada);
            alAgregar?.();
          }}
          alAbrirEdicion={() => {
            setEstadoActual("OPEN");
            alAgregar?.();
          }}
          alAbrirNoche={(nocheId) => {
            setNoches((prev) => prev.map((n) => (n.id === nocheId ? { ...n, estado: "OPEN" } : n)));
            setVersionActiva((prev) => (prev ? { ...prev, estado: "CONGELADA" } : prev));
            alAgregar?.();
          }}
        />
      )}

      {confirmarCambioMotor && (
        <Modal
          title="Cambiar versión de reglas"
          closeDisabled={guardandoMotor}
          onClose={() => { if (!guardandoMotor) setConfirmarCambioMotor(false); }}
        >
          <p>
            Vas a cambiar la edición a <strong>{etiquetaVersionMotor(motorSeleccionado, edicionActual.anio)}</strong>.
            Esta versión quedará congelada cuando se abra la edición.
          </p>
          <button type="button" disabled={guardandoMotor} onClick={() => setConfirmarCambioMotor(false)}>
            Cancelar
          </button>{" "}
          <button type="button" disabled={guardandoMotor} onClick={confirmarCambioVersionMotor}>
            {guardandoMotor ? "Guardando…" : "Confirmar cambio"}
          </button>
        </Modal>
      )}

      {confirmarNuevaVersion && (
        <Modal
          title="Crear versión nueva del reglamento"
          closeDisabled={creandoVersion}
          onClose={() => { if (!creandoVersion) setConfirmarNuevaVersion(false); }}
        >
          <p>
            Vas a copiar la <strong>Versión {versionActiva?.numero}</strong> en una nueva versión en
            borrador. La publicada queda intacta; las selecciones de planilla por noche no se
            copian y habrá que sincronizarlas de nuevo.
          </p>
          <button type="button" disabled={creandoVersion} onClick={() => setConfirmarNuevaVersion(false)}>
            Cancelar
          </button>{" "}
          <button type="button" disabled={creandoVersion} onClick={crearVersionCorreccion}>
            {creandoVersion ? "Creando…" : "Confirmar creación"}
          </button>
        </Modal>
      )}

        <div className={styles.stepFooter}>
          <button
            type="button"
            disabled={indicePaso === 0}
            onClick={() => setPasoActivo(PASOS[indicePaso - 1].id)}
          >
            ← Paso anterior
          </button>
          <button
            type="button"
            disabled={indicePaso === PASOS.length - 1}
            onClick={() => setPasoActivo(PASOS[indicePaso + 1].id)}
          >
            Siguiente paso →
          </button>
        </div>
      </div>
      </div>
    </section>
  );
}

function Coleccion({
  edicionId, titulo, nombreColeccion, accion, listar, crear, actualizar, tituloEdicion,
  alAgregar, alCargar, columnas, celdas, construir, construirEdicion, camposEdicion,
  puedeEditarItem, ordenAutomatico, soloLectura, ocultarAlta = false, avisoCabecera = "",
  avisoLimite = "", placeholderNombre, children,
}) {
  const id = useId();
  const [items, setItems] = useState(null);
  const [recarga, setRecarga] = useState(0);
  const [errorCarga, setErrorCarga] = useState("");
  const [errorGuardado, setErrorGuardado] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [editando, setEditando] = useState(null);
  const [errorEdicion, setErrorEdicion] = useState("");
  const [guardandoEdicion, setGuardandoEdicion] = useState(false);
  const nombreEdicionRef = useRef(null);
  const formularioEdicionId = `${id}-formulario-edicion`;
  const { pulso } = useActualizacionEnVivo({ pausado: guardando || guardandoEdicion || editando !== null });
  const hayEdicion = !soloLectura && typeof actualizar === "function";
  const columnasVisibles = hayEdicion ? [...columnas, "Acciones"] : columnas;

  useEffect(() => {
    const controlador = new AbortController();
    async function cargar() {
      try {
        const resultado = await listar(edicionId, controlador.signal);
        if (controlador.signal.aborted) return;
        if (resultado.ok) {
          setErrorCarga("");
          setItems(resultado.cuerpo.items);
          alCargar?.(resultado.cuerpo.items);
        } else {
          setErrorCarga(resultado.cuerpo?.mensaje ?? `No se pudieron cargar las ${nombreColeccion}.`);
        }
      } catch {
        if (!controlador.signal.aborted) setErrorCarga(`No se pudieron cargar las ${nombreColeccion}. Revisa la conexión.`);
      }
    }
    cargar();
    return () => controlador.abort();
  }, [edicionId, listar, nombreColeccion, recarga, alCargar, pulso]);

  async function agregar(evento) {
    evento.preventDefault();
    if (guardando) return;
    const formulario = evento.currentTarget;
    const campos = new FormData(formulario);
    const nombre = campos.get("nombre").trim();
    const orden = ordenAutomatico ? items.reduce((maximo, item) => Math.max(maximo, item.orden), 0) + 1
      : Number(campos.get("orden"));
    setGuardando(true);
    setErrorGuardado("");
    setAviso("");
    try {
      const resultado = await crear(edicionId, {
        nombre, orden, ...construir(campos, nombre, items),
      });
      if (!resultado.ok) {
        setErrorGuardado(resultado.cuerpo?.mensaje ?? "No se pudo guardar.");
        if (resultado.cuerpo?.error === "codigo_existente" || (ordenAutomatico && resultado.cuerpo?.error === "orden_existente")) {
          setRecarga((n) => n + 1);
        }
        return;
      }
      const siguientes = [...items, resultado.cuerpo].sort((a, b) => a.orden - b.orden);
      setItems(siguientes);
      alCargar?.(siguientes);
      formulario.reset();
      setAviso(`Se agregó «${resultado.cuerpo.nombre}».`);
      alAgregar?.();
    } catch {
      setErrorGuardado("No se pudo confirmar el guardado. Vuelve a consultar la edición antes de intentarlo de nuevo.");
    } finally {
      setGuardando(false);
    }
  }

  async function guardarEdicion(evento) {
    evento.preventDefault();
    if (!editando || guardandoEdicion) return;
    const campos = new FormData(evento.currentTarget);
    const cuerpo = {
      nombre: campos.get("nombre").trim(),
      ...(construirEdicion ? construirEdicion(campos, editando, items) : {}),
    };
    setGuardandoEdicion(true);
    setErrorEdicion("");
    try {
      const resultado = await actualizar(edicionId, editando.id, cuerpo);
      if (!resultado.ok) {
        setErrorEdicion(resultado.cuerpo?.mensaje ?? "No se pudo guardar el cambio.");
        return;
      }
      const siguientes = items
        .map((item) => (item.id === editando.id ? { ...item, ...resultado.cuerpo } : item))
        .sort((a, b) => a.orden - b.orden);
      setItems(siguientes);
      alCargar?.(siguientes);
      setEditando(null);
      setAviso(`Se actualizó «${resultado.cuerpo?.nombre ?? editando.nombre}».`);
      alAgregar?.();
    } catch {
      setErrorEdicion("No se pudo confirmar el guardado. Revisá la conexión.");
    } finally {
      setGuardandoEdicion(false);
    }
  }

  return (
    <section aria-labelledby={id} className="admin-configuracion-grupo">
      <h3 id={id}>{titulo}</h3>
      {avisoCabecera && <p role="status">{avisoCabecera}</p>}
      {errorCarga ? (
        <div className="admin-aviso">
          <p role="alert">{errorCarga}</p>
          <button type="button" onClick={() => { setErrorCarga(""); setRecarga((n) => n + 1); }}>Reintentar</button>
        </div>
      ) : items === null ? <p role="status">Cargando {nombreColeccion}…</p> : (
        <>
          {items.length === 0 ? <p>Todavía no hay {nombreColeccion} en esta edición.</p> : (
            <div className="admin-tabla admin-tabla-coleccion" role="region" aria-label={`Listado de ${nombreColeccion}`} tabIndex={0}>
              <table>
                <thead><tr>{columnasVisibles.map((columna) => <th key={columna} scope="col">{columna}</th>)}</tr></thead>
                <tbody>{items.map((item) => (
                  <tr key={item.id}>
                    {celdas(item).map((valor, indice) => <td key={columnas[indice]}>{valor}</td>)}
                    {hayEdicion && (
                      <td>
                        <button
                          type="button"
                          disabled={puedeEditarItem && !puedeEditarItem(item)}
                          onClick={() => { setEditando(item); setErrorEdicion(""); }}
                        >
                          Editar
                        </button>
                      </td>
                    )}
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
          {!soloLectura && !ocultarAlta && <form onSubmit={agregar} aria-busy={guardando}>
            <label>Nombre<input name="nombre" placeholder={placeholderNombre} required disabled={guardando} /></label>
            {!ordenAutomatico && <label>Orden<input name="orden" type="number" min="1" step="1" required disabled={guardando} /></label>}
            {children && <fieldset className="admin-configuracion-campos" disabled={guardando}>{children}</fieldset>}
            <button type="submit" disabled={guardando}>{guardando ? "Guardando…" : accion}</button>
          </form>}
          {!soloLectura && ocultarAlta && avisoLimite && <p role="status">{avisoLimite}</p>}
          {errorGuardado && <p className="admin-aviso" role="alert">{errorGuardado}</p>}
          {aviso && <p role="status">{aviso}</p>}
        </>
      )}

      {editando && (
        <Modal
          title={tituloEdicion ?? `Editar ${nombreColeccion}`}
          icon="edit"
          showCloseButton
          closeDisabled={guardandoEdicion}
          initialFocusRef={nombreEdicionRef}
          onClose={() => { if (!guardandoEdicion) setEditando(null); }}
          footer={(
            <>
              <Button variant="secondary" disabled={guardandoEdicion} onClick={() => setEditando(null)}>
                Cancelar
              </Button>
              <Button type="submit" form={formularioEdicionId} variant="primary" disabled={guardandoEdicion}>
                {guardandoEdicion ? "Guardando…" : "Guardar cambios"}
              </Button>
            </>
          )}
        >
          <form
            id={formularioEdicionId}
            className={styles.formularioEdicion}
            onSubmit={guardarEdicion}
            aria-busy={guardandoEdicion}
          >
            <label>
              Nombre
              <input
                ref={nombreEdicionRef}
                name="nombre"
                defaultValue={editando.nombre}
                placeholder={placeholderNombre}
                required
                disabled={guardandoEdicion}
              />
            </label>
            {camposEdicion?.(editando)}
            {errorEdicion && <p className={styles.errorEdicion} role="alert">{errorEdicion}</p>}
          </form>
        </Modal>
      )}
    </section>
  );
}
