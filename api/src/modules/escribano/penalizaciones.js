import { ErrorDominio } from "../../shared/errores.js";
import { VERSION_MOTOR_2027_V2_3 } from "../../shared/version-reglas.js";
import { informesComisario } from "./informes-comisario.js";
import { consolidarIncidenciasEdicion } from "../comisario/consolidado-incidencias.js";
// Servicio de penalizaciones digitales (P6B / D14 / Goya 2027 V2.3).
// Las penalizaciones son evidencia separada de la evaluación artística del jurado:
// solo el Escribano las registra o anula mientras la edición está OPEN, y quedan
// congeladas al cerrar la votación completa (CLOSED).

const patronUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const tiposValidos = new Set([
  "RETRASO_INGRESO",
  "RETRASO_SALIDA",
  "EXCESO_SHOW_BATERIA",
  "MINIMO_INTEGRANTES",
]);
const tiposEconomicos = new Set(["MULTA", "ECONOMICA", "SANCION_ECONOMICA"]);
const clavesAdjuntos = ["adjunto", "adjuntos", "archivo", "archivos", "pdf", "foto", "fotos", "documentoAdjunto"];
const clavesEconomicas = ["monto", "multa", "importe", "sancionEconomica"];
const CRITERIO_C4 = "PROVISIONAL_C4_MINUTOS_COMPLETOS";

export const SEGUNDOS_CESION_TURNO = 1800;
export const SEGUNDOS_BATERIA_MINIMO = 300;
export const SEGUNDOS_BATERIA_MAXIMO = 480;

export function evaluarDuracionShowBateria(duracionSegundos) {
  if (!Number.isInteger(duracionSegundos) || duracionSegundos < 0) {
    throw new ErrorPenalizacion("penalizacion_invalida", "La duración del show de batería es inválida.");
  }
  if (duracionSegundos < SEGUNDOS_BATERIA_MINIMO) {
    return {
      duracionSegundos,
      sancionable: false,
      alerta: "SHOW_BATERIA_INFERIOR_5_MIN",
      minutosExceso: 0,
      puntosDescuento: 0,
    };
  }
  if (duracionSegundos <= SEGUNDOS_BATERIA_MAXIMO) {
    return {
      duracionSegundos,
      sancionable: false,
      alerta: null,
      minutosExceso: 0,
      puntosDescuento: 0,
    };
  }
  const minutosExceso = Math.floor((duracionSegundos - SEGUNDOS_BATERIA_MAXIMO) / 60);
  return {
    duracionSegundos,
    sancionable: minutosExceso > 0,
    alerta: "SHOW_BATERIA_SUPERA_8_MIN",
    minutosExceso,
    puntosDescuento: Number((minutosExceso * 0.5).toFixed(2)),
    criterioFraccionMinuto: CRITERIO_C4,
  };
}

function esRubroBateria(rubro) {
  return String(rubro.codigo ?? "").toLowerCase() === "bateria"
    || /bater[ií]a/i.test(String(rubro.nombre ?? ""))
    || String(rubro.padre_codigo ?? "").toLowerCase() === "bateria"
    || /bater[ií]a/i.test(String(rubro.padre_nombre ?? ""));
}

export class ErrorPenalizacion extends ErrorDominio {}

function uuidValido(valor, mensaje) {
  if (typeof valor !== "string" || !patronUuid.test(valor.trim())) {
    throw new ErrorPenalizacion("campos_invalidos", mensaje);
  }
  return valor.trim().toLowerCase();
}

function textoRequerido(valor, mensaje) {
  const limpio = typeof valor === "string" ? valor.trim() : "";
  if (!limpio) throw new ErrorPenalizacion("campos_invalidos", mensaje);
  return limpio;
}

