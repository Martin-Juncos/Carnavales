import { randomUUID } from "node:crypto";
import { ErrorConfiguracion } from "../../shared/configuracion.js";
import { registrarAuditoria } from "../../shared/auditoria.js";

const patronUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const tiposBloqueValidos = new Set(["BLOQUE", "SEPARADOR", "INICIO_BLOQUE", "FIN_BLOQUE"]);

function traducirErrorOrdenDesfile(error) {
  const mensaje = error?.message ?? "";
  if (error?.code === "23514") {
    if (mensaje.includes("ORDEN_DESFILE_NO_EDITABLE")) {
      return new ErrorConfiguracion(
        "orden_desfile_congelado",
        "Todas las jornadas competitivas ya salieron de borrador y el orden está congelado.",
      );
    }
    if (mensaje.includes("COMPARSA_INACTIVA")) {
      return new ErrorConfiguracion("comparsa_inexistente", "La comparsa no existe o está inactiva.");
    }
    if (mensaje.includes("PASADA_CRITERIO_SUJETO_INCOHERENTE") || mensaje.includes("PASADA_CRITERIO_SIN_FILA_ACTIVA")) {
      return new ErrorConfiguracion("orden_desfile_invalido", "Los criterios de la pasada no coinciden con las filas activas del sujeto.");
    }
  }
  if (error?.code === "23505" && mensaje.includes("pasada_desfile_criterio_obligacion_uk")) {
    return new ErrorConfiguracion(
      "orden_desfile_invalido",
      "No se puede duplicar la misma obligación de evaluación en dos pasadas.",
    );
  }
  if (error?.code === "23503") {
    return new ErrorConfiguracion("referencia_inexistente", "Alguna referencia no existe en la edición.");
  }
  return error;
}

function normalizarItemsEntrada(entrada) {
  if (!Array.isArray(entrada)) {
    throw new ErrorConfiguracion(
      "orden_desfile_invalido",
      "Se requiere una lista válida de elementos del orden de desfile.",
    );
  }
  const items = [];
  const vistos = new Set();
  for (const elemento of entrada) {
    if (!elemento || typeof elemento !== "object" || Array.isArray(elemento)) {
      throw new ErrorConfiguracion("orden_desfile_invalido", "Cada elemento debe indicar sujetoId y rubroId.");
    }
    const sujetoId = typeof elemento.sujetoId === "string" ? elemento.sujetoId.trim().toLowerCase() : "";
    const rubroId = typeof elemento.rubroId === "string" ? elemento.rubroId.trim().toLowerCase() : "";
    if (!patronUuid.test(sujetoId) || !patronUuid.test(rubroId)) {
      throw new ErrorConfiguracion("orden_desfile_invalido", "Los identificadores de sujeto y rubro deben ser UUID válidos.");
    }
    const clave = `${sujetoId}:${rubroId}`;
    if (vistos.has(clave)) {
      throw new ErrorConfiguracion("orden_desfile_invalido", "No se puede repetir la misma combinación de sujeto y rubro.");
    }
    vistos.add(clave);
    items.push({ sujetoId, rubroId, clave });
  }
  return items;
}

function textoOpcional(valor, max, mensaje) {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== "string") {
    throw new ErrorConfiguracion("orden_desfile_invalido", mensaje);
  }
  const limpio = valor.trim();
  if (!limpio) return null;
  if (limpio.length > max) {
    throw new ErrorConfiguracion("orden_desfile_invalido", mensaje);
  }
  return limpio;
}

function enteroPositivo(valor, fallback) {
  const n = valor === undefined || valor === null ? fallback : valor;
  if (!Number.isInteger(n) || n < 1) {
    throw new ErrorConfiguracion("orden_desfile_invalido", "Las posiciones y órdenes deben ser enteros positivos.");
  }
  return n;
}

function normalizarBloquesEntrada(entrada = []) {
  if (!Array.isArray(entrada)) {
    throw new ErrorConfiguracion("orden_desfile_invalido", "La lista de bloques debe ser un arreglo.");
  }
  const bloques = [];
  const clavesVistas = new Set();
  for (let idx = 0; idx < entrada.length; idx += 1) {
    const b = entrada[idx];
    if (!b || typeof b !== "object" || Array.isArray(b)) {
      throw new ErrorConfiguracion("orden_desfile_invalido", "Cada bloque debe ser un objeto válido.");
    }
    const titulo = typeof b.titulo === "string" ? b.titulo.trim() : "";
    if (!titulo || titulo.length > 200) {
      throw new ErrorConfiguracion("orden_desfile_invalido", "Cada bloque requiere un título de hasta 200 caracteres.");
    }
    const descripcion = textoOpcional(b.descripcion, 1000, "La descripción del bloque no puede superar 1000 caracteres.");
    const tipo = b.tipo === undefined || b.tipo === null ? "BLOQUE" : String(b.tipo).trim();
    if (!tiposBloqueValidos.has(tipo)) {
      throw new ErrorConfiguracion("orden_desfile_invalido", "El tipo de bloque no es válido.");
    }
    const claveEntrada = typeof b.id === "string" && b.id.trim() ? b.id.trim() : `bloque:${idx + 1}`;
    if (clavesVistas.has(claveEntrada)) {
      throw new ErrorConfiguracion("orden_desfile_invalido", "Los identificadores de bloque no pueden repetirse.");
    }
    clavesVistas.add(claveEntrada);
    const idFinal = patronUuid.test(claveEntrada) ? claveEntrada.toLowerCase() : randomUUID();
    bloques.push({
      claveEntrada,
      id: idFinal,
      titulo,
      descripcion,
      tipo,
      posicionDesfile: enteroPositivo(b.posicionDesfile, idx + 1),
    });
  }
  return bloques;
}

