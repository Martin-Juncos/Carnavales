import { aceptaNominacion, jerarquiaRubros, sujetosDelTipo } from "./participacion.js";

// Los carros tienen identificación individual (uno o varios por comparsa) y se cargan en Participación;
// los sujetos 1:1 de la comparsa (COMPARSA, BATERIA, BANDA_MUSICAL, TEMA_INEDITO) se autogeneran si faltan.
const TIPOS_OBJETO_MANUAL = new Set(["CARRO", "CARROZA_REINA"]);

function hojasAutomaticas(rubros) {
  const { hijosPorPadre } = jerarquiaRubros(rubros);
  return rubros.filter(r => r.evaluable !== false && !hijosPorPadre.has(r.id) && !aceptaNominacion(r));
}

function gruposCubiertosPorMejorGrupo(itemsRubros, itemsSujetos, itemsFilas, comparsaId, rubroEvolucion) {
  const especialidades = rubroEvolucion.especialidadIds ?? [];
  if (especialidades.length !== 2) return false;
  const mejorGrupo = itemsRubros.find((r) => r.codigo === "mejor_grupo");
  const otrosCodigos = new Set(
    itemsRubros.filter((r) => r.codigo === "grupo_infantil" || r.codigo === "comision_de_frente").map((r) => r.id),
  );
  if (!mejorGrupo) return false;
  const sujetosIds = new Set(itemsSujetos.map((s) => s.id));
  const filasComparsa = itemsFilas.filter((f) => (f.comparsaId ? f.comparsaId === comparsaId : sujetosIds.has(f.sujetoId)));
  const gruposActivos = itemsSujetos.filter((s) => s.tipoSujeto === "GRUPO" && s.activo !== false);
  const relevantes = gruposActivos.filter((g) => {
    const filasGrupo = filasComparsa.filter((f) => f.sujetoId === g.id);
    const nominado = filasGrupo.some((f) => f.rubroId === mejorGrupo.id);
    const otro = filasGrupo.some((f) => otrosCodigos.has(f.rubroId));
    return nominado || !otro;
  });
  if (relevantes.length === 0) return false;
  return relevantes.every((g) =>
    especialidades.every((espId) =>
      filasComparsa.some((f) => f.sujetoId === g.id && f.rubroId === mejorGrupo.id && f.especialidadId === espId && !f.excluida),
    ),
  );
}

export async function diagnosticoOrdenComparsa(api, edicionId, versionId, comparsaId, { versionMotor } = {}) {
  const [rubros, sujetos, filas] = await Promise.all([
    api.listarRubros(edicionId, versionId),
    api.listarSujetosComparsa(edicionId, comparsaId),
    api.listarPlanillaVersion(edicionId, versionId),
  ]);
  if (!rubros.ok || !sujetos.ok || !filas.ok) throw new Error("No se pudo revisar la planilla.");
  const itemsRubros = rubros.cuerpo.items ?? [];
  const itemsSujetos = sujetos.cuerpo.items ?? [];
  const itemsFilas = filas.cuerpo.items ?? [];
  const { hijosPorPadre } = jerarquiaRubros(itemsRubros);
  const esV23 = versionMotor === "GOYA_2027_V2_3";

  // Incluir las excluidas: el generador respeta la exclusión y no debe volver a pedirlas.
  const existentes = new Set(itemsFilas.map(f => `${f.sujetoId}:${f.rubroId}:${f.especialidadId}`));
  const sujetoIdsComparsa = new Set(itemsSujetos.map(s => s.id));
  const rubrosConFilaComparsa = new Set(
    itemsFilas
      .filter(f => (f.comparsaId ? f.comparsaId === comparsaId : sujetoIdsComparsa.has(f.sujetoId)))
      .map(f => f.rubroId),
  );

  const pendientes = [];
  const sinRegistrar = [];
  for (const rubro of itemsRubros) {
    if (rubro.evaluable === false || hijosPorPadre.has(rubro.id)) continue;
    if (esV23 && rubro.codigo === "coreografia_comision_de_frente") continue;
    if (esV23 && rubro.codigo === "evolucion_de_grupos"
      && gruposCubiertosPorMejorGrupo(itemsRubros, itemsSujetos, itemsFilas, comparsaId, rubro)) {
      continue;
    }
    const manual = TIPOS_OBJETO_MANUAL.has(rubro.tipoSujeto);
    const nominativo = aceptaNominacion(rubro);
    const delTipo = sujetosDelTipo(itemsSujetos, rubro.tipoSujeto);
    if (nominativo) {
      if (!rubrosConFilaComparsa.has(rubro.id)) sinRegistrar.push(rubro.nombre);
      continue;
    }
    if (manual && !delTipo.length && !rubrosConFilaComparsa.has(rubro.id)) {
      sinRegistrar.push(rubro.nombre);
      continue;
    }
    const faltaSujeto = !delTipo.length && !manual;
    const faltaFila = delTipo.some(s => rubro.especialidadIds?.some(id =>
      !existentes.has(`${s.id}:${rubro.id}:${id}`)));
    if (faltaSujeto || faltaFila) pendientes.push(rubro.nombre);
  }
  return {
    pendientes: [...new Set(pendientes)],
    sinRegistrar: [...new Set(sinRegistrar)],
  };
}