function normalizarRegistro(datos) {
  if (datos && typeof datos === "object") {
    if (clavesAdjuntos.some((k) => datos[k] !== undefined && datos[k] !== null && datos[k] !== "")) {
      throw new ErrorPenalizacion("adjuntos_no_permitidos", "No se permiten archivos adjuntos; registrá solo la referencia al acta escrita.", 400);
    }
    if (tiposEconomicos.has(String(datos.tipo ?? "").trim().toUpperCase())
        || clavesEconomicas.some((k) => datos[k] !== undefined && datos[k] !== null)) {
      throw new ErrorPenalizacion("sancion_economica_no_permitida", "Las sanciones económicas están fuera del alcance del sistema.", 400);
    }
  }
  const operationId = uuidValido(datos?.operationId, "El identificador de operación debe ser un UUID válido.");
  const nocheId = uuidValido(datos?.nocheId, "La noche es obligatoria.");
  const comparsaId = uuidValido(datos?.comparsaId, "La comparsa es obligatoria.");
  const tipo = typeof datos?.tipo === "string" ? datos.tipo.trim() : "";
  if (!tiposValidos.has(tipo)) {
    throw new ErrorPenalizacion("penalizacion_invalida", "El tipo de penalización no es válido.");
  }
  const motivo = textoRequerido(datos?.motivo, "El motivo es obligatorio.");
  const referenciaActa = textoRequerido(datos?.referenciaActa, "La referencia de acta es obligatoria.");
  const vincular = datos.informeId != null || datos.incidenteId != null;

  let minutos = null;
  let duracionRealSegundos = null;
  let rubroVersionId = null;
  let impidePremiosComparsa = false;

  if (tipo === "MINIMO_INTEGRANTES") {
    if (datos?.minutos !== undefined && datos?.minutos !== null) {
      throw new ErrorPenalizacion("penalizacion_invalida", "El incumplimiento de mínimo de integrantes no lleva minutos.");
    }
    if (datos?.duracionRealSegundos !== undefined && datos?.duracionRealSegundos !== null) {
      throw new ErrorPenalizacion("penalizacion_invalida", "El incumplimiento de mínimo de integrantes no lleva duración.");
    }
    if (datos?.rubroVersionId !== undefined && datos?.rubroVersionId !== null) {
      throw new ErrorPenalizacion("penalizacion_invalida", "El incumplimiento de mínimo de integrantes no lleva rubro.");
    }
    impidePremiosComparsa = true;
  } else {
    if (datos?.duracionRealSegundos !== undefined && datos?.duracionRealSegundos !== null) {
      if (!Number.isInteger(datos.duracionRealSegundos) || datos.duracionRealSegundos <= 0 || datos.duracionRealSegundos > 599940) {
        throw new ErrorPenalizacion("penalizacion_invalida", "La duración real debe ser un entero positivo de segundos.");
      }
      duracionRealSegundos = datos.duracionRealSegundos;
    }
    if (!Number.isInteger(datos?.minutos) || datos.minutos <= 0 || datos.minutos > 9999) {
      throw new ErrorPenalizacion("penalizacion_invalida", "Los minutos deben ser un número entero positivo.");
    }
    minutos = datos.minutos;
    if (tipo === "EXCESO_SHOW_BATERIA") {
      if (typeof datos?.rubroVersionId !== "string" || !patronUuid.test(datos.rubroVersionId.trim())) {
        throw new ErrorPenalizacion("penalizacion_invalida", "El exceso del show de batería requiere un rubro evaluable.");
      }
      rubroVersionId = datos.rubroVersionId.trim().toLowerCase();
    } else if (datos?.rubroVersionId !== undefined && datos?.rubroVersionId !== null) {
      throw new ErrorPenalizacion("penalizacion_invalida", "Los retrasos de ingreso o salida no llevan rubro específico.");
    }
  }

  return {
    operationId,
    informeId: vincular ? uuidValido(datos.informeId, "Identificá el informe.") : null,
    incidenteId: vincular ? uuidValido(datos.incidenteId, "Identificá el incidente.") : null,
    nocheId,
    comparsaId,
    rubroVersionId,
    tipo,
    minutos,
    duracionRealSegundos,
    impidePremiosComparsa,
    motivo,
    referenciaActa,
  };
}

