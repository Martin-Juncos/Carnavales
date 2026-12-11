import { createHash } from "node:crypto";
import { ErrorConfiguracion, normalizarNombre } from "../ediciones/configuracion-edicion.js";
import { tiposDeSujeto, normalizarRepresentacion } from "./padron-evento.js";
import { registrarAuditoria } from "../../shared/auditoria.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hash = (dato) => createHash("sha256").update(JSON.stringify(dato)).digest("hex");
const nombreClave = (nombre) => nombre.trim().toLocaleLowerCase("es");
function error(mensaje, codigo = "importacion_invalida") { throw new ErrorConfiguracion(codigo, mensaje); }
function identificador(valor) {
  if (typeof valor !== "string" || !uuid.test(valor)) error("Se requiere un identificador UUID válido.");
  return valor.toLowerCase();
}
function texto(valor, maximo) {
  if (valor == null) return "";
  if (typeof valor !== "string" || valor.length > maximo) error("Un campo de texto supera el límite permitido.");
  return valor.trim();
}

export function normalizarImportacion(datos, { previa = false } = {}) {
  if (!previa && datos?.confirmar !== true) error("Se requiere confirmación explícita.");
  if (!Array.isArray(datos?.items) || !datos.items.length || datos.items.length > 500) error("Importá entre 1 y 500 registros.");
  if (!/^[0-9a-f]{64}$/.test(datos.huellaArchivo ?? "")) error("La huella del archivo no es válida.");
  const items = datos.items.map((item) => {
    if (item?.revisado !== true) error("Todos los registros deben estar revisados.");
    if (!tiposDeSujeto.has(item.tipoSujeto)) error("El tipo de sujeto no es válido.");
    if (!Array.isArray(item.rubroIds) || item.rubroIds.length > 100) error("La lista de rubros no es válida.");
    if (!Array.isArray(item.integrantes) || item.integrantes.length > 100) error("La lista de integrantes no es válida.");
    if (item.integrantes.length && item.tipoSujeto !== "GRUPO") error("Solo un grupo admite integrantes separados.");
    return {
      nombre: normalizarNombre(item.nombre), tipoSujeto: item.tipoSujeto,
      sujetoId: item.sujetoId ? identificador(item.sujetoId) : null,
      representacion: normalizarRepresentacion(item.representacion),
      cargo: texto(item.cargo, 150), origen: texto(item.origen, 150),
      integrantes: item.integrantes.map(normalizarNombre),
      rubroIds: [...new Set(item.rubroIds.map(identificador))].sort(),
    };
  });
  const claves = items.map((i) => i.sujetoId ?? `${i.tipoSujeto}:${nombreClave(i.nombre)}`);
  if (new Set(claves).size !== claves.length) error("Hay sujetos repetidos. Uní sus rubros en un único registro.");
  return { operationId: identificador(datos.operationId), versionId: identificador(datos.versionId),
    huellaArchivo: datos.huellaArchivo, items };
}

