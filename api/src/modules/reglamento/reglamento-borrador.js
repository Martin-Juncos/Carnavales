// Contenido del reglamento en borrador: rubros, escala por versión, especialidades de cada
// rubro, requisitos de presentación y premios. Las migraciones 0006 y 0010 solo permiten
// escribir mientras la versión está en BORRADOR; aquí se traducen esos errores de la base.

import { ErrorConfiguracion, exigirEdicion, normalizarBooleano, normalizarNombre } from "../../shared/configuracion.js";
import { registrarAuditoria } from "../../shared/auditoria.js";
import { tiposDeSujeto } from "../padron/padron-evento.js";

const tiposDeRubro = new Set(["NOMINATIVO", "ALEATORIO"]);
const modalidadesDePremio = new Set(["INDIVIDUAL", "GRUPAL"]);
const patronUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function traducirErrorReglamento(error, { esBorrado = false } = {}) {
  const mensaje = error.message ?? "";
  if (error.code === "23514") {
    if (mensaje.includes("VERSION_NO_BORRADOR")) {
      return new ErrorConfiguracion("version_no_borrador", "La versión ya no está en borrador y no admite cambios.");
    }
    if (mensaje.includes("RUBRO_PADRE_IGUAL_AL_HIJO")) {
      return new ErrorConfiguracion("rubro_padre_invalido", "Un rubro no puede ser su propio padre.");
    }
    if (mensaje.includes("RUBRO_CON_FILAS_NO_PUEDE_SER_PADRE")) {
      return new ErrorConfiguracion("rubro_con_filas", "El rubro ya tiene filas de planilla y no puede tener sub-rubros.");
    }
    if (mensaje.includes("RUBRO_JERARQUIA_CICLICA")) {
      return new ErrorConfiguracion("rubro_jerarquia_ciclica", "La jerarquía de rubros no puede formar ciclos.");
    }
    if (mensaje.includes("RUBRO_INFANTIL_NO_SUMA_A_COMPARSA")) {
      return new ErrorConfiguracion(
        "rubro_infantil_invalido",
        "Los rubros de una categoría infantil no pueden sumar al puntaje general de comparsa ni usar modalidad fijo general.",
      );
    }
    if (mensaje.includes("CATEGORIA_INFANTIL_CON_RUBROS_INCOMPATIBLES")) {
      return new ErrorConfiguracion(
        "categoria_infantil_con_rubros_incompatibles",
        "La categoría tiene rubros configurados para sumar a comparsa o con modalidad fijo general. Ajustalos antes de marcarla como infantil.",
      );
    }
    if (mensaje.includes("RUBRO_PREMIO_DERIVADO")) {
      return new ErrorConfiguracion(
        "rubro_premio_derivado",
        "Primera y Segunda Princesa son puestos derivados de Reina del Carnaval y no llevan rubro ni filas propias.",
      );
    }
  }
  if (error.code === "23505") {
    if (error.constraint === "rubro_version_version_id_codigo_key" || error.constraint === "requisito_version_version_id_codigo_key") {
      return new ErrorConfiguracion("codigo_existente", "Ya existe un elemento con ese código en la versión.");
    }
    if (error.constraint === "rubro_version_orden_uk") {
      return new ErrorConfiguracion("orden_existente", "Ya existe un rubro con ese orden en la versión.");
    }
    if (error.constraint === "premio_version_version_id_nombre_key") {
      return new ErrorConfiguracion("nombre_existente", "Ya existe un premio con ese nombre en la versión.");
    }
    if (error.constraint === "categoria_rubro_version_id_nombre_key") {
      return new ErrorConfiguracion("nombre_existente", "Ya existe una categoría con ese nombre en la versión.");
    }
    if (error.constraint === "categoria_rubro_version_id_orden_key") {
      return new ErrorConfiguracion("orden_existente", "Ya existe una categoría con ese orden en la versión.");
    }
  }
  // En ON DELETE RESTRICT, PostgreSQL 18+ devuelve 23001 y PostgreSQL <= 17 devuelve 23503.
  const esRestriccionBorrado = error.code === "23001" || (esBorrado && error.code === "23503");
  // Borrar una categoría que tiene rubros: Postgres informa que la clave sigue referenciada.
  if (esRestriccionBorrado && error.constraint === "rubro_version_categoria_fk") {
    return new ErrorConfiguracion("categoria_con_rubros", "La categoría tiene rubros asignados. Quitalos antes de borrarla.");
  }
  if (esRestriccionBorrado) {
    return new ErrorConfiguracion("con_dependencias", "El elemento tiene historial asociado y no puede borrarse.");
  }
  if (error.code === "23503") {
    return new ErrorConfiguracion("referencia_inexistente", "Alguna referencia no existe en la edición.");
  }
  return error;
}

