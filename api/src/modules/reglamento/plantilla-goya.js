// Precarga editable del proyecto de reglamento de Goya 2027. No modifica versiones anteriores.

import { ErrorConfiguracion, exigirEdicion, normalizarNombre } from "../../shared/configuracion.js";
import { registrarAuditoria } from "../../shared/auditoria.js";
import { traducirErrorReglamento } from "./reglamento-borrador.js";

export const FUENTE_GOYA = "GOYA_PROYECTO_2027_V1";
export const FUENTE_GOYA_ANTERIOR = "GOYA_BASE_V1";
const CATEGORIA_GENERALES = "Rubros fijos generales";
const CATEGORIA_INDIVIDUALES = "Rubros fijos individuales";
const CATEGORIA_ALEATORIOS = "Rubros aleatorios";
const CATEGORIA_INFANTIL = "Categoría infantil";
export const CATEGORIA_REVISION = "A revisar";
export const CODIGO_ADVERTENCIA_REVISION = "plantilla_goya_pendiente_revision";

// R10: los nombres oficiales 2027 se fijan al cargar la edición; aquí son solo provisionales.
export const ESPECIALIDADES_POR_DEFECTO = [
  { nombre: "Baile", codigo: "GOYA_CORE", orden: 1 },
  { nombre: "Vestuario", codigo: "GOYA_VEST", orden: 2 },
  { nombre: "Batería", codigo: "GOYA_MUSI", orden: 3 },
];

const hijo = (codigo, nombre, tipoSujeto) => ({ codigo, nombre, tipoSujeto });