function resolverCalculoPenalizacion(norm, versionMotor) {
  const esV23 = versionMotor === VERSION_MOTOR_2027_V2_3;
  if (!esV23 && norm.duracionRealSegundos !== null) {
    throw new ErrorPenalizacion("penalizacion_invalida", "duracionRealSegundos solo está habilitado en Goya 2027 V2.3.");
  }
  if (norm.tipo === "MINIMO_INTEGRANTES") {
    return { puntosDescuento: 0, cedioTurno: false };
  }
  if (norm.tipo === "RETRASO_INGRESO") {
    if (!esV23) {
      return {
        puntosDescuento: Number((Math.min(norm.minutos, 30) * 0.5).toFixed(2)),
        cedioTurno: norm.minutos > 30,
      };
    }
    if (norm.duracionRealSegundos !== null) {
      const minutosCompletos = Math.floor(norm.duracionRealSegundos / 60);
      if (norm.duracionRealSegundos < 60 || norm.minutos !== minutosCompletos) {
        throw new ErrorPenalizacion("penalizacion_invalida", "Los minutos no coinciden con los minutos completos de la duración real.");
      }
      return {
        puntosDescuento: Number((norm.minutos * 0.5).toFixed(2)),
        cedioTurno: norm.duracionRealSegundos > SEGUNDOS_CESION_TURNO,
      };
    }
    return {
      puntosDescuento: Number((norm.minutos * 0.5).toFixed(2)),
      cedioTurno: norm.minutos > 30,
    };
  }
  if (norm.tipo === "RETRASO_SALIDA") {
    if (norm.duracionRealSegundos !== null) {
      const minutosCompletos = Math.floor(norm.duracionRealSegundos / 60);
      if (norm.duracionRealSegundos < 60 || norm.minutos !== minutosCompletos) {
        throw new ErrorPenalizacion("penalizacion_invalida", "Los minutos no coinciden con los minutos completos de la duración real.");
      }
    }
    return {
      puntosDescuento: Number((norm.minutos * 0.5).toFixed(2)),
      cedioTurno: false,
    };
  }
  // EXCESO_SHOW_BATERIA
  if (norm.duracionRealSegundos !== null) {
    const evalBat = evaluarDuracionShowBateria(norm.duracionRealSegundos);
    if (!evalBat.sancionable || norm.minutos !== evalBat.minutosExceso) {
      throw new ErrorPenalizacion("penalizacion_invalida", "La duración del show de batería no corresponde a un exceso sancionable coherente.");
    }
    return { puntosDescuento: evalBat.puntosDescuento, cedioTurno: false };
  }
  return {
    puntosDescuento: Number((norm.minutos * 0.5).toFixed(2)),
    cedioTurno: false,
  };
}

function filaAPenalizacion(fila) {
  return {
    id: fila.id,
    operationId: fila.operation_id,
    edicionId: fila.edicion_id,
    noche: { id: fila.noche_id, nombre: fila.noche_nombre, orden: fila.noche_orden },
    comparsa: { id: fila.comparsa_id, nombre: fila.comparsa_nombre },
    rubro: fila.rubro_version_id
      ? { id: fila.rubro_version_id, codigo: fila.rubro_codigo, nombre: fila.rubro_nombre }
      : null,
    tipo: fila.tipo,
    minutos: fila.minutos,
    ...(fila.duracion_real_segundos != null ? {
      duracionRealSegundos: fila.duracion_real_segundos,
      criterioFraccionMinuto: CRITERIO_C4,
    } : {}),
    puntosDescuento: Number(fila.puntos_descuento),
    cedioTurno: fila.cedio_turno,
    impidePremiosComparsa: fila.impide_premios_comparsa,
    motivo: fila.motivo,
    referenciaActa: fila.referencia_acta,
    ...(fila.informe_id ? {
      informeId: fila.informe_id, informeVersion: fila.informe_version, incidenteId: fila.incidente_id,
    } : {}),
    estado: fila.estado,
    registradaEn: fila.registrada_en.toISOString(),
    anulacion: fila.estado === "ANULADA"
      ? {
          anuladaEn: fila.anulada_en.toISOString(),
          motivo: fila.motivo_anulacion,
          referenciaActa: fila.referencia_acta_anulacion,
        }
      : null,
  };
}