async function contexto(client, edicionId, comparsaId, versionId) {
  const { rows: noches } = await client.query("SELECT id, estado FROM noche WHERE edicion_id = $1 ORDER BY id FOR SHARE", [edicionId]);
  const { rows: [edicion] } = await client.query("SELECT estado, retirada_en FROM edicion WHERE id = $1 FOR UPDATE", [edicionId]);
  if (!edicion) error("La edición no existe.", "edicion_inexistente");
  if (edicion.retirada_en || edicion.estado === "CLOSED") error("La edición no admite cambios.", "importacion_conflicto");
  if (noches.some((n) => n.estado !== "DRAFT")) error("El padrón está congelado.", "padron_congelado");
  const { rows: [version] } = await client.query("SELECT estado FROM version_reglamento WHERE id = $1 AND edicion_id = $2 FOR UPDATE", [versionId, edicionId]);
  if (!version) error("La versión no existe.", "version_inexistente");
  if (!["BORRADOR", "PUBLICADA"].includes(version.estado)) error("La versión no admite importación.", "importacion_conflicto");
  const { rows: [comparsa] } = await client.query("SELECT activa FROM comparsa WHERE id = $1 AND edicion_id = $2 FOR SHARE", [comparsaId, edicionId]);
  if (!comparsa) error("La comparsa no existe.", "comparsa_inexistente");
  if (!comparsa.activa) error("La comparsa está inactiva.", "importacion_conflicto");
  const { rows: rubros } = await client.query(
    `SELECT r.id, r.nombre, r.tipo_sujeto, r.tipo_rubro,
       EXISTS(SELECT 1 FROM rubro_version h WHERE h.padre_id = r.id) AS padre,
       COALESCE((SELECT jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.nombre) ORDER BY e.id)
         FROM rubro_especialidad re JOIN especialidad e ON e.id = re.especialidad_id
         WHERE re.rubro_version_id = r.id), '[]') AS especialidades
     FROM rubro_version r WHERE r.version_id = $1 AND r.edicion_id = $2 ORDER BY r.id`,
    [versionId, edicionId]);
  const { rows: sujetos } = await client.query(
    `SELECT s.id, s.tipo_sujeto, COALESCE(p.nombre_completo, s.nombre) AS nombre
       FROM sujeto_evaluable s LEFT JOIN participante p ON p.id = s.participante_id
       WHERE s.edicion_id = $1 AND s.comparsa_id = $2 ORDER BY s.id`, [edicionId, comparsaId]);
  return { rubros, sujetos, version };
}

function prepararDistribucion(items, { rubros, sujetos, version }) {
  return items.map((item) => {
    if (item.sujetoId) {
      const existente = sujetos.find((s) => s.id === item.sujetoId);
      if (!existente || existente.tipo_sujeto !== item.tipoSujeto) error("El sujeto existente no corresponde a la comparsa o al tipo.");
      if (item.integrantes.length) error("Los integrantes de un grupo existente se revisan desde su panel.");
    } else if (sujetos.some((s) => s.tipo_sujeto === item.tipoSujeto && nombreClave(s.nombre) === nombreClave(item.nombre))) {
      error(`«${item.nombre}» coincide con un sujeto existente. Elegí el registro existente o corregí el nombre.`, "importacion_conflicto");
    }
    const asignaciones = item.rubroIds.map((id) => {
      const rubro = rubros.find((r) => r.id === id);
      if (!rubro || rubro.tipo_sujeto !== item.tipoSujeto || rubro.padre) error("Un rubro no corresponde al tipo o tiene subítems.");
      if (!rubro.especialidades.length) error(`El rubro «${rubro.nombre}» no tiene especialidades.`);
      const origen = rubro.tipo_rubro === "ALEATORIO" || ["PERSONA", "PAREJA"].includes(item.tipoSujeto) ? "MANUAL" : "GENERADA";
      if (origen === "GENERADA" && version.estado !== "BORRADOR") error("Los rubros generados requieren reglamento en borrador.", "importacion_conflicto");
      return { rubroId: id, nombre: rubro.nombre, origen, especialidades: rubro.especialidades };
    });
    return { nombre: item.nombre, sujetoId: item.sujetoId, asignaciones };
  });
}

