// Solo decisiones ratificadas, una revisión por edición, motor y reglamento
// congelado. C1 y C3 siguen pendientes: no hay escenarios por defecto.
const ratificadas = Object.freeze([]);

const DECISIONES_PENDIENTES_BASE = Object.freeze([
  {
    id: "C1",
    titulo: "Fórmula oficial de generales e individuales (120 → 110, media y selección nocturna)",
    consecuencia: "Sin ratificación de C1, el cálculo oficial permanece bloqueado.",
  },
  {
    id: "C2",
    titulo: "Cupos colectivos, de trajes e infantiles y alcance de Grupos",
    consecuencia: "Los cupos colectivos quedan configurables por edición; no hay valor oficial ratificado.",
  },
  {
    id: "C3",
    titulo: "Reprogramaciones y divisor con noches suspendidas o menos de 3 válidas",
    consecuencia: "Si hay suspensiones o menos de tres jornadas válidas, el cálculo oficial requiere C3.",
  },
  {
    id: "C4",
    titulo: "Inicio y fin del retraso al ceder turno y ratificación de los acuerdos operativos",
    consecuencia: "Acuerdos: minutos completos, generales netos para desempatar y piso 0 sin traslado.",
  },
  {
    id: "C5",
    titulo: "Sustituciones tras abrir planilla, resoluciones tardías e incidencias de asistencia",
    consecuencia: "Las incidencias se detectan sin resolver por mayoría; el bloqueo de publicación exige procedimiento aprobado.",
  },
  {
    id: "C6",
    titulo: "Distribución con más de tres jurados y permisos/destinatarios de copias",
    consecuencia: "No se amplían permisos ni se infieren asignaciones para más de tres especialidades.",
  },
]);

export function escenarioC1Valido(escenario) {
  return ["MEJOR_POR_NOCHE", "MEJOR_PROMEDIO_FINAL"].includes(escenario?.seleccionNominado)
    && ["PROMEDIO_NOCHES", "SUMA_NOCHES"].includes(escenario?.acumulacionIndividuales);
}

function registroValido(regla) {
  const { revision, autoridad, fechaRatificacion, referenciaActa, decisionesRatificadas = [] } = regla;
  if (![revision, autoridad, referenciaActa].every((v) => typeof v === "string" && v.trim())) return false;
  if (typeof fechaRatificacion !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(fechaRatificacion)
      || !Number.isFinite(Date.parse(fechaRatificacion))
      || new Date(fechaRatificacion).toISOString().slice(0, 10) !== fechaRatificacion) return false;
  return (regla.escenarioC1 === undefined || escenarioC1Valido(regla.escenarioC1))
    && [undefined, "NOCHES_VALIDAS"].includes(regla.divisorNochesSuspendidasC3)
    && [undefined, "NETO", "BRUTO"].includes(regla.criterioDesempateGenerales)
    && [undefined, true, false].includes(regla.bloquearPublicacionPorIncidenciasAsistencia)
    && Array.isArray(decisionesRatificadas)
    && decisionesRatificadas.every((id) => ["C2", "C4", "C5", "C6"].includes(id));
}

export function resolverReglasOficiales(edicion, versionId, requiereC3, catalogo = ratificadas) {
  const coincidencias = catalogo.filter((r) => r?.edicionId === edicion.id
    && r.motor === edicion.version_motor && r.versionId === versionId);
  const regla = coincidencias.length === 1 && registroValido(coincidencias[0]) ? coincidencias[0] : null;
  const impedimentos = [];
  if (!regla?.escenarioC1) {
    impedimentos.push({
      codigo: "motor_no_habilitado",
      mensaje: coincidencias.length && !regla
        ? "El catálogo debe contener una única revisión válida con autoridad, fecha y referencia al acta."
        : "C1: falta ratificar la selección del nominado y la acumulación de individuales.",
    });
  }
  if (requiereC3 && !regla?.divisorNochesSuspendidasC3) {
    impedimentos.push({
      codigo: "regla_pendiente_c3",
      mensaje: "C3: falta ratificar el divisor para jornadas suspendidas o menos de tres jornadas válidas.",
    });
  }
  return { regla, impedimentos };
}