const consultaPenalizaciones = `
  SELECT p.id, p.operation_id, p.edicion_id, p.noche_id, p.comparsa_id, p.rubro_version_id,
         p.tipo, p.minutos, p.duracion_real_segundos, p.puntos_descuento, p.cedio_turno, p.impide_premios_comparsa,
         p.motivo, p.referencia_acta, p.estado, p.registrada_en,
         p.informe_id, p.incidente_id, d.version AS informe_version,
         p.anulada_en, p.motivo_anulacion, p.referencia_acta_anulacion,
         n.nombre AS noche_nombre, n.orden AS noche_orden,
         c.nombre AS comparsa_nombre,
         rv.codigo AS rubro_codigo, rv.nombre AS rubro_nombre
    FROM penalizacion p
    JOIN noche n ON n.id = p.noche_id
    JOIN comparsa c ON c.id = p.comparsa_id
    LEFT JOIN rubro_version rv ON rv.id = p.rubro_version_id
    LEFT JOIN documento_comisario d ON d.id = p.informe_id
`;

async function cargarPenalizacion(client, id) {
  const { rows: [fila] } = await client.query(`${consultaPenalizaciones} WHERE p.id = $1`, [id]);
  return fila ? filaAPenalizacion(fila) : null;
}

export async function obtenerContextoPenalizaciones(pool, { edicionId }) {
  const { rows: [edicion] } = await pool.query(
    `SELECT id, nombre, anio, version_motor AS "versionMotor", estado
       FROM edicion
      WHERE id = $1 AND retirada_en IS NULL`,
    [edicionId],
  );
  if (!edicion) throw new ErrorPenalizacion("edicion_inexistente", "La edición no existe.");

  const { rows: noches } = await pool.query(
    `SELECT id, orden, nombre, estado
       FROM noche
      WHERE edicion_id = $1 AND tipo = 'COMPETENCIA' AND estado IN ('OPEN', 'CLOSED')
      ORDER BY orden, id`,
    [edicionId],
  );
  const { rows: participaciones } = await pool.query(
    `SELECT op.id AS pasada_id, op.noche_id, c.id, c.nombre, c.categoria, op.orden_presentacion
       FROM orden_presentacion op
       JOIN comparsa c ON c.id = op.comparsa_id AND c.edicion_id = op.edicion_id
       JOIN noche n ON n.id = op.noche_id AND n.edicion_id = op.edicion_id
      WHERE op.edicion_id = $1 AND op.estado = 'SCHEDULED'
        AND n.tipo = 'COMPETENCIA' AND n.estado IN ('OPEN', 'CLOSED')
      ORDER BY op.orden_presentacion, c.nombre`,
    [edicionId],
  );
  const comparsasPorNoche = new Map();
  for (const fila of participaciones) {
    if (!comparsasPorNoche.has(fila.noche_id)) comparsasPorNoche.set(fila.noche_id, []);
    comparsasPorNoche.get(fila.noche_id).push({
      pasadaId: fila.pasada_id,
      id: fila.id,
      nombre: fila.nombre,
      categoria: fila.categoria,
    });
  }

  const { rows: rubros } = await pool.query(
    `SELECT rv.id, rv.codigo, rv.nombre, rv.tipo_sujeto
       FROM rubro_version rv
       JOIN version_reglamento v ON v.id = rv.version_id
      WHERE rv.edicion_id = $1 AND v.estado IN ('PUBLICADA', 'CONGELADA')
        AND rv.evaluable
      ORDER BY rv.orden, rv.id`,
    [edicionId],
  );

  const { rows: alertasBat } = await pool.query(
    `SELECT n.id AS "nocheId", n.nombre AS "nocheNombre",
            c.id AS "comparsaId", c.nombre AS "comparsaNombre",
            round(EXTRACT(EPOCH FROM (fin.observada_en - ini.observada_en)))::int AS "duracionSegundos"
       FROM marca_desfile ini
       JOIN marca_desfile fin ON fin.pasada_id = ini.pasada_id
        AND ini.tipo = 'INICIO_BATERIA' AND fin.tipo = 'FIN_BATERIA'
       JOIN orden_presentacion op ON op.id = ini.pasada_id
       JOIN noche n ON n.id = op.noche_id
       JOIN comparsa c ON c.id = op.comparsa_id
      WHERE op.edicion_id = $1
        AND EXTRACT(EPOCH FROM (fin.observada_en - ini.observada_en)) < $2
      ORDER BY n.orden, c.nombre`,
    [edicionId, SEGUNDOS_BATERIA_MINIMO],
  );

  return {
    edicion,
    informes: await informesComisario(pool, edicionId),
    alertasShowBateria: alertasBat.map((a) => ({
      ...a,
      alerta: "SHOW_BATERIA_INFERIOR_5_MIN",
    })),
    noches: noches.map((n) => ({
      id: n.id,
      orden: n.orden,
      nombre: n.nombre,
      estado: n.estado,
      comparsas: comparsasPorNoche.get(n.id) ?? [],
    })),
    rubros: rubros.map((r) => ({
      id: r.id,
      codigo: r.codigo,
      nombre: r.nombre,
      tipoSujeto: r.tipo_sujeto,
    })),
  };
}

