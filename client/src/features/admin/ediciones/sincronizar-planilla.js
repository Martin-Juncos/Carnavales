import { aceptaNominacion, jerarquiaRubros } from "./participacion.js";

// Los carros tienen identificación individual (uno o varios por comparsa) y se cargan en Participación;
// los sujetos 1:1 de la comparsa (COMPARSA, BATERIA, BANDA_MUSICAL, TEMA_INEDITO) se autogeneran si faltan.
const TIPOS_OBJETO_MANUAL = new Set(["CARRO", "CARROZA_REINA"]);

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

  for (const esp of espActivas) {
    const resSel = await planillas.obtenerSeleccion(edicionId, versionId, noche.id, esp.id);
    if (!resSel.ok) continue;

    const yaConfigurada = Boolean(resSel.cuerpo?.configurada);
    if (yaConfigurada) {
      if (!actualizarExistentes) continue;
      // Respetar especialidades confirmadas explícitamente como vacías.
      if ((resSel.cuerpo?.filaIds ?? []).length === 0) continue;
    }

    const resCand = await planillas.listarCandidatas(edicionId, versionId, noche.id, esp.id);
    if (!resCand.ok) continue;
    const ids = (resCand.cuerpo?.items ?? []).map((f) => f.id);
    if (ids.length === 0) {
      if (!yaConfigurada) {
        sinCandidatas.push(`${noche.nombre} · ${esp.nombre}`);
      }
      continue;
    }

    const resGuardado = await planillas.guardarSeleccion(edicionId, versionId, noche.id, esp.id, ids);
    if (resGuardado.ok) seleccionesGuardadas += 1;
  }

  return { ok: true, seleccionesGuardadas, sinCandidatas };
}

export async function sincronizarPlanillaEdicion({
  edicionId,
  versionActiva,
  noches = [],
  especialidades = [],
  api,
  planillas,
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
      if (resNoches.ok) nochesEfectivas = resNoches.cuerpo?.items ?? [];
    }
    const hayNocheAbierta = nochesEfectivas.some((n) => n.estado !== "DRAFT");

    // 1. Escala 1–5 automática en borrador
    if (esBorrador && typeof api.obtenerEscala === "function" && typeof api.guardarEscala === "function") {
      const resEscala = await api.obtenerEscala(edicionId, versionId);
      if (resEscala.ok && !resEscala.cuerpo?.minimo) {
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
      if (resRubros.ok && resComparsas.ok) {
        const rubros = resRubros.cuerpo.items ?? [];
        const { hijosPorPadre } = jerarquiaRubros(rubros);
        // Los objetos múltiples de rubros compuestos (carros) se identifican en Participación;
        // los sujetos 1:1 por comparsa (BATERIA, BANDA_MUSICAL, TEMA_INEDITO, COMPARSA) se completan aquí.
        const tiposRequeridos = [...new Set(rubros
          .filter(r => !hijosPorPadre.has(r.id) && !aceptaNominacion(r))
          .filter(r => !r.padreId || !TIPOS_OBJETO_MANUAL.has(r.tipoSujeto))
          .map(r => r.tipoSujeto).filter(Boolean))];
        const comparsasActivas = (resComparsas.cuerpo.items ?? []).filter((c) => c.activa !== false);
        for (const comparsa of comparsasActivas) {
          if (tiposRequeridos.length === 0) break;
          const resSujetos = await api.listarSujetosComparsa(edicionId, comparsa.id);
          if (!resSujetos.ok) continue;
          const existentes = new Set((resSujetos.cuerpo.items ?? []).map((s) => s.tipoSujeto));
          for (const tipoSujeto of tiposRequeridos) {
            if (!existentes.has(tipoSujeto)) {
              const resCrear = await api.crearSujetoComparsa(edicionId, comparsa.id, {
                tipoSujeto,
                nombre: comparsa.nombre,
              });
              if (resCrear.ok) sujetosCreados += 1;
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
        actualizarExistentes: filasGeneradas > 0,
      });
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