export async function pendientesDeOrden(api, edicionId, versionId, comparsaId, opciones) {
  const { pendientes } = await diagnosticoOrdenComparsa(api, edicionId, versionId, comparsaId, opciones);
  return pendientes;
}

// Orquesta la preparación automática de planillas contra la API existente:
// 1) Asegura la escala 1–5 en borrador.
// 2) Crea los sujetos no-PERSONA faltantes por comparsa activa según los rubros configurados
//    (solo si la versión está en borrador y ninguna jornada salió de DRAFT).
// 3) Genera las filas nominativas de la planilla base (solo en borrador, regla H11).
// 4) Guarda las selecciones por noche DRAFT y especialidad activa que aún no tenían selección.
// Devuelve también avisos: un "ok" no implica que haya filas elegibles en cada noche.

export async function sincronizarPlanillaNoche({
  edicionId,
  versionId,
  noche,
  especialidades = [],
  planillas,
  actualizarExistentes = false,
}) {
  if (
    !edicionId
    || !versionId
    || !noche?.id
    || noche.tipo !== "COMPETENCIA"
    || noche.estado !== "DRAFT"
    || !planillas
    || typeof planillas.obtenerSeleccion !== "function"
    || typeof planillas.listarCandidatas !== "function"
    || typeof planillas.guardarSeleccion !== "function"
  ) {
    return { ok: true, seleccionesGuardadas: 0, sinCandidatas: [] };
  }

  const espActivas = especialidades.filter((e) => e.activa !== false);
  let seleccionesGuardadas = 0;
  const sinCandidatas = [];
  const avisos = [];

  for (const esp of espActivas) {
    const contexto = `${noche.nombre} · ${esp.nombre}`;
    const fallo = { ok: false, mensaje: `No se pudo sincronizar ${contexto}. Revisá la planilla y reintentá.` };
    const resSel = await planillas.obtenerSeleccion(edicionId, versionId, noche.id, esp.id);
    if (!resSel.ok) return fallo;

    const yaConfigurada = Boolean(resSel.cuerpo?.configurada);
    if (yaConfigurada && resSel.cuerpo.filaIds.length === 0) continue;

    const resCand = await planillas.listarCandidatas(edicionId, versionId, noche.id, esp.id);
    if (!resCand.ok) return fallo;
    const seleccion = new Set(resSel.cuerpo?.filaIds ?? []);
    const ids = (resCand.cuerpo?.items ?? []).map((f) => f.id)
      .filter(id => !yaConfigurada || seleccion.has(id));
    if (yaConfigurada) {
      if (ids.length !== seleccion.size) {
        return { ok: false, mensaje: `${contexto}: hay filas que ya no corresponden. Revisá «Ajustar excepciones por noche».` };
      }
      const fuera = resCand.cuerpo.items.length - ids.length;
      if (fuera > 0) avisos.push(`${contexto}: ${fuera} fuera de la selección. Revisá «Ajustar excepciones por noche» para incluirlas.`);
      if (!actualizarExistentes || ids.every((id, i) => id === resSel.cuerpo.filaIds[i])) continue;
    }
    if (ids.length === 0) {
      if (!yaConfigurada) {
        sinCandidatas.push(`${noche.nombre} · ${esp.nombre}`);
      }
      continue;
    }

    const resGuardado = await planillas.guardarSeleccion(edicionId, versionId, noche.id, esp.id, ids);
    if (!resGuardado.ok) return fallo;
    seleccionesGuardadas += 1;
  }

  return { ok: true, seleccionesGuardadas, sinCandidatas, avisos };
}

