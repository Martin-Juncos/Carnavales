/*
 * Pasos de configuración de una edición y su progreso. Las mismas reglas alimentan la tarjeta
 * de cada evento en el panel y la lista de etapas de "Administrar evento", para que ambos
 * muestren lo mismo. Si falta algún dato, no se inventa un progreso: se devuelve null.
 */

export const PASOS_EDICION = [
  {
    id: "jornadas",
    numero: 1,
    etiqueta: "Noches y especialidades",
    descripcion: "Definí las noches de la votación y las especialidades que se puntúan.",
  },
  {
    id: "evaluacion",
    numero: 2,
    etiqueta: "Categorías y rubros",
    descripcion: "Aplicá la plantilla Goya o cargá los rubros y sus especialidades a mano.",
  },
  {
    id: "comparsas",
    numero: 3,
    etiqueta: "Comparsas y participantes",
    descripcion: "Elegí una comparsa para cargar sus participantes, grupos y elementos con sus competencias.",
  },
  {
    id: "habilitacion",
    numero: 4,
    etiqueta: "Planilla y apertura",
    descripcion: "Sincronizá las planillas, definí el orden de pasada de cada jornada y abrí la votación.",
  },
];

export const ETIQUETA_ESTADO_PASO = {
  completo: "Completo",
  en_curso: "En curso",
  pendiente: "Pendiente",
  bloqueado: "Bloqueado",
};

const ULTIMO_PASO = PASOS_EDICION.length - 1;

// Solo las hojas reciben especialidades; la modalidad se define en la raíz.
export function estadosDePasos({
  estado, noches, nochesCompetitivas, nochesPremiacion, requiereTresJornadas = false,
  especialidades, comparsas, rubros, rubrosSinEspecialidad, rubrosSinModalidad, exigirModalidad,
  planilla, comparsasSinPlanilla,
}) {
  const conteosConocidos = [noches, especialidades, comparsas, rubros, rubrosSinEspecialidad]
    .every((n) => typeof n === "number");
  if (!conteosConocidos) return null;

  const abierta = estado === "OPEN" || estado === "CLOSED";
  const jornadasCumplidas = requiereTresJornadas
    ? (nochesCompetitivas ?? noches) === 3 && (nochesPremiacion ?? 0) === 0
    : noches > 0;
  // La participación queda acreditada por la planilla de la versión (filas generadas y
  // nominaciones) en todas las comparsas activas. Si la edición ya está abierta, se da por cumplida.
  const todasConPlanilla = comparsasSinPlanilla === undefined || comparsasSinPlanilla === 0;
  const participacionCumplida = abierta || (typeof planilla === "number" && planilla > 0 && todasConPlanilla);
  const cumplidos = [
    jornadasCumplidas && especialidades > 0,
    rubros > 0 && rubrosSinEspecialidad === 0 && (!exigirModalidad || rubrosSinModalidad === 0),
    comparsas > 0 && participacionCumplida,
    abierta,
  ];
  const primerIncompleto = cumplidos.indexOf(false);
  const previosCumplidos = cumplidos.slice(0, ULTIMO_PASO).every(Boolean);

  return PASOS_EDICION.map((paso, indice) => {
    let estado;
    if (cumplidos[indice]) estado = "completo";
    else if (indice === ULTIMO_PASO && !previosCumplidos) estado = "bloqueado";
    else if (indice === primerIncompleto) estado = "en_curso";
    else estado = "pendiente";
    return { ...paso, estado };
  });
}

export function progresoDeEdicion(pasos) {
  return {
    completos: pasos.filter((paso) => paso.estado === "completo").length,
    total: pasos.length,
  };
}

// Cuenta los elementos de un listado de la API. Si la llamada falla o la función no existe,
// devuelve null para que la interfaz no muestre un dato falso.
async function contarItems(llamada) {
  try {
    const resultado = await llamada();
    return resultado?.ok && Array.isArray(resultado.cuerpo?.items) ? resultado.cuerpo.items.length : null;
  } catch {
    return null;
  }
}

async function resumirRubros(api, edicionId, versionId, signal) {
  if (!versionId || typeof api.listarRubros !== "function") {
    return { rubros: null, rubrosSinEspecialidad: null };
  }
  try {
    const resultado = await api.listarRubros(edicionId, versionId, signal);
    const items = resultado?.ok && Array.isArray(resultado.cuerpo?.items) ? resultado.cuerpo.items : null;
    if (!items) return { rubros: null, rubrosSinEspecialidad: null };
    const padres = new Set(items.map((r) => r.padreId).filter(Boolean));
    return {
      rubros: items.length,
      rubrosSinEspecialidad: items.filter((r) => !padres.has(r.id) && !r.especialidadIds?.length).length,
      rubrosSinModalidad: items.filter((r) => !r.padreId && !r.modalidadCalculo).length,
    };
  } catch {
    return { rubros: null, rubrosSinEspecialidad: null };
  }
}

export function formatearFechaNoche(fecha) {
  if (!fecha) return "Sin fecha";
  const coincidencia = /^(\d{4})-(\d{2})-(\d{2})/.exec(fecha);
  if (!coincidencia) return fecha;
  const [, anio, mes, dia] = coincidencia;
  const fechaLocal = new Date(Number(anio), Number(mes) - 1, Number(dia), 12);
  return Number.isNaN(fechaLocal.getTime()) ? fecha
    : fechaLocal.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

async function cargarItems(llamada) {
  try {
    const resultado = await llamada();
    return resultado?.ok && Array.isArray(resultado.cuerpo?.items) ? resultado.cuerpo.items : null;
  } catch {
    return null;
  }
}

export async function cargarResumenEdicion(api, edicionId, signal, versionId) {
  const [listaNoches, especialidades, listaComparsas, rubrosResumen, listaPlanilla] = await Promise.all([
    cargarItems(() => api.listarNochesEdicion?.(edicionId, signal)),
    contarItems(() => api.listarEspecialidadesEdicion?.(edicionId, signal)),
    cargarItems(() => api.listarComparsas?.(edicionId, signal)),
    resumirRubros(api, edicionId, versionId, signal),
    versionId ? cargarItems(() => api.listarPlanillaVersion?.(edicionId, versionId, signal)) : null,
  ]);
  const noches = listaNoches ? listaNoches.length : null;
  const tieneTiposDeNoche = listaNoches?.some((n) => typeof n?.tipo === "string");
  const nochesCompetitivas = tieneTiposDeNoche
    ? listaNoches.filter((n) => n.tipo === "COMPETENCIA").length
    : undefined;
  const nochesPremiacion = tieneTiposDeNoche
    ? listaNoches.filter((n) => n.tipo === "PREMIACION").length
    : undefined;
  const comparsas = listaComparsas ? listaComparsas.length : null;
  const planilla = listaPlanilla ? listaPlanilla.length : null;
  let comparsasSinPlanilla;
  if (listaComparsas && listaPlanilla) {
    const activas = listaComparsas.filter((c) => c.activa !== false);
    const filasActivas = listaPlanilla.filter((f) => !f.excluida);
    comparsasSinPlanilla = activas.filter(
      (c) => !filasActivas.some((f) => (f.comparsaId ? f.comparsaId === c.id : f.comparsaNombre === c.nombre)),
    ).length;
  }
  return {
    noches,
    ...(nochesCompetitivas !== undefined ? { nochesCompetitivas, nochesPremiacion } : {}),
    especialidades,
    comparsas,
    ...rubrosResumen,
    planilla,
    ...(comparsasSinPlanilla !== undefined ? { comparsasSinPlanilla } : {}),
  };
}