export async function listarPenalizaciones(pool, { edicionId }) {
  const { rows: [edicion] } = await pool.query(
    "SELECT id FROM edicion WHERE id = $1 AND retirada_en IS NULL",
    [edicionId],
  );
  if (!edicion) throw new ErrorPenalizacion("edicion_inexistente", "La edición no existe.");

  const { rows } = await pool.query(
    `${consultaPenalizaciones}
      WHERE p.edicion_id = $1
      ORDER BY p.registrada_en DESC, p.id`,
    [edicionId],
  );
  return { items: rows.map(filaAPenalizacion) };
}

function coincideConPrevia(previa, edicionId, datos, actorId) {
  return previa.edicion_id === edicionId
    && previa.registrada_por === actorId
    && previa.informe_id === datos.informeId
    && previa.incidente_id === datos.incidenteId
    && previa.noche_id === datos.nocheId
    && previa.comparsa_id === datos.comparsaId
    && (previa.rubro_version_id ?? null) === datos.rubroVersionId
    && previa.tipo === datos.tipo
    && (previa.minutos ?? null) === datos.minutos
    && (previa.duracion_real_segundos ?? null) === datos.duracionRealSegundos
    && previa.motivo === datos.motivo
    && previa.referencia_acta === datos.referenciaActa;
}

async function verificarMinimoIntegrantes(client, edicionId, comparsaId) {
  // El Comisario toma FOR UPDATE sobre la designación antes de agregar un conteo.
  await client.query(
    `SELECT noche_id FROM designacion_comisario
      WHERE edicion_id = $1 ORDER BY noche_id FOR SHARE`, [edicionId]);
  const consolidado = await consolidarIncidenciasEdicion(client, { edicionId });
  const comparsa = consolidado.comparsas.find(c => c.id === comparsaId);
  if (!comparsa?.requiereResolucionExclusion) {
    throw new ErrorPenalizacion("incumplimiento_integrantes_insuficiente",
      "La exclusión requiere incumplimientos de la misma comparsa en tres jornadas competitivas distintas.", 409);
  }
  if (comparsa.incumplimientosDistintosEntreNoches) {
    throw new ErrorPenalizacion("regla_pendiente_c3",
      "Falta ratificar cómo tratar incumplimientos distintos entre jornadas.", 409);
  }
}