export async function sincronizarPlanillaEdicion({
  edicionId,
  versionActiva,
  noches = [],
  especialidades = [],
  api,
  planillas,
  soloBase = false,
}) {
  const versionId = versionActiva?.id;
  if (!versionId) {
    return { ok: false, mensaje: "La edición no tiene una versión de reglamento disponible." };
  }

  const esBorrador = versionActiva.estado === "BORRADOR";
  const avisos = [];
  let sujetosCreados = 0;
  let filasGeneradas = 0;
  let seleccionesGuardadas = 0;

  try {
    let nochesEfectivas = noches;
    if (nochesEfectivas.length === 0 && typeof api.listarNochesEdicion === "function") {
      const resNoches = await api.listarNochesEdicion(edicionId);
      if (!resNoches.ok) return { ok: false, mensaje: "No se pudieron verificar las jornadas." };
      nochesEfectivas = resNoches.cuerpo?.items ?? [];
    }
    const hayNocheAbierta = nochesEfectivas.some((n) => n.estado !== "DRAFT");

    // 1. Escala 1–5 automática en borrador
    if (esBorrador && typeof api.obtenerEscala === "function" && typeof api.guardarEscala === "function") {
      const resEscala = await api.obtenerEscala(edicionId, versionId);
      if (!resEscala.ok) return { ok: false, mensaje: "No se pudo verificar la escala." };
      if (!resEscala.cuerpo?.minimo) {
        const resGuardar = await api.guardarEscala(edicionId, versionId, 1, 5);
        if (!resGuardar.ok) {
          return { ok: false, mensaje: resGuardar.cuerpo?.mensaje ?? "No se pudo configurar la escala 1–5." };
        }
      }
    }

    // 2. Sujetos automáticos (no-PERSONA) por comparsa activa (solo mientras el padrón no esté congelado)
    if (
      esBorrador
      && !hayNocheAbierta
      && typeof api.listarRubros === "function"
      && typeof api.listarComparsas === "function"
      && typeof api.listarSujetosComparsa === "function"
      && typeof api.crearSujetoComparsa === "function"
    ) {
      const [resRubros, resComparsas] = await Promise.all([
        api.listarRubros(edicionId, versionId),
        api.listarComparsas(edicionId),
      ]);
      if (!resRubros.ok || !resComparsas.ok) {
        return { ok: false, mensaje: "No se pudieron verificar los rubros y comparsas." };
      } else {
        const rubros = resRubros.cuerpo.items ?? [];
        // Los objetos múltiples de rubros compuestos (carros) se identifican en Participación;
        // los sujetos 1:1 por comparsa (BATERIA, BANDA_MUSICAL, TEMA_INEDITO, COMPARSA) se completan aquí.
        const tiposRequeridos = [...new Set(hojasAutomaticas(rubros)
          .filter(r => !TIPOS_OBJETO_MANUAL.has(r.tipoSujeto))
          .map(r => r.tipoSujeto).filter(Boolean))];
        const comparsasActivas = (resComparsas.cuerpo.items ?? []).filter((c) => c.activa !== false);
        for (const comparsa of comparsasActivas) {
          if (tiposRequeridos.length === 0) break;
          const resSujetos = await api.listarSujetosComparsa(edicionId, comparsa.id);
          if (!resSujetos.ok) return { ok: false, mensaje: `No se pudo revisar ${comparsa.nombre}.` };
          const existentes = new Set((resSujetos.cuerpo.items ?? []).filter(s => s.activo !== false).map((s) => s.tipoSujeto));
          for (const tipoSujeto of tiposRequeridos) {
            if (!existentes.has(tipoSujeto)) {
              const resCrear = await api.crearSujetoComparsa(edicionId, comparsa.id, {
                tipoSujeto,
                nombre: comparsa.nombre,
              });
              if (!resCrear.ok) return { ok: false, mensaje: resCrear.cuerpo?.mensaje ?? `No se pudo preparar ${comparsa.nombre}.` };
              sujetosCreados += 1;
            }
          }
        }
      }
    }

    // 3. Generación de filas nominativas en la planilla base. La API solo lo permite
    //    en borrador; si la versión ya está publicada o congelada, se sincronizan solo jornadas en DRAFT.
    if (esBorrador) {
      if (typeof api.generarPlanillaVersion === "function") {
        const resGen = await api.generarPlanillaVersion(edicionId, versionId);
        if (!resGen.ok) {
          return { ok: false, mensaje: resGen.cuerpo?.mensaje ?? "No se pudieron generar las filas de planilla." };
        }
        filasGeneradas = resGen.cuerpo?.insertadas ?? resGen.cuerpo?.creadas ?? 0;
      }
    } else {
      avisos.push(
        versionActiva.estado === "CONGELADA"
          ? "El reglamento ya está congelado: se sincronizan únicamente las jornadas pendientes en borrador."
          : "El reglamento ya está publicado: no se pueden generar filas nuevas en esta versión.",
      );
    }

    if (soloBase) return { ok: true, sujetosCreados, filasGeneradas };

    // 4. Sincronización automática de planillas por noche DRAFT y especialidad activa
    let especialidadesEfectivas = especialidades;
    if (especialidadesEfectivas.length === 0 && typeof api.listarEspecialidadesEdicion === "function") {
      const resEsp = await api.listarEspecialidadesEdicion(edicionId);
      if (resEsp.ok) especialidadesEfectivas = resEsp.cuerpo?.items ?? [];
    }
    const nochesDraft = nochesEfectivas.filter((n) => n.tipo === "COMPETENCIA" && n.estado === "DRAFT");
    const sinCandidatas = [];

    for (const noche of nochesDraft) {
      const resNoche = await sincronizarPlanillaNoche({
        edicionId,
        versionId,
        noche,
        especialidades: especialidadesEfectivas,
        planillas,
        actualizarExistentes: false,
      });
      if (!resNoche.ok) return resNoche;
      avisos.push(...(resNoche.avisos ?? []));
      seleccionesGuardadas += resNoche.seleccionesGuardadas;
      sinCandidatas.push(...resNoche.sinCandidatas);
    }
    if (sinCandidatas.length > 0) {
      avisos.push(
        `Sin filas elegibles (revisá los rubros y el orden de pasada): ${sinCandidatas.join(", ")}.`,
      );
    }

    return {
      ok: true,
      sujetosCreados,
      filasGeneradas,
      seleccionesGuardadas,
      jornadasSincronizadas: nochesDraft.length,
      avisos,
    };
  } catch {
    return { ok: false, mensaje: "No se pudieron sincronizar las planillas. Revisá la conexión." };
  }
}
