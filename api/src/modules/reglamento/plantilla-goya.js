// Precarga editable del proyecto de reglamento de Goya 2027. No modifica versiones anteriores.

import { ErrorConfiguracion, exigirEdicion, normalizarNombre } from "../../shared/configuracion.js";
import { registrarAuditoria } from "../../shared/auditoria.js";
import {
  VERSION_PLANTILLA_2027_V1,
  VERSION_PLANTILLA_2027_V2_3,
  VERSION_PLANTILLA_BASE,
} from "../../shared/version-reglas.js";
import { traducirErrorReglamento } from "./reglamento-borrador.js";

export const FUENTE_GOYA = VERSION_PLANTILLA_2027_V1;
export const FUENTE_GOYA_ANTERIOR = VERSION_PLANTILLA_BASE;
export const FUENTE_GOYA_V2_3 = VERSION_PLANTILLA_2027_V2_3;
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

const ESPECIALIDADES_POR_HOJA_V2_3 = {
  vestuario_diseno_general: ["Vestuario"],
  vestuario_realizacion_general: ["Vestuario"],
  vestuario_coherencia_tematica: todas,
  carro_alegorico_diseno_creatividad: ["Vestuario"],
  carro_alegorico_realizacion_acabados: baileYVestuario,
  carro_alegorico_impacto_visual: ["Baile", "Batería"],
  carroza_reina_diseno_creatividad: ["Vestuario"],
  carroza_reina_realizacion_acabados: baileYVestuario,
  carroza_reina_impacto_visual: ["Baile", "Batería"],
  coreografia_general: ["Baile"],
  coreografia_comision_de_frente: baileYVestuario,
  // V2.3 §V.1.4: J2 evalúa Grupos (no Puesta en escena).
  evolucion_de_grupos: baileYVestuario,
  puesta_en_escena: ["Baile"],
  interpretacion: ["Batería"],
  animacion: todas,
  originalidad: ["Batería"],
  tema_inedito_letra: todas,
  tema_inedito_melodia: ["Batería"],
  tema_inedito_originalidad: ["Batería"],
  bateria_armonia: ["Batería"],
  bateria_ecualizacion: ["Batería"],
  bateria_ritmos_y_cortes: ["Batería"],
  bateria_vestuario: ["Vestuario"],
  bateria_formacion_y_desplazamiento: ["Baile"],
  presentador: todas,
  reina_del_carnaval: todas,
  rey_del_carnaval: todas,
};

export const MATRIZ_GENERALES_V2_3 = Object.freeze({
  vestuario_diseno_general: Object.freeze(["Vestuario"]),
  vestuario_realizacion_general: Object.freeze(["Vestuario"]),
  vestuario_coherencia_tematica: Object.freeze(["Baile", "Vestuario", "Batería"]),
  carro_alegorico_diseno_creatividad: Object.freeze(["Vestuario"]),
  carro_alegorico_realizacion_acabados: Object.freeze(["Baile", "Vestuario"]),
  carro_alegorico_impacto_visual: Object.freeze(["Baile", "Batería"]),
  carroza_reina_diseno_creatividad: Object.freeze(["Vestuario"]),
  carroza_reina_realizacion_acabados: Object.freeze(["Baile", "Vestuario"]),
  carroza_reina_impacto_visual: Object.freeze(["Baile", "Batería"]),
  coreografia_general: Object.freeze(["Baile"]),
  coreografia_comision_de_frente: Object.freeze(["Baile", "Vestuario"]),
  evolucion_de_grupos: Object.freeze(["Baile", "Vestuario"]),
  puesta_en_escena: Object.freeze(["Baile"]),
  interpretacion: Object.freeze(["Batería"]),
  animacion: Object.freeze(["Baile", "Vestuario", "Batería"]),
  originalidad: Object.freeze(["Batería"]),
  tema_inedito_letra: Object.freeze(["Baile", "Vestuario", "Batería"]),
  tema_inedito_melodia: Object.freeze(["Batería"]),
  tema_inedito_originalidad: Object.freeze(["Batería"]),
  bateria_armonia: Object.freeze(["Batería"]),
  bateria_ecualizacion: Object.freeze(["Batería"]),
  bateria_ritmos_y_cortes: Object.freeze(["Batería"]),
  bateria_vestuario: Object.freeze(["Vestuario"]),
  bateria_formacion_y_desplazamiento: Object.freeze(["Baile"]),
});