function normalizarPasadasEntrada(entrada, bloquesPorClave) {
  if (!Array.isArray(entrada)) {
    throw new ErrorConfiguracion("orden_desfile_invalido", "Se requiere una lista válida de pasadas del desfile.");
  }
  const pasadas = [];
  const obligacionesVistas = new Set();
  const idsPasadaVistos = new Set();

  for (let idx = 0; idx < entrada.length; idx += 1) {
    const p = entrada[idx];
    if (!p || typeof p !== "object" || Array.isArray(p)) {
      throw new ErrorConfiguracion("orden_desfile_invalido", "Cada pasada debe ser un objeto válido.");
    }
    const sujetoId = typeof p.sujetoId === "string" ? p.sujetoId.trim().toLowerCase() : "";
    if (!patronUuid.test(sujetoId)) {
      throw new ErrorConfiguracion("orden_desfile_invalido", "Cada pasada debe indicar un sujetoId válido.");
    }
    const idFinal = typeof p.id === "string" && patronUuid.test(p.id.trim())
      ? p.id.trim().toLowerCase()
      : randomUUID();
    if (idsPasadaVistos.has(idFinal)) {
      throw new ErrorConfiguracion("orden_desfile_invalido", "Los identificadores de pasada no pueden repetirse.");
    }
    idsPasadaVistos.add(idFinal);

    let bloqueId = null;
    if (p.bloqueId !== undefined && p.bloqueId !== null && String(p.bloqueId).trim() !== "") {
      const claveBloque = String(p.bloqueId).trim();
      const bloque = bloquesPorClave.get(claveBloque) ?? bloquesPorClave.get(claveBloque.toLowerCase());
      if (!bloque) {
        throw new ErrorConfiguracion("orden_desfile_invalido", "Una pasada referencia un bloque inexistente.");
      }
      bloqueId = bloque.id;
    }

    const representacion = textoOpcional(
      p.representacion,
      1000,
      "La representación de la pasada no puede superar 1000 caracteres.",
    );
    const esInformativa = p.esInformativa === true;
    const criteriosEntrada = Array.isArray(p.criterios) ? p.criterios : [];
    const rubrosEnPasada = new Set();
    const criterios = [];

    for (let cIdx = 0; cIdx < criteriosEntrada.length; cIdx += 1) {
      const c = criteriosEntrada[cIdx];
      const rubroId = typeof c?.rubroId === "string" ? c.rubroId.trim().toLowerCase() : "";
      if (!patronUuid.test(rubroId)) {
        throw new ErrorConfiguracion("orden_desfile_invalido", "Cada criterio debe indicar un rubroId válido.");
      }
      if (rubrosEnPasada.has(rubroId)) {
        throw new ErrorConfiguracion("orden_desfile_invalido", "No se puede repetir el mismo criterio en una misma pasada.");
      }
      rubrosEnPasada.add(rubroId);
      const esObligacion = c.esObligacion === undefined ? !esInformativa : Boolean(c.esObligacion);
      if (esInformativa && esObligacion) {
        throw new ErrorConfiguracion(
          "orden_desfile_invalido",
          "Una pasada informativa no puede contener criterios obligatorios de votación.",
        );
      }
      const claveObl = `${sujetoId}:${rubroId}`;
      if (esObligacion) {
        if (obligacionesVistas.has(claveObl)) {
          throw new ErrorConfiguracion(
            "orden_desfile_invalido",
            "No se puede duplicar la misma obligación de evaluación en dos pasadas.",
          );
        }
        obligacionesVistas.add(claveObl);
      }
      criterios.push({
        rubroId,
        esObligacion,
        orden: enteroPositivo(c.orden, cIdx + 1),
        clave: claveObl,
      });
    }

    pasadas.push({
      id: idFinal,
      orden: enteroPositivo(p.orden, idx + 1),
      posicionDesfile: enteroPositivo(p.posicionDesfile, idx + 1),
      sujetoId,
      bloqueId,
      representacion,
      esInformativa,
      criterios,
    });
  }

  pasadas.sort((a, b) => a.posicionDesfile - b.posicionDesfile || a.orden - b.orden);
  return pasadas.map((p, idx) => ({ ...p, orden: idx + 1 }));
}

function agruparItemsDePersona(items, personasSet) {
  const porSujeto = new Map();
  for (const item of items) {
    if (!personasSet.has(item.sujetoId)) continue;
    if (!porSujeto.has(item.sujetoId)) porSujeto.set(item.sujetoId, []);
    porSujeto.get(item.sujetoId).push(item);
  }
  const resultado = [];
  const emitidos = new Set();
  for (const item of items) {
    if (!personasSet.has(item.sujetoId)) {
      resultado.push(item);
      continue;
    }
    if (emitidos.has(item.sujetoId)) continue;
    emitidos.add(item.sujetoId);
    resultado.push(...porSujeto.get(item.sujetoId));
  }
  return resultado;
}