// Tablas por subrubro del proyecto 2027; fuera de generales, Baile y Vestuario (y Batería en Reina/Rey del Carnaval y Presentador).
const todas = ESPECIALIDADES_POR_DEFECTO.map(e => e.nombre);
const baileYVestuario = ["Baile", "Vestuario"];
const especialidadesPorHoja = {
  vestuario_coherencia_tematica: todas,
  coreografia_comision_de_frente: baileYVestuario,
  puesta_en_escena: baileYVestuario,
  animacion: todas,
  carro_alegorico_diseno_creatividad: ["Vestuario"],
  carro_alegorico_realizacion_acabados: baileYVestuario,
  carro_alegorico_impacto_visual: ["Baile", "Batería"],
  carroza_reina_diseno_creatividad: ["Vestuario"],
  carroza_reina_realizacion_acabados: baileYVestuario,
  carroza_reina_impacto_visual: ["Baile", "Batería"],
  tema_inedito_letra: todas,
  bateria_vestuario: ["Vestuario"],
  bateria_formacion_y_desplazamiento: ["Baile"],
  presentador: todas,
  reina_del_carnaval: todas,
  rey_del_carnaval: todas,
};
export const CATALOGO_GOYA = {
  categorias: [
    { nombre: CATEGORIA_GENERALES, orden: 1, esInfantil: false },
    { nombre: CATEGORIA_INDIVIDUALES, orden: 2, esInfantil: false },
    { nombre: CATEGORIA_ALEATORIOS, orden: 3, esInfantil: false },
    { nombre: CATEGORIA_INFANTIL, orden: 4, esInfantil: true },
  ],
  rubrosGenerales: [
    {
      codigo: "diseno_interpretacion", nombre: "Diseño e Interpretación", tipoSujeto: "COMPARSA", especialidad: "Vestuario",
      subrubros: [
        hijo("vestuario_diseno_general", "Diseño", "COMPARSA"),
        hijo("vestuario_realizacion_general", "Realización de vestuario", "COMPARSA"),
        hijo("vestuario_coherencia_tematica", "Temática", "COMPARSA"),
      ],
    },
    {
      codigo: "carro_alegorico", nombre: "Carro Alegórico", tipoSujeto: "CARRO", especialidad: "Baile",
      subrubros: [
        hijo("carro_alegorico_diseno_creatividad", "Diseño", "CARRO"),
        hijo("carro_alegorico_realizacion_acabados", "Realización y Acabados", "CARRO"),
        hijo("carro_alegorico_impacto_visual", "Impacto Visual", "CARRO"),
      ],
    },
    {
      codigo: "carroza_reina", nombre: "Carroza de Reina", tipoSujeto: "CARROZA_REINA", especialidad: "Baile",
      subrubros: [
        hijo("carroza_reina_diseno_creatividad", "Diseño", "CARROZA_REINA"),
        hijo("carroza_reina_realizacion_acabados", "Realización y Acabados", "CARROZA_REINA"),
        hijo("carroza_reina_impacto_visual", "Impacto Visual", "CARROZA_REINA"),
      ],
    },
    {
      codigo: "coreografia", nombre: "Coreografía", tipoSujeto: "COMPARSA", especialidad: "Baile",
      subrubros: [
        hijo("coreografia_general", "Coreografía general", "COMPARSA"),
        hijo("coreografia_comision_de_frente", "Comisión de Frente", "COMPARSA"),
        hijo("evolucion_de_grupos", "Evolución", "COMPARSA"),
        hijo("puesta_en_escena", "Puesta en escena", "COMPARSA"),
      ],
    },
    {
      codigo: "grupo_musical", nombre: "Grupo Musical", tipoSujeto: "BANDA_MUSICAL", especialidad: "Batería",
      subrubros: [
        hijo("interpretacion", "Interpretación", "BANDA_MUSICAL"),
        hijo("animacion", "Animación", "BANDA_MUSICAL"),
        hijo("originalidad", "Originalidad", "BANDA_MUSICAL"),
      ],
    },
    {
      codigo: "tema_inedito", nombre: "Tema Inédito", tipoSujeto: "TEMA_INEDITO", especialidad: "Batería",
      subrubros: [
        hijo("tema_inedito_letra", "Letra", "TEMA_INEDITO"),
        hijo("tema_inedito_melodia", "Melodía", "TEMA_INEDITO"),
        hijo("tema_inedito_originalidad", "Originalidad", "TEMA_INEDITO"),
      ],
    },
    {
      codigo: "bateria", nombre: "Batería", tipoSujeto: "BATERIA", especialidad: "Batería",
      subrubros: [
        hijo("bateria_armonia", "Armonía", "BATERIA"),
        hijo("bateria_ecualizacion", "Ecualización", "BATERIA"),
        hijo("bateria_ritmos_y_cortes", "Ritmo y cortes", "BATERIA"),
        hijo("bateria_vestuario", "Vestuario", "BATERIA"),
        hijo("bateria_formacion_y_desplazamiento", "Formación y desplazamientos", "BATERIA"),
      ],
    },
  ],
  individuales: [
    { codigo: "reina_de_comparsa", nombre: "Reina de comparsa", tipoSujeto: "PERSONA" },
    { codigo: "anunciadora", nombre: "Anunciador/a de Comparsa", tipoSujeto: "PERSONA" },
    { codigo: "comision_de_frente", nombre: "Comisión de Frente", tipoSujeto: "GRUPO" },
    { codigo: "bastonera_mayor", nombre: "Bastonera Mayor", tipoSujeto: "PERSONA" },
    { codigo: "embajadora", nombre: "Embajador/a de Comparsa", tipoSujeto: "PERSONA" },
    { codigo: "portaestandarte", nombre: "Portaestandarte Mayor", tipoSujeto: "PERSONA" },
    { codigo: "cordoneras", nombre: "Cordoneros/as de Comparsa", tipoSujeto: "PAREJA" },
    { codigo: "maestro_de_sala_y_portabandera", nombre: "Maestro de Sala y Porta Bandera de Institución", tipoSujeto: "PAREJA" },
    { codigo: "mejor_grupo", nombre: "Mejor Grupo de Pasistas", tipoSujeto: "GRUPO" },
    { codigo: "portaestandarte_de_bateria", nombre: "Portaestandarte de batería", tipoSujeto: "PERSONA" },
    { codigo: "cordoneras_de_bateria", nombre: "Cordoneros/as de Batería", tipoSujeto: "PAREJA" },
    { codigo: "bastonera_de_bateria", nombre: "Bastonera de Batería", tipoSujeto: "PERSONA" },
    { codigo: "presentador", nombre: "Mejor Presentador/a de Comparsa", tipoSujeto: "PERSONA" },
  ],
  aleatorios: [
    { codigo: "reina_del_carnaval", nombre: "Reina del Carnaval", tipoSujeto: "PERSONA", puestosPremiados: 3 },
    { codigo: "rey_del_carnaval", nombre: "Rey del Carnaval", tipoSujeto: "PERSONA" },
    { codigo: "espiritu_del_carnaval", nombre: "Espíritu del carnaval", tipoSujeto: "PERSONA" },
    { codigo: "mejor_bailarin", nombre: "Mejor bailarín", tipoSujeto: "PERSONA" },
    { codigo: "mejor_bailarina", nombre: "Mejor bailarina", tipoSujeto: "PERSONA" },
    { codigo: "pareja_de_baile", nombre: "Mejor Pareja de Baile", tipoSujeto: "PAREJA" },
    { codigo: "mejor_traje_femenino", nombre: "Mejor traje femenino", tipoSujeto: "TRAJE" },
    { codigo: "mejor_traje_masculino", nombre: "Mejor traje masculino", tipoSujeto: "TRAJE" },
  ],
  infantiles: [
    { codigo: "reina_infantil", nombre: "Reina Infantil de Comparsa", tipoSujeto: "PERSONA" },
    { codigo: "anunciador_infantil", nombre: "Anunciador/a Infantil", tipoSujeto: "PERSONA" },
    { codigo: "bastonera_infantil", nombre: "Bastonera Mayor Infantil", tipoSujeto: "PERSONA" },
    { codigo: "embajador_infantil", nombre: "Embajador/a Infantil de Comparsa", tipoSujeto: "PERSONA" },
    { codigo: "bailarina_infantil", nombre: "Mejor Bailarina Infantil", tipoSujeto: "PERSONA" },
    { codigo: "bailarin_infantil", nombre: "Mejor Bailarín Infantil", tipoSujeto: "PERSONA" },
    { codigo: "traje_femenino_infantil", nombre: "Traje Femenino Infantil", tipoSujeto: "TRAJE" },
    { codigo: "traje_masculino_infantil", nombre: "Traje Masculino Infantil", tipoSujeto: "TRAJE" },
    { codigo: "grupo_infantil", nombre: "Mejor Grupo Infantil", tipoSujeto: "GRUPO" },
  ],
};

