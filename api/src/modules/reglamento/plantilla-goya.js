// Plantilla Goya: precarga EDITABLE de un reglamento en BORRADOR, con datos tomados del
// reglamento aportado y del Excel de premiaciones. No fija reglas reglamentarias definitivas:
// los rubros «A revisar» quedan pendientes de decisión del administrador antes de publicar.

import { ErrorConfiguracion, exigirEdicion, normalizarNombre } from "../ediciones/configuracion-edicion.js";
import { registrarAuditoria } from "../../shared/auditoria.js";
import { traducirErrorReglamento } from "./reglamento-borrador.js";

export const FUENTE_GOYA = "GOYA_BASE_V1";
export const CATEGORIA_GENERALES = "Rubros generales";
export const CATEGORIA_PREMIACIONES = "Premiaciones individuales";
export const CATEGORIA_REVISION = "A revisar";
export const CODIGO_ADVERTENCIA_REVISION = "plantilla_goya_pendiente_revision";

// R10: los nombres oficiales 2027 se fijan al cargar la edición; aquí son solo provisionales.
export const ESPECIALIDADES_POR_DEFECTO = [
  { nombre: "Coreografía", codigo: "GOYA_CORE", orden: 1 },
  { nombre: "Vestuario", codigo: "GOYA_VEST", orden: 2 },
  { nombre: "Música", codigo: "GOYA_MUSI", orden: 3 },
];

const hijo = (codigo, nombre, tipoSujeto) => ({ codigo, nombre, tipoSujeto });

