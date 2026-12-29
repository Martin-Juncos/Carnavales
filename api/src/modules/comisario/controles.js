import { registrarAuditoria } from "../../shared/auditoria.js";
import { operacionValida, uuid } from "./operacion.js";

export const limitesComposicion = Object.freeze({ total: 120, bailarines: 90, menores: 30, ritmistas: 30, mayores11: 25 });
export const limitesDimensiones = Object.freeze({
  CARRO: Object.freeze({ anchoM: 2, largoM: 3 }),
  CARROZA_REINA: Object.freeze({ anchoM: 2, largoM: 4 }),
});
const tiposEstructura = new Set(Object.keys(limitesDimensiones));
const grupos = Object.keys(limitesComposicion);
const textos = ["participantes", "evidencia", "servicio", "coc", "descargo", "resolucion"];
const objeto = valor => valor !== null && typeof valor === "object" && !Array.isArray(valor);
const texto = valor => typeof valor === "string" && valor.trim() !== "" && valor.length <= 2000 && !valor.includes("\0");
const textoAcotado = (valor, max) => typeof valor === "string" && valor.trim() !== "" && valor.length <= max && !valor.includes("\0");
const medida = valor => typeof valor === "number" && Number.isFinite(valor) && valor > 0 && valor <= 50;

function composicion(datos) {
  return objeto(datos) && Object.keys(datos).length === grupos.length
    && grupos.every(k => Number.isSafeInteger(datos[k]) && datos[k] >= 0)
    && datos.bailarines + datos.ritmistas <= datos.total
    && datos.menores <= datos.bailarines && datos.mayores11 <= datos.ritmistas;
}

function estructuraValida(elem) {
  if (!objeto(elem)) return false;
  const claves = Object.keys(elem);
  if (claves.length !== 4 || !claves.every(k => ["tipo", "nombre", "anchoM", "largoM"].includes(k))) {
    return false;
  }
  return tiposEstructura.has(elem.tipo)
    && textoAcotado(elem.nombre, 200)
    && medida(elem.anchoM)
    && medida(elem.largoM);
}

export function evaluarDimensiones(datos) {
  const estructuras = Array.isArray(datos?.estructuras) ? datos.estructuras : [];
  const alertas = [];
  if (datos?.cronometrosSincronizados === false) {
    alertas.push("cronometros_no_sincronizados");
  }
  const estructurasEvaluadas = estructuras.map((estructura) => {
    const limite = limitesDimensiones[estructura.tipo];
    const propias = [];
    if (limite) {
      if (estructura.anchoM < limite.anchoM) propias.push("ancho_inferior_minimo");
      if (estructura.largoM < limite.largoM) propias.push("largo_inferior_minimo");
    }
    if (propias.length) {
      alertas.push(`${estructura.tipo.toLowerCase()}:${estructura.nombre}:${propias.join(",")}`);
    }
    return { ...estructura, minimo: limite ?? null, alertas: propias };
  });
  return { alertas, estructurasEvaluadas };
}

function validar({ tipo, datos }, pasadaId) {
  if (!objeto(datos)) return false;
  if (tipo === "CONTEO") {
    return Boolean(pasadaId) && composicion(datos.declarado) && composicion(datos.observado)
      && typeof datos.listaConsultada === "boolean"
      && Object.keys(datos).every(k => ["declarado", "observado", "listaConsultada"].includes(k)
        || (k === "observaciones" && texto(datos[k])));
  }
  if (tipo === "DIMENSIONES") {
    if (!pasadaId) return false;
    if (!textoAcotado(datos.referenciaActaInicial, 500)) return false;
    if (!Array.isArray(datos.estructuras) || datos.estructuras.length < 1 || datos.estructuras.length > 50) return false;
    if (!datos.estructuras.every(estructuraValida)) return false;
    if ("cronometrosSincronizados" in datos && typeof datos.cronometrosSincronizados !== "boolean") return false;
    if ("observaciones" in datos && !texto(datos.observaciones)) return false;
    return Object.keys(datos).every(k => ["referenciaActaInicial", "cronometrosSincronizados", "estructuras", "observaciones"].includes(k));
  }
  if (tipo === "INCIDENTE") {
    if (!texto(datos.descripcion)) return false;
  } else if (tipo === "AMPLIACION") {
    if (typeof datos.incidenteId !== "string" || !uuid.test(datos.incidenteId)
        || !textos.some(k => texto(datos[k]))) return false;
  } else return false;
  const permitidos = [...textos, tipo === "INCIDENTE" ? "descripcion" : "incidenteId"];
  return Object.entries(datos).every(([k, valor]) => permitidos.includes(k) && texto(valor));
}

