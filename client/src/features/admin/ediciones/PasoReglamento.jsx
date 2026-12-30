import { useEffect, useId, useRef, useState } from "react";
import { Modal } from "../../../components/Modal/Modal.jsx";
import { Button } from "../../../components/Button/Button.jsx";
import { useActualizacionEnVivo } from "../../../shared/hooks/use-actualizacion-en-vivo.js";
import { esGoyaV23, esReglamentoModerno } from "../../../shared/version-reglas.js";
import styles from "./PasoReglamento.module.css";
import controles from "./ControlesEdicion.module.css";

export const TIPOS_SUJETO = [
  { codigo: "COMPARSA", etiqueta: "Comparsa" },
  { codigo: "PERSONA", etiqueta: "Persona (figura nominada)" },
  { codigo: "PAREJA", etiqueta: "Pareja" },
  { codigo: "GRUPO", etiqueta: "Grupo" },
  { codigo: "TRAJE", etiqueta: "Traje" },
  { codigo: "CARRO", etiqueta: "Carro" },
  { codigo: "CARROZA_REINA", etiqueta: "Carroza de reina" },
  { codigo: "BATERIA", etiqueta: "Batería" },
  { codigo: "BANDA_MUSICAL", etiqueta: "Banda musical" },
  { codigo: "TEMA_INEDITO", etiqueta: "Tema inédito" },
];

// Rubros sin categoría forman su propio grupo, siempre al final.
const SIN_CATEGORIA = "sin-categoria";

function codigoDesdeNombre(nombre, existentes) {
  const base = nombre.normalize("NFKD").replace(/\p{M}/gu, "").toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "") || "RUBRO";
  const usados = new Set(existentes.map((r) => r.codigo.toUpperCase()));
  let codigo = base;
  for (let sufijo = 2; usados.has(codigo); sufijo += 1) codigo = `${base}_${sufijo}`;
  return codigo;
}

function etiquetaTipoSujeto(codigo) {
  return TIPOS_SUJETO.find((t) => t.codigo === codigo)?.etiqueta ?? codigo;
}

function esCategoriaInfantil(categoriaId, categorias = []) {
  if (!categoriaId) return false;
  const cat = categorias.find((c) => c.id === categoriaId);
  return Boolean(cat?.esInfantil);
}

function esRubroOPadreInfantil({ categoriaId, padreId }, categorias = [], rubros = []) {
  if (esCategoriaInfantil(categoriaId, categorias)) return true;
  if (!padreId) return false;
  const porId = new Map(rubros.map((r) => [r.id, r]));
  const visitados = new Set();
  let actualId = padreId;
  while (actualId && !visitados.has(actualId)) {
    visitados.add(actualId);
    const padre = porId.get(actualId);
    if (!padre) break;
    if (padre.reinaInfantil || esCategoriaInfantil(padre.categoriaId, categorias)) return true;
    actualId = padre.padreId ?? null;
  }
  return false;
}

function descripcionModalidad(modalidadCalculo, sumaAComparsa) {
  if (modalidadCalculo === "FIJO_INDIVIDUAL") {
    return `Fijo individual · Promedio de noches válidas · ${sumaAComparsa ? "Suma a la comparsa" : "No suma a la comparsa"}`;
  }
  if (modalidadCalculo === "FIJO_GENERAL") {
    return "Fijo general · Suma de las noches · Suma a la comparsa";
  }
  if (modalidadCalculo === "ALEATORIO") {
    return "Aleatorio · Promedio de noches válidas · No suma a la comparsa";
  }
  return "Elegí una modalidad antes de publicar el reglamento.";
}

function calculoDelRubro(datos, { esInfantil = false } = {}) {
  if (datos.padreId) {
    return { modalidadCalculo: null, reinaInfantil: false, ...(esInfantil ? { sumaAComparsa: false } : {}) };
  }
  const modalidadCalculo = datos.tipoRubro === "ALEATORIO"
    ? "ALEATORIO"
    : (esInfantil && datos.modalidadFija === "FIJO_GENERAL" ? "FIJO_INDIVIDUAL" : datos.modalidadFija || null);
  if (!modalidadCalculo) {
    return { modalidadCalculo: null, reinaInfantil: false, ...(esInfantil ? { sumaAComparsa: false } : {}) };
  }
  const reinaInfantil = modalidadCalculo === "FIJO_INDIVIDUAL" && datos.tipoSujeto === "PERSONA" && !!datos.reinaInfantil;
  if (modalidadCalculo === "ALEATORIO" || reinaInfantil || esInfantil) {
    return { modalidadCalculo, sumaAComparsa: false, reinaInfantil };
  }
  if (modalidadCalculo === "FIJO_GENERAL") {
    return { modalidadCalculo, sumaAComparsa: true, reinaInfantil: false };
  }
  return { modalidadCalculo, sumaAComparsa: datos.sumaAComparsa !== false, reinaInfantil: false };
}

function ModalidadCalculo({ datos, actualizar, guardando, esInfantil = false }) {
  const id = useId();
  if (datos.padreId) {
    return (
      <p className={styles.campoAyuda}>
        El rubro principal define cómo se computa este subrubro.
        {esInfantil ? " Los rubros infantiles no suman al puntaje general de la comparsa." : ""}
      </p>
    );
  }
  const { modalidadCalculo, sumaAComparsa, reinaInfantil } = calculoDelRubro(datos, { esInfantil });
  return (
    <div>
      {datos.tipoRubro !== "ALEATORIO" && (
        <label className={styles.edicionCampo}>
          Modalidad de cálculo
          <select
            name="modalidadCalculoRubro"
            aria-label="Modalidad de cálculo"
            aria-describedby={id}
            value={esInfantil && datos.modalidadFija === "FIJO_GENERAL" ? "FIJO_INDIVIDUAL" : datos.modalidadFija}
            disabled={guardando}
            onChange={(evento) => {
              const siguiente = evento.target.value;
              actualizar("modalidadFija", siguiente);
              if (siguiente === "FIJO_GENERAL") actualizar("sumaAComparsa", true);
              if (siguiente === "FIJO_INDIVIDUAL" && esInfantil) actualizar("sumaAComparsa", false);
            }}
          >
            <option value="">Pendiente de definir</option>
            <option value="FIJO_INDIVIDUAL">Fijo individual</option>
            {!esInfantil && <option value="FIJO_GENERAL">Fijo general</option>}
          </select>
        </label>
      )}
      <p id={id} className={styles.campoAyuda}>
        {descripcionModalidad(modalidadCalculo, sumaAComparsa)}
        {esInfantil ? " Los rubros infantiles compiten en su categoría infantil y no suman al puntaje general de la comparsa." : ""}
      </p>
      {modalidadCalculo === "FIJO_INDIVIDUAL" && !esInfantil && !reinaInfantil && (
        <label>
          <input
            name="sumaAComparsa"
            type="checkbox"
            checked={datos.sumaAComparsa !== false}
            disabled={guardando}
            onChange={(evento) => actualizar("sumaAComparsa", evento.target.checked)}
          />
          Suma al puntaje general de la comparsa
        </label>
      )}
      {modalidadCalculo === "FIJO_INDIVIDUAL" && datos.tipoSujeto === "PERSONA" && (
        <label>
          <input name="reinaInfantil" type="checkbox" checked={!!datos.reinaInfantil} disabled={guardando}
            onChange={(evento) => {
              actualizar("reinaInfantil", evento.target.checked);
              if (evento.target.checked) actualizar("sumaAComparsa", false);
            }} />
          Reina Infantil: usar el mejor promedio de uno o dos trajes
        </label>
      )}
    </div>
  );
}

function describirParticipacion(rubro) {
  if (rubro.tipoRubro === "ALEATORIO") {
    if (rubro.cupoColectivoPorComparsa) {
      return `Solo nominados colectivos (hasta ${rubro.cupoColectivoPorComparsa} por comparsa)`;
    }
    if (rubro.nominadosMaximosPorComparsa) {
      return `Solo nominados (hasta ${rubro.nominadosMaximosPorComparsa} por comparsa)`;
    }
    if (rubro.nominadosMaximos) return `Solo nominados (hasta ${rubro.nominadosMaximos} en total)`;
    return "Solo nominados";
  }
  if (rubro.tipoRubro === null) return "Rubro fijo (compiten todas las comparsas)";
  return "Compiten todas las comparsas";
}

function descendientesDe(rubroId, listaRubros) {
  const hijosPorPadre = new Map();
  for (const r of listaRubros) {
    if (!r.padreId) continue;
    if (!hijosPorPadre.has(r.padreId)) hijosPorPadre.set(r.padreId, []);
    hijosPorPadre.get(r.padreId).push(r.id);
  }
  const visitados = new Set();
  const pila = [rubroId];
  while (pila.length > 0) {
    const actual = pila.pop();
    if (visitados.has(actual)) continue;
    visitados.add(actual);
    for (const hijo of hijosPorPadre.get(actual) ?? []) pila.push(hijo);
  }
  return visitados;
}