async function transaccion(pool, operacion, { esBorrado = false } = {}) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const resultado = await operacion(client);
    await client.query("COMMIT");
    return resultado;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw traducirErrorReglamento(error, { esBorrado });
  } finally {
    client.release();
  }
}

async function exigirVersion(client, edicionId, versionId) {
  const { rows } = await client.query(
    "SELECT id FROM version_reglamento WHERE id = $1 AND edicion_id = $2",
    [versionId, edicionId],
  );
  if (rows.length === 0) {
    throw new ErrorConfiguracion("version_inexistente", "La versión no existe en la edición.");
  }
}

function entero(valor, codigo, mensaje) {
  if (!Number.isInteger(valor) || valor < 1) {
    throw new ErrorConfiguracion(codigo, mensaje);
  }
  return valor;
}

function enteroOpcional(valor, codigo, mensaje) {
  if (valor === undefined || valor === null) return null;
  return entero(valor, codigo, mensaje);
}

function booleanoOpcional(valor, valorPorDefecto, codigo) {
  return valor === undefined ? valorPorDefecto : normalizarBooleano(valor, codigo);
}

function textoObligatorio(valor, codigo, mensaje) {
  const limpio = typeof valor === "string" ? valor.trim() : "";
  if (limpio === "") {
    throw new ErrorConfiguracion(codigo, mensaje);
  }
  return limpio;
}

function uuidOpcional(valor, codigo, mensaje) {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== "string") {
    throw new ErrorConfiguracion(codigo, mensaje);
  }
  const limpio = valor.trim();
  if (limpio === "") return null;
  if (!patronUuid.test(limpio)) {
    throw new ErrorConfiguracion(codigo, mensaje);
  }
  return limpio.toLowerCase();
}