export function diagnosticarPreparacionReglamentaria({
  edicion,
  version,
  noches = [],
  catalogo = ratificadas,
}) {
  const motor = edicion.version_motor ?? edicion.versionMotor;
  const esV23 = motor === "GOYA_2027_V2_3";
  const versionId = version?.id ?? null;

  const competitivas = noches.filter((n) => n.tipo === "COMPETENCIA");
  const suspendidas = competitivas.filter((n) => n.estado === "SUSPENDED");
  const cerradas = competitivas.filter((n) => n.estado === "CLOSED");
  const validasProyectadas = competitivas.length - suspendidas.length;
  const requiereC3 = esV23 && (suspendidas.length > 0 || validasProyectadas < 3);

  if (!esV23) {
    return {
      edicionId: edicion.id,
      versionMotor: motor,
      versionReglamentoId: versionId,
      versionEstado: version?.estado ?? null,
      calculoOficialHabilitado: true,
      esHistorica: true,
      reglasVigentes: [
        `Motor histórico ${motor} preservado sin recalcular ni exigir C1–C6 de Goya 2027 V2.3.`,
      ],
      acuerdosOperativos: [],
      escenariosProvisionales: [],
      decisionesPendientes: [],
      impedimentosCalculo: [],
      calendario: {
        competitivas: competitivas.length,
        cerradas: cerradas.length,
        suspendidas: suspendidas.length,
      },
      congelada: version?.estado === "CONGELADA",
    };
  }

  const { regla, impedimentos } = versionId
    ? resolverReglasOficiales({ id: edicion.id, version_motor: motor }, versionId, requiereC3, catalogo)
    : {
        regla: null,
        impedimentos: [
          {
            codigo: "motor_no_habilitado",
            mensaje: "No existe una versión de reglamento asociada a la edición para validar C1.",
          },
        ],
      };

  const decisionesPendientes = DECISIONES_PENDIENTES_BASE.map((item) => {
    const resueltaPorCatalogo = (item.id === "C1" && regla?.escenarioC1)
      || (item.id === "C3" && regla?.divisorNochesSuspendidasC3)
      || regla?.decisionesRatificadas?.includes(item.id);

    return {
      ...item,
      estado: resueltaPorCatalogo ? "RATIFICADA" : "PENDIENTE",
      ...(resueltaPorCatalogo ? {
        revision: regla.revision,
        autoridad: regla.autoridad ?? null,
        fechaRatificacion: regla.fechaRatificacion ?? null,
        referenciaActa: regla.referenciaActa ?? null,
      } : {}),
    };
  });

  return {
    edicionId: edicion.id,
    versionMotor: motor,
    versionReglamentoId: versionId,
    versionEstado: version?.estado ?? null,
    calculoOficialHabilitado: impedimentos.length === 0,
    esHistorica: false,
    reglasVigentes: [
      "Escala 1–5; «No se presentó» registrado con valor 0.",
      "Generales 60/60/60 = 180 por noche (540 en tres jornadas).",
      "Comisión de Frente evaluada una sola vez por especialidad.",
      "Infantiles y Princesas derivadas no aportan al campeonato.",
      "Piso cero por rubro y total sin trasladar excedentes.",
      "Truncamiento exacto a 2 decimales sin redondear.",
    ],
    acuerdosOperativos: [
      "Minutos completos para descuento y tiempo real (> 1800 s) para ceder turno.",
      "Tres jornadas competitivas programadas sin premiación puntuable.",
      "Incidencias de asistencia se detectan sin resolver por mayoría ni alterar votos.",
    ],
    escenariosProvisionales: [
      "Escenario de trabajo 650 (540 generales + 110 individuales) no fijado como constante.",
      "Selección del mejor nominado por noche (provisional frente a mejor promedio final).",
    ],
    decisionesPendientes,
    impedimentosCalculo: impedimentos,
    calendario: {
      competitivas: competitivas.length,
      cerradas: cerradas.length,
      suspendidas: suspendidas.length,
      requiereC3,
    },
    congelada: version?.estado === "CONGELADA",
  };
}