async function verificarContextoLectura(client, { edicionId, versionId, comparsaId }) {
  const { rows: [edicion] } = await client.query(
    "SELECT id, estado, retirada_en FROM edicion WHERE id = $1",
    [edicionId],
  );
  if (!edicion) {
    throw new ErrorConfiguracion("edicion_inexistente", "La edición no existe.");
  }
  const { rows: [version] } = await client.query(
    "SELECT id FROM version_reglamento WHERE id = $1 AND edicion_id = $2",
    [versionId, edicionId],
  );
  if (!version) {
    throw new ErrorConfiguracion("version_inexistente", "La versión no existe en la edición.");
  }
  const { rows: [comparsa] } = await client.query(
    "SELECT id, activa FROM comparsa WHERE id = $1 AND edicion_id = $2",
    [comparsaId, edicionId],
  );
  if (!comparsa || !comparsa.activa) {
    throw new ErrorConfiguracion("comparsa_inexistente", "La comparsa no existe o está inactiva.");
  }
  return edicion;
}

async function esOrdenEditable(client, edicion) {
  if (edicion.retirada_en || edicion.estado === "CLOSED") return false;
  const { rows: [conteo] } = await client.query(
    `SELECT COUNT(*) FILTER (WHERE estado <> 'DRAFT')::int AS no_draft,
            COUNT(*) FILTER (WHERE estado = 'DRAFT')::int AS en_draft
       FROM noche
      WHERE edicion_id = $1 AND tipo = 'COMPETENCIA'`,
    [edicion.id],
  );
  return !(conteo.no_draft > 0 && conteo.en_draft === 0);
}

async function cargarBloquesYPasadas(client, { edicionId, versionId, comparsaId, itemsPorClave }) {
  const { rows: bloquesRows } = await client.query(
    `SELECT id, titulo, descripcion, tipo, posicion_desfile
       FROM bloque_desfile_comparsa
      WHERE edicion_id = $1 AND version_id = $2 AND comparsa_id = $3
      ORDER BY posicion_desfile, id`,
    [edicionId, versionId, comparsaId],
  );
  const { rows: pasadasRows } = await client.query(
    `SELECT p.id, p.orden, p.posicion_desfile, p.sujeto_id, p.bloque_id,
            p.representacion, p.es_informativa,
            b.titulo AS bloque_titulo,
            COALESCE(pa.nombre_completo, s.nombre) AS sujeto_nombre,
            s.tipo_sujeto, s.representacion AS sujeto_representacion
       FROM pasada_desfile_comparsa p
       JOIN sujeto_evaluable s ON s.id = p.sujeto_id
       LEFT JOIN participante pa ON pa.id = s.participante_id
       LEFT JOIN bloque_desfile_comparsa b ON b.id = p.bloque_id
      WHERE p.edicion_id = $1 AND p.version_id = $2 AND p.comparsa_id = $3
      ORDER BY p.orden, p.id`,
    [edicionId, versionId, comparsaId],
  );

  if (pasadasRows.length === 0 && bloquesRows.length === 0) {
    return { usaPasadas: false, bloques: [], pasadas: [], elementos: [] };
  }

  const { rows: criteriosRows } = await client.query(
    `SELECT c.id, c.pasada_id, c.sujeto_id, c.rubro_version_id, c.es_obligacion, c.orden,
            r.codigo AS rubro_codigo, r.nombre AS rubro_nombre,
            r.padre_id AS rubro_padre_id, rp.nombre AS rubro_padre_nombre,
            r.evaluable,
            COALESCE((
              SELECT json_agg(
                json_build_object('id', e.id, 'codigo', e.codigo, 'nombre', e.nombre)
                ORDER BY e.orden, e.id
              )
              FROM rubro_especialidad re
              JOIN especialidad e ON e.id = re.especialidad_id
              WHERE re.rubro_version_id = r.id
            ), '[]'::json) AS especialidades
       FROM pasada_desfile_criterio c
       JOIN rubro_version r ON r.id = c.rubro_version_id
       LEFT JOIN rubro_version rp ON rp.id = r.padre_id
      WHERE c.edicion_id = $1 AND c.version_id = $2 AND c.comparsa_id = $3
      ORDER BY c.pasada_id, c.orden, c.id`,
    [edicionId, versionId, comparsaId],
  );

  const criteriosPorPasada = new Map();
  for (const c of criteriosRows) {
    if (!criteriosPorPasada.has(c.pasada_id)) criteriosPorPasada.set(c.pasada_id, []);
    const itemRef = itemsPorClave.get(`${c.sujeto_id}:${c.rubro_version_id}`);
    criteriosPorPasada.get(c.pasada_id).push({
      id: c.id,
      sujetoId: c.sujeto_id,
      rubroId: c.rubro_version_id,
      rubroCodigo: c.rubro_codigo,
      rubroNombre: c.rubro_nombre,
      rubroPadreId: c.rubro_padre_id ?? null,
      rubroPadreNombre: c.rubro_padre_nombre ?? null,
      evaluable: c.evaluable,
      esObligacion: c.es_obligacion,
      orden: c.orden,
      especialidades: itemRef?.especialidades ?? (Array.isArray(c.especialidades) ? c.especialidades : []),
    });
  }

  const bloques = bloquesRows.map((b) => ({
    id: b.id,
    titulo: b.titulo,
    descripcion: b.descripcion ?? null,
    tipo: b.tipo,
    posicionDesfile: b.posicion_desfile,
  }));

  const pasadas = pasadasRows.map((p) => ({
    id: p.id,
    orden: p.orden,
    posicionDesfile: p.posicion_desfile,
    sujetoId: p.sujeto_id,
    sujetoNombre: p.sujeto_nombre ?? null,
    tipoSujeto: p.tipo_sujeto,
    representacion: p.representacion ?? p.sujeto_representacion ?? null,
    bloqueId: p.bloque_id ?? null,
    bloqueTitulo: p.bloque_titulo ?? null,
    esInformativa: Boolean(p.es_informativa),
    criterios: criteriosPorPasada.get(p.id) ?? [],
  }));

  const elementos = [
    ...bloques.map((b) => ({ elemento: "BLOQUE", posicionDesfile: b.posicionDesfile, ...b })),
    ...pasadas.map((p) => ({ elemento: "PASADA", posicionDesfile: p.posicionDesfile, ...p })),
  ].sort((a, b) => a.posicionDesfile - b.posicionDesfile || (a.elemento === "BLOQUE" ? -1 : 1));

  return { usaPasadas: pasadas.length > 0, bloques, pasadas, elementos };
}