// Cada entidad describe su tabla, cómo se lee, cómo se traduce al dominio y cómo se normaliza su entrada.
// Así rubros, requisitos y premios comparten las mismas operaciones de CRUD.
const rubro = {
  tabla: "rubro_version",
  nombre: "rubro",
  noEncontrado: "rubro_inexistente",
  seleccion: `t.id, t.codigo, t.nombre, t.tipo_sujeto, t.evaluable, t.suma_a_comparsa, t.tipo_rubro,
    t.nominados_maximos, t.nominados_maximos_por_comparsa, t.cupo_colectivo_por_comparsa,
    t.permite_no_presentado, t.orden, t.categoria_id,
    t.padre_id, t.puestos_premiados, t.modalidad_calculo, t.reina_infantil,
    ARRAY(SELECT re.especialidad_id FROM rubro_especialidad re
           WHERE re.rubro_version_id = t.id ORDER BY re.especialidad_id) AS especialidad_ids`,
  aDominio: (fila) => ({
    id: fila.id,
    codigo: fila.codigo,
    nombre: fila.nombre,
    tipoSujeto: fila.tipo_sujeto,
    evaluable: fila.evaluable,
    sumaAComparsa: fila.suma_a_comparsa,
    tipoRubro: fila.tipo_rubro,
    modalidadCalculo: fila.modalidad_calculo,
    reinaInfantil: fila.reina_infantil,
    nominadosMaximos: fila.nominados_maximos,
    nominadosMaximosPorComparsa: fila.nominados_maximos_por_comparsa,
    cupoColectivoPorComparsa: fila.cupo_colectivo_por_comparsa ?? null,
    permiteNoPresentado: fila.permite_no_presentado,
    orden: fila.orden,
    categoriaId: fila.categoria_id ?? null,
    padreId: fila.padre_id ?? null,
    puestosPremiados: fila.puestos_premiados ?? 1,
    especialidadIds: fila.especialidad_ids ?? [],
  }),
  normalizar: (datos) => {
    const tipoSujeto = datos.tipoSujeto;
    const categoriaId = uuidOpcional(datos.categoriaId, "categoria_invalida", "La categoría no es válida.");
    const padreId = uuidOpcional(datos.padreId, "rubro_padre_invalido", "El rubro padre debe ser un identificador válido.");
    if (!tiposDeSujeto.has(tipoSujeto)) {
      throw new ErrorConfiguracion("tipo_sujeto_invalido", "El tipo de sujeto evaluable no es válido.");
    }
    const tipoRubro = datos.tipoRubro ?? null;
    if (tipoRubro !== null && !tiposDeRubro.has(tipoRubro)) {
      throw new ErrorConfiguracion("tipo_rubro_invalido", "El tipo de rubro debe ser NOMINATIVO o ALEATORIO.");
    }
    const modalidad = datos.modalidadCalculo ?? null;
    const reinaInfantil = booleanoOpcional(datos.reinaInfantil, false, "reina_infantil_invalida");
    if (reinaInfantil && (padreId || tipoSujeto !== "PERSONA" || modalidad !== "FIJO_INDIVIDUAL")) {
      throw new ErrorConfiguracion("reina_infantil_invalida", "Reina Infantil requiere una raíz fija individual de tipo persona.");
    }
    if (reinaInfantil && datos.sumaAComparsa === true) {
      throw new ErrorConfiguracion("rubro_infantil_invalido", "Reina Infantil no puede sumar al puntaje general de comparsa.");
    }
    const aleatorio = modalidad === "ALEATORIO";
    const aporteSolicitado = booleanoOpcional(datos.sumaAComparsa, !aleatorio, "suma_a_comparsa_invalida");
    const aporte = reinaInfantil ? false : aporteSolicitado;
    if (modalidad !== null && (
      padreId || !["FIJO_GENERAL", "FIJO_INDIVIDUAL", "ALEATORIO"].includes(modalidad)
      || aleatorio !== (tipoRubro === "ALEATORIO")
      || (modalidad === "FIJO_GENERAL" && !aporte)
      || (aleatorio && aporte)
    )) {
      throw new ErrorConfiguracion("modalidad_calculo_invalida",
        "Solo las raíces tienen modalidad. Los fijos generales suman a comparsa; los aleatorios y los fijos individuales configurados como premios propios no.");
    }
    const nominadosMaximos = enteroOpcional(datos.nominadosMaximos, "nominados_invalidos", "Los nominados deben ser un entero positivo.");
    const nominadosMaximosPorComparsa = enteroOpcional(
      datos.nominadosMaximosPorComparsa,
      "nominados_invalidos",
      "Los nominados por comparsa deben ser un entero positivo.",
    );
    const cupoColectivoPorComparsa = enteroOpcional(
      datos.cupoColectivoPorComparsa,
      "nominados_invalidos",
      "El cupo colectivo por comparsa debe ser un entero entre 1 y 200.",
    );
    if (cupoColectivoPorComparsa !== null && cupoColectivoPorComparsa > 200) {
      throw new ErrorConfiguracion(
        "nominados_invalidos",
        "El cupo colectivo por comparsa debe ser un entero entre 1 y 200.",
      );
    }
    if (tipoRubro === "ALEATORIO" && nominadosMaximos === null
        && nominadosMaximosPorComparsa === null && cupoColectivoPorComparsa === null) {
      throw new ErrorConfiguracion(
        "nominados_requeridos",
        "Un rubro aleatorio necesita un máximo de nominados por comparsa, cupo colectivo o por edición.",
      );
    }
    const puestosPremiados = datos.puestosPremiados === undefined || datos.puestosPremiados === null
      ? 1
      : entero(
          datos.puestosPremiados,
          "puestos_premiados_invalidos",
          "Los puestos premiados deben ser un entero entre 1 y 10.",
        );
    if (puestosPremiados > 10) {
      throw new ErrorConfiguracion(
        "puestos_premiados_invalidos",
        "Los puestos premiados deben ser un entero entre 1 y 10.",
      );
    }
    return {
      codigo: textoObligatorio(datos.codigo, "codigo_invalido", "El código es obligatorio."),
      nombre: normalizarNombre(datos.nombre),
      tipo_sujeto: tipoSujeto,
      evaluable: booleanoOpcional(datos.evaluable, true, "evaluable_invalido"),
      suma_a_comparsa: aporte,
      modalidad_calculo: modalidad,
      reina_infantil: reinaInfantil,
      tipo_rubro: tipoRubro,
      nominados_maximos: nominadosMaximos,
      nominados_maximos_por_comparsa: nominadosMaximosPorComparsa,
      cupo_colectivo_por_comparsa: cupoColectivoPorComparsa,
      permite_no_presentado: booleanoOpcional(datos.permiteNoPresentado, true, "permite_no_presentado_invalido"),
      orden: entero(datos.orden, "orden_invalido", "El orden debe ser un entero positivo."),
      categoria_id: categoriaId,
      padre_id: padreId,
      puestos_premiados: puestosPremiados,
    };
  },
};