export function resumenPlantillaGoya() {
  return {
    categorias: CATALOGO_GOYA.categorias.length,
    rubrosGenerales: CATALOGO_GOYA.rubrosGenerales.length,
    subrubros: CATALOGO_GOYA.rubrosGenerales.reduce((total, rubro) => total + rubro.subrubros.length, 0),
    individuales: CATALOGO_GOYA.individuales.length,
    aleatorios: CATALOGO_GOYA.aleatorios.length,
    infantiles: CATALOGO_GOYA.infantiles.length,
    premiaciones: [...CATALOGO_GOYA.individuales, ...CATALOGO_GOYA.aleatorios, ...CATALOGO_GOYA.infantiles]
      .reduce((total, r) => total + (r.puestosPremiados ?? 1), 0),
    adicionales: 0,
    especialidades: todas.length,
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
      `INSERT INTO categoria_rubro (edicion_id, version_id, nombre, orden, es_infantil)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [edicionId, versionId, normalizarNombre(categoria.nombre), categoria.orden, Boolean(categoria.esInfantil)],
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
      especialidades: rubro.subrubros?.length
        ? []
        : especialidadesPorHoja[rubro.codigo]
          ?? (rubro.especialidad ? [rubro.especialidad] : baileYVestuario),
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
  for (const individual of CATALOGO_GOYA.individuales) {
    agregar(individual, CATEGORIA_INDIVIDUALES, null, {
      modalidadCalculo: "FIJO_INDIVIDUAL",
      tipoRubro: "NOMINATIVO",
    });
  }
  for (const premio of CATALOGO_GOYA.aleatorios) {
    agregar(premio, CATEGORIA_ALEATORIOS, null, {
      modalidadCalculo: "ALEATORIO",
      tipoRubro: "ALEATORIO",
      sumaAComparsa: false,
      nominadosMaximosPorComparsa: 3,
      puestosPremiados: premio.puestosPremiados ?? 1,
    });
  }
  for (const infantil of CATALOGO_GOYA.infantiles) {
    agregar(infantil, CATEGORIA_INFANTIL, null, {
      modalidadCalculo: "FIJO_INDIVIDUAL",
      tipoRubro: "NOMINATIVO",
      sumaAComparsa: false,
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

// Nunca trasladar notas de una especialidad faltante a otro jurado por orden de alta.
async function asegurarEspecialidades(client, edicionId) {
  const { rows: existentes } = await client.query(
    "SELECT id, nombre, orden, activa FROM especialidad WHERE edicion_id = $1 ORDER BY orden, id",
    [edicionId],
  );
  const clave = nombre => nombre.trim().normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("es");
  const porNombre = new Map(existentes.filter(e => e.activa).map(e => [clave(e.nombre), e.id]));
  const equivalentes = { bateria: "musica", baile: "coreografia" };
  const ids = new Map();
  let orden = existentes.at(-1)?.orden ?? 0;
  for (const { nombre, codigo } of ESPECIALIDADES_POR_DEFECTO) {
    const buscada = clave(nombre);
    const id = porNombre.get(buscada) ?? porNombre.get(equivalentes[buscada]);
    if (id) {
      ids.set(nombre, id);
      continue;
    }
    const { rows: [creada] } = await client.query(
      `INSERT INTO especialidad (edicion_id, nombre, codigo, orden)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [edicionId, nombre, codigo, ++orden],
    );
    ids.set(nombre, creada.id);
  }
  return nombre => ids.get(nombre);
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
    await exigirEdicion(client, edicionId, { proteger: true });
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
    if (version.fuente === FUENTE_GOYA || version.fuente === FUENTE_GOYA_ANTERIOR) {
      const { rows: [conteo] } = await client.query(
        `SELECT count(DISTINCT re.especialidad_id)::int AS total FROM rubro_especialidad re
          JOIN rubro_version r ON r.id = re.rubro_version_id WHERE r.version_id = $1`, [versionId],
      );
      resumen.especialidades = conteo.total;
      await client.query("COMMIT");
      const anterior = { categorias: 3, rubrosGenerales: 8, subrubros: 23, premiaciones: 24, adicionales: 9, especialidades: conteo.total };
      return { aplicada: false, razon: "ya_aplicada", resumen: version.fuente === FUENTE_GOYA ? resumen : anterior };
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