export async function registrarPenalizacion(pool, { edicionId, actorId, datos }) {
  const edicionNormalizada = edicionId.toLowerCase();
  const norm = normalizarRegistro(datos);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('penalizacion:' || $1::text, 0))",
      [norm.operationId],
    );
    const { rows: [previa] } = await client.query(
      `SELECT p.*, e.retirada_en AS edicion_retirada_en
         FROM penalizacion p
         JOIN edicion e ON e.id = p.edicion_id
        WHERE p.operation_id = $1`,
      [norm.operationId],
    );
    if (previa) {
      if (coincideConPrevia(previa, edicionNormalizada, norm, actorId)) {
        if (previa.edicion_retirada_en) {
          throw new ErrorPenalizacion("edicion_retirada", "La edición retirada es de solo lectura.");
        }
        const penalizacion = await cargarPenalizacion(client, previa.id);
        await client.query("COMMIT");
        return { repetida: true, penalizacion };
      }
      throw new ErrorPenalizacion("operacion_conflictiva", "El identificador de operación ya se usó con otros datos.");
    }

    // Orden canónico de bloqueos: noche FOR SHARE -> edicion FOR SHARE.
    const { rows: noches } = await client.query(
      `SELECT id, tipo, estado FROM noche WHERE edicion_id = $2
         AND (id = $1 OR ($3 AND EXISTS (
           SELECT 1 FROM edicion WHERE id = $2 AND version_motor = $4
         )))
       ORDER BY id FOR SHARE`,
      [norm.nocheId, edicionNormalizada, norm.tipo === "MINIMO_INTEGRANTES", VERSION_MOTOR_2027_V2_3],
    );
    const noche = noches.find(n => n.id === norm.nocheId);
    const { rows: [edicion] } = await client.query(
      "SELECT id, estado, version_motor, retirada_en FROM edicion WHERE id = $1 FOR SHARE",
      [edicionNormalizada],
    );
    if (!edicion) throw new ErrorPenalizacion("edicion_inexistente", "La edición no existe.");
    if (edicion.retirada_en) throw new ErrorPenalizacion("edicion_retirada", "La edición retirada es de solo lectura.");
    if (edicion.estado === "CLOSED") {
      throw new ErrorPenalizacion("edicion_cerrada", "La edición ya cerró su votación y las penalizaciones están congeladas.");
    }
    if (edicion.estado !== "OPEN") {
      throw new ErrorPenalizacion("edicion_no_abierta", "La edición debe estar abierta para registrar penalizaciones.");
    }
    const { puntosDescuento, cedioTurno } = resolverCalculoPenalizacion(norm, edicion.version_motor);
    if (!noche) throw new ErrorPenalizacion("noche_inexistente", "La noche no existe en la edición.", 404);
    if (noche.tipo !== "COMPETENCIA" || (noche.estado !== "OPEN" && noche.estado !== "CLOSED")) {
      throw new ErrorPenalizacion("noche_no_penalizable", "Solo se pueden registrar penalizaciones sobre noches competitivas abiertas o cerradas.");
    }

    const { rows: [comparsa] } = await client.query(
      "SELECT id FROM comparsa WHERE id = $1 AND edicion_id = $2",
      [norm.comparsaId, edicionId],
    );
    if (!comparsa) throw new ErrorPenalizacion("comparsa_inexistente", "La comparsa no existe en la edición.");

    const { rowCount: programada } = await client.query(
      `SELECT 1 FROM orden_presentacion
        WHERE edicion_id = $1 AND noche_id = $2 AND comparsa_id = $3 AND estado = 'SCHEDULED'`,
      [edicionId, norm.nocheId, norm.comparsaId],
    );
    if (!programada) {
      throw new ErrorPenalizacion("comparsa_no_programada_en_noche", "La comparsa no está programada en esa noche.");
    }

    if (edicion.version_motor === VERSION_MOTOR_2027_V2_3 && norm.tipo === "MINIMO_INTEGRANTES") {
      await verificarMinimoIntegrantes(client, edicionNormalizada, norm.comparsaId);
    }

    if (norm.rubroVersionId) {
      const { rows: [rubroValido] } = await client.query(
        `SELECT rv.codigo, rv.nombre, padre.codigo AS padre_codigo, padre.nombre AS padre_nombre
           FROM rubro_version rv
           JOIN version_reglamento v ON v.id = rv.version_id
           LEFT JOIN rubro_version padre ON padre.id = rv.padre_id
          WHERE rv.id = $1 AND rv.edicion_id = $2 AND v.estado IN ('PUBLICADA', 'CONGELADA')
            AND rv.evaluable`,
        [norm.rubroVersionId, edicionId],
      );
      if (!rubroValido) {
        throw new ErrorPenalizacion("rubro_penalizacion_invalido", "El rubro no corresponde a un rubro evaluable del reglamento vigente.");
      }
      if (edicion.version_motor === VERSION_MOTOR_2027_V2_3
          && norm.tipo === "EXCESO_SHOW_BATERIA"
          && !esRubroBateria(rubroValido)) {
        throw new ErrorPenalizacion("rubro_penalizacion_invalido", "El exceso del show de batería solo puede descontarse sobre Batería.");
      }
    }

    const { rows: [creada] } = await client.query(
      `INSERT INTO penalizacion
         (operation_id, edicion_id, noche_id, comparsa_id, rubro_version_id, tipo, minutos,
          duracion_real_segundos, puntos_descuento, cedio_turno, impide_premios_comparsa,
          motivo, referencia_acta, registrada_por, informe_id, incidente_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
       RETURNING id`,
      [
        norm.operationId,
        edicionId,
        norm.nocheId,
        norm.comparsaId,
        norm.rubroVersionId,
        norm.tipo,
        norm.minutos,
        norm.duracionRealSegundos,
        puntosDescuento,
        cedioTurno,
        norm.impidePremiosComparsa,
        norm.motivo,
        norm.referenciaActa,
        actorId,
        norm.informeId,
        norm.incidenteId,
      ],
    );
    const penalizacion = await cargarPenalizacion(client, creada.id);
    await client.query("COMMIT");
    return { repetida: false, penalizacion };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error.constraint === "penalizacion_incidente_invalido") {
      throw new ErrorPenalizacion("incidente_invalido",
        "El incidente no corresponde a esa versión del informe, noche y comparsa.", 409);
    }
    if (error.constraint === "penalizacion_incidente_activa") {
      throw new ErrorPenalizacion("incidente_ya_penalizado",
        "Este incidente ya tiene una penalización activa de ese tipo.", 409);
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function anularPenalizacion(pool, { edicionId, penalizacionId, actorId, datos }) {
  const motivo = textoRequerido(datos?.motivoAnulacion, "El motivo de anulación es obligatorio.");
  const referenciaActa = textoRequerido(datos?.referenciaActaAnulacion, "La referencia de acta de anulación es obligatoria.");

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [ref] } = await client.query(
      "SELECT noche_id FROM penalizacion WHERE id = $1 AND edicion_id = $2",
      [penalizacionId, edicionId],
    );
    if (!ref) throw new ErrorPenalizacion("penalizacion_inexistente", "La penalización no existe en esta edición.");

    // Orden canónico de bloqueos: noche FOR SHARE -> edicion FOR SHARE -> penalizacion FOR UPDATE.
    await client.query("SELECT id FROM noche WHERE id = $1 FOR SHARE", [ref.noche_id]);
    const { rows: [edicion] } = await client.query(
      "SELECT id, estado, retirada_en FROM edicion WHERE id = $1 FOR SHARE",
      [edicionId],
    );
    const { rows: [penalizacion] } = await client.query(
      "SELECT * FROM penalizacion WHERE id = $1 AND edicion_id = $2 FOR UPDATE",
      [penalizacionId, edicionId],
    );
    if (!penalizacion) throw new ErrorPenalizacion("penalizacion_inexistente", "La penalización no existe en esta edición.");
    if (edicion.retirada_en) throw new ErrorPenalizacion("edicion_retirada", "La edición retirada es de solo lectura.");
    if (edicion.estado === "CLOSED") {
      throw new ErrorPenalizacion("edicion_cerrada", "La edición ya cerró su votación y las penalizaciones están congeladas.");
    }
    if (edicion.estado !== "OPEN") {
      throw new ErrorPenalizacion("edicion_no_abierta", "La edición no está abierta.");
    }

    if (penalizacion.estado === "ANULADA") {
      if (penalizacion.motivo_anulacion === motivo && penalizacion.referencia_acta_anulacion === referenciaActa) {
        const existente = await cargarPenalizacion(client, penalizacion.id);
        await client.query("COMMIT");
        return existente;
      }
      throw new ErrorPenalizacion("penalizacion_ya_anulada", "La penalización ya fue anulada.");
    }

    await client.query(
      `UPDATE penalizacion
          SET estado = 'ANULADA', anulada_por = $2, motivo_anulacion = $3, referencia_acta_anulacion = $4
        WHERE id = $1`,
      [penalizacionId, actorId, motivo, referenciaActa],
    );
    const actualizada = await cargarPenalizacion(client, penalizacionId);
    await client.query("COMMIT");
    return actualizada;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