async function cargarOrdenDesfile(client, { edicionId, versionId, comparsaId, edicion }) {
  const editable = await esOrdenEditable(client, edicion);
  const { rows: [hayPasadasRow] } = await client.query(
    `SELECT EXISTS (
       SELECT 1 FROM pasada_desfile_comparsa
        WHERE edicion_id = $1 AND version_id = $2 AND comparsa_id = $3
     ) AS usa_pasadas`,
    [edicionId, versionId, comparsaId],
  );
  const usaPasadas = Boolean(hayPasadasRow?.usa_pasadas);

  const { rows } = await client.query(
    usaPasadas
      ? `SELECT f.sujeto_id,
                f.rubro_version_id,
                COALESCE(p.nombre_completo, s.nombre) AS sujeto_nombre,
                s.tipo_sujeto,
                COALESCE(pdp.representacion, s.representacion) AS representacion,
                r.codigo AS rubro_codigo,
                r.nombre AS rubro_nombre,
                r.padre_id AS rubro_padre_id,
                rp.nombre AS rubro_padre_nombre,
                r.evaluable,
                pdp.orden AS pasada_orden,
                pdc.orden AS criterio_orden,
                odc.orden AS orden_personalizado,
                r.orden AS rubro_orden,
                MIN(f.orden) AS fila_orden,
                json_agg(
                  json_build_object('id', e.id, 'codigo', e.codigo, 'nombre', e.nombre)
                  ORDER BY e.orden, e.id
                ) AS especialidades
           FROM fila_planilla f
           JOIN rubro_version r ON r.id = f.rubro_version_id
           LEFT JOIN rubro_version rp ON rp.id = r.padre_id
           JOIN sujeto_evaluable s ON s.id = f.sujeto_id
           LEFT JOIN participante p ON p.id = s.participante_id
           JOIN especialidad e ON e.id = f.especialidad_id
           LEFT JOIN pasada_desfile_criterio pdc
             ON pdc.version_id = $2
            AND pdc.comparsa_id = $3
            AND pdc.sujeto_id = f.sujeto_id
            AND pdc.rubro_version_id = f.rubro_version_id
            AND pdc.es_obligacion
           LEFT JOIN pasada_desfile_comparsa pdp ON pdp.id = pdc.pasada_id
           LEFT JOIN orden_desfile_comparsa odc
             ON odc.version_id = $2
            AND odc.comparsa_id = $3
            AND odc.sujeto_id = f.sujeto_id
            AND odc.rubro_version_id = f.rubro_version_id
          WHERE f.edicion_id = $1
            AND r.version_id = $2
            AND s.comparsa_id = $3
            AND s.activo
            AND NOT f.excluida
          GROUP BY f.sujeto_id, f.rubro_version_id,
                   COALESCE(p.nombre_completo, s.nombre), s.tipo_sujeto,
                   COALESCE(pdp.representacion, s.representacion),
                   r.codigo, r.nombre, r.padre_id, rp.nombre, r.evaluable,
                   pdp.orden, pdc.orden, odc.orden, r.orden
          ORDER BY COALESCE(pdp.orden, 2147483647),
                   COALESCE(pdc.orden, 2147483647),
                   COALESCE(odc.orden, 2147483647),
                   r.orden, MIN(f.orden), f.sujeto_id, f.rubro_version_id`
      : `SELECT f.sujeto_id,
                f.rubro_version_id,
                COALESCE(p.nombre_completo, s.nombre) AS sujeto_nombre,
                s.tipo_sujeto,
                s.representacion,
                r.codigo AS rubro_codigo,
                r.nombre AS rubro_nombre,
                r.padre_id AS rubro_padre_id,
                rp.nombre AS rubro_padre_nombre,
                r.evaluable,
                odc.orden AS orden_personalizado,
                r.orden AS rubro_orden,
                MIN(f.orden) AS fila_orden,
                json_agg(
                  json_build_object('id', e.id, 'codigo', e.codigo, 'nombre', e.nombre)
                  ORDER BY e.orden, e.id
                ) AS especialidades
           FROM fila_planilla f
           JOIN rubro_version r ON r.id = f.rubro_version_id
           LEFT JOIN rubro_version rp ON rp.id = r.padre_id
           JOIN sujeto_evaluable s ON s.id = f.sujeto_id
           LEFT JOIN participante p ON p.id = s.participante_id
           JOIN especialidad e ON e.id = f.especialidad_id
           LEFT JOIN orden_desfile_comparsa odc
             ON odc.version_id = $2
            AND odc.comparsa_id = $3
            AND odc.sujeto_id = f.sujeto_id
            AND odc.rubro_version_id = f.rubro_version_id
          WHERE f.edicion_id = $1
            AND r.version_id = $2
            AND s.comparsa_id = $3
            AND s.activo
            AND NOT f.excluida
          GROUP BY f.sujeto_id, f.rubro_version_id,
                   COALESCE(p.nombre_completo, s.nombre), s.tipo_sujeto, s.representacion,
                   r.codigo, r.nombre, r.padre_id, rp.nombre, r.evaluable,
                   odc.orden, r.orden, s.participante_id
          ORDER BY COALESCE(CASE WHEN s.participante_id IS NOT NULL THEN MIN(odc.orden) OVER (PARTITION BY f.sujeto_id) ELSE odc.orden END, 2147483647),
                   CASE WHEN s.participante_id IS NOT NULL
                        THEN MIN(r.orden) OVER (PARTITION BY f.sujeto_id) ELSE r.orden END,
                   CASE WHEN s.participante_id IS NOT NULL
                        THEN MIN(MIN(f.orden)) OVER (PARTITION BY f.sujeto_id) ELSE MIN(f.orden) END,
                   f.sujeto_id,
                   COALESCE(odc.orden, 2147483647),
                   r.orden, MIN(f.orden), f.rubro_version_id`,
    [edicionId, versionId, comparsaId],
  );

  const items = rows.map((fila, indice) => ({
    sujetoId: fila.sujeto_id,
    rubroId: fila.rubro_version_id,
    orden: indice + 1,
    pendiente: fila.orden_personalizado === null,
    sujetoNombre: fila.sujeto_nombre ?? null,
    tipoSujeto: fila.tipo_sujeto,
    representacion: fila.representacion ?? null,
    rubroCodigo: fila.rubro_codigo,
    rubroNombre: fila.rubro_nombre,
    rubroPadreId: fila.rubro_padre_id ?? null,
    rubroPadreNombre: fila.rubro_padre_nombre ?? null,
    evaluable: fila.evaluable,
    especialidades: Array.isArray(fila.especialidades) ? fila.especialidades : [],
  }));
  const itemsPorClave = new Map(items.map((item) => [`${item.sujetoId}:${item.rubroId}`, item]));
  const estructura = await cargarBloquesYPasadas(client, { edicionId, versionId, comparsaId, itemsPorClave });

  return {
    comparsaId,
    versionId,
    personalizado: rows.some((fila) => fila.orden_personalizado !== null),
    editable,
    usaPasadas: estructura.usaPasadas,
    bloques: estructura.bloques,
    pasadas: estructura.pasadas,
    elementos: estructura.elementos,
    items,
  };
}

