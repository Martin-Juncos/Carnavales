import { useEffect, useId, useRef, useState } from "react";
import { Modal } from "../../../components/Modal/Modal.jsx";
import { Button } from "../../../components/Button/Button.jsx";
import { useActualizacionEnVivo } from "../../../shared/hooks/use-actualizacion-en-vivo.js";
import { SujetosSinPersona } from "./SujetosSinPersona.jsx";
import { PasoParticipacion } from "./PasoParticipacion.jsx";
import { OrdenDesfileComparsa } from "./OrdenDesfileComparsa.jsx";
import { RepresentacionSujeto } from "./RepresentacionSujeto.jsx";
import { IdentidadPareja } from "./IdentidadPareja.jsx";
import { SelectorColorComparsa } from "./SelectorColorComparsa.jsx";
import { extraerColoresDeLogoDataUrl } from "../../../shared/theme/extraer-color-logo.js";
import { esLogoDataUrlSeguro } from "../../../shared/utils/logo-comparsa.js";
import styles from "./PasoPadron.module.css";
import controles from "./ControlesEdicion.module.css";

const CATEGORIAS_COMPARSA = { PRIMERA: "Primera", AGRUPACION: "Agrupación" };
const TIPOS_LOGO = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_LOGO_BYTES = 300 * 1024;
const SIN_CATEGORIA = "sin-categoria";

function leerLogoComoDataUrl(archivo) {
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = () => resolve(typeof lector.result === "string" ? lector.result : "");
    lector.onerror = () => reject(new Error("No se pudo leer la imagen."));
    lector.readAsDataURL(archivo);
  });
}

function normalizarNombre(nombre) {
  return (nombre ?? "").trim().toLocaleLowerCase("es");
}

function filaDeComparsa(fila, comparsa) {
  return fila.comparsaId ? fila.comparsaId === comparsa.id : fila.comparsaNombre === comparsa.nombre;
}

function cupoDeRubro(rubro) {
  if (rubro.trajeReina) return 1;
  return rubro.tipoRubro === "ALEATORIO" && rubro.nominadosMaximosPorComparsa ? rubro.nominadosMaximosPorComparsa : null;
}