// Categoría del reglamento: agrupa rubros de la misma versión. Cuando es infantil,
// sus rubros y subrubros no pueden sumar al puntaje general de comparsa.
const categoria = {
  tabla: "categoria_rubro",
  nombre: "categoría",
  noEncontrado: "categoria_inexistente",
  seleccion: "t.id, t.nombre, t.orden, t.es_infantil",
  aDominio: (fila) => ({
    id: fila.id,
    nombre: fila.nombre,
    orden: fila.orden,
    esInfantil: Boolean(fila.es_infantil),
  }),
  normalizar: (datos) => ({
    nombre: normalizarNombre(datos.nombre),
    orden: entero(datos.orden, "orden_invalido", "El orden debe ser un entero positivo."),
    es_infantil: booleanoOpcional(datos.esInfantil, false, "es_infantil_invalido"),
  }),
};

const requisito = {
  tabla: "requisito_version",
  nombre: "requisito",
  noEncontrado: "requisito_inexistente",
  seleccion: "t.id, t.codigo, t.nombre, t.cantidad_minima, t.puede_puntuar, t.orden",
  aDominio: (fila) => ({
    id: fila.id,
    codigo: fila.codigo,
    nombre: fila.nombre,
    cantidadMinima: fila.cantidad_minima,
    puedePuntuar: fila.puede_puntuar,
    orden: fila.orden,
  }),
  normalizar: (datos) => ({
    codigo: textoObligatorio(datos.codigo, "codigo_invalido", "El código es obligatorio."),
    nombre: normalizarNombre(datos.nombre),
    cantidad_minima: entero(datos.cantidadMinima, "cantidad_minima_invalida", "La cantidad mínima debe ser un entero positivo."),
    puede_puntuar: booleanoOpcional(datos.puedePuntuar, false, "puede_puntuar_invalido"),
    orden: entero(datos.orden, "orden_invalido", "El orden debe ser un entero positivo."),
  }),
};

const premio = {
  tabla: "premio_version",
  nombre: "premio",
  noEncontrado: "premio_inexistente",
  seleccion: "t.id, t.nombre, t.modalidad, t.orden",
  aDominio: (fila) => ({ id: fila.id, nombre: fila.nombre, modalidad: fila.modalidad, orden: fila.orden }),
  normalizar: (datos) => {
    if (!modalidadesDePremio.has(datos.modalidad)) {
      throw new ErrorConfiguracion("modalidad_invalida", "La modalidad debe ser INDIVIDUAL o GRUPAL.");
    }
    return {
      nombre: normalizarNombre(datos.nombre),
      modalidad: datos.modalidad,
      orden: entero(datos.orden, "orden_invalido", "El orden debe ser un entero positivo."),
    };
  },
};