export async function listarOrdenDesfileComparsa(pool, { edicionId, versionId, comparsaId }) {
  const edicion = await verificarContextoLectura(pool, { edicionId, versionId, comparsaId });
  return cargarOrdenDesfile(pool, { edicionId, versionId, comparsaId, edicion });
}

// La apertura ya bloqueó la noche, la edición y la versión. Validar el catálogo
// completo y, por separado, el orden relativo de las filas elegidas para esa noche.
export async function bloqueantesDesfile(client, { edicionId, versionId, nocheId }) {
  const claves = [edicionId, versionId, nocheId];
  const { rows: sinPreparar } = await client.query(
    `SELECT DISTINCT c.id, c.nombre
       FROM orden_presentacion op
       JOIN comparsa c ON c.id = op.comparsa_id AND c.activa
       JOIN rubro_version r ON r.edicion_id = op.edicion_id AND r.version_id = $2
      WHERE op.edicion_id = $1 AND op.noche_id = $3 AND op.estado = 'SCHEDULED'
        AND r.evaluable AND (r.tipo_rubro IS NULL OR r.tipo_rubro = 'NOMINATIVO')
        AND r.tipo_sujeto IN ('COMPARSA', 'BATERIA', 'BANDA_MUSICAL', 'TEMA_INEDITO')
        AND NOT EXISTS (SELECT 1 FROM rubro_version h WHERE h.padre_id = r.id)
        AND NOT EXISTS (SELECT 1 FROM sujeto_evaluable s
                         WHERE s.comparsa_id = c.id AND s.activo AND s.tipo_sujeto = r.tipo_sujeto)
      ORDER BY c.nombre, c.id`, claves,
  );
  if (sinPreparar.length) return [{ codigo: "generales_sin_preparar", comparsas: sinPreparar }];
  const { rows: comparsas } = await client.query(
    `SELECT DISTINCT c.id, c.nombre
       FROM orden_presentacion op
       JOIN comparsa c ON c.id = op.comparsa_id AND c.activa
       JOIN sujeto_evaluable s ON s.comparsa_id = c.id AND s.activo
       JOIN fila_planilla f ON f.sujeto_id = s.id AND NOT f.excluida
       JOIN rubro_version r ON r.id = f.rubro_version_id AND r.version_id = $2
      WHERE op.edicion_id = $1 AND op.noche_id = $3 AND op.estado = 'SCHEDULED'
        AND NOT EXISTS (
          SELECT 1 FROM orden_desfile_comparsa d
           WHERE d.version_id = $2 AND d.comparsa_id = c.id
             AND d.sujeto_id = s.id AND d.rubro_version_id = r.id
        )
      ORDER BY c.nombre, c.id`, claves,
  );
  if (comparsas.length) return [{ codigo: "orden_desfile_incompleto", comparsas }];

  const { rows: especialidades } = await client.query(
    `WITH secuencia AS (
       SELECT p.especialidad_id, p.orden,
              lag(p.orden) OVER (PARTITION BY p.especialidad_id
                                 ORDER BY op.orden_presentacion, d.orden) AS anterior
         FROM configuracion_planilla_noche_fila p
         JOIN fila_planilla f ON f.id = p.fila_id
         JOIN sujeto_evaluable s ON s.id = f.sujeto_id
         JOIN orden_presentacion op ON op.noche_id = p.noche_id
           AND op.comparsa_id = s.comparsa_id AND op.estado = 'SCHEDULED'
         JOIN orden_desfile_comparsa d ON d.version_id = p.version_id
           AND d.comparsa_id = s.comparsa_id AND d.sujeto_id = s.id
           AND d.rubro_version_id = f.rubro_version_id
        WHERE p.edicion_id = $1 AND p.version_id = $2 AND p.noche_id = $3
     )
     SELECT DISTINCT e.id, e.nombre FROM secuencia s
       JOIN especialidad e ON e.id = s.especialidad_id
      WHERE s.anterior >= s.orden ORDER BY e.nombre, e.id`, claves,
  );
  return especialidades.length ? [{ codigo: "orden_planilla_desactualizado", especialidades }] : [];
}