function ordenarJerarquicamente(listaGrupo) {
  const idsEnGrupo = new Set(listaGrupo.map((r) => r.id));
  const hijosPorPadre = new Map();
  const raices = [];
  for (const r of listaGrupo) {
    if (r.padreId && idsEnGrupo.has(r.padreId)) {
      if (!hijosPorPadre.has(r.padreId)) hijosPorPadre.set(r.padreId, []);
      hijosPorPadre.get(r.padreId).push(r);
    } else {
      raices.push(r);
    }
  }
  const resultado = [];
  const agregados = new Set();
  function visitar(item, nivel) {
    if (agregados.has(item.id)) return;
    agregados.add(item.id);
    resultado.push({ rubro: item, nivel });
    for (const hijo of hijosPorPadre.get(item.id) ?? []) {
      visitar(hijo, nivel + 1);
    }
  }
  for (const r of raices) visitar(r, 0);
  for (const r of listaGrupo) visitar(r, 0);
  return resultado;
}

function IconoMas() {
  return (
    <svg className={styles.icono} width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

export function PasoReglamento({ edicion, versionActiva, especialidades, api, soloLectura, errorVersion, alCargarEspecialidades }) {
  const idRubros = useId();
  const idCategorias = useId();
  const [rubros, setRubros] = useState(null);
  const [categorias, setCategorias] = useState(null);
  const [errorCarga, setErrorCarga] = useState("");
  const [recarga, setRecarga] = useState(0);
  const [guardando, setGuardando] = useState(false);
  // Grupo (categoría) donde está abierto el formulario de alta de rubro.
  const [formularioEn, setFormularioEn] = useState(null);
  // Cada aviso se muestra junto al grupo donde ocurrió la acción, no al principio de la página.
  const [mensaje, setMensaje] = useState(null);
  const [rubroAEliminar, setRubroAEliminar] = useState(null);
  const [rubroAEditar, setRubroAEditar] = useState(null);
  const [categoriaAEliminar, setCategoriaAEliminar] = useState(null);
  const [cambioEspecialidadPendiente, setCambioEspecialidadPendiente] = useState(null);
  const [cambioTipoPendiente, setCambioTipoPendiente] = useState(null);
  // Plantilla Goya precargada: acción sensible sobre un borrador, con confirmación y resumen.
  const [confirmarPlantilla, setConfirmarPlantilla] = useState(false);
  const [aplicandoPlantilla, setAplicandoPlantilla] = useState(false);
  const [resumenPlantilla, setResumenPlantilla] = useState(null);
  const [permiteReintentarPlantilla, setPermiteReintentarPlantilla] = useState(false);

  const versionId = versionActiva?.id ?? null;
  const editable = !soloLectura && versionActiva?.estado === "BORRADOR";
  // Rubros y categorías se vuelven a pedir solos (cambios de otro administrador); en pausa mientras se guarda o confirma.
  const { pulso } = useActualizacionEnVivo({
    pausado:
      guardando
      || confirmarPlantilla || aplicandoPlantilla
      || rubroAEliminar !== null
      || rubroAEditar !== null
      || categoriaAEliminar !== null
      || cambioEspecialidadPendiente !== null
      || cambioTipoPendiente !== null,
  });

  useEffect(() => {
    if (!versionId || typeof api.listarRubros !== "function") return;
    const controlador = new AbortController();
    async function cargar() {
      setErrorCarga("");
      try {
        const [resRubros, resEscala] = await Promise.all([
          api.listarRubros(edicion.id, versionId, controlador.signal),
          typeof api.obtenerEscala === "function"
            ? api.obtenerEscala(edicion.id, versionId, controlador.signal)
            : Promise.resolve({ ok: true, cuerpo: null }),
        ]);
        if (controlador.signal.aborted) return;
        if (resRubros.ok) setRubros(resRubros.cuerpo.items ?? []);
        else setErrorCarga(resRubros.cuerpo?.mensaje ?? "No se pudieron cargar los rubros.");

        if (resEscala.ok) {
          const actual = resEscala.cuerpo ?? null;
          if (!actual?.minimo && editable && typeof api.guardarEscala === "function") {
            const guardada = await api.guardarEscala(edicion.id, versionId, 1, 5);
            if (!controlador.signal.aborted && !guardada.ok) {
              setErrorCarga(guardada.cuerpo?.mensaje ?? "No se pudo aplicar la escala fija de 1 a 5.");
            }
          }
        }
      } catch {
        if (!controlador.signal.aborted) setErrorCarga("No se pudo cargar la evaluación. Revisá la conexión.");
      }
    }
    cargar();
    return () => controlador.abort();
  }, [api, edicion.id, versionId, editable, recarga, pulso]);

  // Las categorías agrupan rubros de esta versión; si son infantiles, impiden sumar a comparsa.
  useEffect(() => {
    if (!versionId || typeof api.listarCategoriasRubro !== "function") return;
    const controlador = new AbortController();
    api.listarCategoriasRubro(edicion.id, versionId, controlador.signal).then((res) => {
      if (!controlador.signal.aborted && res.ok) setCategorias(res.cuerpo.items ?? []);
    }).catch(() => {});
    return () => controlador.abort();
  }, [api, edicion.id, versionId, recarga, pulso]);

  if (!versionId) {
    return (
      <section className="admin-configuracion-grupo">
        <h3>Evaluación</h3>
        <p>
          {errorVersion
            ? "No se pudo cargar el borrador del reglamento. Revisá el aviso y reintentá."
            : "Esta edición todavía no tiene una versión de reglamento disponible."}
        </p>
      </section>
    );
  }

  function avisar(grupo, texto, tipo = "ok") {
    setMensaje({ grupo, texto, tipo });
  }

  async function aplicarPlantilla() {
    if (!editable || aplicandoPlantilla || guardando || typeof api.aplicarPlantillaGoya !== "function") return;
    setAplicandoPlantilla(true);
    setMensaje(null);
    try {
      const res = await api.aplicarPlantillaGoya(edicion.id, versionId);
      if (!res.ok) {
        const codigo = res.cuerpo?.error ?? res.cuerpo?.code;
        const texto = codigo === "version_no_borrador"
          ? "La versión ya no está en borrador; no se puede aplicar la plantilla."
          : res.cuerpo?.mensaje ?? "No se pudo aplicar la plantilla Goya. Revisá la conexión y reintentá.";
        avisar("plantilla", texto, "error");
        return;
      }
      const cuerpo = res.cuerpo ?? {};
      setResumenPlantilla(cuerpo.resumen ?? null);
      setPermiteReintentarPlantilla(cuerpo.razon === "ya_aplicada");
      avisar(
        "plantilla",
        cuerpo.razon === "ya_aplicada"
          ? "La plantilla Goya ya estaba aplicada; se recargaron rubros, categorías y escala."
          : "Plantilla Goya aplicada. Podés editar rubros y categorías hasta publicar.",
      );
      // Los effects existentes recargan rubros, categorías y escala al cambiar recarga.
      setRecarga((n) => n + 1);
      if (alCargarEspecialidades) {
        const lista = await api.listarEspecialidadesEdicion(edicion.id).catch(() => null);
        if (lista?.ok) alCargarEspecialidades(lista.cuerpo.items);
        else setErrorCarga("La plantilla se guardó. Volvé al paso 1 para recargar las especialidades.");
      }
    } catch {
      avisar("plantilla", "No se pudo aplicar la plantilla Goya. Revisá la conexión.", "error");
    } finally {
      setAplicandoPlantilla(false);
      setConfirmarPlantilla(false);
    }
  }

  const listaCategorias = categorias ?? [];
  const idsCategorias = new Set(listaCategorias.map((c) => c.id));
  const grupoDe = (rubro) => (rubro.categoriaId && idsCategorias.has(rubro.categoriaId) ? rubro.categoriaId : SIN_CATEGORIA);
  const ordenados = [...(rubros ?? [])].sort((a, b) => a.orden - b.orden);
  const sinCategoria = ordenados.filter((r) => grupoDe(r) === SIN_CATEGORIA);
  const grupos = [
    ...listaCategorias.map((categoria) => ({
      clave: categoria.id,
      nombre: categoria.nombre,
      categoria,
      rubros: ordenados.filter((r) => grupoDe(r) === categoria.id),
    })),
    // El grupo sin categoría se muestra si tiene rubros o si no hay ninguna categoría todavía.
    ...(sinCategoria.length > 0 || listaCategorias.length === 0
      ? [{ clave: SIN_CATEGORIA, nombre: "Sin categoría", categoria: null, rubros: sinCategoria }]
      : []),
  ];
  const padresConHijos = new Set(ordenados.map((r) => r.padreId).filter(Boolean));
  const nombresPorId = new Map(ordenados.map((r) => [r.id, r.nombre]));
  const sinEspecialidad = ordenados.filter(
    (r) => !padresConHijos.has(r.id) && (r.especialidadIds ?? []).length === 0,
  ).length;
  const esModerno = esReglamentoModerno(edicion);
  const esV23 = esGoyaV23(edicion);
  const sinModalidad = esModerno && editable
    ? ordenados.filter((r) => !r.padreId && !r.modalidadCalculo).length : 0;

  async function crearCategoria(evento) {
    evento.preventDefault();
    if (guardando || typeof api.crearCategoriaRubro !== "function") return;
    const form = evento.currentTarget;
    const formData = new FormData(form);
    const nombre = String(formData.get("nombre") ?? "").trim();
    if (!nombre) return;
    const esInfantil = formData.get("esInfantil") === "on";
    const orden = listaCategorias.reduce((maximo, c) => Math.max(maximo, c.orden ?? 0), 0) + 1;
    setGuardando(true);
    setMensaje(null);
    try {
      const res = await api.crearCategoriaRubro(edicion.id, versionId, {
        nombre,
        orden,
        ...(esInfantil ? { esInfantil: true } : {}),
      });
      if (res.ok) {
        setCategorias((prev) => [...(prev ?? []), res.cuerpo].sort((a, b) => a.orden - b.orden));
        form.reset();
        // El paso siguiente natural es cargar sus rubros: se abre el formulario dentro de la categoría.
        setFormularioEn(res.cuerpo.id);
        avisar(res.cuerpo.id, `Categoría «${res.cuerpo.nombre}» creada. Agregá su primer rubro.`);
      } else {
        avisar("categorias", res.cuerpo?.mensaje ?? "No se pudo crear la categoría.", "error");
      }
    } catch {
      avisar("categorias", "No se pudo crear la categoría. Revisá la conexión.", "error");
    } finally {
      setGuardando(false);
    }
  }

  async function confirmarBorradoCategoria() {
    if (!categoriaAEliminar || guardando || typeof api.eliminarCategoriaRubro !== "function") return;
    const categoria = categoriaAEliminar;
    setGuardando(true);
    setMensaje(null);
    try {
      const res = await api.eliminarCategoriaRubro(edicion.id, versionId, categoria.id);
      if (res.ok) {
        setCategorias((prev) => (prev ?? []).filter((c) => c.id !== categoria.id));
        if (formularioEn === categoria.id) setFormularioEn(null);
        avisar("categorias", `Categoría «${categoria.nombre}» eliminada.`);
      } else {
        avisar(categoria.id, res.cuerpo?.mensaje ?? "No se pudo eliminar la categoría.", "error");
      }
    } catch {
      avisar(categoria.id, "No se pudo eliminar la categoría. Revisá la conexión.", "error");
    } finally {
      setCategoriaAEliminar(null);
      setGuardando(false);
    }
  }

  // Crea el rubro en el grupo indicado y, si se eligieron especialidades, las asigna a continuación.
  async function crearRubro(grupo, datos) {
    if (guardando || typeof api.crearRubro !== "function") return false;
    const orden = (rubros ?? []).reduce((max, r) => Math.max(max, r.orden ?? 0), 0) + 1;
    const categoriaId = grupo === SIN_CATEGORIA ? null : grupo;
    const cupo = campoCupo(datos);
    const esInfantil = esRubroOPadreInfantil(
      { categoriaId, padreId: datos.padreId },
      categorias ?? [],
      rubros ?? [],
    );
    const cuerpo = {
      nombre: datos.nombre,
      codigo: codigoDesdeNombre(datos.nombre, rubros ?? []),
      orden,
      tipoSujeto: datos.tipoSujeto,
      tipoRubro: datos.tipoRubro || null,
      ...(esModerno
        ? calculoDelRubro(datos, { esInfantil })
        : (esInfantil ? { sumaAComparsa: false } : {})),
      evaluable: true,
      categoriaId,
      ...(datos.padreId ? { padreId: datos.padreId } : {}),
      ...(!datos.padreId && datos.puestosPremiados
        ? { puestosPremiados: Number(datos.puestosPremiados) }
        : {}),
      ...(datos.tipoRubro === "ALEATORIO"
        ? { [cupo]: Number(datos[cupo]) }
        : {}),
    };

    setGuardando(true);
    setMensaje(null);
    try {
      const res = await api.crearRubro(edicion.id, versionId, cuerpo);
      if (!res.ok) {
        avisar(grupo, res.cuerpo?.mensaje ?? "No se pudo crear el rubro.", "error");
        return false;
      }
      let creado = { especialidadIds: [], ...res.cuerpo };
      let avisoEspecialidades = "";
      if (datos.especialidadIds.length > 0 && typeof api.asignarEspecialidadesRubro === "function") {
        try {
          const asignadas = await api.asignarEspecialidadesRubro(edicion.id, versionId, creado.id, datos.especialidadIds);
          if (asignadas.ok) creado = { ...creado, especialidadIds: datos.especialidadIds };
          else avisoEspecialidades = " No se pudieron asignar las especialidades: marcalas en la lista.";
        } catch {
          avisoEspecialidades = " No se pudieron asignar las especialidades: marcalas en la lista.";
        }
      }
      setRubros((prev) => [...(prev ?? []), creado].sort((a, b) => a.orden - b.orden));
      avisar(
        grupo,
        `Rubro «${creado.nombre}» creado.${avisoEspecialidades}`,
        avisoEspecialidades ? "error" : "ok",
      );
      return true;
    } catch {
      avisar(grupo, "No se pudo crear el rubro. Revisá la conexión.", "error");
      return false;
    } finally {
      setGuardando(false);
    }
  }

  function pedirCambioEspecialidad(rubro, especialidadId) {
    if (!editable || guardando || typeof api.asignarEspecialidadesRubro !== "function") return;
    const especialidad = especialidades.find((e) => e.id === especialidadId);
    const marcada = (rubro.especialidadIds ?? []).includes(especialidadId);
    setCambioEspecialidadPendiente({
      rubro,
      especialidadId,
      especialidadNombre: especialidad?.nombre ?? especialidadId,
      marcada,
    });
  }

  async function alternarEspecialidad() {
    if (!cambioEspecialidadPendiente || !editable || guardando || typeof api.asignarEspecialidadesRubro !== "function") return;
    const { rubro, especialidadId } = cambioEspecialidadPendiente;
    const actuales = new Set(rubro.especialidadIds ?? []);
    if (actuales.has(especialidadId)) actuales.delete(especialidadId);
    else actuales.add(especialidadId);
    const siguiente = [...actuales];
    const grupo = grupoDe(rubro);

    setGuardando(true);
    setMensaje(null);
    try {
      const res = await api.asignarEspecialidadesRubro(edicion.id, versionId, rubro.id, siguiente);
      if (res.ok) {
        setRubros((prev) => prev.map((r) => (r.id === rubro.id ? { ...r, especialidadIds: siguiente } : r)));
        avisar(grupo, `Especialidades actualizadas para «${rubro.nombre}».`);
      } else {
        avisar(grupo, res.cuerpo?.mensaje ?? "No se pudieron actualizar las especialidades del rubro.", "error");
      }
    } catch {
      avisar(grupo, "No se pudo actualizar el rubro. Revisá la conexión.", "error");
    } finally {
      setCambioEspecialidadPendiente(null);
      setGuardando(false);
    }
  }

  function pedirCambioTipo(rubro, tipoSujeto) {
    if (!editable || guardando || tipoSujeto === rubro.tipoSujeto || typeof api.actualizarRubro !== "function") return;
    setCambioTipoPendiente({ rubro, tipoSujeto });
  }

  async function cambiarTipoSujeto() {
    if (!cambioTipoPendiente || !editable || guardando || typeof api.actualizarRubro !== "function") return;
    const { rubro, tipoSujeto } = cambioTipoPendiente;
    const grupo = grupoDe(rubro);
    setGuardando(true);
    setMensaje(null);
    try {
      const res = await api.actualizarRubro(edicion.id, versionId, rubro.id, { tipoSujeto });
      if (res.ok) {
        setRubros((prev) => prev.map((r) => (r.id === rubro.id ? { ...r, tipoSujeto, ...res.cuerpo } : r)));
        avisar(grupo, `«${rubro.nombre}» ahora puntúa: ${etiquetaTipoSujeto(tipoSujeto)}.`);
      } else {
        avisar(grupo, res.cuerpo?.mensaje ?? "No se pudo actualizar el rubro.", "error");
      }
    } catch {
      avisar(grupo, "No se pudo actualizar el rubro. Revisá la conexión.", "error");
    } finally {
      setCambioTipoPendiente(null);
      setGuardando(false);
    }
  }

  async function guardarEdicionRubro(rubro, cambios) {
    if (!editable || guardando || typeof api.actualizarRubro !== "function") return false;
    setGuardando(true);
    setMensaje(null);
    try {
      const res = await api.actualizarRubro(edicion.id, versionId, rubro.id, cambios);
      if (!res.ok) {
        avisar(cambios.categoriaId ?? SIN_CATEGORIA, res.cuerpo?.mensaje ?? "No se pudo actualizar el rubro.", "error");
        return false;
      }

      let actualizado = res.cuerpo;
      let errorEspecialidades = false;
      const actuales = rubro.especialidadIds ?? [];
      const cambiaronEspecialidades = cambios.especialidadIds.some((id) => !actuales.includes(id))
        || actuales.some((id) => !cambios.especialidadIds.includes(id));
      if (cambiaronEspecialidades && typeof api.asignarEspecialidadesRubro === "function") {
        try {
          const asignadas = await api.asignarEspecialidadesRubro(
            edicion.id, versionId, rubro.id, cambios.especialidadIds,
          );
          if (asignadas.ok) actualizado = { ...actualizado, especialidadIds: cambios.especialidadIds };
          else errorEspecialidades = true;
        } catch {
          errorEspecialidades = true;
        }
      } else if (cambiaronEspecialidades) {
        errorEspecialidades = true;
      }
      if (errorEspecialidades) {
        actualizado = { ...actualizado, especialidadIds: actuales };
      }
      setRubros((prev) => prev.map((actual) => (actual.id === rubro.id ? actualizado : actual)));
      avisar(
        actualizado.categoriaId ?? SIN_CATEGORIA,
        errorEspecialidades
          ? `Rubro «${actualizado.nombre}» actualizado, pero no se pudieron guardar sus especialidades.`
          : `Rubro «${actualizado.nombre}» actualizado.`,
        errorEspecialidades ? "error" : "ok",
      );
      setRubroAEditar(null);
      return true;
    } catch {
      avisar(cambios.categoriaId ?? SIN_CATEGORIA, "No se pudo actualizar el rubro. Revisá la conexión.", "error");
      return false;
    } finally {
      setGuardando(false);
    }
  }

  async function confirmarBorradoRubro() {
    if (!rubroAEliminar || guardando || typeof api.eliminarRubro !== "function") return;
    const rubro = rubroAEliminar;
    const grupo = grupoDe(rubro);
    setGuardando(true);
    setMensaje(null);
    try {
      const res = await api.eliminarRubro(edicion.id, versionId, rubro.id);
      if (res.ok) {
        // Los rubros que quedan se renumeran 1, 2, 3… sin huecos, y se guarda solo lo que cambió de número.
        const restantes = (rubros ?? []).filter((r) => r.id !== rubro.id).sort((a, b) => a.orden - b.orden);
        const numerados = restantes.map((r, indice) => ({ ...r, orden: indice + 1 }));
        const cambios = numerados
          .filter((r, indice) => restantes[indice].orden !== r.orden)
          .map((r) => ({ rubroId: r.id, orden: r.orden }));
        setRubros(numerados);
        avisar(grupo, `Rubro «${rubro.nombre}» eliminado.`);
        if (cambios.length > 0 && typeof api.reordenarRubros === "function") {
          const renumerado = await api.reordenarRubros(edicion.id, versionId, cambios);
          if (!renumerado.ok) {
            avisar(grupo, renumerado.cuerpo?.mensaje ?? "El rubro se eliminó, pero no se pudo renumerar la lista.", "error");
          }
        }
      } else {
        avisar(grupo, res.cuerpo?.mensaje ?? "No se pudo eliminar el rubro.", "error");
      }
    } catch {
      avisar(grupo, "No se pudo eliminar el rubro. Revisá la conexión.", "error");
    } finally {
      setRubroAEliminar(null);
      setGuardando(false);
    }
  }

  const puedeCrearRubros = editable && typeof api.crearRubro === "function";
  const puedeCrearCategorias = editable && typeof api.crearCategoriaRubro === "function";

  return (
    <>
      <section aria-labelledby={idRubros} className={styles.paso}>
        <div className={styles.encabezado}>
          <div>
            <h3 id={idRubros} className={styles.titulo}>Rubros por categoría</h3>
            <p className={styles.resumen}>
              {rubros === null
                ? "Cargando rubros…"
                : `${ordenados.length} ${ordenados.length === 1 ? "rubro" : "rubros"} · ${listaCategorias.length} ${listaCategorias.length === 1 ? "categoría" : "categorías"}`}
              {sinEspecialidad > 0 && (
                <span className={styles.resumenAlerta}>
                  {" · "}{sinEspecialidad} sin especialidad
                </span>
              )}
              {sinModalidad > 0 && (
                <span className={styles.resumenAlerta}>{" · "}{sinModalidad} sin modalidad de cálculo</span>
              )}
            </p>
          </div>
          <span className={styles.escala}>Escala fija: 1 a 5</span>
        </div>
        {esModerno && (
          <details className={styles.reglas}>
            <summary>Cómo se calcula el puntaje</summary>
            <ul>
              <li>Las noches suspendidas no cuentan.</li>
              <li>Se evalúan todos los carros alegóricos y solo suma el mejor acumulado de cada comparsa. La Carroza de Reina suma aparte.</li>
              <li>Los demás fijos con varios sujetos por comparsa bloquean el cálculo.</li>
            </ul>
          </details>
        )}
        {errorCarga && (
          <div className={styles.errorCarga} role="alert">
            <p>{errorCarga}</p>
            <button type="button" onClick={() => setRecarga((n) => n + 1)}>Reintentar carga</button>
          </div>
        )}

        {mensaje?.grupo === "plantilla" && <Mensaje mensaje={mensaje} />}
        {editable && typeof api.aplicarPlantillaGoya === "function"
          && ((rubros?.length === 0 && categorias?.length === 0) || permiteReintentarPlantilla) && (
          <section className={styles.plantilla} aria-label={esV23 ? "Plantilla Goya 2027 V2.3" : "Plantilla Goya"}>
            <div>
              <p className={styles.plantillaTitulo}>{esV23 ? "Plantilla Goya 2027 V2.3" : "Plantilla Goya (proyecto 2027)"}</p>
              <p className={styles.campoAyuda}>
                Carga categorías, rubros y especialidades de referencia. Puedes editarlos hasta publicar el reglamento.
              </p>
            </div>
            <button
              type="button"
              className={styles.plantillaBoton}
              disabled={aplicandoPlantilla || guardando}
              onClick={() => setConfirmarPlantilla(true)}
            >
              {aplicandoPlantilla ? "Aplicando…" : esV23 ? (
                "Aplicar plantilla Goya 2027 V2.3"
              ) : (
                <>Aplicar plantilla Goya<span className={styles.oculto}> (proyecto 2027)</span></>
              )}
            </button>
          </section>
        )}

        {resumenPlantilla && (
          <div className={styles.plantillaResumen} role="status">
            <p className={styles.plantillaResumenTitulo}>Resumen de la plantilla aplicada</p>
            <p className={styles.meta}>
              {`Categorías: ${resumenPlantilla.categorias ?? 0} · Rubros generales: ${resumenPlantilla.rubrosGenerales ?? 0}`
                + ` · Subrubros: ${resumenPlantilla.subrubros ?? 0} · Especialidades: ${resumenPlantilla.especialidades ?? 0}`}
            </p>
            {resumenPlantilla.infantiles > 0 && <>
              <p className={styles.meta}>
                Fijos individuales: {resumenPlantilla.individuales} · Aleatorios: {resumenPlantilla.aleatorios} · Infantiles: {resumenPlantilla.infantiles}
              </p>
              {esV23 ? (
                <p className={styles.resumenAlerta}>
                  Matriz general: 60/60/60 (180 por noche; Coreografía 20/10/0 con J2 en Grupos). Los {resumenPlantilla.infantiles} rubros infantiles quedaron como fijos individuales sin aporte al puntaje general ni evaluación de J3.
                </p>
              ) : (
                <p className={styles.resumenAlerta}>
                  Los {resumenPlantilla.infantiles} rubros infantiles se cargaron como fijos individuales sin aporte al puntaje general de comparsa.
                  Revisá Comisión de Frente: figura como fijo individual y como parte de Coreografía.
                </p>
              )}
            </>}
            {Number(resumenPlantilla.adicionales) > 0 && (
              <p className={styles.resumenAlerta}>
                Hay {resumenPlantilla.adicionales} rubros «A revisar» pendientes de decisión antes de publicar.
                No adjudican premios ni definen ganadores.
              </p>
            )}
          </div>
        )}

        {puedeCrearCategorias && (
          <section aria-labelledby={idCategorias} className={styles.nuevaCategoria}>
            <h4 id={idCategorias} className={styles.tituloSecundario}>Nueva categoría</h4>
            <form onSubmit={crearCategoria} aria-busy={guardando} className={styles.formCategoria}>
              <label>
                <span className={styles.oculto}>Nombre de la categoría</span>
                <input name="nombre" required disabled={guardando} autoComplete="off" placeholder="Ej.: Reina" />
              </label>
              <label className={styles.infantil}>
                <input type="checkbox" name="esInfantil" disabled={guardando} />
                <span>Categoría infantil <small>No suma a comparsa</small></span>
              </label>
              <button type="submit" disabled={guardando}>
                {guardando ? "Guardando…" : "Agregar categoría"}
              </button>
            </form>
            {mensaje?.grupo === "categorias" && <Mensaje mensaje={mensaje} />}
          </section>
        )}

        {rubros !== null && (
          <div className={styles.grupos}>
            {grupos.map((grupo) => (
              <GrupoRubros
                es2027={esModerno}
                key={grupo.clave}
                grupo={grupo}
                categorias={listaCategorias}
                todosLosRubros={ordenados}
                padresConHijos={padresConHijos}
                nombresPorId={nombresPorId}
                especialidades={especialidades}
                editable={editable}
                guardando={guardando}
                puedeCrear={puedeCrearRubros}
                puedeEliminarRubro={editable && typeof api.eliminarRubro === "function"}
                puedeEliminarCategoria={editable && typeof api.eliminarCategoriaRubro === "function"}
                puedeCambiarTipo={editable && typeof api.actualizarRubro === "function"}
                puedeEditarRubro={editable && typeof api.actualizarRubro === "function"}
                formularioAbierto={formularioEn === grupo.clave}
                mensaje={mensaje?.grupo === grupo.clave ? mensaje : null}
                alAbrirFormulario={() => { setMensaje(null); setFormularioEn(grupo.clave); }}
                alCerrarFormulario={() => setFormularioEn(null)}
                alCrearRubro={(datos) => crearRubro(grupo.clave, datos)}
                alAlternarEspecialidad={pedirCambioEspecialidad}
                alCambiarTipo={pedirCambioTipo}
                alEliminarRubro={setRubroAEliminar}
                alEditarRubro={setRubroAEditar}
                alEliminarCategoria={setCategoriaAEliminar}
              />
            ))}
          </div>
        )}
      </section>

      {categoriaAEliminar && (
        <Modal
          title="Eliminar categoría"
          closeDisabled={guardando}
          onClose={() => { if (!guardando) setCategoriaAEliminar(null); }}
        >
          <p>
            ¿Confirmás eliminar la categoría <strong>{categoriaAEliminar.nombre}</strong>? No tiene rubros, así que
            no se pierde ningún ítem de la planilla.
          </p>
          <button type="button" disabled={guardando} onClick={() => setCategoriaAEliminar(null)}>Cancelar</button>{" "}
          <button type="button" disabled={guardando} onClick={confirmarBorradoCategoria}>
            Confirmar eliminación
          </button>
        </Modal>
      )}

      {rubroAEliminar && (
        <Modal
          title="Eliminar rubro"
          closeDisabled={guardando}
          onClose={() => { if (!guardando) setRubroAEliminar(null); }}
        >
          <p>
            ¿Confirmás eliminar el rubro <strong>{rubroAEliminar.nombre}</strong>? Los rubros siguientes se
            renumeran para no dejar huecos.
          </p>
          <button type="button" disabled={guardando} onClick={() => setRubroAEliminar(null)}>Cancelar</button>{" "}
          <button type="button" disabled={guardando} onClick={confirmarBorradoRubro}>
            Confirmar eliminación
          </button>
        </Modal>
      )}

      {cambioEspecialidadPendiente && (
        <Modal
          title="Cambiar especialidades del rubro"
          closeDisabled={guardando}
          onClose={() => { if (!guardando) setCambioEspecialidadPendiente(null); }}
        >
          <p>
            ¿Confirmás {cambioEspecialidadPendiente.marcada ? "quitar" : "asignar"} la especialidad{" "}
            <strong>{cambioEspecialidadPendiente.especialidadNombre}</strong> en el rubro{" "}
            <strong>{cambioEspecialidadPendiente.rubro.nombre}</strong>?
          </p>
          <button type="button" disabled={guardando} onClick={() => setCambioEspecialidadPendiente(null)}>
            Cancelar
          </button>{" "}
          <button type="button" disabled={guardando} onClick={alternarEspecialidad}>
            {guardando ? "Guardando…" : "Confirmar cambio"}
          </button>
        </Modal>
      )}

      {cambioTipoPendiente && (
        <Modal
          title="Cambiar sujeto del rubro"
          closeDisabled={guardando}
          onClose={() => { if (!guardando) setCambioTipoPendiente(null); }}
        >
          <p>
            ¿Confirmás cambiar qué puntúa el rubro <strong>{cambioTipoPendiente.rubro.nombre}</strong> de{" "}
            <strong>{etiquetaTipoSujeto(cambioTipoPendiente.rubro.tipoSujeto)}</strong> a{" "}
            <strong>{etiquetaTipoSujeto(cambioTipoPendiente.tipoSujeto)}</strong>?
          </p>
          <button type="button" disabled={guardando} onClick={() => setCambioTipoPendiente(null)}>
            Cancelar
          </button>{" "}
          <button type="button" disabled={guardando} onClick={cambiarTipoSujeto}>
            {guardando ? "Guardando…" : "Confirmar cambio"}
          </button>
        </Modal>
      )}
      {confirmarPlantilla && (
        <Modal
          title={esV23 ? "Aplicar plantilla Goya 2027 V2.3" : "Aplicar plantilla Goya"}
          closeDisabled={aplicandoPlantilla}
          onClose={() => { if (!aplicandoPlantilla) setConfirmarPlantilla(false); }}
        >
          {esV23 ? (
            <>
              <p>
                ¿Confirmás aplicar la plantilla Goya 2027 V2.3 sobre la versión {versionActiva?.numero}?
                Se cargan categorías, rubros y especialidades de referencia. La plantilla es editable:
                podés ajustarla hasta publicar el reglamento.
              </p>
              <p>Incluye 7 rubros fijos generales con 24 subrubros (60/60/60 = 180 por noche; Coreografía 20/10/0 con J2 en Grupos), 12 fijos individuales (Comisión de Frente sin aporte duplicado), 11 aleatorios con cupo 4 y 11 infantiles.</p>
              <p>Los 11 rubros infantiles solo se asignan a Baile y Vestuario (sin J3) y no suman al puntaje general de comparsa. Los cuatro premios de traje identifican a la persona evaluada.</p>
            </>
          ) : (
            <>
              <p>
                ¿Confirmás aplicar la plantilla Goya (proyecto 2027) sobre la versión {versionActiva?.numero}?
                Se cargan categorías, rubros y especialidades de referencia. La plantilla es editable:
                podés ajustarla hasta publicar el reglamento.
              </p>
              <p>Incluye 7 rubros fijos generales con 24 subrubros, 13 fijos individuales, 8 aleatorios y 9 infantiles. Las princesas son los puestos 2 y 3 de Reina del Carnaval.</p>
              <p>Se completarán las especialidades faltantes de Baile, Vestuario y Batería según corresponda en cada rubro.</p>
              <p>Los 9 rubros infantiles se cargan como fijos individuales para su categoría infantil y no suman al puntaje general de la comparsa. Revisá especialidades y cupos antes de publicar.</p>
            </>
          )}
          <button type="button" disabled={aplicandoPlantilla} onClick={() => setConfirmarPlantilla(false)}>
            Cancelar
          </button>{" "}
          <button type="button" disabled={aplicandoPlantilla} onClick={aplicarPlantilla}>
            {aplicandoPlantilla ? "Aplicando…" : "Aplicar plantilla"}
          </button>
        </Modal>
      )}
      {rubroAEditar && (
        <EditarRubroModal
          es2027={esModerno}
          rubro={rubroAEditar}
          todosLosRubros={ordenados}
          tieneHijos={padresConHijos.has(rubroAEditar.id)}
          categorias={listaCategorias}
          especialidades={especialidades}
          guardando={guardando}
          alGuardar={(cambios) => guardarEdicionRubro(rubroAEditar, cambios)}
          alCerrar={() => { if (!guardando) setRubroAEditar(null); }}
        />
      )}
    </>
  );
}

function Mensaje({ mensaje }) {
  return (
    <p
      className={mensaje.tipo === "error" ? styles.mensajeError : styles.mensajeOk}
      role={mensaje.tipo === "error" ? "alert" : "status"}
    >
      {mensaje.texto}
    </p>
  );
}

function GrupoRubros({
  es2027,
  grupo, categorias = [], todosLosRubros, padresConHijos, nombresPorId, especialidades, editable, guardando, puedeCrear,
  puedeEliminarRubro, puedeEliminarCategoria, puedeCambiarTipo, puedeEditarRubro, formularioAbierto,
  mensaje, alAbrirFormulario, alCerrarFormulario, alCrearRubro, alAlternarEspecialidad, alCambiarTipo,
  alEliminarRubro, alEditarRubro, alEliminarCategoria,
}) {
  const idTitulo = useId();
  const idContenido = useId();
  const [abierto, setAbierto] = useState(true);
  const cantidad = grupo.rubros.length;
  const destino = grupo.categoria ? `en ${grupo.nombre}` : "sin categoría";
  const filasJerarquicas = ordenarJerarquicamente(grupo.rubros);

  return (
    <section aria-labelledby={idTitulo} className={styles.grupo}>
      <header className={styles.grupoCabecera}>
        <h4 className={grupo.categoria ? styles.grupoTitulo : styles.grupoTituloNeutro}>
          <button type="button" className={styles.grupoNombre} aria-expanded={abierto}
            aria-controls={idContenido} aria-labelledby={idTitulo} onClick={() => setAbierto(valor => !valor)}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M5 2.5 10.5 8 5 13.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span id={idTitulo}>{grupo.nombre}</span>
            <span className={styles.grupoCantidad}>
              {cantidad} {cantidad === 1 ? "rubro" : "rubros"}
              {grupo.categoria?.esInfantil ? " · Infantil · no suma a comparsa" : ""}
            </span>
          </button>
        </h4>
        <div className={styles.grupoAcciones}>
          {grupo.categoria && cantidad === 0 && puedeEliminarCategoria && (
            <button
              type="button"
              className={styles.botonPeligro}
              disabled={guardando}
              aria-label={`Eliminar categoría ${grupo.nombre}`}
              onClick={() => alEliminarCategoria(grupo.categoria)}
            >
              Eliminar
            </button>
          )}
          {puedeCrear && !formularioAbierto && (
            <button
              type="button"
              className={styles.botonAgregar}
              disabled={guardando}
              aria-label={`Agregar rubro ${destino}`}
              onClick={() => { setAbierto(true); alAbrirFormulario(); }}
            >
              <IconoMas />
              Agregar rubro
            </button>
          )}
        </div>
      </header>

      {mensaje && <Mensaje mensaje={mensaje} />}

      <div id={idContenido} hidden={!abierto}>
      {cantidad === 0 && !formularioAbierto && (
        <p className={styles.vacio}>
          {grupo.categoria ? "Esta categoría todavía no tiene rubros." : "Todavía no hay rubros cargados."}
        </p>
      )}

      {cantidad > 0 && (
        <ol className={styles.filas}>
          {filasJerarquicas.map(({ rubro, nivel }, indice) => (
            <FilaRubro
              es2027={es2027}
              key={rubro.id}
              numero={indice + 1}
              rubro={rubro}
              nivel={nivel}
              nombrePadre={rubro.padreId ? (nombresPorId.get(rubro.padreId) ?? null) : null}
              tieneHijos={padresConHijos.has(rubro.id)}
              especialidades={especialidades}
              editable={editable}
              guardando={guardando}
              puedeEliminar={puedeEliminarRubro}
              puedeCambiarTipo={puedeCambiarTipo}
              puedeEditar={puedeEditarRubro}
              alAlternarEspecialidad={alAlternarEspecialidad}
              alCambiarTipo={alCambiarTipo}
              alEliminar={alEliminarRubro}
              alEditar={alEditarRubro}
            />
          ))}
        </ol>
      )}

      {formularioAbierto && (
        <FormularioRubro
          es2027={es2027}
          categoriaId={grupo.categoria?.id ?? null}
          categorias={categorias}
          esInfantil={Boolean(grupo.categoria?.esInfantil)}
          destino={destino}
          todosLosRubros={todosLosRubros}
          especialidades={especialidades}
          guardando={guardando}
          alEnviar={alCrearRubro}
          alCerrar={alCerrarFormulario}
        />
      )}
      </div>
    </section>
  );
}

function FilaRubro({
  es2027,
  numero, rubro, nivel = 0, nombrePadre = null, tieneHijos = false, especialidades, editable, guardando,
  puedeEliminar, puedeCambiarTipo, puedeEditar, alAlternarEspecialidad, alCambiarTipo, alEliminar, alEditar,
}) {
  const marcadas = rubro.especialidadIds ?? [];
  return (
    <li className={`${styles.fila} ${nivel > 0 ? styles.filaSubrubro : ""}`}>
      <div className={styles.filaCabecera}>
        <p className={styles.filaTitulo}>
          {numero}. {rubro.nombre}
          {nombrePadre && (
            <span className={styles.subrubroEtiqueta}>Sub-rubro de {nombrePadre}</span>
          )}
          {tieneHijos && (
            <span className={styles.padreBadge}>{rubro.reinaInfantil ? "Reina Infantil · Mejor traje" : "Agrupa sub-rubros (suma hijos)"}</span>
          )}
        </p>
        <div className={styles.filaAcciones}>
          {puedeEditar && (
            <button type="button" disabled={guardando} aria-label={`Editar rubro ${rubro.nombre}`} onClick={() => alEditar(rubro)}>
              Editar
            </button>
          )}
          {puedeEliminar && (
            <button
              type="button"
              className={styles.botonPeligro}
              disabled={guardando}
              aria-label={`Eliminar rubro ${rubro.nombre}`}
              onClick={() => alEliminar(rubro)}
            >
              Eliminar
            </button>
          )}
        </div>
      </div>

      <div className={styles.filaDetalle}>
        {puedeCambiarTipo ? (
          <label className={styles.tipoEnLinea}>
            <span>Puntúa</span>
            <select
              name={`tipoSujeto_${rubro.id}`}
              value={rubro.tipoSujeto}
              disabled={guardando}
              aria-label={`Puntúa ${rubro.nombre}`}
              onChange={(e) => alCambiarTipo(rubro, e.target.value)}
            >
              {TIPOS_SUJETO.map((t) => (
                <option key={t.codigo} value={t.codigo}>{t.etiqueta}</option>
              ))}
            </select>
          </label>
        ) : (
          <span className={styles.meta}>Puntúa: {etiquetaTipoSujeto(rubro.tipoSujeto)}</span>
        )}
        <span className={styles.meta}>{describirParticipacion(rubro)}</span>
        {es2027 && !rubro.padreId && (
          <span className={styles.meta}>
            {rubro.modalidadCalculo
              ? descripcionModalidad(rubro.modalidadCalculo, rubro.sumaAComparsa !== false)
              : (editable ? "Modalidad pendiente" : "Sin modalidad registrada")}
          </span>
        )}
      </div>

      <div className={`${styles.especialidades} ${controles.chips}`} role="group" aria-label={`Especialidades que puntúan ${rubro.nombre}`}>
        <span className={styles.especialidadesEtiqueta}>Lo puntúa</span>
        {tieneHijos && marcadas.length === 0 ? (
          <span className={styles.meta}>{rubro.reinaInfantil ? "Se usa el mejor promedio de los trajes de la candidata." : "Se calcula sumando sus sub-rubros."}</span>
        ) : especialidades.length === 0 ? (
          <span className={styles.meta}>Primero agregá especialidades en el paso 1.</span>
        ) : (
          especialidades.map((esp) => (
            <label key={esp.id} className={controles.chip}>
              <input
                type="checkbox"
                name={`especialidadRubro_${rubro.id}_${esp.id}`}
                checked={marcadas.includes(esp.id)}
                disabled={!editable || guardando || (tieneHijos && !marcadas.includes(esp.id))}
                onChange={() => alAlternarEspecialidad(rubro, esp.id)}
              />
              <span>{esp.nombre}</span>
            </label>
          ))
        )}
        {!tieneHijos && especialidades.length > 0 && marcadas.length === 0 && (
          <span className={controles.alerta}>Ningún jurado lo puntúa</span>
        )}
        {tieneHijos && marcadas.length > 0 && (
          <span className={controles.alerta}>Un rubro padre no debe tener especialidades directas; desmarcalas.</span>
        )}
      </div>
    </li>
  );
}

function EditarRubroModal({
  es2027,
  rubro, todosLosRubros = [], tieneHijos = false, categorias, especialidades, guardando, alGuardar, alCerrar,
}) {
  const formId = useId();
  const idAyudaTipo = useId();
  const nombreRef = useRef(null);
  const excluidosComoPadre = descendientesDe(rubro.id, todosLosRubros);
  const posiblesPadres = todosLosRubros.filter((r) => !excluidosComoPadre.has(r.id));
  const [datos, setDatos] = useState({
    nombre: rubro.nombre,
    tipoSujeto: rubro.tipoSujeto,
    tipoRubro: rubro.tipoRubro ?? "",
    modalidadFija: rubro.modalidadCalculo === "ALEATORIO" ? "" : rubro.modalidadCalculo ?? "",
    sumaAComparsa: rubro.sumaAComparsa !== false,
    reinaInfantil: rubro.reinaInfantil,
    nominadosMaximosPorComparsa: rubro.nominadosMaximosPorComparsa ?? "",
    cupoColectivoPorComparsa: rubro.cupoColectivoPorComparsa ?? "",
    categoriaId: rubro.categoriaId ?? "",
    padreId: rubro.padreId ?? "",
    puestosPremiados: String(rubro.puestosPremiados ?? 1),
    especialidadIds: rubro.especialidadIds ?? [],
  });
  const esInfantil = esRubroOPadreInfantil(
    { categoriaId: datos.categoriaId, padreId: datos.padreId },
    categorias,
    todosLosRubros,
  );

  function actualizar(campo, valor) {
    setDatos((previo) => ({ ...previo, [campo]: valor }));
  }

  function alternarEspecialidad(id) {
    setDatos((previo) => ({
      ...previo,
      especialidadIds: previo.especialidadIds.includes(id)
        ? previo.especialidadIds.filter((especialidadId) => especialidadId !== id)
        : [...previo.especialidadIds, id],
    }));
  }

  async function enviar(evento) {
    evento.preventDefault();
    const cambios = {
      codigo: rubro.codigo,
      nombre: datos.nombre.trim(),
      tipoSujeto: datos.tipoSujeto,
      evaluable: rubro.evaluable !== false,
      ...(es2027
        ? calculoDelRubro(datos, { esInfantil })
        : { sumaAComparsa: esInfantil ? false : rubro.sumaAComparsa !== false }),
      tipoRubro: datos.tipoRubro || null,
      nominadosMaximos: datos.tipoRubro === "ALEATORIO" ? rubro.nominadosMaximos ?? null : null,
      nominadosMaximosPorComparsa: datos.tipoRubro === "ALEATORIO"
        && datos.tipoSujeto !== "PAREJA" && datos.tipoSujeto !== "GRUPO"
        ? (datos.nominadosMaximosPorComparsa ? Number(datos.nominadosMaximosPorComparsa) : null)
        : (datos.tipoRubro === "ALEATORIO" && datos.nominadosMaximosPorComparsa ? Number(datos.nominadosMaximosPorComparsa) : null),
      cupoColectivoPorComparsa: datos.tipoRubro === "ALEATORIO"
        && (datos.tipoSujeto === "PAREJA" || datos.tipoSujeto === "GRUPO")
        && datos.cupoColectivoPorComparsa !== ""
        ? Number(datos.cupoColectivoPorComparsa)
        : null,
      permiteNoPresentado: rubro.permiteNoPresentado !== false,
      orden: rubro.orden,
      categoriaId: datos.categoriaId || null,
      padreId: datos.padreId || null,
      puestosPremiados: datos.padreId ? 1 : Number(datos.puestosPremiados) || 1,
      especialidadIds: tieneHijos ? [] : datos.especialidadIds,
    };
    await alGuardar(cambios);
  }

  const cantidadEspecialidades = datos.especialidadIds.length;

  return (
    <Modal
      size="wide"
      title="Editar rubro"
      icon="edit"
      showCloseButton
      closeDisabled={guardando}
      initialFocusRef={nombreRef}
      onClose={alCerrar}
      footer={(
        <>
          <Button variant="secondary" disabled={guardando} onClick={alCerrar}>
            Cancelar
          </Button>
          <Button type="submit" form={formId} variant="primary" disabled={guardando}>
            {guardando ? "Guardando…" : "Guardar cambios"}
          </Button>
        </>
      )}
    >
      <form id={formId} className={styles.formularioEdicion} onSubmit={enviar} aria-busy={guardando}>
        <label className={styles.edicionCampo}>
          Nombre del rubro
          <input
            ref={nombreRef}
            name="nombreRubroEdicion"
            value={datos.nombre}
            required
            autoComplete="off"
            disabled={guardando}
            onChange={(evento) => actualizar("nombre", evento.target.value)}
          />
        </label>

        <div className={styles.edicionGridDos}>
          <label className={styles.edicionCampo}>
            Qué se puntúa
            <select
              name="tipoSujetoEdicion"
              aria-label="Qué se puntúa"
              aria-describedby={idAyudaTipo}
              value={datos.tipoSujeto}
              disabled={guardando}
              onChange={(evento) => actualizar("tipoSujeto", evento.target.value)}
            >
              {TIPOS_SUJETO.map((tipo) => (
                <option key={tipo.codigo} value={tipo.codigo}>{tipo.etiqueta}</option>
              ))}
            </select>
          </label>
          <label className={styles.edicionCampo}>
            Categoría
            <select
              name="categoriaRubroEdicion"
              value={datos.categoriaId}
              disabled={guardando}
              onChange={(evento) => {
                const nuevaCategoriaId = evento.target.value;
                const nuevaEsInfantil = esRubroOPadreInfantil(
                  { categoriaId: nuevaCategoriaId, padreId: datos.padreId },
                  categorias,
                  todosLosRubros,
                );
                setDatos((previo) => ({
                  ...previo,
                  categoriaId: nuevaCategoriaId,
                  ...(nuevaEsInfantil ? {
                    sumaAComparsa: false,
                    modalidadFija: previo.modalidadFija === "FIJO_GENERAL" ? "FIJO_INDIVIDUAL" : previo.modalidadFija,
                  } : {}),
                }));
              }}
            >
              <option value="">Sin categoría</option>
              {categorias.map((categoria) => (
                <option key={categoria.id} value={categoria.id}>{categoria.nombre}</option>
              ))}
            </select>
          </label>
          <label className={`${styles.edicionCampo} ${styles.edicionAyudaAncho}`}>
            Rubro padre (opcional)
            <select
              name="padreRubroEdicion"
              value={datos.padreId}
              disabled={guardando}
              onChange={(evento) => {
                const nuevoPadreId = evento.target.value;
                const nuevaEsInfantil = esRubroOPadreInfantil(
                  { categoriaId: datos.categoriaId, padreId: nuevoPadreId },
                  categorias,
                  todosLosRubros,
                );
                setDatos((previo) => ({
                  ...previo,
                  padreId: nuevoPadreId,
                  ...(nuevaEsInfantil ? { sumaAComparsa: false } : {}),
                }));
              }}
            >
              <option value="">Sin rubro padre (rubro principal)</option>
              {posiblesPadres.map((p) => (
                <option key={p.id} value={p.id}>{p.nombre}</option>
              ))}
            </select>
          </label>
          <p id={idAyudaTipo} className={`${styles.campoAyuda} ${styles.edicionAyudaAncho}`}>
            Cambiar el sujeto puede modificar quién aparece en la planilla al volver a sincronizarla.
          </p>
        </div>

        <fieldset className={styles.edicionOpciones} disabled={guardando}>
          <legend>Cómo entran en la planilla</legend>
          <label className={styles.edicionOpcion}>
            <input
              type="radio"
              name="tipoRubroEdicion"
              value="NOMINATIVO"
              checked={datos.tipoRubro === "NOMINATIVO"}
              onChange={() => actualizar("tipoRubro", "NOMINATIVO")}
            />
            <span>
              <strong>Todas las comparsas</strong>
              <span className={styles.campoAyuda}>Cada comparsa entra automáticamente.</span>
            </span>
          </label>
          <label className={styles.edicionOpcion}>
            <input
              type="radio"
              name="tipoRubroEdicion"
              value=""
              checked={datos.tipoRubro === ""}
              onChange={() => actualizar("tipoRubro", "")}
            />
            <span>
              <strong>Rubro fijo</strong>
              <span className={styles.campoAyuda}>Acumula todas las filas del rubro para la comparsa.</span>
            </span>
          </label>
          <label className={styles.edicionOpcion}>
            <input
              type="radio"
              name="tipoRubroEdicion"
              value="ALEATORIO"
              checked={datos.tipoRubro === "ALEATORIO"}
              onChange={() => actualizar("tipoRubro", "ALEATORIO")}
            />
            <span>
              <strong>Solo nominados</strong>
              <span className={styles.campoAyuda}>Elegís qué nominados y cuántos por comparsa.</span>
            </span>
          </label>
        </fieldset>

        {es2027 && (
          <ModalidadCalculo
            datos={datos}
            actualizar={actualizar}
            guardando={guardando}
            esInfantil={esInfantil}
          />
        )}
        <CupoPorComparsa datos={datos} actualizar={actualizar} guardando={guardando} edicion />

        {!datos.padreId && (
          <label className={`${styles.edicionCampo} ${styles.edicionCampoCorto}`}>
            Puestos premiados
            <input
              type="number"
              name="puestosPremiadosEdicion"
              min="1"
              max="10"
              step="1"
              inputMode="numeric"
              required
              value={datos.puestosPremiados}
              disabled={guardando}
              onChange={(evento) => actualizar("puestosPremiados", evento.target.value)}
            />
            <span className={styles.campoAyuda}>Usá 3 para podios como Reina y Princesas.</span>
          </label>
        )}

        <fieldset className={styles.edicionEspecialidades} disabled={guardando || tieneHijos}>
          <legend>Especialidades que lo puntúan</legend>
          {tieneHijos ? (
            <p className={styles.campoAyuda}>
              Este rubro agrupa sub-rubros y suma sus puntajes; no recibe especialidades directas.
            </p>
          ) : (
            <>
              <p className={cantidadEspecialidades === 0 ? styles.edicionConteoAlerta : styles.edicionConteo}>
                {cantidadEspecialidades === 0
                  ? "Sin especialidades asignadas"
                  : `${cantidadEspecialidades} ${cantidadEspecialidades === 1 ? "especialidad seleccionada" : "especialidades seleccionadas"}`}
              </p>
              {especialidades.length === 0 ? (
                <span className={styles.campoAyuda}>Primero agregá especialidades en el paso 1.</span>
              ) : (
                <div className={controles.chips}>
                  {especialidades.map((especialidad) => (
                    <label key={especialidad.id} className={controles.chip}>
                      <input
                        type="checkbox"
                        name={`especialidadEdicion_${especialidad.id}`}
                        checked={datos.especialidadIds.includes(especialidad.id)}
                        onChange={() => alternarEspecialidad(especialidad.id)}
                      />
                      <span>{especialidad.nombre}</span>
                    </label>
                  ))}
                </div>
              )}
            </>
          )}
        </fieldset>
      </form>
    </Modal>
  );
}

function campoCupo(datos) {
  return datos.tipoSujeto === "PAREJA" || datos.tipoSujeto === "GRUPO"
    ? "cupoColectivoPorComparsa"
    : "nominadosMaximosPorComparsa";
}

function CupoPorComparsa({ datos, actualizar, guardando, edicion = false }) {
  if (datos.tipoRubro !== "ALEATORIO") return null;
  const campo = campoCupo(datos);
  const colectivo = campo === "cupoColectivoPorComparsa";
  return (
    <label className={edicion ? `${styles.edicionCampo} ${styles.edicionCampoCorto}` : styles.campoCorto}>
      {colectivo ? "Cupo colectivo por comparsa" : "Máximo de nominados por comparsa"}
      <input
        name={edicion ? `${campo}Edicion` : campo}
        type="number"
        min="1"
        max={colectivo ? 200 : undefined}
        step="1"
        inputMode="numeric"
        required
        value={datos[campo]}
        disabled={guardando}
        onChange={(e) => actualizar(campo, e.target.value)}
      />
    </label>
  );
}

const FORMULARIO_INICIAL = {
  modalidadFija: "",
  sumaAComparsa: true,
  nombre: "",
  tipoSujeto: "COMPARSA",
  tipoRubro: "NOMINATIVO",
  padreId: "",
  puestosPremiados: "1",
  nominadosMaximosPorComparsa: "",
  cupoColectivoPorComparsa: "",
  especialidadIds: [],
};

function FormularioRubro({
  es2027,
  categoriaId = null,
  categorias = [],
  esInfantil = false,
  destino,
  todosLosRubros = [],
  especialidades,
  guardando,
  alEnviar,
  alCerrar,
}) {
  const idTitulo = useId();
  const idAyudaTipo = useId();
  const nombreRef = useRef(null);
  const inicial = esInfantil
    ? { ...FORMULARIO_INICIAL, modalidadFija: "FIJO_INDIVIDUAL", sumaAComparsa: false, tipoSujeto: "PERSONA" }
    : FORMULARIO_INICIAL;
  const [datos, setDatos] = useState(inicial);
  const esInfantilEfectivo = esInfantil || esRubroOPadreInfantil(
    { categoriaId, padreId: datos.padreId },
    categorias,
    todosLosRubros,
  );

  useEffect(() => { nombreRef.current?.focus(); }, []);

  function actualizar(campo, valor) {
    setDatos((previo) => ({ ...previo, [campo]: valor }));
  }

  function alternarEspecialidad(id) {
    setDatos((previo) => ({
      ...previo,
      especialidadIds: previo.especialidadIds.includes(id)
        ? previo.especialidadIds.filter((e) => e !== id)
        : [...previo.especialidadIds, id],
    }));
  }

  async function enviar(evento) {
    evento.preventDefault();
    const nombre = datos.nombre.trim();
    if (!nombre) return;
    const creado = await alEnviar({
      ...datos,
      nombre,
    });
    // El formulario queda abierto para cargar el siguiente rubro de la misma categoría.
    if (creado) {
      setDatos(inicial);
      nombreRef.current?.focus();
    }
  }

  return (
    <form
      className={styles.formulario}
      onSubmit={enviar}
      aria-busy={guardando}
      aria-labelledby={idTitulo}
      onKeyDown={(e) => { if (e.key === "Escape") alCerrar(); }}
    >
      <p id={idTitulo} className={styles.formularioTitulo}>Nuevo rubro {destino}</p>

      <label>
        Nombre del rubro
        <input
          ref={nombreRef}
          name="nombre"
          required
          autoComplete="off"
          value={datos.nombre}
          disabled={guardando}
          onChange={(e) => actualizar("nombre", e.target.value)}
        />
      </label>

      <label>
        Qué se puntúa
        <select
          name="tipoSujeto"
          aria-label="Qué se puntúa"
          aria-describedby={idAyudaTipo}
          value={datos.tipoSujeto}
          disabled={guardando}
          onChange={(e) => actualizar("tipoSujeto", e.target.value)}
        >
          {TIPOS_SUJETO.map((t) => (
            <option key={t.codigo} value={t.codigo}>{t.etiqueta}</option>
          ))}
        </select>
        <span id={idAyudaTipo} className={styles.campoAyuda}>
          {datos.tipoSujeto === "PERSONA" && (
            <>Para una figura individual, como Reina o bastonera. Cargá a cada persona en «Comparsas y participantes».</>
          )}
          {datos.tipoSujeto === "PAREJA" && (
            <>Para dos personas que se puntúan juntas, como cordoneras o pareja de baile. En «Comparsas y participantes», abrí «Participantes», elegí Pareja y cargá los dos nombres.</>
          )}
          {datos.tipoSujeto === "GRUPO" && (
            <>Para tres o más personas que se puntúan juntas, como pasistas o comisión de frente. En «Comparsas y participantes», creá el Grupo y cargá sus integrantes.</>
          )}
          {datos.tipoSujeto === "COMPARSA" && (
            <>Para evaluar a la comparsa completa. El sistema crea estos sujetos al preparar la planilla.</>
          )}
          {!["PERSONA", "PAREJA", "GRUPO", "COMPARSA"].includes(datos.tipoSujeto) && (
            <>Para evaluar ese elemento de la comparsa, no a una persona. Cargalo con un nombre en «Comparsas y participantes».</>
          )}
        </span>
      </label>

      <label>
        Rubro padre (opcional)
        <select
          name="padreId"
          value={datos.padreId}
          disabled={guardando}
          onChange={(e) => actualizar("padreId", e.target.value)}
        >
          <option value="">Sin rubro padre (rubro principal)</option>
          {todosLosRubros.map((r) => (
            <option key={r.id} value={r.id}>{r.nombre}</option>
          ))}
        </select>
      </label>

      <fieldset className={styles.opciones} disabled={guardando}>
        <legend>Cómo entran en la planilla</legend>
        <label className={styles.opcion}>
          <input
            type="radio"
            name="tipoRubro"
            value="NOMINATIVO"
            checked={datos.tipoRubro === "NOMINATIVO"}
            onChange={() => actualizar("tipoRubro", "NOMINATIVO")}
          />
          <span>
            <strong>Todas las comparsas</strong>
            <span className={styles.campoAyuda}>Cada una entra con la figura elegida arriba.</span>
          </span>
        </label>
        <label className={styles.opcion}>
          <input
            type="radio"
            name="tipoRubro"
            value=""
            checked={datos.tipoRubro === ""}
            onChange={() => actualizar("tipoRubro", "")}
          />
          <span>
            <strong>Rubro fijo</strong>
            <span className={styles.campoAyuda}>Acumula todas las filas del rubro para la comparsa.</span>
          </span>
        </label>
        <label className={styles.opcion}>
          <input
            type="radio"
            name="tipoRubro"
            value="ALEATORIO"
            checked={datos.tipoRubro === "ALEATORIO"}
            onChange={() => actualizar("tipoRubro", "ALEATORIO")}
          />
          <span>
            <strong>Solo nominados</strong>
            <span className={styles.campoAyuda}>Vos elegís quiénes y cuántos por comparsa.</span>
          </span>
        </label>
      </fieldset>

      {es2027 ? (
        <ModalidadCalculo
          datos={datos}
          actualizar={actualizar}
          guardando={guardando}
          esInfantil={esInfantilEfectivo}
        />
      ) : esInfantilEfectivo ? (
        <p className={styles.campoAyuda}>
          Los rubros infantiles no suman al puntaje general de la comparsa.
        </p>
      ) : null}
      <CupoPorComparsa datos={datos} actualizar={actualizar} guardando={guardando} />

      {!datos.padreId && (
        <label className={styles.campoCorto}>
          Puestos premiados
          <input
            name="puestosPremiados"
            type="number"
            min="1"
            max="10"
            step="1"
            inputMode="numeric"
            required
            value={datos.puestosPremiados}
            disabled={guardando}
            onChange={(e) => actualizar("puestosPremiados", e.target.value)}
          />
          <span className={styles.campoAyuda}>Usá 3 para podios como Reina y Princesas.</span>
        </label>
      )}

      <fieldset className={styles.opcionesEspecialidad} disabled={guardando}>
        <legend>Especialidades que lo puntúan</legend>
        {especialidades.length === 0 ? (
          <span className={styles.campoAyuda}>Primero agregá especialidades en el paso 1.</span>
        ) : (
          <div className={controles.chips}>
            {especialidades.map((esp) => (
              <label key={esp.id} className={controles.chip}>
                <input
                  type="checkbox"
                  name={`especialidadNuevoRubro_${esp.id}`}
                  checked={datos.especialidadIds.includes(esp.id)}
                  onChange={() => alternarEspecialidad(esp.id)}
                />
                <span>{esp.nombre}</span>
              </label>
            ))}
          </div>
        )}
      </fieldset>

      <div className={styles.formularioAcciones}>
        <button type="button" className={styles.botonSecundario} disabled={guardando} onClick={alCerrar}>
          Cerrar
        </button>
        <button type="submit" disabled={guardando}>
          {guardando ? "Guardando…" : "Guardar rubro"}
        </button>
      </div>
    </form>
  );
}