async function insertarSujeto(client, edicionId, comparsaId, item) {
  let participanteId = null;
  if (item.tipoSujeto === "PERSONA") {
    const { rows: [p] } = await client.query("INSERT INTO participante (edicion_id, nombre_completo) VALUES ($1, $2) RETURNING id", [edicionId, item.nombre]);
    participanteId = p.id;
  }
  const { rows: [sujeto] } = await client.query(
    `INSERT INTO sujeto_evaluable (edicion_id, comparsa_id, tipo_sujeto, participante_id, nombre, representacion)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [edicionId, comparsaId, item.tipoSujeto, participanteId, participanteId ? null : item.nombre, item.representacion]);
  for (const nombre of item.integrantes) {
    const { rows: [p] } = await client.query("INSERT INTO participante (edicion_id, nombre_completo) VALUES ($1,$2) RETURNING id", [edicionId, nombre]);
    await client.query("INSERT INTO integrante_grupo (edicion_id, sujeto_id, participante_id) VALUES ($1,$2,$3)", [edicionId, sujeto.id, p.id]);
  }
  return sujeto.id;
}

export async function importarNomina(pool, { edicionId, comparsaId, actorId, datos, previa = false }) {
  const entrada = normalizarImportacion(datos, { previa });
  const { operationId, versionId, huellaArchivo, items } = entrada;
  const huellaContenido = hash({ edicionId, comparsaId, versionId, huellaArchivo, items });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const permiso = await client.query(`SELECT 1 FROM usuario_rol ur JOIN rol r ON r.id = ur.rol_id
      WHERE ur.usuario_id = $1 AND r.codigo = 'ADMINISTRADOR' FOR SHARE OF ur`, [actorId]);
    if (!permiso.rowCount) error("Se requiere autorización de Administrador.", "importacion_sin_permiso");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [`importacion:${edicionId}`]);
    const { rows: anteriores } = await client.query(
      `SELECT * FROM importacion_nomina WHERE operation_id = $1 OR
       (edicion_id = $2 AND comparsa_id = $3 AND version_id = $4 AND huella_archivo = $5)`,
      [operationId, edicionId, comparsaId, versionId, huellaArchivo]);
    if (anteriores.length) {
      if (anteriores.some((a) => a.huella_contenido !== huellaContenido)) error("El archivo o identificador ya se importó con otro contenido.", "importacion_conflicto");
      await client.query("COMMIT");
      return { ...anteriores[0].resultado, repetida: true };
    }
    const ctx = await contexto(client, edicionId, comparsaId, versionId);
    const distribucion = prepararDistribucion(items, ctx);
    const revision = hash({ huellaContenido, distribucion, estado: ctx.version.estado });
    if (previa) {
      await client.query("COMMIT");
      return { revision, distribucion, nuevos: items.filter((i) => !i.sujetoId).length,
        existentes: items.filter((i) => i.sujetoId).length, sinRubros: items.filter((i) => !i.rubroIds.length).length };
    }
    if (datos.revision !== revision) error("La configuración cambió. Volvé a previsualizar la distribución.", "importacion_conflicto");
    const sujetoIds = [];
    let filasCreadas = 0;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const sujetoId = item.sujetoId ?? await insertarSujeto(client, edicionId, comparsaId, item);
      sujetoIds.push(sujetoId);
      for (const rubro of distribucion[i].asignaciones) {
        for (const especialidad of rubro.especialidades) {
          const resultado = await client.query(
            `INSERT INTO fila_planilla (edicion_id, rubro_version_id, sujeto_id, especialidad_id, origen, orden)
             VALUES ($1,$2,$3,$4,$5,COALESCE((SELECT max(orden) FROM fila_planilla WHERE rubro_version_id=$2 AND especialidad_id=$4),0)+1)
             ON CONFLICT (rubro_version_id, sujeto_id, especialidad_id) DO NOTHING`,
            [edicionId, rubro.rubroId, sujetoId, especialidad.id, rubro.origen]);
          filasCreadas += resultado.rowCount;
        }
      }
    }
    const resultado = { operationId, sujetoIds, nuevos: items.filter((i) => !i.sujetoId).length, filasCreadas,
      referencias: items.map((item, i) => ({ sujetoId: sujetoIds[i], cargo: item.cargo, origen: item.origen })) };
    await client.query(`INSERT INTO importacion_nomina
      (operation_id,edicion_id,comparsa_id,version_id,huella_archivo,huella_contenido,resultado,creada_por)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [operationId, edicionId, comparsaId, versionId, huellaArchivo, huellaContenido, resultado, actorId]);
    await registrarAuditoria(client, { actorId, edicionId, operacion: "nomina_importada", entidadTipo: "comparsa", entidadId: comparsaId });
    await client.query("COMMIT");
    return resultado;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    if (["23514", "23503", "23505", "40P01", "40001"].includes(err.code)) {
      error("No se importó ningún registro: revisá los cupos, el estado del padrón y las referencias. Volvé a previsualizar.", "importacion_conflicto");
    }
    throw err;
  } finally { client.release(); }
}