const SUBRUBROS_COREOGRAFIA = new Set([
  "coreografia_general",
  "coreografia_comision_de_frente",
  "evolucion_de_grupos",
  "puesta_en_escena",
]);
const CON_J3_FUERA_GENERALES = new Set([
  "presentador",
  "reina_del_carnaval",
  "rey_del_carnaval",
]);

export const CATALOGO_GOYA_V2_3 = {
  categorias: CATALOGO_GOYA.categorias,
  rubrosGenerales: CATALOGO_GOYA.rubrosGenerales.map((raiz) => {
    if (raiz.codigo === "coreografia") {
      return {
        ...raiz,
        subrubros: raiz.subrubros.map((s) => (
          s.codigo === "evolucion_de_grupos" ? { ...s, nombre: "Grupos" } : s
        )),
      };
    }
    if (raiz.codigo === "grupo_musical") {
      return { ...raiz, nombre: "Grupo Musical en Vivo" };
    }
    return raiz;
  }),
  individuales: [
    { codigo: "reina_de_comparsa", nombre: "Reina de comparsa", tipoSujeto: "PERSONA" },
    { codigo: "anunciadora", nombre: "Anunciador/a de Comparsa", tipoSujeto: "PERSONA" },
    { codigo: "comision_de_frente", nombre: "Comisión de Frente", tipoSujeto: "GRUPO", sumaAComparsa: false },
    { codigo: "bastonera_mayor", nombre: "Bastonera Mayor", tipoSujeto: "PERSONA" },
    { codigo: "embajadora", nombre: "Embajador/a de Comparsa", tipoSujeto: "PERSONA" },
    { codigo: "portaestandarte", nombre: "Portaestandarte Mayor", tipoSujeto: "PERSONA" },
    { codigo: "cordoneras", nombre: "Cordoneros/as de Comparsa", tipoSujeto: "PAREJA" },
    { codigo: "maestro_de_sala_y_portabandera", nombre: "Maestro de Sala y Porta Bandera de Institución", tipoSujeto: "PAREJA" },
    { codigo: "portaestandarte_de_bateria", nombre: "Portaestandarte de batería", tipoSujeto: "PERSONA" },
    { codigo: "cordoneras_de_bateria", nombre: "Cordoneros/as de Batería", tipoSujeto: "PAREJA" },
    { codigo: "bastonera_de_bateria", nombre: "Bastonera de Batería", tipoSujeto: "PERSONA" },
    { codigo: "presentador", nombre: "Mejor Presentador/a de Comparsa", tipoSujeto: "PERSONA" },
  ],
  aleatorios: [
    { codigo: "reina_del_carnaval", nombre: "Reina del Carnaval", tipoSujeto: "PERSONA", puestosPremiados: 3 },
    { codigo: "rey_del_carnaval", nombre: "Rey del Carnaval", tipoSujeto: "PERSONA" },
    { codigo: "espiritu_del_carnaval", nombre: "Espíritu del carnaval", tipoSujeto: "PERSONA" },
    { codigo: "mejor_traje_femenino", nombre: "Mejor traje femenino", tipoSujeto: "PERSONA" },
    { codigo: "mejor_traje_masculino", nombre: "Mejor traje masculino", tipoSujeto: "PERSONA" },
    { codigo: "mejor_bailarina", nombre: "Mejor bailarina", tipoSujeto: "PERSONA" },
    { codigo: "mejor_bailarin", nombre: "Mejor bailarín", tipoSujeto: "PERSONA" },
    { codigo: "pareja_de_baile", nombre: "Mejor Pareja de Baile", tipoSujeto: "PAREJA" },
    { codigo: "elegancia", nombre: "Elegancia", tipoSujeto: "PERSONA" },
    { codigo: "simpatia", nombre: "Simpatía", tipoSujeto: "PERSONA" },
    { codigo: "mejor_grupo", nombre: "Mejor Grupo de Pasistas", tipoSujeto: "GRUPO" },
  ],
  infantiles: [
    { codigo: "reina_infantil", nombre: "Reina Infantil de Comparsa", tipoSujeto: "PERSONA" },
    { codigo: "reina_infantil_carnaval", nombre: "Reina Infantil del Carnaval", tipoSujeto: "PERSONA" },
    { codigo: "rey_infantil_carnaval", nombre: "Rey Infantil del Carnaval", tipoSujeto: "PERSONA" },
    { codigo: "anunciador_infantil", nombre: "Anunciador/a Infantil", tipoSujeto: "PERSONA" },
    { codigo: "bastonera_infantil", nombre: "Bastonera Mayor Infantil", tipoSujeto: "PERSONA" },
    { codigo: "embajador_infantil", nombre: "Embajador/a Infantil de Comparsa", tipoSujeto: "PERSONA" },
    { codigo: "bailarina_infantil", nombre: "Mejor Bailarina Infantil", tipoSujeto: "PERSONA" },
    { codigo: "bailarin_infantil", nombre: "Mejor Bailarín Infantil", tipoSujeto: "PERSONA" },
    { codigo: "traje_femenino_infantil", nombre: "Traje Femenino Infantil", tipoSujeto: "PERSONA" },
    { codigo: "traje_masculino_infantil", nombre: "Traje Masculino Infantil", tipoSujeto: "PERSONA" },
    { codigo: "grupo_infantil", nombre: "Mejor Grupo Infantil", tipoSujeto: "GRUPO" },
  ],
};