// Columnas y marcadores $n de una fila; `desde` salta los parámetros ya usados por la consulta.
function asignacionesDe(valores, desde = 1) {
  const columnas = Object.keys(valores);
  return {
    columnas,
    marcadores: columnas.map((_, indice) => `$${indice + desde}`),
    asignaciones: columnas.map((columna, indice) => `${columna} = $${indice + desde}`),
    valores: columnas.map((columna) => valores[columna]),
  };
}

async function leerElemento(client, entidad, id) {
  const { rows } = await client.query(
    `SELECT ${entidad.seleccion} FROM ${entidad.tabla} t WHERE t.id = $1`,
    [id],
  );
  return rows[0] ? entidad.aDominio(rows[0]) : null;
}

export async function listarElementos(pool, { edicionId, versionId, entidad }) {
  await exigirEdicion(pool, edicionId);
  await exigirVersion(pool, edicionId, versionId);
  const { rows } = await pool.query(
    `SELECT ${entidad.seleccion} FROM ${entidad.tabla} t
      WHERE t.version_id = $1 AND t.edicion_id = $2
      ORDER BY t.orden`,
    [versionId, edicionId],
  );
  return { items: rows.map(entidad.aDominio) };
}

async function esRubroInfantilEnVersion(client, { edicionId, versionId, categoriaId, padreId, reinaInfantil }) {
  if (reinaInfantil) return true;
  if (categoriaId) {
    const { rows: [cat] } = await client.query(
      "SELECT es_infantil FROM categoria_rubro WHERE id = $1 AND version_id = $2 AND edicion_id = $3",
      [categoriaId, versionId, edicionId],
    );
    if (cat?.es_infantil) return true;
  }
  if (!padreId) return false;
  const { rows: [ancestro] } = await client.query(
    `WITH RECURSIVE ancestros AS (
       SELECT rv.id, rv.padre_id, rv.reina_infantil, rv.categoria_id
         FROM rubro_version rv
        WHERE rv.id = $1 AND rv.version_id = $2 AND rv.edicion_id = $3
       UNION
       SELECT p.id, p.padre_id, p.reina_infantil, p.categoria_id
         FROM rubro_version p
         JOIN ancestros a ON a.padre_id = p.id
        WHERE p.version_id = $2 AND p.edicion_id = $3
     )
     SELECT EXISTS (
       SELECT 1
         FROM ancestros a
         LEFT JOIN categoria_rubro c ON c.id = a.categoria_id
        WHERE a.reina_infantil OR COALESCE(c.es_infantil, false)
     ) AS infantil`,
    [padreId, versionId, edicionId],
  );
  return Boolean(ancestro?.infantil);
}

async function aplicarReglasInfantiles(client, { edicionId, versionId, valores, datos, rubroId = null }) {
  const infantil = await esRubroInfantilEnVersion(client, {
    edicionId,
    versionId,
    categoriaId: valores.categoria_id,
    padreId: valores.padre_id,
    reinaInfantil: valores.reina_infantil,
  });
  if (!infantil) return;
  if (datos?.sumaAComparsa === true) {
    throw new ErrorConfiguracion(
      "rubro_infantil_invalido",
      "Los rubros infantiles no pueden sumar al puntaje general de comparsa.",
    );
  }
  if (datos?.modalidadCalculo === "FIJO_GENERAL" || valores.modalidad_calculo === "FIJO_GENERAL") {
    throw new ErrorConfiguracion(
      "rubro_infantil_invalido",
      "Los rubros infantiles no pueden usar modalidad fijo general porque no suman a comparsa.",
    );
  }
  valores.suma_a_comparsa = false;
  if (rubroId) {
    const { rowCount: hijosFijosGenerales } = await client.query(
      `WITH RECURSIVE descendientes AS (
         SELECT id, modalidad_calculo FROM rubro_version WHERE padre_id = $1
         UNION
         SELECT h.id, h.modalidad_calculo FROM rubro_version h JOIN descendientes d ON h.padre_id = d.id
       )
       SELECT 1 FROM descendientes WHERE modalidad_calculo = 'FIJO_GENERAL' LIMIT 1`,
      [rubroId],
    );
    if (hijosFijosGenerales > 0) {
      throw new ErrorConfiguracion(
        "rubro_infantil_invalido",
        "Los rubros infantiles no pueden tener descendientes con modalidad fijo general.",
      );
    }
    await client.query(
      `WITH RECURSIVE descendientes AS (
         SELECT id FROM rubro_version WHERE padre_id = $1
         UNION
         SELECT h.id FROM rubro_version h JOIN descendientes d ON h.padre_id = d.id
       )
       UPDATE rubro_version
          SET suma_a_comparsa = false
        WHERE id IN (SELECT id FROM descendientes) AND suma_a_comparsa = true`,
      [rubroId],
    );
  }
}