async function propagarOrdenANochesDraft(client, { edicionId, versionId }) {
  const { rows: configuraciones } = await client.query(
    `SELECT cpn.noche_id, cpn.especialidad_id
       FROM configuracion_planilla_noche cpn
       JOIN noche n ON n.id = cpn.noche_id AND n.edicion_id = cpn.edicion_id
      WHERE cpn.edicion_id = $1
        AND cpn.version_id = $2
        AND n.tipo = 'COMPETENCIA'
        AND n.estado = 'DRAFT'
      ORDER BY n.orden, cpn.especialidad_id`,
    [edicionId, versionId],
  );

  const nochesActualizadas = new Set();
  for (const { noche_id: nocheId, especialidad_id: especialidadId } of configuraciones) {
    const { rows: filasOrdenadas } = await client.query(
      `SELECT cpnf.fila_id
         FROM configuracion_planilla_noche_fila cpnf
         JOIN fila_planilla f ON f.id = cpnf.fila_id
         JOIN rubro_version r ON r.id = f.rubro_version_id
         JOIN sujeto_evaluable s ON s.id = f.sujeto_id
         JOIN comparsa c ON c.id = s.comparsa_id
         LEFT JOIN (
           SELECT ce.id AS comparsa_id,
                  ROW_NUMBER() OVER (
                    ORDER BY COALESCE(ope.orden_presentacion, 2147483647), ce.creada_en, ce.nombre, ce.id
                  ) AS orden_presentacion
             FROM comparsa ce
             LEFT JOIN orden_presentacion ope
               ON ope.edicion_id = ce.edicion_id AND ope.noche_id = $3
              AND ope.comparsa_id = ce.id AND ope.estado = 'SCHEDULED'
            WHERE ce.edicion_id = $1 AND ce.activa
         ) op ON op.comparsa_id = c.id
         LEFT JOIN orden_desfile_comparsa odc
           ON odc.version_id = $2
          AND odc.comparsa_id = c.id
          AND odc.sujeto_id = f.sujeto_id
          AND odc.rubro_version_id = f.rubro_version_id
         LEFT JOIN LATERAL (
           SELECT EXISTS (
             SELECT 1 FROM pasada_desfile_comparsa p0
              WHERE p0.version_id = $2 AND p0.comparsa_id = c.id
           ) AS usa_pasadas
         ) cfg ON true
        WHERE cpnf.edicion_id = $1
          AND cpnf.version_id = $2
          AND cpnf.noche_id = $3
          AND cpnf.especialidad_id = $4
        ORDER BY COALESCE(op.orden_presentacion, 2147483647),
                 CASE WHEN cfg.usa_pasadas THEN COALESCE(odc.orden, 2147483647)
                      ELSE COALESCE(CASE WHEN s.participante_id IS NOT NULL THEN MIN(odc.orden) OVER (PARTITION BY f.sujeto_id) ELSE odc.orden END, 2147483647)
                 END,
                 CASE WHEN cfg.usa_pasadas THEN r.orden
                      WHEN s.participante_id IS NOT NULL THEN MIN(r.orden) OVER (PARTITION BY f.sujeto_id)
                      ELSE r.orden END,
                 CASE WHEN cfg.usa_pasadas THEN f.orden
                      WHEN s.participante_id IS NOT NULL THEN MIN(f.orden) OVER (PARTITION BY f.sujeto_id)
                      ELSE f.orden END,
                 CASE WHEN cfg.usa_pasadas THEN 0 ELSE 1 END,
                 f.sujeto_id,
                 COALESCE(odc.orden, 2147483647),
                 r.orden, f.orden, f.id`,
      [edicionId, versionId, nocheId, especialidadId],
    );
    if (filasOrdenadas.length === 0) continue;

    const filaIds = filasOrdenadas.map((f) => f.fila_id);
    await client.query(
      `DELETE FROM configuracion_planilla_noche_fila
        WHERE edicion_id = $1 AND version_id = $2 AND noche_id = $3 AND especialidad_id = $4`,
      [edicionId, versionId, nocheId, especialidadId],
    );
    await client.query(
      `INSERT INTO configuracion_planilla_noche_fila
         (edicion_id, version_id, noche_id, especialidad_id, fila_id, rubro_id, orden)
       SELECT $1, $2, $3, $4, f.id, f.rubro_version_id, elegida.orden
         FROM unnest($5::uuid[]) WITH ORDINALITY AS elegida(id, orden)
         JOIN fila_planilla f ON f.id = elegida.id`,
      [edicionId, versionId, nocheId, especialidadId, filaIds],
    );
    nochesActualizadas.add(nocheId);
  }
  return nochesActualizadas.size;
}