// Personas y parejas comparten la asignación explícita de rubros.
export function PasoPadron({ edicion, versionActiva, api, soloLectura, especialidades = [], puedeEditarOrdenDesfile }) {
  const [menu, setMenu] = useState(null);

  const [comparsas, setComparsas] = useState(null);
  const [todosLosRubros, setTodosLosRubros] = useState([]);
  const [filasPlanilla, setFilasPlanilla] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [comparsaActivaId, setComparsaActivaId] = useState(null);
  const [comparsaOrdenDesfileId, setComparsaOrdenDesfileId] = useState(null);
  const [formularioComparsa, setFormularioComparsa] = useState(false);
  const [comparsaAEditar, setComparsaAEditar] = useState(null);
  const [comparsaAEliminar, setComparsaAEliminar] = useState(null);
  const [asignacionAQuitar, setAsignacionAQuitar] = useState(null);
  const [asignacionAAgregar, setAsignacionAAgregar] = useState(null);
  const [participanteAEditar, setParticipanteAEditar] = useState(null);
  const [representaciones, setRepresentaciones] = useState({});
  const [sujetosPorComparsa, setSujetosPorComparsa] = useState({});
  const [guardando, setGuardando] = useState(false);
  // Cada aviso se muestra junto a lo que lo produjo: la lista de comparsas o la comparsa abierta.
  const [mensaje, setMensaje] = useState(null);
  const [recargaPlanilla, setRecargaPlanilla] = useState(0);

  const versionId = versionActiva?.id ?? null;
  const editableBorrador = !soloLectura && versionActiva?.estado === "BORRADOR";
  const ordenDesfileEditable = puedeEditarOrdenDesfile ?? !soloLectura;
  // Comparsas, integrantes y sujetos se vuelven a pedir solos (cambios de otro administrador);
  // en pausa mientras se guarda o se confirma algo, para no pisar la operación en curso.
  const { pulso } = useActualizacionEnVivo({
    pausado:
      guardando
      || comparsaOrdenDesfileId !== null
      || comparsaAEditar !== null
      || comparsaAEliminar !== null
      || asignacionAQuitar !== null
      || asignacionAAgregar !== null
      || participanteAEditar !== null,
  });
  const comparsaActiva = (comparsas ?? []).find((c) => c.id === comparsaActivaId) ?? null;
  const comparsaOrdenDesfile = (comparsas ?? []).find((c) => c.id === comparsaOrdenDesfileId && c.activa !== false) ?? null;
  const padres = new Set(todosLosRubros.map((r) => r.padreId).filter(Boolean));
  const rubrosPorId = new Map(todosLosRubros.map((r) => [r.id, r]));
  const reina = todosLosRubros.find((r) => r.reinaInfantil);
  const rubrosFiguras = todosLosRubros
    .filter((r) => !padres.has(r.id) && !r.reinaInfantil && ["PERSONA", "PAREJA"].includes(r.tipoSujeto))
    .map((r) => reina && r.padreId === reina.id ? { ...r, trajeReina: true, nombre: `${reina.nombre} · ${r.nombre}` } : r)
    .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
  const rubrosNominables = todosLosRubros
    .filter((r) => !padres.has(r.id) && !r.reinaInfantil && ["PERSONA", "PAREJA", "GRUPO", "TRAJE"].includes(r.tipoSujeto))
    .map((r) => reina && r.padreId === reina.id ? { ...r, trajeReina: true, nombre: `${reina.nombre} · ${r.nombre}` } : r)
    .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
  const rubrosGrupo = todosLosRubros
    .filter((r) => !padres.has(r.id) && r.tipoSujeto === "GRUPO")
    .map((r) => {
      const padre = r.padreId ? rubrosPorId.get(r.padreId) : null;
      return padre ? { ...r, nombre: `${padre.nombre} › ${r.nombre}` } : r;
    })
    .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
  const trajes = rubrosFiguras.filter((r) => r.trajeReina);
  const rubrosFigurasIds = new Set(rubrosFiguras.map((r) => r.id));
  const rubrosNominablesIds = new Set(rubrosNominables.map((r) => r.id));
  const rubrosGrupoIds = new Set(rubrosGrupo.map((r) => r.id));

  // Rubros de persona o pareja agrupados por categoría; sin categoría, al final.
  const idsCategorias = new Set(categorias.map((c) => c.id));
  const gruposRubros = [
    ...categorias.map((categoria) => ({
      clave: categoria.id,
      nombre: categoria.nombre,
      rubros: rubrosFiguras.filter((r) => r.categoriaId === categoria.id),
    })),
    {
      clave: SIN_CATEGORIA,
      nombre: categorias.length > 0 ? "Sin categoría" : "Rubros",
      rubros: rubrosFiguras.filter((r) => !r.categoriaId || !idsCategorias.has(r.categoriaId)),
    },
  ].filter((grupo) => grupo.rubros.length > 0);

  useEffect(() => {
    if (typeof api.listarComparsas !== "function") return;
    const controlador = new AbortController();
    api.listarComparsas(edicion.id, controlador.signal).then((resComp) => {
      if (controlador.signal.aborted) return;
      if (resComp.ok) setComparsas(resComp.cuerpo.items ?? []);
      else avisar("comparsas", resComp.cuerpo?.mensaje ?? "No se pudieron cargar las comparsas.", "error");
    }).catch(() => {
      if (!controlador.signal.aborted) avisar("comparsas", "No se pudieron cargar las comparsas. Revisá la conexión.", "error");
    });
    return () => controlador.abort();
  }, [api, edicion.id, pulso]);

  useEffect(() => {
    if (!versionId || typeof api.listarRubros !== "function") return;
    const controlador = new AbortController();
    Promise.all([
      api.listarRubros(edicion.id, versionId, controlador.signal),
      typeof api.listarPlanillaVersion === "function"
        ? api.listarPlanillaVersion(edicion.id, versionId, controlador.signal)
        : Promise.resolve({ ok: true, cuerpo: { items: [] } }),
    ]).then(([resRubros, resPlanilla]) => {
      if (controlador.signal.aborted) return;
      if (resRubros.ok) setTodosLosRubros(resRubros.cuerpo.items ?? []);
      if (resPlanilla.ok) setFilasPlanilla(resPlanilla.cuerpo.items ?? []);
    }).catch(() => {});
    return () => controlador.abort();
  }, [api, edicion.id, versionId, recargaPlanilla, pulso]);

  useEffect(() => {
    if (!versionId || typeof api.listarCategoriasRubro !== "function") return;
    const controlador = new AbortController();
    api.listarCategoriasRubro(edicion.id, versionId, controlador.signal).then((res) => {
      if (!controlador.signal.aborted && res.ok) setCategorias(res.cuerpo.items ?? []);
    }).catch(() => {});
    return () => controlador.abort();
  }, [api, edicion.id, versionId, pulso]);

  // Sujetos de todas las comparsas activas para reflejar participaciones reales en las tarjetas
  // (incluyendo grupos, trajes y elementos compuestos que no aparecen como filas de persona/pareja).
  useEffect(() => {
    if (!comparsas?.length || typeof api.listarSujetosComparsa !== "function") return undefined;
    const activas = comparsas.filter((c) => c.activa !== false);
    if (activas.length === 0) return undefined;
    const controlador = new AbortController();
    Promise.all(
      activas.map(async (comparsa) => {
        const res = await api.listarSujetosComparsa(edicion.id, comparsa.id, controlador.signal);
        return res?.ok ? [comparsa.id, res.cuerpo.items ?? []] : null;
      }),
    ).then((pares) => {
      if (controlador.signal.aborted) return;
      const actualizados = {};
      for (const par of pares) {
        if (par) actualizados[par[0]] = par[1];
      }
      if (Object.keys(actualizados).length > 0) {
        setSujetosPorComparsa((previos) => ({ ...previos, ...actualizados }));
      }
    }).catch(() => {});
    return () => controlador.abort();
  }, [api, edicion.id, comparsas, recargaPlanilla, pulso]);

  // Representación («Representa: …») de cada sujeto de la comparsa abierta. Se relee al cambiar la planilla.
  useEffect(() => {
    if (!comparsaActivaId || typeof api.listarSujetosComparsa !== "function") return undefined;
    const controlador = new AbortController();
    api.listarSujetosComparsa(edicion.id, comparsaActivaId, controlador.signal).then((res) => {
      if (!controlador.signal.aborted && res.ok) {
        setRepresentaciones(Object.fromEntries(res.cuerpo.items.map((s) => [s.id, s.representacion ?? null])));
        setSujetosPorComparsa((previos) => ({ ...previos, [comparsaActivaId]: res.cuerpo.items }));
      } else if (!controlador.signal.aborted) {
        avisar(comparsaActivaId, "No se pudieron cargar las parejas. Volvé a abrir la comparsa para reintentar.", "error");
      }
    }).catch(() => {
      if (!controlador.signal.aborted) avisar(comparsaActivaId, "No se pudieron cargar las parejas. Revisá la conexión.", "error");
    });
    return () => controlador.abort();
  }, [api, edicion.id, comparsaActivaId, recargaPlanilla, pulso]);

  function avisar(ambito, texto, tipo = "ok") {
    setMensaje({ ambito, texto, tipo });
  }

  // Participaciones individuales o en pareja, con sus filas por rubro.
  function integrantesDe(comparsa) {
    const porSujeto = new Map();
    // También se muestran las parejas anteriores sin rubro y las altas parcialmente nominadas.
    for (const sujeto of sujetosPorComparsa[comparsa.id] ?? []) {
      if (sujeto.tipoSujeto === "PAREJA") {
        porSujeto.set(sujeto.id, { sujetoId: sujeto.id, nombre: sujeto.nombre, tipoSujeto: "PAREJA", rubros: new Map() });
      } else if (sujeto.tipoSujeto === "PERSONA") {
        porSujeto.set(sujeto.id, {
          sujetoId: sujeto.id,
          participanteId: sujeto.participanteId,
          nombre: sujeto.participanteNombre ?? sujeto.nombre,
          tipoSujeto: "PERSONA",
          rubros: new Map(),
        });
      }
    }
    for (const fila of filasPlanilla) {
      if (fila.excluida || !rubrosFigurasIds.has(fila.rubroId) || !filaDeComparsa(fila, comparsa)) continue;
      const actual = porSujeto.get(fila.sujetoId) ?? {
        sujetoId: fila.sujetoId,
        nombre: fila.sujetoNombre ?? fila.sujetoId,
        tipoSujeto: rubrosFiguras.find((r) => r.id === fila.rubroId)?.tipoSujeto,
        rubros: new Map(),
      };
      const filasRubro = actual.rubros.get(fila.rubroId) ?? [];
      filasRubro.push(fila.id);
      actual.rubros.set(fila.rubroId, filasRubro);
      porSujeto.set(fila.sujetoId, actual);
    }
    return [...porSujeto.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }

  function nominadosEnRubro(integrantes, rubroId) {
    return integrantes.filter((persona) => (persona.rubros.get(rubroId) ?? []).length > 0).length;
  }

  function contarParticipaciones(comparsa) {
    const sujetos = new Set();
    for (const sujeto of sujetosPorComparsa[comparsa.id] ?? []) {
      if (sujeto.activo !== false && sujeto.tipoSujeto !== "COMPARSA") {
        sujetos.add(sujeto.id);
      }
    }
    for (const fila of filasPlanilla) {
      if (fila.excluida || !filaDeComparsa(fila, comparsa) || !rubrosNominablesIds.has(fila.rubroId)) continue;
      sujetos.add(fila.sujetoId);
    }
    return sujetos.size;
  }

  function contarRubrosSinCubrir(comparsa) {
    const cubiertos = new Set();
    for (const fila of filasPlanilla) {
      if (fila.excluida || !filaDeComparsa(fila, comparsa) || !rubrosNominablesIds.has(fila.rubroId)) continue;
      cubiertos.add(fila.rubroId);
    }
    const faltaReina = trajes.length > 0 && trajes.every((r) => !cubiertos.has(r.id));
    return rubrosNominables.filter((r) => !r.trajeReina && !cubiertos.has(r.id)).length + Number(faltaReina);
  }

  function filasGrupoDe(comparsa) {
    return filasPlanilla.filter((f) => !f.excluida && rubrosGrupoIds.has(f.rubroId) && filaDeComparsa(f, comparsa));
  }

  function validarTrajes(comparsa, sujetoId, elegidos) {
    if (!elegidos.some((r) => r.trajeReina)) return true;
    const otraCandidata = integrantesDe(comparsa).some((p) =>
      p.sujetoId !== sujetoId && trajes.some((t) => p.rubros.has(t.id)));
    if (otraCandidata) {
      avisar(comparsa.id, "Los dos trajes deben pertenecer a la misma candidata de Reina Infantil.", "error");
      return false;
    }
    return true;
  }

  async function agregarComparsa(datos) {
    if (guardando || typeof api.crearComparsa !== "function") return false;
    setGuardando(true);
    setMensaje(null);
    try {
      const res = await api.crearComparsa(edicion.id, {
        nombre: datos.nombre,
        categoria: datos.categoria,
        activa: true,
        ...(datos.logoDataUrl ? { logoDataUrl: datos.logoDataUrl } : {}),
        ...(datos.colorPrimario ? { colorPrimario: datos.colorPrimario } : {}),
      });
      if (res.ok) {
        setComparsas((prev) => [...(prev ?? []), res.cuerpo]);
        avisar("comparsas", `Comparsa «${res.cuerpo.nombre}» agregada. Cargá sus participantes y competencias en esta etapa.`);
        return true;
      }
      avisar("comparsas", res.cuerpo?.mensaje ?? "No se pudo crear la comparsa.", "error");
      return false;
    } catch {
      avisar("comparsas", "No se pudo crear la comparsa. Revisá la conexión.", "error");
      return false;
    } finally {
      setGuardando(false);
    }
  }

  async function guardarEdicionComparsa(comparsa, cambios) {
    if (guardando || typeof api.actualizarComparsa !== "function") return false;
    setGuardando(true);
    setMensaje(null);
    try {
      const res = await api.actualizarComparsa(edicion.id, comparsa.id, cambios);
      if (!res.ok) {
        avisar("comparsas", res.cuerpo?.mensaje ?? "No se pudo actualizar la comparsa.", "error");
        return false;
      }
      setComparsas((prev) => prev.map((actual) => (actual.id === comparsa.id ? res.cuerpo : actual)));
      avisar("comparsas", `Comparsa «${res.cuerpo.nombre}» actualizada.`);
      setComparsaAEditar(null);
      return true;
    } catch {
      avisar("comparsas", "No se pudo actualizar la comparsa. Revisá la conexión.", "error");
      return false;
    } finally {
      setGuardando(false);
    }
  }

  async function confirmarBorradoComparsa() {
    if (!comparsaAEliminar || guardando || typeof api.eliminarComparsa !== "function") return;
    const comparsa = comparsaAEliminar;
    setGuardando(true);
    setMensaje(null);
    try {
      const res = await api.eliminarComparsa(edicion.id, comparsa.id);
      if (res.ok) {
        setComparsas((prev) => prev.filter((c) => c.id !== comparsa.id));
        if (comparsaActivaId === comparsa.id) setComparsaActivaId(null);
        avisar("comparsas", `Comparsa «${comparsa.nombre}» eliminada.`);
      } else {
        avisar("comparsas", res.cuerpo?.mensaje ?? "No se pudo eliminar la comparsa.", "error");
      }
    } catch {
      avisar("comparsas", "No se pudo eliminar la comparsa. Revisá la conexión.", "error");
    } finally {
      setComparsaAEliminar(null);
      setGuardando(false);
    }
  }

  // Nomina a un sujeto en cada rubro indicado (una fila por especialidad del rubro). No cambia
  // el estado de guardado: quien la llama lo maneja. Devuelve las filas creadas o el motivo.
  async function nominarEnRubros(comparsa, { sujetoId, nombre, rubros }) {
    const nuevasFilas = [];
    for (const rubro of rubros) {
      const especialidadIds = rubro.especialidadIds ?? [];
      if (especialidadIds.length === 0) {
        return {
          ok: false,
          filas: nuevasFilas,
          mensaje: `El rubro «${rubro.nombre}» todavía no tiene especialidades: asignalas en el paso 2.`,
        };
      }
      for (const especialidadId of especialidadIds) {
        const anterior = filasPlanilla.find((fila) => fila.sujetoId === sujetoId
          && fila.rubroId === rubro.id && fila.especialidadId === especialidadId);
        if (anterior && !anterior.excluida) continue;
        const resNom = anterior
          ? await api.actualizarFilaPlanilla(edicion.id, versionId, anterior.id, { excluida: false })
          : await api.nominarEnRubro(edicion.id, versionId, rubro.id, { sujetoId, especialidadId });
        if (!resNom.ok) {
          return { ok: false, filas: nuevasFilas, mensaje: resNom.cuerpo?.mensaje ?? `No se pudo asignar a «${rubro.nombre}».` };
        }
        nuevasFilas.push({
          ...resNom.cuerpo,
          rubroId: resNom.cuerpo?.rubroId ?? rubro.id,
          sujetoId: resNom.cuerpo?.sujetoId ?? sujetoId,
          sujetoNombre: resNom.cuerpo?.sujetoNombre ?? nombre,
          comparsaId: resNom.cuerpo?.comparsaId ?? comparsa.id,
          comparsaNombre: resNom.cuerpo?.comparsaNombre ?? comparsa.nombre,
        });
      }
    }
    return { ok: true, filas: nuevasFilas };
  }

  function aplicarNominacion(comparsa, resultado, exito) {
    if (resultado.filas.length > 0) {
      setFilasPlanilla((prev) => {
        const actualizadas = new Map(prev.map((f) => [f.id, f]));
        for (const fila of resultado.filas) actualizadas.set(fila.id, fila);
        return [...actualizadas.values()];
      });
    }
    if (resultado.ok) avisar(comparsa.id, exito);
    else avisar(comparsa.id, resultado.mensaje, "error");
    setRecargaPlanilla((n) => n + 1);
  }

  // Marca un rubro a una persona o grupo ya cargado en la comparsa.
  async function nominarRubroAPersona(comparsa, persona, rubro, esGrupo = false) {
    if (!versionId || guardando || typeof api.nominarEnRubro !== "function") return;
    setGuardando(true);
    setMensaje(null);
    try {
      const resultado = await nominarEnRubros(comparsa, { sujetoId: persona.sujetoId, nombre: persona.nombre, rubros: [rubro] });
      const exito = esGrupo
        ? `El grupo «${persona.nombre}» ahora compite en ${rubro.nombre}.`
        : `«${persona.nombre}» ahora compite en ${rubro.nombre}.`;
      aplicarNominacion(comparsa, resultado, exito);
    } catch {
      avisar(
        comparsa.id,
        esGrupo ? "No se pudo asociar el grupo al rubro. Revisá la conexión." : "No se pudo asignar el participante. Revisá la conexión.",
        "error",
      );
    } finally {
      setGuardando(false);
    }
  }

  // Alta de integrante: un nombre y los rubros en los que compite. Si ya hay un integrante con ese
  // nombre en la comparsa, se reutiliza su sujeto y solo se agregan los rubros nuevos.
  async function agregarIntegrante(comparsa, { nombreCompleto, esMenor, rubroIds, tipoSujeto = "PERSONA" }) {
    if (!versionId || guardando) return false;
    const elegidos = rubrosFiguras.filter((rubro) => rubroIds.includes(rubro.id) && rubro.tipoSujeto === tipoSujeto);
    if (elegidos.length === 0) {
      avisar(comparsa.id, "Elegí al menos un rubro para el integrante.", "error");
      return false;
    }
    if (typeof api.crearParticipante !== "function" || typeof api.crearSujetoComparsa !== "function") return false;

    setGuardando(true);
    setMensaje(null);
    try {
      const existente = integrantesDe(comparsa).find((p) => p.tipoSujeto === tipoSujeto && normalizarNombre(p.nombre) === normalizarNombre(nombreCompleto));
      let sujetoId = existente?.sujetoId;
      if (!validarTrajes(comparsa, sujetoId, elegidos)) return false;
      let nombre = existente?.nombre ?? nombreCompleto;
      const rubrosANominar = existente
        ? elegidos.filter((rubro) => (rubro.especialidadIds ?? []).some((especialidadId) => !filasPlanilla.some(
          (fila) => fila.sujetoId === sujetoId && fila.rubroId === rubro.id && fila.especialidadId === especialidadId && !fila.excluida,
        )))
        : elegidos;

      if (existente) {
        if (rubrosANominar.length === 0) {
          avisar(comparsa.id, `«${nombre}» ya compite en esos rubros.`, "error");
          return false;
        }
      } else if (tipoSujeto === "PAREJA") {
        const resSujeto = await api.crearSujetoComparsa(edicion.id, comparsa.id, { tipoSujeto, nombre: nombreCompleto });
        if (!resSujeto.ok) {
          avisar(comparsa.id, resSujeto.cuerpo?.mensaje ?? "No se pudo registrar la pareja.", "error");
          return false;
        }
        sujetoId = resSujeto.cuerpo.id;
        setSujetosPorComparsa((previos) => ({
          ...previos,
          [comparsa.id]: [...(previos[comparsa.id] ?? []), resSujeto.cuerpo],
        }));
      } else {
        const resPart = await api.crearParticipante(edicion.id, { nombreCompleto, esMenor, activo: true });
        if (!resPart.ok) {
          avisar(comparsa.id, resPart.cuerpo?.mensaje ?? "No se pudo registrar el participante.", "error");
          return false;
        }
        const resSujeto = await api.crearSujetoComparsa(edicion.id, comparsa.id, {
          tipoSujeto: "PERSONA",
          participanteId: resPart.cuerpo.id,
        });
        if (!resSujeto.ok) {
          avisar(comparsa.id, resSujeto.cuerpo?.mensaje ?? "No se pudo vincular el participante a la comparsa.", "error");
          return false;
        }
        sujetoId = resSujeto.cuerpo.id;
        nombre = resPart.cuerpo.nombreCompleto ?? nombreCompleto;
      }

      const resultado = await nominarEnRubros(comparsa, { sujetoId, nombre, rubros: rubrosANominar });
      aplicarNominacion(
        comparsa,
        resultado,
        `«${nombre}» ${existente ? "suma" : "agregado a"} ${rubrosANominar.map((r) => r.nombre).join(", ")}.`,
      );
      return resultado.ok;
    } catch {
      avisar(comparsa.id, "No se pudo asignar el participante. Revisá la conexión.", "error");
      return false;
    } finally {
      setGuardando(false);
    }
  }

  async function confirmarQuitarAsignacion() {
    if (!asignacionAQuitar || !versionId || guardando) return;
    const { comparsaId, filaIds, nombre, rubroNombre, esGrupo } = asignacionAQuitar;
    setGuardando(true);
    setMensaje(null);
    try {
      for (const filaId of filaIds) {
        const fila = filasPlanilla.find((f) => f.id === filaId);
        const res = fila?.origen === "GENERADA"
          ? (typeof api.actualizarFilaPlanilla === "function"
              ? await api.actualizarFilaPlanilla(edicion.id, versionId, filaId, { excluida: true })
              : null)
          : (typeof api.eliminarFilaPlanilla === "function"
              ? await api.eliminarFilaPlanilla(edicion.id, versionId, filaId)
              : null);
        if (!res) {
          avisar(comparsaId, "No se puede quitar la asignación desde esta pantalla.", "error");
          return;
        }
        if (!res.ok) {
          avisar(comparsaId, res.cuerpo?.mensaje ?? "No se pudo quitar la asignación.", "error");
          return;
        }
      }
      const quitadas = new Set(filaIds);
      setFilasPlanilla((prev) => prev.flatMap((f) => {
        if (!quitadas.has(f.id)) return [f];
        return f.origen === "GENERADA" ? [{ ...f, excluida: true }] : [];
      }));
      avisar(comparsaId, esGrupo ? `Se quitó al grupo «${nombre}» de ${rubroNombre}.` : `Se quitó a «${nombre}» de ${rubroNombre}.`);
    } catch {
      avisar(comparsaId, "No se pudo quitar la asignación. Revisá la conexión.", "error");
    } finally {
      setAsignacionAQuitar(null);
      setRecargaPlanilla((n) => n + 1);
      setGuardando(false);
    }
  }

  function alternarRubro(comparsa, persona, rubro) {
    const filaIds = persona.rubros.get(rubro.id) ?? [];
    if (filaIds.length > 0) {
      setAsignacionAQuitar({ comparsaId: comparsa.id, nombre: persona.nombre, rubroNombre: rubro.nombre, filaIds });
    } else if (versionId && !guardando && typeof api.nominarEnRubro === "function") {
      if (validarTrajes(comparsa, persona.sujetoId, [rubro])) setAsignacionAAgregar({ comparsa, persona, rubro });
    }
  }

  function alternarRubroGrupo(comparsa, sujeto, rubro) {
    const filasActivas = filasPlanilla.filter(
      (f) => !f.excluida && f.sujetoId === sujeto.id && f.rubroId === rubro.id && filaDeComparsa(f, comparsa),
    );
    if (filasActivas.length > 0) {
      if (!editableBorrador && filasActivas.some((f) => f.origen === "GENERADA")) return;
      setAsignacionAQuitar({
        comparsaId: comparsa.id,
        nombre: sujeto.nombre,
        rubroNombre: rubro.nombre,
        filaIds: filasActivas.map((f) => f.id),
        esGrupo: true,
      });
    } else if (versionId && !guardando && typeof api.nominarEnRubro === "function") {
      setAsignacionAAgregar({
        comparsa,
        persona: { sujetoId: sujeto.id, nombre: sujeto.nombre },
        rubro,
        esGrupo: true,
      });
    }
  }

  async function confirmarAgregarAsignacion() {
    if (!asignacionAAgregar || guardando) return;
    const { comparsa, persona, rubro, esGrupo } = asignacionAAgregar;
    await nominarRubroAPersona(comparsa, persona, rubro, Boolean(esGrupo));
    setAsignacionAAgregar(null);
  }

  async function guardarEdicionParticipante(participante, nombreCompleto, rubroIds) {
    if (guardando || !versionId || !participante.participanteId) return;
    setGuardando(true);
    setMensaje(null);
    try {
      const rubros = rubrosFiguras.filter((rubro) => rubroIds.includes(rubro.id)
        && rubro.tipoSujeto === "PERSONA"
        && !(participante.rubros.get(rubro.id) ?? []).length);
      if (!validarTrajes(comparsaActiva, participante.sujetoId, rubros)) return;
      if (nombreCompleto.trim() !== participante.nombre) {
        if (typeof api.actualizarParticipante !== "function") {
          avisar(comparsaActivaId, "No se puede editar el nombre del participante desde esta pantalla.", "error");
          return;
        }
        const res = await api.actualizarParticipante(edicion.id, participante.participanteId, {
          nombreCompleto: nombreCompleto.trim(),
        });
        if (!res.ok) {
          avisar(comparsaActivaId, res.cuerpo?.mensaje ?? "No se pudo actualizar el nombre.", "error");
          return;
        }
      }
      const resultado = await nominarEnRubros(comparsaActiva, {
        sujetoId: participante.sujetoId,
        nombre: nombreCompleto.trim(),
        rubros,
      });
      aplicarNominacion(
        comparsaActiva,
        resultado,
        `«${nombreCompleto.trim()}» actualizado${rubros.length ? ` y agregado a ${rubros.map((r) => r.nombre).join(", ")}` : ""}.`,
      );
      if (resultado.ok) setParticipanteAEditar(null);
    } catch {
      avisar(comparsaActivaId, "No se pudo actualizar el participante. Revisá la conexión.", "error");
    } finally {
      setGuardando(false);
    }
  }

  const puedeCrearComparsa = !soloLectura && typeof api.crearComparsa === "function";

  return (
    <>
      <section aria-label="Comparsas" className={styles.paso}>

        {mensaje?.ambito === "comparsas" && <Mensaje mensaje={mensaje} />}

        {comparsas === null ? (
          <p role="status" className={styles.vacio}>Cargando comparsas…</p>
        ) : comparsas.length === 0 ? (
          <p className={styles.vacio}>Todavía no hay comparsas cargadas en esta edición.</p>
        ) : (
          <ul className={styles.comparsas}>
            {comparsas.map((comparsa) => {
              const abierta = comparsa.activa !== false && comparsa.id === comparsaActivaId;
              const integrantes = integrantesDe(comparsa);
              const totalParticipaciones = contarParticipaciones(comparsa);
              const faltantes = contarRubrosSinCubrir(comparsa);
              return (
                <li key={comparsa.id} className={styles.comparsa} style={{ "--comparsa": comparsa.colorPrimario || "var(--color-admin-accent)" }}>
                  <div className={styles.comparsaFila}>
                    <div className={styles.comparsaIdentidad}>
                      {esLogoDataUrlSeguro(comparsa.logoDataUrl) ? (
                        <img src={comparsa.logoDataUrl} alt={`Logo de ${comparsa.nombre}`} className={styles.logo} />
                      ) : (
                        <span className={styles.logoVacio} aria-hidden="true">{iniciales(comparsa.nombre)}</span>
                      )}
                      <div className={styles.comparsaTexto}>
                        <p className={styles.comparsaNombre}>
                          {comparsa.colorPrimario && (
                            <span
                              className={styles.comparsaColorMuestra}
                              style={{ backgroundColor: comparsa.colorPrimario }}
                              aria-hidden="true"
                              title={`Color ${comparsa.colorPrimario}`}
                            />
                          )}
                          <span>{comparsa.nombre}</span>
                        </p>
                        <p className={styles.comparsaMeta}>
                          {CATEGORIAS_COMPARSA[comparsa.categoria] ?? comparsa.categoria}
                          {!comparsa.activa && " · Inactiva"}
                          {rubrosNominables.length > 0 && (
                            <>
                              {" · "}{totalParticipaciones} {totalParticipaciones === 1 ? "participación" : "participaciones"}
                              {faltantes > 0 && (
                                <span className={styles.metaAlerta}>
                                  {" · "}{faltantes} {faltantes === 1 ? "rubro sin cubrir" : "rubros sin cubrir"}
                                </span>
                              )}
                            </>
                          )}
                        </p>
                      </div>
                    </div>
                    <div className={styles.comparsaAcciones}>
                      {comparsa.activa !== false && <button type="button" className={styles.botonAbrir}
                        aria-label={`Participantes de ${comparsa.nombre}`} aria-haspopup="dialog"
                        onClick={() => { setMensaje(null); setComparsaActivaId(comparsa.id); }}>
                        Participantes <span aria-hidden="true">→</span>
                      </button>}
                      {comparsa.activa !== false && versionId && typeof api.obtenerOrdenDesfileComparsa === "function" && (
                        <button
                          type="button"
                          className={styles.botonSecundario}
                          aria-label={`Orden de desfile de ${comparsa.nombre}`}
                          aria-haspopup="dialog"
                          onClick={() => { setMensaje(null); setComparsaOrdenDesfileId(comparsa.id); }}
                        >
                          Orden de desfile
                        </button>
                      )}
                      {!soloLectura && (api.actualizarComparsa || api.eliminarComparsa) && (
                      <div className={styles.opciones}
                        onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setMenu(null); }}
                        onKeyDown={e => { if (e.key === "Escape") { setMenu(null); e.currentTarget.firstElementChild.focus(); } }}>
                        <button type="button" aria-label={`Opciones de ${comparsa.nombre}`} aria-expanded={menu === comparsa.id}
                          onClick={() => setMenu(menu === comparsa.id ? null : comparsa.id)}>⋮</button>
                        {menu === comparsa.id && <div className={styles.menu} onClick={() => setMenu(null)}>
                      {!soloLectura && typeof api.actualizarComparsa === "function" && (
                        <button
                          type="button"
                          disabled={guardando}
                          aria-label={`Editar comparsa ${comparsa.nombre}`}
                          onClick={() => { setMensaje(null); setComparsaAEditar(comparsa); }}
                        >
                          Editar
                        </button>
                      )}
                      {!soloLectura && typeof api.eliminarComparsa === "function" && (
                        <button
                          type="button"
                          className={styles.botonPeligro}
                          disabled={guardando}
                          aria-label={`Eliminar comparsa ${comparsa.nombre}`}
                          onClick={() => setComparsaAEliminar(comparsa)}
                        >
                          Eliminar
                        </button>
                      )}
                        </div>}
                      </div>)}
                    </div>
                  </div>

                  {abierta && (
                    <PasoParticipacion edicion={edicion} comparsa={comparsa} api={api}
                      categorias={categorias} guardando={guardando} alCerrar={() => setComparsaActivaId(null)}
                      revision={recargaPlanilla}
                      versionActiva={versionActiva} especialidades={especialidades} soloLectura={soloLectura}
                      alActualizar={() => setRecargaPlanilla(n => n + 1)}>
                    <details>
                    <summary>Corregir nombres, representaciones e integrantes</summary>
                    <PanelComparsa
                      key={recargaPlanilla}
                      edicion={edicion}
                      comparsa={comparsa}
                      api={api}
                      soloLectura={soloLectura}
                      editableBorrador={editableBorrador}
                      guardando={guardando}
                      integrantes={integrantes}
                      gruposRubros={gruposRubros}
                      hayRubrosPersona={rubrosFiguras.length > 0}
                      representaciones={representaciones}
                      mensaje={mensaje?.ambito === comparsa.id ? mensaje : null}
                      nominadosEnRubro={(rubroId) => nominadosEnRubro(integrantes, rubroId)}
                      alEditarParticipante={(persona) => setParticipanteAEditar(persona)}
                      rubrosGrupo={rubrosGrupo}
                      filasGrupo={filasGrupoDe(comparsa)}
                      puedeAsociarGrupo={!soloLectura && Boolean(versionId) && typeof api.nominarEnRubro === "function"}
                      alAlternarRubroGrupo={(sujeto, rubro) => alternarRubroGrupo(comparsa, sujeto, rubro)}
                      alAlternarRubro={(persona, rubro) => alternarRubro(comparsa, persona, rubro)}
                      alGuardarRepresentacion={(sujetoId, texto) => {
                        setRepresentaciones((previas) => ({ ...previas, [sujetoId]: texto }));
                        setRecargaPlanilla(n => n + 1);
                      }}
                      alCambiarPareja={(sujetoId, nombre) => {
                        setSujetosPorComparsa((previos) => ({
                          ...previos,
                          [comparsa.id]: (previos[comparsa.id] ?? []).flatMap((s) => s.id !== sujetoId ? [s] : nombre === null ? [] : [{ ...s, nombre }]),
                        }));
                        if (nombre !== null) setFilasPlanilla((previas) => previas.map((f) => f.sujetoId === sujetoId ? { ...f, sujetoNombre: nombre } : f));
                        setRecargaPlanilla((n) => n + 1);
                      }}
                    />
                    </details>
                    </PasoParticipacion>)}
                </li>
              );
            })}
          </ul>
        )}

        {puedeCrearComparsa && (
          formularioComparsa ? (
            <FormularioComparsa
              guardando={guardando}
              alEnviar={agregarComparsa}
              alCerrar={() => setFormularioComparsa(false)}
              alError={(texto) => avisar("comparsas", texto, "error")}
            />
          ) : (
            <button
              type="button"
              className={styles.botonNuevo}
              disabled={guardando}
              onClick={() => { setMensaje(null); setFormularioComparsa(true); }}
            >
              <IconoMas />
              Nueva comparsa
            </button>
          )
        )}
      </section>

      {comparsaOrdenDesfile && (
        <OrdenDesfileComparsa
          edicion={edicion}
          versionActiva={versionActiva}
          comparsa={comparsaOrdenDesfile}
          especialidades={especialidades}
          api={api}
          editable={ordenDesfileEditable}
          alCerrar={() => setComparsaOrdenDesfileId(null)}
          alGuardar={() => setRecargaPlanilla((n) => n + 1)}
        />
      )}

      {comparsaAEditar && (
        <EditarComparsaModal
          comparsa={comparsaAEditar}
          guardando={guardando}
          alGuardar={(cambios) => guardarEdicionComparsa(comparsaAEditar, cambios)}
          alCerrar={() => { if (!guardando) setComparsaAEditar(null); }}
        />
      )}

      {comparsaAEliminar && (
        <Modal
          title="Eliminar comparsa"
          closeDisabled={guardando}
          onClose={() => { if (!guardando) setComparsaAEliminar(null); }}
        >
          <p>
            ¿Confirmás eliminar la comparsa <strong>{comparsaAEliminar.nombre}</strong>? Si ya tiene integrantes
            o historial, el sistema no la eliminará.
          </p>
          <button type="button" disabled={guardando} onClick={() => setComparsaAEliminar(null)}>Cancelar</button>{" "}
          <button type="button" disabled={guardando} onClick={confirmarBorradoComparsa}>Confirmar eliminación</button>
        </Modal>
      )}

      {asignacionAQuitar && (
        <Modal
          title={asignacionAQuitar.esGrupo ? "Quitar grupo del rubro" : "Quitar participante del rubro"}
          closeDisabled={guardando}
          onClose={() => { if (!guardando) setAsignacionAQuitar(null); }}
        >
          <p>
            {asignacionAQuitar.esGrupo ? (
              <>
                ¿Confirmás quitar al grupo <strong>{asignacionAQuitar.nombre}</strong> del rubro{" "}
                <strong>{asignacionAQuitar.rubroNombre}</strong>?
              </>
            ) : (
              <>
                ¿Confirmás quitar a <strong>{asignacionAQuitar.nombre}</strong> del rubro{" "}
                <strong>{asignacionAQuitar.rubroNombre}</strong>?
              </>
            )}
          </p>
          <button type="button" disabled={guardando} onClick={() => setAsignacionAQuitar(null)}>Cancelar</button>{" "}
          <button type="button" disabled={guardando} onClick={confirmarQuitarAsignacion}>Confirmar</button>
        </Modal>
      )}

      {asignacionAAgregar && (
        <Modal
          title={asignacionAAgregar.esGrupo ? "Asociar grupo al rubro" : "Asignar rubro al participante"}
          closeDisabled={guardando}
          onClose={() => { if (!guardando) setAsignacionAAgregar(null); }}
        >
          {asignacionAAgregar.esGrupo ? (
            <>
              <p>
                ¿Confirmás asociar al grupo <strong>{asignacionAAgregar.persona.nombre}</strong> en el rubro{" "}
                <strong>{asignacionAAgregar.rubro.nombre}</strong> para <strong>{asignacionAAgregar.comparsa.nombre}</strong>?
              </p>
              <p>
                Se creará una fila manual por especialidad del rubro. No se modificarán otras filas ni planillas ya congeladas.
              </p>
            </>
          ) : (
            <p>
              ¿Confirmás nominar a <strong>{asignacionAAgregar.persona.nombre}</strong> en el rubro{" "}
              <strong>{asignacionAAgregar.rubro.nombre}</strong> para <strong>{asignacionAAgregar.comparsa.nombre}</strong>?
            </p>
          )}
          <button type="button" disabled={guardando} onClick={() => setAsignacionAAgregar(null)}>Cancelar</button>{" "}
          <button type="button" disabled={guardando} onClick={confirmarAgregarAsignacion}>
            {guardando
              ? (asignacionAAgregar.esGrupo ? "Asociando…" : "Asignando…")
              : (asignacionAAgregar.esGrupo ? "Confirmar asociación" : "Confirmar asignación")}
          </button>
        </Modal>
      )}

      {participanteAEditar && (
        <EditarParticipanteModal
          participante={participanteAEditar}
          gruposRubros={gruposRubros}
          integrantes={comparsaActiva ? integrantesDe(comparsaActiva) : []}
          guardando={guardando}
          alGuardar={(nombre, rubros) => guardarEdicionParticipante(participanteAEditar, nombre, rubros)}
          alCerrar={() => { if (!guardando) setParticipanteAEditar(null); }}
        />
      )}
    </>
  );
}