export async function crearElemento(pool, { edicionId, versionId, entidad, actorId, datos }) {
  const valores = entidad.normalizar(datos ?? {});
  return transaccion(pool, async (client) => {
    await exigirVersion(client, edicionId, versionId);
    if (entidad === rubro) {
      await aplicarReglasInfantiles(client, { edicionId, versionId, valores, datos });
    }
    const { columnas, marcadores, valores: lista } = asignacionesDe(valores, 3);
    const { rows: [fila] } = await client.query(
      `INSERT INTO ${entidad.tabla} (edicion_id, version_id, ${columnas.join(", ")})
       VALUES ($1, $2, ${marcadores.join(", ")})
       RETURNING id`,
      [edicionId, versionId, ...lista],
    );
    await registrarAuditoria(client, {
      actorId,
      edicionId,
      operacion: `${entidad.nombre}_creado`,
      entidadTipo: entidad.tabla,
      entidadId: fila.id,
    });
    return leerElemento(client, entidad, fila.id);
  });
}

export async function actualizarElemento(pool, { edicionId, versionId, elementoId, entidad, actorId, datos }) {
  if (Object.keys(datos ?? {}).length === 0) {
    throw new ErrorConfiguracion("sin_cambios", "No se recibió ningún campo para actualizar.");
  }
  return transaccion(pool, async (client) => {
    await exigirVersion(client, edicionId, versionId);
    const actual = await leerElemento(client, entidad, elementoId);
    if (actual === null) {
      throw new ErrorConfiguracion(entidad.noEncontrado, `El ${entidad.nombre} no existe en la versión.`);
    }
    const valores = entidad.normalizar({ ...actual, ...datos });
    if (entidad === rubro) {
      await aplicarReglasInfantiles(client, { edicionId, versionId, valores, datos, rubroId: elementoId });
    }
    if (entidad === categoria && valores.es_infantil && !actual.esInfantil) {
      const { rowCount: incompatibles } = await client.query(
        `WITH RECURSIVE arbol AS (
           SELECT id, suma_a_comparsa, modalidad_calculo
             FROM rubro_version
            WHERE categoria_id = $1 AND version_id = $2 AND edicion_id = $3
           UNION
           SELECT h.id, h.suma_a_comparsa, h.modalidad_calculo
             FROM rubro_version h
             JOIN arbol a ON h.padre_id = a.id
            WHERE h.version_id = $2 AND h.edicion_id = $3
         )
         SELECT 1
           FROM arbol
          WHERE suma_a_comparsa OR modalidad_calculo = 'FIJO_GENERAL'
          LIMIT 1`,
        [elementoId, versionId, edicionId],
      );
      if (incompatibles > 0) {
        throw new ErrorConfiguracion(
          "categoria_infantil_con_rubros_incompatibles",
          "La categoría tiene rubros configurados para sumar a comparsa o con modalidad fijo general. Ajustalos antes de marcarla como infantil.",
        );
      }
    }
    const { asignaciones, valores: lista } = asignacionesDe(valores);
    await client.query(
      `UPDATE ${entidad.tabla} SET ${asignaciones.join(", ")}
        WHERE id = $${lista.length + 1} AND version_id = $${lista.length + 2} AND edicion_id = $${lista.length + 3}`,
      [...lista, elementoId, versionId, edicionId],
    );
    await registrarAuditoria(client, {
      actorId,
      edicionId,
      operacion: `${entidad.nombre}_actualizado`,
      entidadTipo: entidad.tabla,
      entidadId: elementoId,
    });
    return leerElemento(client, entidad, elementoId);
  });
}