export async function guardarOrdenDesfileComparsa(
  pool,
  { edicionId, versionId, comparsaId, actorId, items: entrada, pasadas: pasadasEntrada, bloques: bloquesEntrada },
) {
  const modoPasadas = Array.isArray(pasadasEntrada);
  let bloques = [];
  let pasadas = [];
  let items = [];

  if (modoPasadas) {
    bloques = normalizarBloquesEntrada(bloquesEntrada ?? []);
    const bloquesPorClave = new Map();
    for (const b of bloques) {
      bloquesPorClave.set(b.claveEntrada, b);
      bloquesPorClave.set(b.id, b);
    }
    pasadas = normalizarPasadasEntrada(pasadasEntrada, bloquesPorClave);
  } else {
    items = normalizarItemsEntrada(entrada);
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Orden canónico de bloqueos: noche FOR UPDATE -> edición FOR SHARE.
    const { rows: noches } = await client.query(
      "SELECT id, estado FROM noche WHERE edicion_id = $1 AND tipo = 'COMPETENCIA' ORDER BY id FOR UPDATE",
      [edicionId],
    );

    const { rows: [edicion] } = await client.query(
      "SELECT id, estado, retirada_en FROM edicion WHERE id = $1 FOR SHARE",
      [edicionId],
    );
    if (!edicion) throw new ErrorConfiguracion("edicion_inexistente", "La edición no existe.");
    if (edicion.retirada_en) {
      throw new ErrorConfiguracion("edicion_retirada", "La edición retirada es de solo lectura.");
    }
    if (edicion.estado === "CLOSED") {
      throw new ErrorConfiguracion("edicion_cerrada", "La edición ya cerró su votación.");
    }

    const { rows: [version] } = await client.query(
      "SELECT id FROM version_reglamento WHERE id = $1 AND edicion_id = $2 FOR SHARE",
      [versionId, edicionId],
    );
    if (!version) {
      throw new ErrorConfiguracion("version_inexistente", "La versión no existe en la edición.");
    }

    const { rows: [comparsa] } = await client.query(
      "SELECT id, activa FROM comparsa WHERE id = $1 AND edicion_id = $2 FOR UPDATE",
      [comparsaId, edicionId],
    );
    if (!comparsa || !comparsa.activa) {
      throw new ErrorConfiguracion("comparsa_inexistente", "La comparsa no existe o está inactiva.");
    }

    const hayNoDraft = noches.some((n) => n.estado !== "DRAFT");
    const hayDraft = noches.some((n) => n.estado === "DRAFT");
    if (hayNoDraft && !hayDraft) {
      throw new ErrorConfiguracion(
        "orden_desfile_congelado",
        "Todas las jornadas competitivas ya salieron de borrador y el orden está congelado.",
      );
    }

    const { rows: activos } = await client.query(
      `SELECT DISTINCT f.sujeto_id, f.rubro_version_id, s.tipo_sujeto
         FROM fila_planilla f
         JOIN rubro_version r ON r.id = f.rubro_version_id
         JOIN sujeto_evaluable s ON s.id = f.sujeto_id
        WHERE f.edicion_id = $1
          AND r.version_id = $2
          AND s.comparsa_id = $3
          AND s.activo
          AND NOT f.excluida`,
      [edicionId, versionId, comparsaId],
    );
    const activosSet = new Set(activos.map((a) => `${a.sujeto_id}:${a.rubro_version_id}`));
    const personasSet = new Set(activos.filter((a) => a.tipo_sujeto === "PERSONA").map((a) => a.sujeto_id));

    let itemsOrdenados;
    if (modoPasadas) {
      const { rows: sujetosComparsa } = await client.query(
        "SELECT id FROM sujeto_evaluable WHERE edicion_id = $1 AND comparsa_id = $2 AND activo",
        [edicionId, comparsaId],
      );
      const sujetosValidos = new Set(sujetosComparsa.map((s) => s.id));
      const { rows: rubrosVersion } = await client.query(
        "SELECT id FROM rubro_version WHERE edicion_id = $1 AND version_id = $2",
        [edicionId, versionId],
      );
      const rubrosValidos = new Set(rubrosVersion.map((r) => r.id));

      const obligacionesEnOrden = [];
      for (const p of pasadas) {
        if (!sujetosValidos.has(p.sujetoId)) {
          throw new ErrorConfiguracion(
            "orden_desfile_fuera_de_contexto",
            "Una o más pasadas referencian un sujeto que no pertenece a la comparsa activa.",
          );
        }
        for (const c of p.criterios) {
          if (!rubrosValidos.has(c.rubroId)) {
            throw new ErrorConfiguracion(
              "orden_desfile_fuera_de_contexto",
              "Uno o más criterios no pertenecen a la versión de reglamento actual.",
            );
          }
          if (c.esObligacion) {
            if (!activosSet.has(c.clave)) {
              throw new ErrorConfiguracion(
                "orden_desfile_fuera_de_contexto",
                "Uno o más criterios obligatorios no corresponden a filas activas de la comparsa en esta versión.",
              );
            }
            obligacionesEnOrden.push({ sujetoId: p.sujetoId, rubroId: c.rubroId, clave: c.clave });
          }
        }
      }
      if (obligacionesEnOrden.length !== activosSet.size) {
        throw new ErrorConfiguracion(
          "orden_desfile_incompleto",
          "Las pasadas deben cubrir todas las filas activas de la comparsa sin omisiones ni duplicaciones.",
        );
      }

      // Reemplazar bloques, pasadas y criterios de forma atómica.
      await client.query(
        "DELETE FROM pasada_desfile_criterio WHERE edicion_id = $1 AND version_id = $2 AND comparsa_id = $3",
        [edicionId, versionId, comparsaId],
      );
      await client.query(
        "DELETE FROM pasada_desfile_comparsa WHERE edicion_id = $1 AND version_id = $2 AND comparsa_id = $3",
        [edicionId, versionId, comparsaId],
      );
      await client.query(
        "DELETE FROM bloque_desfile_comparsa WHERE edicion_id = $1 AND version_id = $2 AND comparsa_id = $3",
        [edicionId, versionId, comparsaId],
      );

      for (const b of bloques) {
        await client.query(
          `INSERT INTO bloque_desfile_comparsa
             (id, edicion_id, version_id, comparsa_id, titulo, descripcion, tipo, posicion_desfile)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [b.id, edicionId, versionId, comparsaId, b.titulo, b.descripcion, b.tipo, b.posicionDesfile],
        );
      }
      for (const p of pasadas) {
        await client.query(
          `INSERT INTO pasada_desfile_comparsa
             (id, edicion_id, version_id, comparsa_id, sujeto_id, bloque_id, orden, posicion_desfile, representacion, es_informativa)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            p.id, edicionId, versionId, comparsaId, p.sujetoId, p.bloqueId,
            p.orden, p.posicionDesfile, p.representacion, p.esInformativa,
          ],
        );
        for (const c of p.criterios) {
          await client.query(
            `INSERT INTO pasada_desfile_criterio
               (edicion_id, version_id, comparsa_id, pasada_id, sujeto_id, rubro_version_id, es_obligacion, orden)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [edicionId, versionId, comparsaId, p.id, p.sujetoId, c.rubroId, c.esObligacion, c.orden],
          );
        }
      }

      // NO reagrupar por persona en modo pasadas.
      itemsOrdenados = obligacionesEnOrden;
    } else {
      for (const item of items) {
        if (!activosSet.has(item.clave)) {
          throw new ErrorConfiguracion(
            "orden_desfile_fuera_de_contexto",
            "Uno o más elementos no corresponden a filas activas de la comparsa en esta versión.",
          );
        }
      }
      if (items.length !== activosSet.size) {
        throw new ErrorConfiguracion(
          "orden_desfile_incompleto",
          "La lista del orden de desfile está incompleta o desactualizada. Volvé a cargarla.",
        );
      }
      itemsOrdenados = agruparItemsDePersona(items, personasSet);
    }

    await client.query(
      "DELETE FROM orden_desfile_comparsa WHERE version_id = $1 AND comparsa_id = $2",
      [versionId, comparsaId],
    );
    if (itemsOrdenados.length > 0) {
      await client.query(
        `INSERT INTO orden_desfile_comparsa
           (edicion_id, version_id, comparsa_id, sujeto_id, rubro_version_id, orden)
         SELECT $1, $2, $3, entrada.sujeto_id, entrada.rubro_id, entrada.orden
           FROM unnest($4::uuid[], $5::uuid[]) WITH ORDINALITY AS entrada(sujeto_id, rubro_id, orden)`,
        [
          edicionId,
          versionId,
          comparsaId,
          itemsOrdenados.map((item) => item.sujetoId),
          itemsOrdenados.map((item) => item.rubroId),
        ],
      );
    }

    const nochesActualizadas = await propagarOrdenANochesDraft(client, { edicionId, versionId });

    await registrarAuditoria(client, {
      actorId,
      edicionId,
      operacion: "orden_desfile_comparsa_guardado",
      entidadTipo: "comparsa",
      entidadId: comparsaId,
    });

    const resultado = await cargarOrdenDesfile(client, { edicionId, versionId, comparsaId, edicion });
    await client.query("COMMIT");
    return { ...resultado, nochesActualizadas };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw traducirErrorOrdenDesfile(error);
  } finally {
    client.release();
  }
}