function normalizarConjunto(lista = []) {
  return [...new Set(lista)].sort();
}

export function contrastarMatrizPlantillaV23(filas = []) {
  const diferencias = [];
  const porCodigo = new Map(filas.map((f) => [f.codigo, f]));
  const totalesGenerales = { Baile: 0, Vestuario: 0, Batería: 0, noche: 0 };
  const totalesCoreografia = { Baile: 0, Vestuario: 0, Batería: 0, total: 0 };

  for (const [codigo, esperadas] of Object.entries(MATRIZ_GENERALES_V2_3)) {
    const fila = porCodigo.get(codigo);
    if (!fila) {
      diferencias.push(`Falta subrubro general «${codigo}»`);
      continue;
    }
    const actuales = normalizarConjunto(fila.especialidades);
    const requeridas = normalizarConjunto(esperadas);
    if (actuales.length !== requeridas.length || actuales.some((e, i) => e !== requeridas[i])) {
      diferencias.push(
        `Especialidades inválidas en «${codigo}»: esperado [${requeridas.join(", ")}], actual [${actuales.join(", ")}]`,
      );
    }
    for (const esp of actuales) {
      if (esp in totalesGenerales) {
        totalesGenerales[esp] += 5;
        totalesGenerales.noche += 5;
      }
      if (SUBRUBROS_COREOGRAFIA.has(codigo) && esp in totalesCoreografia) {
        totalesCoreografia[esp] += 5;
        totalesCoreografia.total += 5;
      }
    }
  }

  for (const fila of filas) {
    if (fila.padreCodigo) continue;
    const actuales = normalizarConjunto(fila.especialidades);
    const tieneJ3 = actuales.includes("Batería");
    if (CON_J3_FUERA_GENERALES.has(fila.codigo) && !tieneJ3) {
      diferencias.push(`«${fila.codigo}» debe incluir Batería (J3)`);
    } else if (!CON_J3_FUERA_GENERALES.has(fila.codigo) && tieneJ3) {
      diferencias.push(`«${fila.codigo}» no debe incluir Batería (J3)`);
    }
  }

  const infantiles = filas.filter((f) => f.categoriaEsInfantil);
  if (infantiles.length !== 11) {
    diferencias.push(`Se esperan 11 rubros infantiles, encontrados: ${infantiles.length}`);
  }
  for (const inf of infantiles) {
    if (inf.sumaAComparsa) {
      diferencias.push(`El rubro infantil «${inf.codigo}» no debe sumar a la comparsa`);
    }
    if ((inf.especialidades ?? []).includes("Batería")) {
      diferencias.push(`El rubro infantil «${inf.codigo}» no debe incluir Batería (J3)`);
    }
  }

  if (totalesGenerales.Baile !== 60 || totalesGenerales.Vestuario !== 60 || totalesGenerales.Batería !== 60 || totalesGenerales.noche !== 180) {
    diferencias.push(`Totales generales inválidos: ${JSON.stringify(totalesGenerales)}`);
  }
  if (totalesCoreografia.Baile !== 20 || totalesCoreografia.Vestuario !== 10 || totalesCoreografia.Batería !== 0 || totalesCoreografia.total !== 30) {
    diferencias.push(`Totales de Coreografía inválidos: ${JSON.stringify(totalesCoreografia)}`);
  }

  return {
    valida: diferencias.length === 0,
    diferencias,
    totalesGenerales,
    totalesCoreografia,
  };
}