// Columnas con nota en NOCHE 1. Las demás hojas usan la especialidad del bloque.
const todas = ["Coreografía", "Vestuario", "Música"];
const especialidadesPorHoja = {
  vestuario_coherencia_tematica: todas,
  comision_de_frente: ["Coreografía", "Vestuario"],
  evolucion_de_grupos: ["Coreografía", "Vestuario"],
  animacion: todas,
  carro_alegorico_diseno_creatividad: ["Vestuario"],
  carro_alegorico_realizacion_acabados: ["Coreografía", "Vestuario"],
  carro_alegorico_impacto_visual: ["Coreografía", "Música"],
  carroza_reina_diseno_creatividad: ["Vestuario"],
  carroza_reina_realizacion_acabados: ["Coreografía", "Vestuario"],
  carroza_reina_impacto_visual: ["Coreografía", "Música"],
  tema_inedito_letra: todas,
  bateria_vestuario: ["Vestuario"],
  bateria_formacion_y_desplazamiento: ["Coreografía"],
};
export const CATALOGO_GOYA = {
  categorias: [
    { nombre: CATEGORIA_GENERALES, orden: 1 },
    { nombre: CATEGORIA_PREMIACIONES, orden: 2 },
    { nombre: CATEGORIA_REVISION, orden: 3 },
  ],
  rubrosGenerales: [
    {
      codigo: "vestuario", nombre: "Vestuario", tipoSujeto: "COMPARSA", especialidad: "Vestuario",
      subrubros: [
        hijo("vestuario_diseno_general", "Diseño General", "COMPARSA"),
        hijo("vestuario_realizacion_general", "Realización General", "COMPARSA"),
        hijo("vestuario_coherencia_tematica", "Coherencia Temática", "COMPARSA"),
      ],
    },
    {
      codigo: "coreografia", nombre: "Coreografía", tipoSujeto: "COMPARSA", especialidad: "Coreografía",
      subrubros: [
        hijo("coreografia_general", "Coreografía General", "COMPARSA"),
        hijo("comision_de_frente", "Comisión de Frente", "COMPARSA"),
        hijo("evolucion_de_grupos", "Evolución de grupos", "COMPARSA"),
      ],
    },
    {
      codigo: "musica", nombre: "Música", tipoSujeto: "COMPARSA", especialidad: "Música",
      subrubros: [
        hijo("interpretacion", "Interpretación", "COMPARSA"),
        hijo("animacion", "Animación", "COMPARSA"),
        hijo("originalidad", "Originalidad", "COMPARSA"),
      ],
    },
    {
      codigo: "carro_alegorico", nombre: "Carro Alegórico", tipoSujeto: "CARRO", especialidad: "Coreografía",
      subrubros: [
        hijo("carro_alegorico_diseno_creatividad", "Diseño y creatividad", "CARRO"),
        hijo("carro_alegorico_realizacion_acabados", "Realización y Acabados", "CARRO"),
        hijo("carro_alegorico_impacto_visual", "Impacto Visual", "CARRO"),
      ],
    },
    {
      codigo: "carroza_reina", nombre: "Carroza de Reina", tipoSujeto: "CARROZA_REINA", especialidad: "Coreografía",
      subrubros: [
        hijo("carroza_reina_diseno_creatividad", "Diseño y creatividad", "CARROZA_REINA"),
        hijo("carroza_reina_realizacion_acabados", "Realización y Acabados", "CARROZA_REINA"),
        hijo("carroza_reina_impacto_visual", "Impacto Visual", "CARROZA_REINA"),
      ],
    },
    {
      codigo: "tema_inedito", nombre: "Tema Inédito", tipoSujeto: "TEMA_INEDITO", especialidad: "Música",
      subrubros: [
        hijo("tema_inedito_letra", "Letra", "TEMA_INEDITO"),
        hijo("tema_inedito_melodia", "Melodía", "TEMA_INEDITO"),
        hijo("tema_inedito_originalidad", "Originalidad", "TEMA_INEDITO"),
      ],
    },
    {
      codigo: "bateria", nombre: "Batería", tipoSujeto: "BATERIA", especialidad: "Música",
      subrubros: [
        hijo("bateria_armonia", "Armonía", "BATERIA"),
        hijo("bateria_ecualizacion", "Ecualización", "BATERIA"),
        hijo("bateria_ritmos_y_cortes", "Ritmos y Cortes", "BATERIA"),
        hijo("bateria_vestuario", "Vestuario", "BATERIA"),
        hijo("bateria_formacion_y_desplazamiento", "Formación y Desplazamiento", "BATERIA"),
      ],
    },
    {
      codigo: "puesta_en_escena", nombre: "Puesta en Escena", tipoSujeto: "COMPARSA", especialidad: "Coreografía",
      subrubros: [],
    },
  ],
  premiaciones: [
    { codigo: "reina_de_comparsa", nombre: "Reina de comparsa", tipoSujeto: "PERSONA" },
    { codigo: "reina_del_carnaval", nombre: "Reina del carnaval", tipoSujeto: "PERSONA", puestosPremiados: 3 },
    { codigo: "rey_del_carnaval", nombre: "Rey del carnaval", tipoSujeto: "PERSONA" },
    { codigo: "anunciadora", nombre: "Anunciadora", tipoSujeto: "PERSONA" },
    { codigo: "embajadora", nombre: "Embajadora", tipoSujeto: "PERSONA" },
    { codigo: "bastonera_mayor", nombre: "Bastonera Mayor", tipoSujeto: "PERSONA" },
    { codigo: "bastonera_de_bateria", nombre: "Bastonera de batería", tipoSujeto: "PERSONA" },
    { codigo: "presentador", nombre: "Presentador", tipoSujeto: "PERSONA" },
    { codigo: "maestro_de_sala_y_portabandera", nombre: "Maestro de sala y portabandera", tipoSujeto: "PAREJA" },
    { codigo: "cordoneras", nombre: "Cordoneras", tipoSujeto: "PAREJA" },
    { codigo: "portaestandarte", nombre: "Portaestandarte", tipoSujeto: "PERSONA" },
    { codigo: "cordoneras_de_bateria", nombre: "Cordoneras de batería", tipoSujeto: "PAREJA" },
    { codigo: "portaestandarte_de_bateria", nombre: "Portaestandarte de batería", tipoSujeto: "PERSONA" },
    { codigo: "espiritu_del_carnaval", nombre: "Espíritu del carnaval", tipoSujeto: "PERSONA" },
    { codigo: "mejor_bailarin", nombre: "Mejor bailarín", tipoSujeto: "PERSONA" },
    { codigo: "mejor_bailarina", nombre: "Mejor bailarina", tipoSujeto: "PERSONA" },
    { codigo: "miss_simpatia", nombre: "Miss simpatía", tipoSujeto: "PERSONA" },
    { codigo: "miss_elegancia", nombre: "Miss elegancia", tipoSujeto: "PERSONA" },
    { codigo: "pareja_de_baile", nombre: "Pareja de baile", tipoSujeto: "PAREJA" },
    { codigo: "mejor_traje_femenino", nombre: "Mejor traje femenino", tipoSujeto: "TRAJE" },
    { codigo: "mejor_traje_masculino", nombre: "Mejor traje masculino", tipoSujeto: "TRAJE" },
    { codigo: "mejor_grupo", nombre: "Mejor grupo", tipoSujeto: "GRUPO" },
  ],
  // Nueve rubros del reglamento aportado que no figuran en el Excel. Valores PROVISIONALES:
  // ALEATORIO con cupo 4 y sin suma a comparsa; no se adjudica nada automáticamente.
  adicionales: [
    { codigo: "mejor_comision_de_frente_del_carnaval", nombre: "Mejor Comisión de Frente del Carnaval", tipoSujeto: "COMPARSA" },
    { codigo: "mejor_coreografia_de_comparsa", nombre: "Mejor Coreografía de Comparsa", tipoSujeto: "COMPARSA" },
    { codigo: "mejor_diseno_e_interpretacion_de_comparsa", nombre: "Mejor Diseño e Interpretación de Comparsa", tipoSujeto: "COMPARSA" },
    { codigo: "mejor_carro_alegorico", nombre: "Mejor Carro Alegórico", tipoSujeto: "CARRO" },
    { codigo: "mejor_carroza_de_la_reina", nombre: "Mejor Carroza de la Reina", tipoSujeto: "CARROZA_REINA" },
    { codigo: "mejor_bateria_de_carnaval", nombre: "Mejor Batería de Carnaval", tipoSujeto: "BATERIA" },
    { codigo: "mejor_tema_inedito_del_carnaval", nombre: "Mejor Tema Inédito del Carnaval", tipoSujeto: "TEMA_INEDITO" },
    { codigo: "mejor_grupo_musical_en_vivo_del_carnaval", nombre: "Mejor Grupo Musical en Vivo del Carnaval", tipoSujeto: "BANDA_MUSICAL" },
    { codigo: "rubro_aleatorio", nombre: "Rubro Aleatorio", tipoSujeto: "COMPARSA" },
  ],
};