export async function eliminarElemento(pool, { edicionId, versionId, elementoId, entidad, actorId }) {
  await transaccion(pool, async (client) => {
    await exigirVersion(client, edicionId, versionId);
    const { rowCount } = await client.query(
      `DELETE FROM ${entidad.tabla} WHERE id = $1 AND version_id = $2 AND edicion_id = $3`,
      [elementoId, versionId, edicionId],
    );
    if (rowCount === 0) {
      throw new ErrorConfiguracion(entidad.noEncontrado, `El ${entidad.nombre} no existe en la versión.`);
    }
    await registrarAuditoria(client, {
      actorId,
      operacion: `${entidad.nombre}_eliminado`,
      edicionId,
      entidadTipo: entidad.tabla,
      entidadId: elementoId,
    });
  }, { esBorrado: true });
}

// Reemplaza las especialidades que evalúan un rubro. Solo acepta especialidades de la misma edición.
export async function guardarEspecialidadesDeRubro(pool, { edicionId, versionId, rubroId, actorId, especialidadIds }) {
  if (!Array.isArray(especialidadIds)) {
    throw new ErrorConfiguracion("especialidades_invalidas", "Las especialidades deben enviarse como lista.");
  }
  const ids = especialidadIds.map((id) => (typeof id === "string" ? id.trim() : ""));
  if (ids.some((id) => !patronUuid.test(id))) {
    throw new ErrorConfiguracion("especialidades_invalidas", "Cada especialidad debe ser un identificador válido.");
  }
  if (new Set(ids).size !== ids.length) {
    throw new ErrorConfiguracion("especialidades_duplicadas", "Una especialidad aparece más de una vez.");
  }

  return transaccion(pool, async (client) => {
    // Serializa reemplazos y publicación, incluso si la selección no cambia.
    const { rows: [version] } = await client.query(
      "SELECT estado FROM version_reglamento WHERE id = $1 AND edicion_id = $2 FOR UPDATE",
      [versionId, edicionId],
    );
    if (!version) {
      throw new ErrorConfiguracion("version_inexistente", "La versión no existe en la edición.");
    }
    if (version.estado !== "BORRADOR") {
      throw new ErrorConfiguracion("version_no_borrador", "La versión ya no está en borrador y no admite cambios.");
    }
    const { rows: existentes } = await client.query(
      "SELECT id FROM rubro_version WHERE id = $1 AND version_id = $2 AND edicion_id = $3 FOR UPDATE",
      [rubroId, versionId, edicionId],
    );
    if (existentes.length === 0) {
      throw new ErrorConfiguracion("rubro_inexistente", "El rubro no existe en la versión.");
    }
    if (ids.length > 0) {
      const { rowCount: tieneHijos } = await client.query(
        "SELECT 1 FROM rubro_version WHERE padre_id = $1 LIMIT 1",
        [rubroId],
      );
      if (tieneHijos > 0) {
        throw new ErrorConfiguracion("rubro_con_subitems", "Un rubro con sub-rubros no recibe especialidades directas.");
      }
    }
    // Conserva los vínculos que siguen seleccionados: pueden tener filas de planilla.
    await client.query(
      "DELETE FROM rubro_especialidad WHERE rubro_version_id = $1 AND NOT (especialidad_id = ANY($2::uuid[]))",
      [rubroId, ids],
    );
    for (const especialidadId of ids) {
      await client.query(
        `INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (rubro_version_id, especialidad_id) DO NOTHING`,
        [rubroId, especialidadId, edicionId],
      );
    }
    await registrarAuditoria(client, {
      actorId,
      edicionId,
      operacion: "rubro_especialidades_guardadas",
      entidadTipo: "rubro_version",
      entidadId: rubroId,
    });
    return leerElemento(client, rubro, rubroId);
  });
}