export function resumenPlantillaGoya(versionPlantilla = FUENTE_GOYA) {
  const catalogo = versionPlantilla === FUENTE_GOYA_V2_3 ? CATALOGO_GOYA_V2_3 : CATALOGO_GOYA;
  return {
    categorias: catalogo.categorias.length,
    rubrosGenerales: catalogo.rubrosGenerales.length,
    subrubros: catalogo.rubrosGenerales.reduce((total, rubro) => total + rubro.subrubros.length, 0),
    individuales: catalogo.individuales.length,
    aleatorios: catalogo.aleatorios.length,
    infantiles: catalogo.infantiles.length,
    premiaciones: [...catalogo.individuales, ...catalogo.aleatorios, ...catalogo.infantiles]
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

async function insertarCategorias(client, edicionId, versionId, catalogo = CATALOGO_GOYA) {
  const ids = new Map();
  for (const categoria of catalogo.categorias) {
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
function filasDeRubros(categorias, versionPlantilla = FUENTE_GOYA) {
  const esV23 = versionPlantilla === FUENTE_GOYA_V2_3;
  const catalogo = esV23 ? CATALOGO_GOYA_V2_3 : CATALOGO_GOYA;
  const mapaEspecialidades = esV23 ? ESPECIALIDADES_POR_HOJA_V2_3 : especialidadesPorHoja;
  const cupoAleatorio = esV23 ? 4 : 3;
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
      sumaAComparsa: rubro.sumaAComparsa ?? opciones.sumaAComparsa ?? true,
      nominadosMaximos: opciones.nominadosMaximos ?? null,
      nominadosMaximosPorComparsa: opciones.nominadosMaximosPorComparsa ?? null,
      cupoColectivoPorComparsa: opciones.cupoColectivoPorComparsa ?? null,
      puestosPremiados: opciones.puestosPremiados ?? 1,
      especialidades: rubro.subrubros?.length
        ? []
        : mapaEspecialidades[rubro.codigo]
          ?? (rubro.especialidad ? [rubro.especialidad] : baileYVestuario),
    });
  };

  for (const raiz of catalogo.rubrosGenerales) {
    agregar(raiz, CATEGORIA_GENERALES, null, { modalidadCalculo: "FIJO_GENERAL" });
    for (const hijoDeRaiz of raiz.subrubros) {
      agregar(
        { ...hijoDeRaiz, especialidad: raiz.especialidad },
        CATEGORIA_GENERALES,
        raiz.codigo,
      );
    }
  }
  for (const individual of catalogo.individuales) {
    agregar(individual, CATEGORIA_INDIVIDUALES, null, {
      modalidadCalculo: "FIJO_INDIVIDUAL",
      tipoRubro: "NOMINATIVO",
    });
  }
  for (const premio of catalogo.aleatorios) {
    const esColectivoV23 = esV23 && (premio.tipoSujeto === "PAREJA" || premio.tipoSujeto === "GRUPO");
    agregar(premio, CATEGORIA_ALEATORIOS, null, {
      modalidadCalculo: "ALEATORIO",
      tipoRubro: "ALEATORIO",
      sumaAComparsa: false,
      nominadosMaximosPorComparsa: esColectivoV23 ? null : cupoAleatorio,
      cupoColectivoPorComparsa: esColectivoV23 ? cupoAleatorio : null,
      puestosPremiados: premio.puestosPremiados ?? 1,
    });
  }
  for (const infantil of catalogo.infantiles) {
    agregar(infantil, CATEGORIA_INFANTIL, null, {
      modalidadCalculo: "FIJO_INDIVIDUAL",
      tipoRubro: "NOMINATIVO",
      sumaAComparsa: false,
    });
  }
  return filas;
}

async function insertarRubros(client, edicionId, versionId, categorias, versionPlantilla = FUENTE_GOYA) {
  const idsPorCodigo = new Map();
  const filas = filasDeRubros(categorias, versionPlantilla);
  for (const [indice, fila] of filas.entries()) {
    const padreId = fila.padreCodigo ? idsPorCodigo.get(fila.padreCodigo) : null;
    if (fila.padreCodigo && !padreId) {
      throw new ErrorConfiguracion("rubro_padre_invalido", "El rubro padre de la plantilla no existe.");
    }
    const { rows: [insertado] } = await client.query(
      `INSERT INTO rubro_version (
         edicion_id, version_id, codigo, nombre, tipo_sujeto, evaluable, suma_a_comparsa,
         tipo_rubro, nominados_maximos, nominados_maximos_por_comparsa, cupo_colectivo_por_comparsa,
         permite_no_presentado, orden, categoria_id, padre_id, puestos_premiados, modalidad_calculo
       ) VALUES ($1, $2, $3, $4, $5, true, $6, $7, $8, $9, $10, true, $11, $12, $13, $14, $15)
       RETURNING id`,
      [
        edicionId, versionId, fila.codigo, fila.nombre, fila.tipoSujeto, fila.sumaAComparsa,
        fila.tipoRubro, fila.nominadosMaximos, fila.nominadosMaximosPorComparsa, fila.cupoColectivoPorComparsa,
        indice + 1, fila.categoriaId, padreId, fila.puestosPremiados, fila.modalidadCalculo,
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
      `SELECT v.id, v.estado, v.fuente, e.version_plantilla AS "versionPlantilla"
         FROM version_reglamento v
         JOIN edicion e ON e.id = v.edicion_id
        WHERE v.id = $1 AND v.edicion_id = $2
        FOR UPDATE OF v`,
      [versionId, edicionId],
    );
    if (!version) {
      throw new ErrorConfiguracion("version_inexistente", "La versión no existe en la edición.");
    }
    if (version.estado !== "BORRADOR") {
      throw new ErrorConfiguracion("version_no_borrador", "La versión ya no está en borrador y no admite cambios.");
    }

    const esV23 = version.versionPlantilla === FUENTE_GOYA_V2_3;
    const fuenteDestino = esV23 ? FUENTE_GOYA_V2_3 : FUENTE_GOYA;
    const resumen = resumenPlantillaGoya(fuenteDestino);
    if (version.fuente === FUENTE_GOYA_V2_3 || version.fuente === FUENTE_GOYA || version.fuente === FUENTE_GOYA_ANTERIOR) {
      const { rows: [conteo] } = await client.query(
        `SELECT count(DISTINCT re.especialidad_id)::int AS total FROM rubro_especialidad re
          JOIN rubro_version r ON r.id = re.rubro_version_id WHERE r.version_id = $1`, [versionId],
      );
      const resumenExistente = resumenPlantillaGoya(version.fuente);
      resumenExistente.especialidades = conteo.total;
      await client.query("COMMIT");
      const anterior = { categorias: 3, rubrosGenerales: 8, subrubros: 23, premiaciones: 24, adicionales: 9, especialidades: conteo.total };
      return {
        aplicada: false,
        razon: "ya_aplicada",
        resumen: version.fuente === FUENTE_GOYA_ANTERIOR ? anterior : resumenExistente,
      };
    }

    const { rowCount } = await client.query(
      `SELECT 1 FROM rubro_version WHERE version_id = $1
       UNION ALL SELECT 1 FROM categoria_rubro WHERE version_id = $1 LIMIT 1`, [versionId],
    );
    if (rowCount) throw new ErrorConfiguracion("plantilla_no_vacia", "La plantilla necesita un borrador sin categorías ni rubros.");
    const catalogoDestino = esV23 ? CATALOGO_GOYA_V2_3 : CATALOGO_GOYA;
    const categorias = await insertarCategorias(client, edicionId, versionId, catalogoDestino);
    const rubros = await insertarRubros(client, edicionId, versionId, categorias, fuenteDestino);
    await asegurarEscala(client, edicionId, versionId);
    const resolverEspecialidad = await asegurarEspecialidades(client, edicionId);
    resumen.especialidades = new Set(todas.map(resolverEspecialidad)).size;
    await asociarEspecialidades(client, edicionId, rubros, resolverEspecialidad);

    await client.query(
      "UPDATE version_reglamento SET fuente = $1 WHERE id = $2 AND edicion_id = $3",
      [fuenteDestino, versionId, edicionId],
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