function iniciales(nombre) {
  const palabras = nombre.trim().split(/\s+/);
  return (palabras.length > 1 ? palabras[0][0] + palabras[1][0] : nombre.slice(0, 2)).toUpperCase();
}

function IconoMas() {
  return (
    <svg className={styles.icono} width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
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

function EditarParticipanteModal({ participante, gruposRubros, integrantes, guardando, alGuardar, alCerrar }) {
  const formId = useId();
  const [nombre, setNombre] = useState(participante.nombre);
  const [rubrosIds, setRubrosIds] = useState([]);
  const nombreRef = useRef(null);

  useEffect(() => { nombreRef.current?.focus(); }, []);

  function alternar(rubroId) {
    setRubrosIds((previos) => previos.includes(rubroId)
      ? previos.filter((id) => id !== rubroId)
      : [...previos, rubroId]);
  }

  return (
    <Modal
      title="Editar participante"
      icon="edit"
      showCloseButton
      closeDisabled={guardando}
      initialFocusRef={nombreRef}
      onClose={() => { if (!guardando) alCerrar(); }}
      footer={(
        <>
          <Button variant="secondary" disabled={guardando} onClick={alCerrar}>Cancelar</Button>
          <Button type="submit" form={formId} variant="primary" disabled={guardando || !nombre.trim()}>
            {guardando ? "Guardando…" : "Guardar cambios"}
          </Button>
        </>
      )}
    >
      <form
        id={formId}
        className={styles.formularioEdicionComparsa}
        aria-label={`Editar participante ${participante.nombre}`}
        aria-busy={guardando}
        onSubmit={(evento) => {
          evento.preventDefault();
          if (nombre.trim()) alGuardar(nombre, rubrosIds);
        }}
      >
        <label className={styles.edicionCampo}>
          Nombre del participante
          <input
            ref={nombreRef}
            name="nombreParticipante"
            required
            autoComplete="off"
            value={nombre}
            disabled={guardando}
            onChange={(evento) => setNombre(evento.target.value)}
          />
        </label>
        <fieldset className={styles.rubrosFieldset} disabled={guardando}>
          <legend>Agregar rubros que faltaron</legend>
          {gruposRubros.filter((grupo) => grupo.rubros.some((r) => r.tipoSujeto === "PERSONA")).map((grupo) => (
            <div key={grupo.clave} className={styles.edicionGrupoRubros}>
              <span className={styles.grupoEtiqueta}>{grupo.nombre}</span>
              <div className={controles.chips}>
                {grupo.rubros.filter((rubro) => rubro.tipoSujeto === "PERSONA").map((rubro) => {
                  const yaAsignado = (participante.rubros.get(rubro.id) ?? []).length > 0;
                  const cupo = cupoDeRubro(rubro);
                  const cantidad = integrantes.filter((integrante) => (integrante.rubros.get(rubro.id) ?? []).length > 0).length;
                  const completo = !yaAsignado && cupo !== null && cantidad >= cupo;
                  return (
                    <label key={rubro.id} className={controles.chip}>
                      <input
                        type="checkbox"
                        name={`agregarRubro_${rubro.id}`}
                        checked={yaAsignado || rubrosIds.includes(rubro.id)}
                        disabled={yaAsignado || completo}
                        onChange={() => alternar(rubro.id)}
                      />
                      <span>{rubro.nombre}{completo ? " (cupo completo)" : ""}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </fieldset>
      </form>
    </Modal>
  );
}

function PanelComparsa({
  edicion, comparsa, api, soloLectura, editableBorrador, guardando, integrantes, gruposRubros, hayRubrosPersona,
  representaciones, mensaje, nominadosEnRubro, alAgregarIntegrante, alAlternarRubro, alGuardarRepresentacion, alCambiarPareja,
  alEditarParticipante, rubrosGrupo, filasGrupo, puedeAsociarGrupo, alAlternarRubroGrupo,
}) {
  const idTitulo = useId();
  const idIntegrantes = useId();
  const [formularioAbierto, setFormularioAbierto] = useState(false);
  const hayParejas = gruposRubros.some((grupo) => grupo.rubros.some((r) => r.tipoSujeto === "PAREJA"))
    || integrantes.some((p) => p.tipoSujeto === "PAREJA");
  const puedeAgregar = Boolean(alAgregarIntegrante);

  return (
    <section aria-labelledby={idTitulo} className={styles.panel}>
      <h4 id={idTitulo} className={styles.oculto}>Participantes de {comparsa.nombre}</h4>

      {mensaje && <Mensaje mensaje={mensaje} />}

      <section aria-labelledby={idIntegrantes} className={styles.bloque}>
        <div className={styles.bloqueCabecera}>
          <h5 id={idIntegrantes} className={styles.bloqueTitulo}>{hayParejas ? "Participantes por rubro" : "Integrantes por rubro"}</h5>
          {hayRubrosPersona && puedeAgregar && !formularioAbierto && (
            <button
              type="button"
              className={styles.botonAgregar}
              disabled={guardando}
              aria-label={`Agregar ${hayParejas ? "participante" : "integrante"} a ${comparsa.nombre}`}
              onClick={() => setFormularioAbierto(true)}
            >
              <IconoMas />
              {hayParejas ? "Agregar participante" : "Agregar integrante"}
            </button>
          )}
        </div>

        {!hayRubrosPersona && integrantes.length === 0 ? (
          <p className={styles.ayudaBloque}>
            Primero configurá un rubro de tipo Persona o Pareja en «Categorías y rubros».
          </p>
        ) : (
          <>
            <Cobertura gruposRubros={gruposRubros} nominadosEnRubro={nominadosEnRubro} />
            {hayParejas && <p className={styles.ayudaBloque}>Elegí el rubro y cargá una persona o los dos integrantes de una pareja. Cada pareja recibe una nota conjunta por especialidad.</p>}

            {formularioAbierto && (
              <FormularioIntegrante
                comparsa={comparsa}
                integrantes={integrantes}
                gruposRubros={gruposRubros}
                nominadosEnRubro={nominadosEnRubro}
                guardando={guardando}
                alEnviar={alAgregarIntegrante}
                alCerrar={() => setFormularioAbierto(false)}
              />
            )}

            {integrantes.length === 0 ? (
              !formularioAbierto && <p className={styles.ayudaBloque}>Todavía no hay integrantes en esta comparsa.</p>
            ) : (
              <ul className={styles.integrantes}>
                {integrantes.map((persona) => (
                  <li key={persona.sujetoId} className={styles.integrante}>
                    {persona.tipoSujeto === "PAREJA" ? (
                      <IdentidadPareja
                        pareja={persona}
                        edicionId={edicion.id}
                        api={api}
                        soloLectura={soloLectura}
                        alCambiar={alCambiarPareja}
                      />
                    ) : <p className={styles.integranteNombre}>{persona.nombre}</p>}
                    {persona.tipoSujeto === "PERSONA" && !soloLectura && (
                      <button
                        type="button"
                        className={styles.botonEditarParticipante}
                        disabled={guardando}
                        onClick={() => alEditarParticipante(persona)}
                      >
                        Editar participante
                      </button>
                    )}
                    {persona.tipoSujeto === "PAREJA" && (
                      <p className={styles.ayudaBloque}>Pareja · Puntuación conjunta{persona.rubros.size === 0 ? " · Sin rubro asignado" : ""}</p>
                    )}
                    <div className={styles.integranteRubros} role="group" aria-label={`Rubros de ${persona.nombre}`}>
                      {gruposRubros.map((grupo) => ({
                        ...grupo, rubros: grupo.rubros.filter((r) => r.tipoSujeto === persona.tipoSujeto),
                      })).filter((grupo) => grupo.rubros.length > 0).map((grupo) => (
                        <div key={grupo.clave} className={styles.grupoChips}>
                          <span className={styles.grupoEtiqueta}>{grupo.nombre}</span>
                          <div className={controles.chips}>
                            {grupo.rubros.map((rubro) => (
                              <label key={rubro.id} className={controles.chip}>
                                <input
                                  type="checkbox"
                                  name={`asignacion_${persona.sujetoId}_${rubro.id}`}
                                  checked={(persona.rubros.get(rubro.id) ?? []).length > 0}
                                  disabled={soloLectura || guardando}
                                  onChange={() => alAlternarRubro(persona, rubro)}
                                />
                                <span>{rubro.nombre}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className={styles.representacion}>
                      <RepresentacionSujeto
                        api={api}
                        edicionId={edicion.id}
                        sujetoId={persona.sujetoId}
                        nombre={persona.nombre}
                        valor={representaciones[persona.sujetoId] ?? null}
                        soloLectura={soloLectura}
                        alGuardar={(texto) => alGuardarRepresentacion(persona.sujetoId, texto)}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>

      <div className={styles.bloque}>
        <SujetosSinPersona
          permitirAlta={false}
          edicion={edicion}
          comparsa={comparsa}
          api={api}
          soloLectura={soloLectura || !editableBorrador}
          rubrosGrupo={rubrosGrupo}
          filasGrupo={filasGrupo}
          puedeAsociarGrupo={puedeAsociarGrupo}
          editableBorrador={editableBorrador}
          guardandoAsociacion={guardando}
          alAlternarRubroGrupo={alAlternarRubroGrupo}
        />
      </div>
    </section>
  );
}

// Resumen de cobertura: cuántos integrantes tiene la comparsa en cada rubro de persona.
function Cobertura({ gruposRubros, nominadosEnRubro }) {
  const rubros = gruposRubros.flatMap((grupo) => grupo.rubros);
  const hayReina = rubros.some((r) => r.trajeReina && nominadosEnRubro(r.id) > 0);
  return (
    <ul className={styles.cobertura} aria-label="Integrantes por rubro">
      {rubros.map((rubro) => {
        const cantidad = nominadosEnRubro(rubro.id);
        const cupo = cupoDeRubro(rubro);
        const opcional = rubro.trajeReina && hayReina && cantidad === 0;
        return (
          <li key={rubro.id} className={cantidad > 0 || opcional ? styles.coberturaOk : styles.coberturaFalta}>
            <span>{rubro.nombre}</span>
            <strong>{opcional ? "Opcional" : cantidad === 0 ? "Sin nadie" : cupo ? `${cantidad} de ${cupo}` : cantidad}</strong>
          </li>
        );
      })}
    </ul>
  );
}

const INTEGRANTE_INICIAL = { nombreCompleto: "", segundoNombre: "", esMenor: false, rubroIds: [] };

function FormularioIntegrante({ comparsa, integrantes, gruposRubros, nominadosEnRubro, guardando, alEnviar, alCerrar }) {
  const idTitulo = useId();
  const nombreRef = useRef(null);
  const [datos, setDatos] = useState(INTEGRANTE_INICIAL);
  const [confirmacion, setConfirmacion] = useState(null);
  const rubros = gruposRubros.flatMap((grupo) => grupo.rubros);
  const hayParejas = rubros.some((r) => r.tipoSujeto === "PAREJA");
  const tipoElegido = rubros.find((r) => datos.rubroIds.includes(r.id))?.tipoSujeto;
  const esPareja = tipoElegido === "PAREJA";
  const nombreConjunto = esPareja
    ? `${datos.nombreCompleto.trim()} y ${datos.segundoNombre.trim()}`
    : datos.nombreCompleto.trim();

  useEffect(() => { nombreRef.current?.focus(); }, []);

  const existente = datos.nombreCompleto.trim()
    ? integrantes.find((p) => p.tipoSujeto === (tipoElegido ?? "PERSONA") && normalizarNombre(p.nombre) === normalizarNombre(nombreConjunto))
    : null;

  function alternar(rubroId) {
    setDatos((previo) => ({
      ...previo,
      rubroIds: previo.rubroIds.includes(rubroId)
        ? previo.rubroIds.filter((id) => id !== rubroId)
        : [...previo.rubroIds, rubroId],
    }));
  }

  async function enviar(evento) {
    evento.preventDefault();
    if (guardando || !datos.nombreCompleto.trim() || (esPareja && !datos.segundoNombre.trim())) return;
    const entrada = { ...datos, nombreCompleto: nombreConjunto, tipoSujeto: tipoElegido ?? "PERSONA" };
    if (esPareja) {
      setConfirmacion(entrada);
      return;
    }
    await guardar(entrada);
  }

  async function guardar(entrada) {
    const guardado = await alEnviar(entrada);
    setConfirmacion(null);
    // Queda abierto para cargar al siguiente integrante de la misma comparsa.
    if (guardado) {
      setDatos(INTEGRANTE_INICIAL);
      nombreRef.current?.focus();
    }
  }

  return (
    <>
    <form
      className={styles.formulario}
      onSubmit={enviar}
      aria-busy={guardando}
      aria-labelledby={idTitulo}
      onKeyDown={(e) => { if (e.key === "Escape" && !guardando) alCerrar(); }}
    >
      <p id={idTitulo} className={styles.formularioTitulo}>Nuevo {hayParejas ? "participante" : "integrante"} en {comparsa.nombre}</p>

      <fieldset className={styles.rubrosFieldset} disabled={guardando}>
        <legend>Rubros en los que está nominado</legend>
        {gruposRubros.map((grupo) => (
          <div key={grupo.clave} className={styles.grupoChips}>
            <span className={styles.grupoEtiqueta}>{grupo.nombre}</span>
            <div className={controles.chips}>
              {grupo.rubros.map((rubro) => {
                const yaAsignado = Boolean(existente?.rubros.get(rubro.id)?.length);
                const cupo = cupoDeRubro(rubro);
                const completo = !yaAsignado && cupo !== null && nominadosEnRubro(rubro.id) >= cupo;
                return (
                  <label key={rubro.id} className={controles.chip}>
                    <input
                      type="checkbox"
                      name={`rubroNuevoIntegrante_${rubro.id}`}
                      checked={yaAsignado || datos.rubroIds.includes(rubro.id)}
                      disabled={yaAsignado || completo || Boolean(tipoElegido && rubro.tipoSujeto !== tipoElegido)}
                      onChange={() => alternar(rubro.id)}
                    />
                    <span>
                      {rubro.nombre}
                      {completo && " (cupo completo)"}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        ))}
      </fieldset>

      {hayParejas && (
        <p className={styles.ayudaBloque} role="status">
          {esPareja
            ? "Este rubro evalúa una pareja. Cargá ambos nombres: compartirán una ficha y una puntuación."
            : tipoElegido ? "Este rubro evalúa a una persona." : "Elegí primero un rubro para saber a quiénes registrar."}
        </p>
      )}
      {(!hayParejas || tipoElegido) && (
        <div className={styles.filaCampos}>
          <label className={styles.campoNombre}>
            {esPareja ? "Primer integrante" : "Nombre del integrante"}
            <input
              ref={nombreRef}
              name="nombreCompleto"
              required
              autoComplete="off"
              value={datos.nombreCompleto}
              disabled={guardando}
              onChange={(e) => setDatos((previo) => ({ ...previo, nombreCompleto: e.target.value }))}
            />
          </label>
          {esPareja ? (
            <label className={styles.campoNombre}>
              Segundo integrante
              <input
                name="segundoNombre"
                required
                autoComplete="off"
                value={datos.segundoNombre}
                disabled={guardando}
                onChange={(e) => setDatos((previo) => ({ ...previo, segundoNombre: e.target.value }))}
              />
            </label>
          ) : (
            <label className={styles.casilla}>
              <input
                name="esMenor"
                type="checkbox"
                checked={datos.esMenor}
                disabled={guardando || Boolean(existente)}
                onChange={(e) => setDatos((previo) => ({ ...previo, esMenor: e.target.checked }))}
              />
              Es menor de edad
            </label>
          )}
        </div>
      )}
      {existente && (
        <p className={styles.aviso} role="status">
          «{existente.nombre}» ya es integrante de {comparsa.nombre}: se le suman los rubros que marques.
        </p>
      )}
      <div className={styles.formularioAcciones}>
        <button type="button" className={styles.botonSecundario} disabled={guardando} onClick={alCerrar}>
          Cerrar
        </button>
        <button type="submit" disabled={guardando || (hayParejas && !tipoElegido)}>
          {guardando ? "Guardando…" : existente ? "Sumar rubros" : esPareja ? "Guardar pareja" : "Guardar integrante"}
        </button>
      </div>
    </form>
    {confirmacion && (
      <Modal title="Registrar pareja" closeDisabled={guardando} onClose={() => { if (!guardando) setConfirmacion(null); }}>
        <p>¿Confirmás registrar a <strong>{confirmacion.nombreCompleto}</strong> en {comparsa.nombre}?</p>
        <p>Compiten juntos en: {rubros.filter((r) => confirmacion.rubroIds.includes(r.id)).map((r) => r.nombre).join(", ")}.</p>
        <Button variant="secondary" disabled={guardando} onClick={() => setConfirmacion(null)}>Cancelar</Button>{" "}
        <Button variant="primary" disabled={guardando} onClick={() => guardar(confirmacion)}>{guardando ? "Guardando…" : "Confirmar"}</Button>
      </Modal>
    )}
    </>
  );
}

function EditarComparsaModal({ comparsa, guardando, alGuardar, alCerrar }) {
  const formId = useId();
  const idAyudaLogo = useId();
  const nombreRef = useRef(null);
  const archivoRef = useRef(null);
  const [nombre, setNombre] = useState(comparsa.nombre);
  const [categoria, setCategoria] = useState(comparsa.categoria);
  const [activa, setActiva] = useState(comparsa.activa !== false);
  const [logo, setLogo] = useState(comparsa.logoDataUrl ?? "");
  const [color, setColor] = useState(comparsa.colorPrimario ?? "");
  const [coloresLogo, setColoresLogo] = useState([]);
  const [colorManual, setColorManual] = useState(Boolean(comparsa.colorPrimario));
  const [error, setError] = useState("");

  useEffect(() => {
    if (!logo) {
      setColoresLogo([]);
      return;
    }
    let vigente = true;
    extraerColoresDeLogoDataUrl(logo).then((sugeridos) => {
      if (vigente) setColoresLogo(sugeridos);
    });
    return () => { vigente = false; };
  }, [logo]);

  async function seleccionarLogo(evento) {
    const archivo = evento.target.files?.[0];
    if (!archivo) return;
    if (!TIPOS_LOGO.has(archivo.type)) {
      setError("El logo debe ser una imagen PNG, JPG o WebP.");
      evento.target.value = "";
      return;
    }
    if (archivo.size > MAX_LOGO_BYTES) {
      setError("El logo no puede superar los 300 KB.");
      evento.target.value = "";
      return;
    }
    try {
      const dataUrl = await leerLogoComoDataUrl(archivo);
      setLogo(dataUrl);
      setError("");
      const sugeridos = await extraerColoresDeLogoDataUrl(dataUrl);
      setColoresLogo(sugeridos);
      if (!colorManual && !color && sugeridos.length > 0) {
        setColor(sugeridos[0]);
      }
    } catch {
      setError("No se pudo leer la imagen seleccionada.");
      evento.target.value = "";
    }
  }

  async function enviar(evento) {
    evento.preventDefault();
    const limpio = nombre.trim();
    if (!limpio) return;
    await alGuardar({
      nombre: limpio,
      categoria,
      activa,
      logoDataUrl: logo || null,
      colorPrimario: color || null,
    });
  }

  const inicial = (nombre.trim() || comparsa.nombre || "?").charAt(0).toUpperCase();

  return (
    <Modal
      size="wide"
      title="Editar comparsa"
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
      <form id={formId} className={styles.formularioEdicionComparsa} onSubmit={enviar} aria-busy={guardando}>
        {error && <p className={styles.edicionError} role="alert">{error}</p>}

        <div className={styles.edicionGridComparsa}>
          <label className={styles.edicionCampo}>
            Nombre de la comparsa
            <input
              ref={nombreRef}
              name="nombreComparsa"
              value={nombre}
              required
              autoComplete="off"
              disabled={guardando}
              onChange={(evento) => setNombre(evento.target.value)}
            />
          </label>
          <label className={styles.edicionCampo}>
            Categoría de la comparsa
            <select name="categoriaComparsa" value={categoria} disabled={guardando} onChange={(evento) => setCategoria(evento.target.value)}>
              <option value="PRIMERA">Primera</option>
              <option value="AGRUPACION">Agrupación</option>
            </select>
          </label>
        </div>

        <label className={styles.edicionEstado}>
          <input
            type="checkbox"
            name="comparsaActiva"
            checked={activa}
            disabled={guardando}
            onChange={(evento) => setActiva(evento.target.checked)}
          />
          <span className={styles.edicionEstadoTexto}>
            <strong>Activa</strong>
            <span className={styles.campoAyuda}>
              Las comparsas inactivas no aparecen en el orden de salida ni en las planillas.
            </span>
          </span>
        </label>

        <div className={styles.edicionLogoBloque}>
          <div className={styles.edicionLogoCaja}>
            {logo ? (
              <img src={logo} alt={`Logo de ${nombre || comparsa.nombre}`} className={styles.edicionLogoImg} />
            ) : (
              <span className={styles.edicionLogoMonograma} aria-hidden="true">{inicial}</span>
            )}
          </div>
          <div className={styles.edicionLogoControles}>
            <label className={styles.edicionCampo}>
              Logo de la comparsa
              <input
                ref={archivoRef}
                type="file"
                name="logoComparsa"
                accept="image/png,image/jpeg,image/webp"
                aria-describedby={idAyudaLogo}
                disabled={guardando}
                onChange={seleccionarLogo}
              />
            </label>
            <div className={styles.edicionLogoPie}>
              <span id={idAyudaLogo} className={styles.campoAyuda}>PNG, JPG o WebP de hasta 300 KB.</span>
              {logo && (
                <button
                  type="button"
                  className={styles.edicionQuitarLogo}
                  disabled={guardando}
                  onClick={() => {
                    setLogo("");
                    setColoresLogo([]);
                    if (archivoRef.current) archivoRef.current.value = "";
                  }}
                >
                  Quitar logo
                </button>
              )}
            </div>
          </div>
        </div>

        <SelectorColorComparsa
          nombreComparsa={nombre}
          logoDataUrl={logo}
          color={color}
          coloresSugeridos={coloresLogo}
          disabled={guardando}
          onChange={(nuevoColor) => {
            setColorManual(true);
            setColor(nuevoColor);
          }}
        />
      </form>
    </Modal>
  );
}

function FormularioComparsa({ guardando, alEnviar, alCerrar, alError }) {
  const idTitulo = useId();
  const idAyudaLogo = useId();
  const nombreRef = useRef(null);
  const archivoRef = useRef(null);
  const [nombre, setNombre] = useState("");
  const [categoria, setCategoria] = useState("PRIMERA");
  const [logo, setLogo] = useState("");
  const [color, setColor] = useState("");
  const [coloresLogo, setColoresLogo] = useState([]);
  const [colorManual, setColorManual] = useState(false);

  useEffect(() => { nombreRef.current?.focus(); }, []);

  function limpiarLogo() {
    setLogo("");
    setColoresLogo([]);
    if (!colorManual) setColor("");
    if (archivoRef.current) archivoRef.current.value = "";
  }

  async function seleccionarLogo(evento) {
    const archivo = evento.target.files?.[0];
    if (!archivo) {
      limpiarLogo();
      return;
    }
    if (!TIPOS_LOGO.has(archivo.type)) {
      alError("El logo debe ser una imagen PNG, JPG o WebP.");
      limpiarLogo();
      return;
    }
    if (archivo.size > MAX_LOGO_BYTES) {
      alError("El logo no puede superar los 300 KB.");
      limpiarLogo();
      return;
    }
    try {
      const dataUrl = await leerLogoComoDataUrl(archivo);
      setLogo(dataUrl);
      const sugeridos = await extraerColoresDeLogoDataUrl(dataUrl);
      setColoresLogo(sugeridos);
      if (!colorManual && sugeridos.length > 0) {
        setColor(sugeridos[0]);
      }
    } catch {
      alError("No se pudo leer la imagen seleccionada.");
      limpiarLogo();
    }
  }

  async function enviar(evento) {
    evento.preventDefault();
    const limpio = nombre.trim();
    if (!limpio) return;
    const creada = await alEnviar({
      nombre: limpio,
      categoria,
      logoDataUrl: logo,
      colorPrimario: color || null,
    });
    if (creada) {
      setNombre("");
      setCategoria("PRIMERA");
      setColor("");
      setColoresLogo([]);
      setColorManual(false);
      limpiarLogo();
      nombreRef.current?.focus();
    }
  }

  const inicial = (nombre.trim() || "C").charAt(0).toUpperCase();

  return (
    <form className={styles.formularioComparsa} onSubmit={enviar} aria-busy={guardando} aria-labelledby={idTitulo}>
      <div className={styles.altaCabecera}>
        <p id={idTitulo} className={styles.formularioTitulo}>Nueva comparsa</p>
      </div>

      <div className={styles.edicionGridComparsa}>
        <label className={styles.edicionCampo}>
          Nombre de la comparsa
          <input
            ref={nombreRef}
            name="nombre"
            placeholder="Ej.: Aramí"
            required
            autoComplete="off"
            value={nombre}
            disabled={guardando}
            onChange={(e) => setNombre(e.target.value)}
          />
        </label>
        <label className={styles.edicionCampo}>
          Categoría de la comparsa
          <select name="categoria" value={categoria} disabled={guardando} onChange={(e) => setCategoria(e.target.value)}>
            <option value="PRIMERA">Primera</option>
            <option value="AGRUPACION">Agrupación</option>
          </select>
        </label>
      </div>

      <div className={styles.edicionLogoBloque}>
        <div className={styles.edicionLogoCaja}>
          {logo ? (
            <img src={logo} alt="Vista previa del logo" className={styles.edicionLogoImg} />
          ) : (
            <span className={styles.edicionLogoMonograma} aria-hidden="true">{inicial}</span>
          )}
        </div>
        <div className={styles.edicionLogoControles}>
          <label className={styles.edicionCampo}>
            Logo de la comparsa (opcional)
            <input
              ref={archivoRef}
              type="file"
              name="logo"
              accept="image/png,image/jpeg,image/webp"
              aria-describedby={idAyudaLogo}
              disabled={guardando}
              onChange={seleccionarLogo}
            />
          </label>
          <div className={styles.edicionLogoPie}>
            <span id={idAyudaLogo} className={styles.campoAyuda}>PNG, JPG o WebP de hasta 300 KB.</span>
            {logo && (
              <button type="button" className={styles.edicionQuitarLogo} disabled={guardando} onClick={limpiarLogo}>
                Quitar imagen
              </button>
            )}
          </div>
        </div>
      </div>

      <SelectorColorComparsa
        nombreComparsa={nombre}
        logoDataUrl={logo}
        color={color}
        coloresSugeridos={coloresLogo}
        disabled={guardando}
        onChange={(nuevoColor) => {
          setColorManual(true);
          setColor(nuevoColor);
        }}
      />

      <div className={styles.altaAcciones}>
        <button type="button" className={styles.botonSecundario} disabled={guardando} onClick={alCerrar}>
          Cerrar
        </button>
        <button type="submit" disabled={guardando}>
          {guardando ? "Guardando…" : "Agregar comparsa"}
        </button>
      </div>
    </form>
  );
}