// Reordena todos los rubros de una versión en una sola transacción. La restricción de orden
// es diferible, así que se pueden intercambiar posiciones sin chocar con una posición ocupada.
export async function reordenarRubros(pool, { edicionId, versionId, actorId, items }) {
  if (!Array.isArray(items)) {
    throw new ErrorConfiguracion("orden_invalido", "El orden debe enviarse como lista de rubros.");
  }
  const normalizados = items.map((item) => ({
    rubroId: typeof item?.rubroId === "string" ? item.rubroId.trim() : "",
    orden: entero(item?.orden, "orden_invalido", "El orden debe ser un entero positivo."),
  }));
  if (normalizados.some((item) => !patronUuid.test(item.rubroId))) {
    throw new ErrorConfiguracion("orden_invalido", "Cada posición necesita un rubro válido.");
  }
  if (new Set(normalizados.map((item) => item.rubroId)).size !== normalizados.length) {
    throw new ErrorConfiguracion("rubros_duplicados", "Un rubro aparece más de una vez en el orden.");
  }
  if (new Set(normalizados.map((item) => item.orden)).size !== normalizados.length) {
    throw new ErrorConfiguracion("orden_existente", "Dos rubros no pueden ocupar la misma posición.");
  }

  return transaccion(pool, async (client) => {
    await exigirVersion(client, edicionId, versionId);
    await client.query("SET CONSTRAINTS rubro_version_orden_uk DEFERRED");
    for (const item of normalizados) {
      const { rowCount } = await client.query(
        `UPDATE rubro_version SET orden = $1
          WHERE id = $2 AND version_id = $3 AND edicion_id = $4`,
        [item.orden, item.rubroId, versionId, edicionId],
      );
      if (rowCount === 0) {
        throw new ErrorConfiguracion("rubro_inexistente", "Un rubro no existe en la versión.");
      }
    }
    await registrarAuditoria(client, {
      actorId,
      edicionId,
      operacion: "rubros_reordenados",
      entidadTipo: "rubro_version",
      entidadId: versionId,
    });
    const { rows } = await client.query(
      `SELECT ${rubro.seleccion} FROM rubro_version t
        WHERE t.version_id = $1 AND t.edicion_id = $2
        ORDER BY t.orden`,
      [versionId, edicionId],
    );
    return { items: rows.map(rubro.aDominio) };
  });
}

// La escala es una sola por versión: se crea o se reemplaza.
export async function guardarEscala(pool, { edicionId, versionId, actorId, datos }) {
  const minimo = entero(datos?.minimo, "escala_invalida", "El mínimo debe ser un entero de al menos 1.");
  const maximo = entero(datos?.maximo, "escala_invalida", "El máximo debe ser un entero de al menos 1.");
  if (minimo !== 1 || maximo !== 5) {
    throw new ErrorConfiguracion("escala_invalida", "La escala para 2027 es de 1 a 5.");
  }

  return transaccion(pool, async (client) => {
    await exigirVersion(client, edicionId, versionId);
    await client.query(
      `INSERT INTO escala_puntaje_version (version_id, edicion_id, minimo, maximo)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (version_id) DO UPDATE SET minimo = EXCLUDED.minimo, maximo = EXCLUDED.maximo`,
      [versionId, edicionId, minimo, maximo],
    );
    await registrarAuditoria(client, {
      actorId,
      edicionId,
      operacion: "escala_guardada",
      entidadTipo: "escala_puntaje_version",
      entidadId: versionId,
    });
    return { minimo, maximo };
  });
}

export async function leerEscala(pool, { edicionId, versionId }) {
  await exigirEdicion(pool, edicionId);
  await exigirVersion(pool, edicionId, versionId);
  const { rows } = await pool.query(
    "SELECT minimo, maximo FROM escala_puntaje_version WHERE version_id = $1 AND edicion_id = $2",
    [versionId, edicionId],
  );
  return rows[0] ? { minimo: rows[0].minimo, maximo: rows[0].maximo } : null;
}

export const entidadesDeReglamento = { rubro, requisito, premio, categoria };