export function resumenPlantillaGoya() {
  return {
    categorias: CATALOGO_GOYA.categorias.length,
    rubrosGenerales: CATALOGO_GOYA.rubrosGenerales.length,
    subrubros: CATALOGO_GOYA.rubrosGenerales.reduce((total, rubro) => total + rubro.subrubros.length, 0),
    premiaciones: CATALOGO_GOYA.premiaciones.reduce((total, r) => total + (r.puestosPremiados ?? 1), 0),
    adicionales: CATALOGO_GOYA.adicionales.length,
    especialidades: new Set(CATALOGO_GOYA.rubrosGenerales.map((rubro) => rubro.especialidad)).size,
  };
}

function codigoObligatorio(valor) {
  const limpio = typeof valor === "string" ? valor.trim() : "";
  if (limpio === "") {
    throw new ErrorConfiguracion("codigo_invalido", "El código es obligatorio.");
  }
  return limpio;
}

async function insertarCategorias(client, edicionId, versionId) {
  const ids = new Map();
  for (const categoria of CATALOGO_GOYA.categorias) {
    const { rows: [fila] } = await client.query(
      `INSERT INTO categoria_rubro (edicion_id, version_id, nombre, orden)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [edicionId, versionId, normalizarNombre(categoria.nombre), categoria.orden],
    );
    ids.set(categoria.nombre, fila.id);
  }
  return ids;
}

// Orden global correlativo: la versión exige que el orden de rubros sea único, incluidos los hijos.
function filasDeRubros(categorias) {
  const filas = [];
  const agregar = (rubro, categoria, padreCodigo, opciones = {}) => {
    filas.push({
      codigo: codigoObligatorio(rubro.codigo),
      nombre: normalizarNombre(rubro.nombre),
      tipoSujeto: rubro.tipoSujeto,
      categoriaId: categorias.get(categoria),
      padreCodigo,
      modalidadCalculo: opciones.modalidadCalculo ?? null,
      tipoRubro: opciones.tipoRubro ?? null,
      sumaAComparsa: opciones.sumaAComparsa ?? true,
      nominadosMaximos: opciones.nominadosMaximos ?? null,
      nominadosMaximosPorComparsa: opciones.nominadosMaximosPorComparsa ?? null,
      puestosPremiados: opciones.puestosPremiados ?? 1,
      especialidades: rubro.subrubros?.length ? [] : especialidadesPorHoja[rubro.codigo]
        ?? [rubro.especialidad ?? "Coreografía"],
    });
  };

  for (const raiz of CATALOGO_GOYA.rubrosGenerales) {
    agregar(raiz, CATEGORIA_GENERALES, null, { modalidadCalculo: "FIJO_GENERAL" });
    for (const hijoDeRaiz of raiz.subrubros) {
      agregar(
        { ...hijoDeRaiz, especialidad: raiz.especialidad },
        CATEGORIA_GENERALES,
        raiz.codigo,
      );
    }
  }
  for (const premio of CATALOGO_GOYA.premiaciones) {
    agregar(premio, CATEGORIA_PREMIACIONES, null, {
      modalidadCalculo: "ALEATORIO",
      tipoRubro: "ALEATORIO",
      sumaAComparsa: false,
      nominadosMaximosPorComparsa: 1,
      puestosPremiados: premio.puestosPremiados ?? 1,
    });
  }
  for (const adicional of CATALOGO_GOYA.adicionales) {
    agregar(adicional, CATEGORIA_REVISION, null, {
      modalidadCalculo: "ALEATORIO",
      tipoRubro: "ALEATORIO",
      sumaAComparsa: false,
      nominadosMaximos: 4,
    });
  }
  return filas;
}

async function insertarRubros(client, edicionId, versionId, categorias) {
  const idsPorCodigo = new Map();
  const filas = filasDeRubros(categorias);
  for (const [indice, fila] of filas.entries()) {
    const padreId = fila.padreCodigo ? idsPorCodigo.get(fila.padreCodigo) : null;
    if (fila.padreCodigo && !padreId) {
      throw new ErrorConfiguracion("rubro_padre_invalido", "El rubro padre de la plantilla no existe.");
    }
    const { rows: [insertado] } = await client.query(
      `INSERT INTO rubro_version (
         edicion_id, version_id, codigo, nombre, tipo_sujeto, evaluable, suma_a_comparsa,
         tipo_rubro, nominados_maximos, nominados_maximos_por_comparsa, permite_no_presentado,
         orden, categoria_id, padre_id, puestos_premiados, modalidad_calculo
       ) VALUES ($1, $2, $3, $4, $5, true, $6, $7, $8, $9, true, $10, $11, $12, $13, $14)
       RETURNING id`,
      [
        edicionId, versionId, fila.codigo, fila.nombre, fila.tipoSujeto, fila.sumaAComparsa,
        fila.tipoRubro, fila.nominadosMaximos, fila.nominadosMaximosPorComparsa, indice + 1,
        fila.categoriaId, padreId, fila.puestosPremiados, fila.modalidadCalculo,
      ],
    );
    idsPorCodigo.set(fila.codigo, insertado.id);
  }
  return { idsPorCodigo, filas };
}

async function asegurarEscala(client, edicionId, versionId) {
  const { rowCount } = await client.query(
    "SELECT 1 FROM escala_puntaje_version WHERE version_id = $1 AND edicion_id = $2",
    [versionId, edicionId],
  );
  if (rowCount === 0) {
    await client.query(
      `INSERT INTO escala_puntaje_version (version_id, edicion_id, minimo, maximo)
       VALUES ($1, $2, 1, 5)`,
      [versionId, edicionId],
    );
  }
}

// Reutiliza especialidades existentes; solo crea las tres por defecto si la edición no tiene ninguna.
async function asegurarEspecialidades(client, edicionId) {
  const { rows: existentes } = await client.query(
    "SELECT id, nombre FROM especialidad WHERE edicion_id = $1 ORDER BY orden, id",
    [edicionId],
  );
  const disponibles = existentes.length > 0 ? existentes : [];
  if (disponibles.length === 0) {
    for (const defecto of ESPECIALIDADES_POR_DEFECTO) {
      const { rows: [creada] } = await client.query(
        `INSERT INTO especialidad (edicion_id, nombre, codigo, orden)
         VALUES ($1, $2, $3, $4) RETURNING id, nombre`,
        [edicionId, defecto.nombre, defecto.codigo, defecto.orden],
      );
      disponibles.push(creada);
    }
  }
  const porNombre = new Map(disponibles.map((item) => [item.nombre, item.id]));
  const primera = disponibles[0]?.id;
  return (nombre) => porNombre.get(nombre) ?? primera;
}

async function asociarEspecialidades(client, edicionId, { idsPorCodigo, filas }, resolverEspecialidad) {
  for (const fila of filas) {
    if (!fila.especialidades.length) continue;
    await client.query(
      `INSERT INTO rubro_especialidad (rubro_version_id, especialidad_id, edicion_id)
       SELECT $1, unnest($2::uuid[]), $3
       ON CONFLICT (rubro_version_id, especialidad_id) DO NOTHING`,
      [idsPorCodigo.get(fila.codigo), fila.especialidades.map(resolverEspecialidad), edicionId],
    );
  }
}

// Aplica la plantilla en una única transacción. La versión se bloquea para serializar reintentos
// concurrentes; la idempotencia se decide por `fuente`, no por marcas de tiempo.
export async function aplicarPlantillaGoya(pool, { edicionId, versionId, actorId }) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await exigirEdicion(client, edicionId);
    const { rows: [version] } = await client.query(
      "SELECT id, estado, fuente FROM version_reglamento WHERE id = $1 AND edicion_id = $2 FOR UPDATE",
      [versionId, edicionId],
    );
    if (!version) {
      throw new ErrorConfiguracion("version_inexistente", "La versión no existe en la edición.");
    }
    if (version.estado !== "BORRADOR") {
      throw new ErrorConfiguracion("version_no_borrador", "La versión ya no está en borrador y no admite cambios.");
    }

    const resumen = resumenPlantillaGoya();
    if (version.fuente === FUENTE_GOYA) {
      const { rows: [conteo] } = await client.query(
        `SELECT count(DISTINCT re.especialidad_id)::int AS total FROM rubro_especialidad re
          JOIN rubro_version r ON r.id = re.rubro_version_id WHERE r.version_id = $1`, [versionId],
      );
      resumen.especialidades = conteo.total;
      await client.query("COMMIT");
      return { aplicada: false, razon: "ya_aplicada", resumen };
    }

    const { rowCount } = await client.query(
      `SELECT 1 FROM rubro_version WHERE version_id = $1
       UNION ALL SELECT 1 FROM categoria_rubro WHERE version_id = $1 LIMIT 1`, [versionId],
    );
    if (rowCount) throw new ErrorConfiguracion("plantilla_no_vacia", "La plantilla necesita un borrador sin categorías ni rubros.");
    const categorias = await insertarCategorias(client, edicionId, versionId);
    const rubros = await insertarRubros(client, edicionId, versionId, categorias);
    await asegurarEscala(client, edicionId, versionId);
    const resolverEspecialidad = await asegurarEspecialidades(client, edicionId);
    resumen.especialidades = new Set(todas.map(resolverEspecialidad)).size;
    await asociarEspecialidades(client, edicionId, rubros, resolverEspecialidad);

    await client.query(
      "UPDATE version_reglamento SET fuente = $1 WHERE id = $2 AND edicion_id = $3",
      [FUENTE_GOYA, versionId, edicionId],
    );
    await registrarAuditoria(client, {
      actorId,
      edicionId,
      operacion: "plantilla_goya_aplicada",
      entidadTipo: "version_reglamento",
      entidadId: versionId,
    });
    await client.query("COMMIT");
    return { aplicada: true, resumen };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw traducirErrorReglamento(error);
  } finally {
    client.release();
  }
}
