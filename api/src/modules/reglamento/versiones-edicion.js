// Crea una versión nueva del reglamento copiando el contenido de una versión
// publicada. Es la salida documentada cuando se publicó antes de completar la
// planilla base: la nueva versión nace en BORRADOR y la anterior queda intacta.
// No copia la configuración por noche: sus filas pertenecen a la versión anterior
// y el administrador debe volver a sincronizarlas.

import { randomUUID } from "node:crypto";
import { ErrorConfiguracion } from "../../shared/configuracion.js";
import { registrarAuditoria } from "../../shared/auditoria.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function crearVersionDesde(pool, { edicionId, fuenteVersionId, actorId }) {
  if (typeof fuenteVersionId !== "string" || !uuid.test(fuenteVersionId)) {
    throw new ErrorConfiguracion("fuente_invalida", "La versión de origen debe ser un UUID.");
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [edicion] } = await client.query(
      "SELECT id, estado, retirada_en FROM edicion WHERE id = $1 FOR UPDATE",
      [edicionId],
    );
    if (!edicion) throw new ErrorConfiguracion("edicion_inexistente", "La edición no existe.");
    if (edicion.retirada_en) throw new ErrorConfiguracion("edicion_retirada", "La edición retirada es de solo lectura.");
    if (edicion.estado === "CLOSED") throw new ErrorConfiguracion("edicion_cerrada", "La edición ya cerró su votación.");

    const { rows: [abierta] } = await client.query(
      "SELECT id FROM noche WHERE edicion_id = $1 AND estado <> 'DRAFT' LIMIT 1",
      [edicionId],
    );
    if (abierta) {
      throw new ErrorConfiguracion("noche_abierta", "No se puede crear una versión mientras haya una jornada abierta o cerrada.");
    }
    const { rows: [borrador] } = await client.query(
      "SELECT id FROM version_reglamento WHERE edicion_id = $1 AND estado = 'BORRADOR'",
      [edicionId],
    );
    if (borrador) {
      throw new ErrorConfiguracion("borrador_existente", "La edición ya tiene una versión en borrador.");
    }

    const { rows: [fuente] } = await client.query(
      `SELECT id, numero, estado FROM version_reglamento
        WHERE id = $1 AND edicion_id = $2 FOR UPDATE`,
      [fuenteVersionId, edicionId],
    );
    if (!fuente) throw new ErrorConfiguracion("version_inexistente", "La versión de origen no existe en la edición.");
    if (!["PUBLICADA", "SUPERSEDIDA"].includes(fuente.estado)) {
      throw new ErrorConfiguracion("fuente_invalida", "Solo se puede copiar una versión publicada o reemplazada.");
    }

    const { rows: [maximo] } = await client.query(
      "SELECT coalesce(max(numero), 0) AS numero FROM version_reglamento WHERE edicion_id = $1",
      [edicionId],
    );
    const { rows: [nueva] } = await client.query(
      `INSERT INTO version_reglamento (edicion_id, numero, estado, fuente, copiada_de_id, creada_por)
       VALUES ($1, $2, 'BORRADOR', $3, $4, $5)
       RETURNING id, numero, estado`,
      [edicionId, maximo.numero + 1, `Copia de la versión ${fuente.numero}`, fuente.id, actorId],
    );

    const { rowCount: escalas } = await client.query(
      `INSERT INTO escala_puntaje_version (version_id, edicion_id, minimo, maximo)
       SELECT $1, $2, minimo, maximo FROM escala_puntaje_version WHERE version_id = $3`,
      [nueva.id, edicionId, fuente.id],
    );

    const { rows: categorias } = await client.query(
      "SELECT id, nombre, orden, es_infantil FROM categoria_rubro WHERE version_id = $1 ORDER BY orden",
      [fuente.id],
    );
    const categoriaIds = new Map();
    for (const categoria of categorias) {
      const id = randomUUID();
      await client.query(
        `INSERT INTO categoria_rubro (id, version_id, edicion_id, nombre, orden, es_infantil)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, nueva.id, edicionId, categoria.nombre, categoria.orden, Boolean(categoria.es_infantil)],
      );
      categoriaIds.set(categoria.id, id);
    }

    const { rows: rubros } = await client.query(
      `SELECT id, codigo, nombre, tipo_sujeto, suma_a_comparsa, tipo_rubro, nominados_maximos,
              nominados_maximos_por_comparsa, cupo_colectivo_por_comparsa, permite_no_presentado, orden, categoria_id,
              padre_id, evaluable, puestos_premiados, modalidad_calculo, reina_infantil
         FROM rubro_version WHERE version_id = $1 ORDER BY orden`,
      [fuente.id],
    );
    const rubroIds = new Map();
    for (const rubro of rubros) {
      const id = randomUUID();
      await client.query(
        `INSERT INTO rubro_version
           (id, version_id, edicion_id, codigo, nombre, tipo_sujeto, suma_a_comparsa,
            tipo_rubro, nominados_maximos, nominados_maximos_por_comparsa, cupo_colectivo_por_comparsa,
            permite_no_presentado, orden, categoria_id, evaluable, puestos_premiados, modalidad_calculo, reina_infantil)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)`,
        [
          id, nueva.id, edicionId, rubro.codigo, rubro.nombre, rubro.tipo_sujeto,
          rubro.suma_a_comparsa, rubro.tipo_rubro, rubro.nominados_maximos,
          rubro.nominados_maximos_por_comparsa, rubro.cupo_colectivo_por_comparsa ?? null,
          rubro.permite_no_presentado,
          rubro.orden, rubro.categoria_id ? (categoriaIds.get(rubro.categoria_id) ?? null) : null,
          rubro.evaluable, rubro.puestos_premiados ?? 1, rubro.modalidad_calculo, rubro.reina_infantil,
        ],
      );
      rubroIds.set(rubro.id, id);
    }

    for (const rubro of rubros) {
      if (!rubro.padre_id) continue;
      const padreDestino = rubroIds.get(rubro.padre_id);
      if (padreDestino) {
        await client.query(
          "UPDATE rubro_version SET padre_id = $1 WHERE id = $2",
          [padreDestino, rubroIds.get(rubro.id)],
        );
      }
    }

    const { rows: relaciones } = await client.query(
      "SELECT rubro_version_id, especialidad_id FROM rubro_especialidad WHERE edicion_id = $1",
      [edicionId],
    );
    let especialidadesDeRubro = 0;
    for (const relacion of relaciones) {
      const destino = rubroIds.get(relacion.rubro_version_id);
      if (!destino) continue;
      await client.query(
        `INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id)
         VALUES ($1, $2, $3)`,
        [destino, relacion.especialidad_id, edicionId],
      );
      especialidadesDeRubro += 1;
    }

    const { rowCount: premios } = await client.query(
      `INSERT INTO premio_version (version_id, edicion_id, nombre, modalidad, orden)
       SELECT $1, $2, nombre, modalidad, orden FROM premio_version WHERE version_id = $3`,
      [nueva.id, edicionId, fuente.id],
    );
    const { rowCount: requisitos } = await client.query(
      `INSERT INTO requisito_version (version_id, edicion_id, codigo, nombre, cantidad_minima, puede_puntuar, orden)
       SELECT $1, $2, codigo, nombre, cantidad_minima, puede_puntuar, orden
         FROM requisito_version WHERE version_id = $3`,
      [nueva.id, edicionId, fuente.id],
    );

    const { rows: filas } = await client.query(
      `SELECT id, rubro_version_id, sujeto_id, especialidad_id, origen, excluida, orden
         FROM fila_planilla
        WHERE edicion_id = $1 AND rubro_version_id = ANY($2::uuid[])
        ORDER BY orden`,
      [edicionId, [...rubroIds.keys()]],
    );
    for (const fila of filas) {
      await client.query(
        `INSERT INTO fila_planilla
           (id, edicion_id, rubro_version_id, sujeto_id, especialidad_id, origen, excluida, orden)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          randomUUID(), edicionId, rubroIds.get(fila.rubro_version_id), fila.sujeto_id,
          fila.especialidad_id, fila.origen, fila.excluida, fila.orden,
        ],
      );
    }

    const { rows: ordenesDesfile } = await client.query(
      `SELECT odc.comparsa_id, odc.sujeto_id, odc.rubro_version_id, odc.orden
         FROM orden_desfile_comparsa odc
         JOIN comparsa c ON c.id = odc.comparsa_id AND c.edicion_id = odc.edicion_id AND c.activa
        WHERE odc.edicion_id = $1 AND odc.version_id = $2
        ORDER BY odc.comparsa_id, odc.orden`,
      [edicionId, fuente.id],
    );
    for (const item of ordenesDesfile) {
      const rubroDestino = rubroIds.get(item.rubro_version_id);
      if (!rubroDestino) continue;
      await client.query(
        `INSERT INTO orden_desfile_comparsa
           (edicion_id, version_id, comparsa_id, sujeto_id, rubro_version_id, orden)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [edicionId, nueva.id, item.comparsa_id, item.sujeto_id, rubroDestino, item.orden],
      );
    }

    const { rows: bloquesDesfile } = await client.query(
      `SELECT id, comparsa_id, titulo, descripcion, tipo, posicion_desfile
         FROM bloque_desfile_comparsa
        WHERE edicion_id = $1 AND version_id = $2
        ORDER BY comparsa_id, posicion_desfile, id`,
      [edicionId, fuente.id],
    );
    const bloqueIds = new Map();
    for (const bloque of bloquesDesfile) {
      const nuevoId = randomUUID();
      await client.query(
        `INSERT INTO bloque_desfile_comparsa
           (id, edicion_id, version_id, comparsa_id, titulo, descripcion, tipo, posicion_desfile)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [nuevoId, edicionId, nueva.id, bloque.comparsa_id, bloque.titulo, bloque.descripcion, bloque.tipo, bloque.posicion_desfile],
      );
      bloqueIds.set(bloque.id, nuevoId);
    }

    const { rows: pasadasDesfile } = await client.query(
      `SELECT id, comparsa_id, sujeto_id, bloque_id, orden, posicion_desfile, representacion, es_informativa
         FROM pasada_desfile_comparsa
        WHERE edicion_id = $1 AND version_id = $2
        ORDER BY comparsa_id, orden, id`,
      [edicionId, fuente.id],
    );
    const pasadaIds = new Map();
    for (const pasada of pasadasDesfile) {
      const nuevoId = randomUUID();
      await client.query(
        `INSERT INTO pasada_desfile_comparsa
           (id, edicion_id, version_id, comparsa_id, sujeto_id, bloque_id, orden, posicion_desfile, representacion, es_informativa)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          nuevoId, edicionId, nueva.id, pasada.comparsa_id, pasada.sujeto_id,
          pasada.bloque_id ? (bloqueIds.get(pasada.bloque_id) ?? null) : null,
          pasada.orden, pasada.posicion_desfile, pasada.representacion, pasada.es_informativa,
        ],
      );
      pasadaIds.set(pasada.id, nuevoId);
    }

    const { rows: criteriosPasada } = await client.query(
      `SELECT comparsa_id, pasada_id, sujeto_id, rubro_version_id, es_obligacion, orden
         FROM pasada_desfile_criterio
        WHERE edicion_id = $1 AND version_id = $2
        ORDER BY pasada_id, orden, id`,
      [edicionId, fuente.id],
    );
    for (const criterio of criteriosPasada) {
      const pasadaDestino = pasadaIds.get(criterio.pasada_id);
      const rubroDestino = rubroIds.get(criterio.rubro_version_id);
      if (!pasadaDestino || !rubroDestino) continue;
      await client.query(
        `INSERT INTO pasada_desfile_criterio
           (edicion_id, version_id, comparsa_id, pasada_id, sujeto_id, rubro_version_id, es_obligacion, orden)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [edicionId, nueva.id, criterio.comparsa_id, pasadaDestino, criterio.sujeto_id, rubroDestino, criterio.es_obligacion, criterio.orden],
      );
    }

    await registrarAuditoria(client, {
      actorId,
      edicionId,
      operacion: "version_reglamento_creada_desde_publicada",
      entidadTipo: "version_reglamento",
      entidadId: nueva.id,
    });
    await client.query("COMMIT");
    return {
      id: nueva.id,
      numero: nueva.numero,
      estado: nueva.estado,
      copiadaDe: fuente.id,
      resumen: {
        escalas,
        rubros: rubros.length,
        categorias: categorias.length,
        especialidadesDeRubro,
        premios,
        requisitos,
        filas: filas.length,
      },
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    // 23505: ya existe un borrador o se repitió un número de versión.
    if (error.code === "23505") {
      throw new ErrorConfiguracion("borrador_existente", "La edición ya tiene una versión en borrador.");
    }
    throw error;
  } finally {
    client.release();
  }
}