function evaluar(item, categoria) {
  if (item.tipo === "DIMENSIONES") {
    return { ...item, ...evaluarDimensiones(item.datos), sinSancionAutomatica: true };
  }
  if (item.tipo !== "CONTEO") return item;
  const { declarado, observado } = item.datos;
  const diferencias = Object.fromEntries(grupos.map(k => [k, observado[k] - declarado[k]]));
  const alertas = categoria === "PRIMERA" ? grupos.filter(k =>
    k === "menores" ? observado[k] > limitesComposicion[k] : observado[k] < limitesComposicion[k]) : [];
  return { ...item, diferencias, alertas };
}

const error = (status, codigo) => ({ status, cuerpo: { error: codigo } });

// Cada pasada tiene su propia versión. Los incidentes generales usan el ámbito de la noche.
export async function procesarControles(pool, actorId, { nocheId, pasadaId = null }, registro) {
  if (registro !== null && (!operacionValida(registro) || !validar(registro, pasadaId))) {
    return error(400, "control_invalido");
  }
  const client = await pool.connect();
  let confirmada = false;
  try {
    await client.query("BEGIN");
    const { rows: [jornada] } = await client.query(
      `SELECT e.id, e.estado='CLOSED' OR n.estado IN ('SUSPENDED','CLOSED') AS "soloLectura"
       FROM designacion_comisario d JOIN noche n ON n.id=d.noche_id AND n.edicion_id=d.edicion_id
       JOIN edicion e ON e.id=n.edicion_id
       WHERE n.id=$1 AND d.usuario_id=$2 AND d.revocada_en IS NULL AND e.retirada_en IS NULL
       FOR SHARE OF n, e ${registro ? "FOR UPDATE" : "FOR SHARE"} OF d`, [nocheId, actorId],
    );
    if (!jornada) return error(404, "noche_no_disponible");
    let categoria = null;
    if (pasadaId) {
      const { rows: [pasada] } = await client.query(
        `SELECT c.categoria FROM orden_presentacion p
         JOIN comparsa c ON c.id=p.comparsa_id AND c.edicion_id=p.edicion_id
         WHERE p.id=$1 AND p.noche_id=$2 AND p.estado='SCHEDULED' AND c.activa FOR SHARE OF p,c`,
        [pasadaId, nocheId],
      );
      if (!pasada) return error(404, "pasada_no_disponible");
      categoria = pasada.categoria;
    }

    const listar = async () => (await client.query(
      `SELECT operacion_id AS "operationId", tipo, datos, version, observada_en AS "observadaEn",
              recibida_en AS "recibidaEn" FROM control_desfile
       WHERE noche_id=$1 AND pasada_id IS NOT DISTINCT FROM $2::uuid ORDER BY version`, [nocheId, pasadaId],
    )).rows;
    let items = await listar();
    let status = 200;
    if (registro) {
      const { operationId, version, tipo, observadaEn, datos } = registro;
      const valores = [operationId, nocheId, pasadaId, actorId, version + 1, tipo, observadaEn, datos];
      const { rows: [previa] } = await client.query(
        `SELECT noche_id=$2 AND pasada_id IS NOT DISTINCT FROM $3::uuid AND actor_id=$4 AND version=$5
           AND tipo=$6 AND observada_en=$7 AND datos=$8::jsonb AS coincide
         FROM control_desfile WHERE operacion_id=$1`, valores,
      );
      if (previa && !previa.coincide) return error(409, "operacion_conflictiva");
      if (!previa) {
        if (jornada.soloLectura) return error(409, "jornada_no_disponible");
        if (version !== items.length) return error(409, "version_conflictiva");
        await client.query(
          `INSERT INTO control_desfile (operacion_id,noche_id,pasada_id,actor_id,version,tipo,observada_en,datos,edicion_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [...valores, jornada.id],
        );
        await registrarAuditoria(client, { actorId, edicionId: jornada.id, operacion: "control_desfile_registrado",
          entidadTipo: "control_desfile", entidadId: operationId.toLowerCase() });
        status = 201;
        items = await listar();
      }
    }
    await client.query("COMMIT");
    confirmada = true;
    return {
      status,
      cuerpo: {
        categoria,
        soloLectura: jornada.soloLectura,
        limites: categoria === "PRIMERA" ? limitesComposicion : null,
        ...(pasadaId ? { limitesDimensiones } : {}),
        items: items.map(item => evaluar(item, categoria)),
      },
    };
  } catch (e) {
    if (e.constraint === "control_incidente_origen" || e.code === "23505") return error(409, "control_conflictivo");
    throw e;
  } finally {
    if (!confirmada) await client.query("ROLLBACK").catch(() => {});
    client.release();
  }
}
