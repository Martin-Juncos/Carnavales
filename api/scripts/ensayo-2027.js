// Ejecutar desde api: node --env-file=.env scripts/ensayo-2027.js
import assert from "node:assert/strict";
import { randomUUID as uuid, createHash } from "node:crypto";
import { writeFile, mkdir } from "node:fs/promises";
import { withIsolatedSchema } from "../test/helpers/isolated-schema.js";
import {
  publicarVersion,
  obtenerChecklistPublicacion,
} from "../src/modules/reglamento/publicacion-reglamento.js";
import { abrirEdicion } from "../src/modules/ediciones/apertura-edicion.js";
import { abrirNoche } from "../src/modules/ediciones/apertura-noche.js";
import { recibirPlanilla } from "../src/modules/votacion/recepcion-planillas.js";
import { cerrarNoche, cerrarEdicion } from "../src/modules/escribano/cierres.js";
import {
  abrirEscrutinio,
  calcularResultadosEdicion,
  publicarResultadoEdicion,
} from "../src/modules/resultados/resultados.js";
import { generarActa, descargarActa } from "../src/modules/actas/actas.js";

const url = process.env.TEST_DATABASE_URL;
assert.ok(url && url !== process.env.DATABASE_URL, "Se requiere una base de prueba separada");
const nombres = ["Brisa de Nácar", "Lumbre del Estero", "Zafiro del Alba"];
const especialidades = ["Baile y Coreografía", "Vestuario", "Batería, Música y Sonido"];
const indices = [0, 1, 2];
const generales = [
  [
    "Diseño e Interpretación",
    "COMPARSA",
    [
      ["Diseño", "2"],
      ["Realización", "2"],
      ["Temática", "123"],
    ],
  ],
  [
    "Carro Alegórico",
    "CARRO",
    [
      ["Diseño", "2"],
      ["Acabados", "12"],
      ["Impacto", "13"],
    ],
  ],
  [
    "Carroza de Reina",
    "CARROZA_REINA",
    [
      ["Diseño", "2"],
      ["Acabados", "12"],
      ["Impacto", "13"],
    ],
  ],
  [
    "Coreografía",
    "COMPARSA",
    [
      ["General", "1"],
      ["Comisión", "12"],
      ["Evolución", "1"],
      ["Puesta", "12"],
    ],
  ],
  [
    "Grupo Musical",
    "BANDA_MUSICAL",
    [
      ["Interpretación", "3"],
      ["Animación", "123"],
      ["Originalidad", "3"],
    ],
  ],
  [
    "Tema Inédito",
    "TEMA_INEDITO",
    [
      ["Letra", "123"],
      ["Melodía", "3"],
      ["Originalidad", "3"],
    ],
  ],
  [
    "Batería",
    "BATERIA",
    [
      ["Armonía", "3"],
      ["Ecualización", "3"],
      ["Ritmo y cortes", "3"],
      ["Vestuario", "2"],
      ["Formación", "1"],
    ],
  ],
];
// Reparto simulado de las especialidades fuera de la matriz de generales.
const individuales = [
  ["Reina de Comparsa", "12"],
  ["Anunciador/a de Comparsa", "12"],
  ["Comisión de Frente", "12", "COMPARSA"],
  ["Bastonera Mayor", "12"],
  ["Embajador/a de Comparsa", "12"],
  ["Porta Estandarte Mayor", "12"],
  ["Cordoneros/as de Comparsa", "12", "COMPARSA"],
  ["Maestro de Sala y Porta Bandera", "12", "PAREJA"],
  ["Mejor Grupo de Pasistas", "12", "COMPARSA"],
  ["Porta Estandarte de Batería", "12"],
  ["Cordoneros/as de Batería", "12", "COMPARSA"],
  ["Bastonera de Batería", "123"],
  ["Mejor Presentador/a", "3"],
];
const aleatorios = [
  ["Mejor Bailarina", "1"],
  ["Mejor Bailarín", "1"],
  ["Mejor Traje Femenino", "2"],
  ["Mejor Traje Masculino", "2"],
];
const rubros = [
  ...generales.map(([nombre, tipo, items]) => ({ nombre, tipo, items, modo: "FIJO_GENERAL" })),
  ...individuales.map(([nombre, j, tipo = "PERSONA"]) => ({
    nombre,
    tipo,
    items: [["", j]],
    modo: "FIJO_INDIVIDUAL",
  })),
  {
    nombre: "Reina Infantil",
    tipo: "PERSONA",
    items: [
      ["Traje 1", "12"],
      ["Traje 2", "12"],
    ],
    modo: "FIJO_INDIVIDUAL",
    reina: true,
  },
  ...aleatorios.map(([nombre, j]) => ({ nombre, tipo: "PERSONA", items: [["", j]], modo: "ALEATORIO" })),
];
const suma = (xs) => xs.reduce((a, b) => a + b, 0);
const decimal = (x) => Number(x.toFixed(2));
// Sorteo reproducible de notas ficticias. Evitar empates para probar la publicación sin desempatar.
for (const r of rubros) {
  const celdas = r.items.flatMap(([item, js]) => [...js].map((j) => ({ item, j: Number(j) - 1 })));
  let intento = 0;
  do {
    intento++;
    r.filas = celdas.map(({ item, j }) => ({
      item,
      j,
      notas: indices.map((c) =>
        indices.map(
          (n) =>
            2 + (createHash("sha256").update([r.nombre, item, j, c, n, intento].join(":")).digest()[0] % 4),
        ),
      ),
    }));
    r.series = indices.map((c) =>
      (r.reina ? r.items.map(([item]) => item) : [null]).map((item) =>
        indices.map((n) => suma(r.filas.filter((f) => !item || f.item === item).map((f) => f.notas[c][n]))),
      ),
    );
    r.brutos = r.series.map((series) => Math.max(...series.map(suma)));
  } while (new Set(r.brutos).size !== 3 || (r.reina && r.series.some(([a, b]) => suma(a) === suma(b))));
}
const referencia = nombres
  .map((nombre, c) => {
    const total = (modo) => suma(rubros.filter((r) => r.modo === modo).map((r) => r.brutos[c]));
    const general = total("FIJO_GENERAL");
    const individual = suma(rubros.filter((r) => r.modo === "FIJO_INDIVIDUAL" && !r.reina)
      .map((r) => r.brutos[c]));
    return { nombre, general, individual, final: decimal(general + individual / 3) };
  })
  .sort((a, b) => b.final - a.final);
console.table(referencia);

async function ensayo(pool) {
  const sql = (texto, ...args) => pool.query(texto, args);
  const edicionId = uuid(),
    versionId = uuid();
  const admin = { edicionId, versionId, actorId: "admin" };
  const escribano = { edicionId, actorId: "escribano" };
  for (const [id, rol] of [
    ["admin", "ADMINISTRADOR"],
    ["escribano", "ESCRIBANO"],
    ...indices.map((i) => [`j${i + 1}`, "JURADO"]),
  ]) {
    await sql(
      "INSERT INTO usuario (id,nombre,correo,correo_verificado) VALUES ($1,$1,$2,true)",
      id,
      `${id}@example.test`,
    );
    await sql(
      `INSERT INTO usuario_rol (usuario_id,rol_id,asignado_por,es_inicial)
      SELECT $1,id,$2,$3 FROM rol WHERE codigo=$4`,
      id,
      id === "admin" ? null : "admin",
      id === "admin",
      rol,
    );
  }
  await sql(
    "INSERT INTO edicion(id,nombre,anio,estado,creada_por) VALUES ($1,'SIMULACIÓN FICTICIA 2027',2027,'CONFIGURING','admin')",
    edicionId,
  );
  await sql(
    "INSERT INTO version_reglamento(id,edicion_id,numero,estado,fuente,creada_por) VALUES ($1,$2,1,'BORRADOR','Ensayo','admin')",
    versionId,
    edicionId,
  );
  await sql(
    "INSERT INTO escala_puntaje_version(version_id,edicion_id,minimo,maximo) VALUES ($1,$2,1,5)",
    versionId,
    edicionId,
  );
  const comps = indices.map(uuidNuevo),
    esp = indices.map(uuidNuevo),
    noches = indices.map(uuidNuevo);
  function uuidNuevo() {
    return uuid();
  }
  for (const i of indices) {
    await sql(
      "INSERT INTO especialidad(id,edicion_id,codigo,nombre,orden) VALUES ($1,$2,$3,$4,$5)",
      esp[i],
      edicionId,
      `J${i + 1}`,
      especialidades[i],
      i + 1,
    );
    await sql(
      "INSERT INTO comparsa(id,edicion_id,categoria,nombre) VALUES ($1,$2,'PRIMERA',$3)",
      comps[i],
      edicionId,
      nombres[i],
    );
  }
  let orden = 0;
  const sujetos = new Map(),
    filas = [];
  for (const r of rubros) {
    const aleatorio = r.modo === "ALEATORIO";
    async function crear(nombre, padre = null) {
      const id = uuid();
      await sql(
        `INSERT INTO rubro_version(id,edicion_id,version_id,codigo,nombre,tipo_sujeto,tipo_rubro,orden,
        modalidad_calculo,suma_a_comparsa,nominados_maximos,padre_id,reina_infantil)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        id,
        edicionId,
        versionId,
        `R${++orden}`,
        nombre,
        r.tipo,
        aleatorio ? "ALEATORIO" : r.modo === "FIJO_GENERAL" ? null : "NOMINATIVO",
        orden,
        padre ? null : r.modo,
         !aleatorio && !r.reina,
        aleatorio ? 3 : null,
        padre,
        !!r.reina && !padre,
      );
      return id;
    }
    const raiz = await crear(r.nombre);
    for (const [item] of r.items) {
      const hoja = item ? await crear(item, raiz) : raiz;
      for (const f of r.filas.filter((f) => f.item === item)) {
        await sql(
          "INSERT INTO rubro_especialidad(edicion_id,rubro_version_id,especialidad_id) VALUES ($1,$2,$3)",
          edicionId,
          hoja,
          esp[f.j],
        );
        for (const c of indices) {
          const clave = `${c}:${r.tipo === "PERSONA" ? r.nombre : r.tipo}`;
          if (!sujetos.has(clave)) {
            const persona = r.tipo === "PERSONA" ? uuid() : null;
            const nombre = `${r.nombre} · ${nombres[c]}`;
            if (persona)
              await sql(
                "INSERT INTO participante(id,edicion_id,nombre_completo,es_menor) VALUES ($1,$2,$3,$4)",
                persona,
                edicionId,
                nombre,
                !!r.reina,
              );
            sujetos.set(clave, uuid());
            await sql(
              `INSERT INTO sujeto_evaluable(id,edicion_id,comparsa_id,tipo_sujeto,participante_id,nombre)
              VALUES ($1,$2,$3,$4,$5,$6)`,
              sujetos.get(clave),
              edicionId,
              comps[c],
              r.tipo,
              persona,
              persona ? null : r.tipo === "COMPARSA" ? nombres[c] : nombre,
            );
          }
          const filaId = uuid();
          filas.push({ filaId, j: f.j, notas: f.notas[c] });
          await sql(
            `INSERT INTO fila_planilla(id,edicion_id,especialidad_id,rubro_version_id,sujeto_id,orden,origen)
            VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            filaId,
            edicionId,
            esp[f.j],
            hoja,
            sujetos.get(clave),
            filas.length,
            aleatorio ? "MANUAL" : "GENERADA",
          );
        }
      }
    }
  }
  const asignaciones = noches.map(() => esp.map(uuidNuevo));
  for (const [n, noche] of noches.entries()) {
    await sql(
      "INSERT INTO noche(id,edicion_id,orden,nombre,tipo,cuenta_para_puntaje) VALUES ($1,$2,$3,$4,'COMPETENCIA',true)",
      noche,
      edicionId,
      n + 1,
      `Noche ${n + 1}`,
    );
    for (const i of indices) {
      await sql(
        "INSERT INTO orden_presentacion(edicion_id,noche_id,comparsa_id,orden_presentacion) VALUES ($1,$2,$3,$4)",
        edicionId,
        noche,
        comps[i],
        i + 1,
      );
      await sql(
        "INSERT INTO configuracion_planilla_noche(edicion_id,version_id,noche_id,especialidad_id) VALUES ($1,$2,$3,$4)",
        edicionId,
        versionId,
        noche,
        esp[i],
      );
      await sql(
        `INSERT INTO configuracion_planilla_noche_fila(edicion_id,version_id,noche_id,especialidad_id,fila_id,rubro_id,orden)
        SELECT edicion_id,$1,$2,especialidad_id,id,rubro_version_id,orden FROM fila_planilla WHERE especialidad_id=$3`,
        versionId,
        noche,
        esp[i],
      );
      await sql(
        "INSERT INTO asignacion_jurado(id,edicion_id,jurado_id,noche_id,especialidad_id,creada_por) VALUES ($1,$2,$3,$4,$5,'admin')",
        asignaciones[n][i],
        edicionId,
        `j${i + 1}`,
        noche,
        esp[i],
      );
    }
  }
  assert.deepEqual((await obtenerChecklistPublicacion(pool, admin)).bloqueantes, []);
  await publicarVersion(pool, admin);
  await abrirEdicion(pool, { ...admin, claveOperacion: uuid() });
  for (const [n, nocheId] of noches.entries()) {
    await abrirNoche(pool, { ...admin, nocheId, claveOperacion: uuid() });
    for (const j of indices) {
      const puntajes = filas
        .filter((f) => f.j === j)
        .map((f) => ({ filaId: f.filaId, valor: f.notas[n], noPresentado: false }));
      const { acuse } = await recibirPlanilla(pool, `j${j + 1}`, {
        asignacionId: asignaciones[n][j],
        versionId,
        operationId: uuid(),
        puntajes,
      });
      assert.equal(acuse.estado, "RECIBIDA");
    }
    const cierre = await cerrarNoche(pool, { ...escribano, nocheId });
    assert.equal(cierre.estado, "cerrada", cierre.motivo);
  }
  assert.equal((await cerrarEdicion(pool, escribano)).estado, "cerrada");
  assert.equal((await sql("SELECT 1 FROM planilla_recibida")).rowCount, 9);
  assert.equal((await sql("SELECT 1 FROM puntaje_recibido")).rowCount, filas.length * 3);
  assert.equal(filas.length * 3, 630);
  console.log(rubros.length, "rubros, 9 planillas,", filas.length * 3, "notas");
  const calcular = () => calcularResultadosEdicion(pool, escribano);
  await assert.rejects(calcular(), { codigo: "escrutinio_no_abierto" });
  await abrirEscrutinio(pool, escribano);
  const snap = await calcular();
  assert.equal(snap.algoritmo, "GOYA_2027_V1");
  assert.deepEqual(
    snap.comparsas.map((c) => [c.comparsa.nombre, c.puntajeTotal]),
    referencia.map((c) => [c.nombre, c.final]),
  );
  assert.equal(snap.rubros.length, rubros.length);
  assert.equal(snap.parametros.maxCarrosComparsa, 1);
  for (const c of snap.comparsas) {
    const esperado = rubros.find((r) => r.tipo === "CARRO").brutos[nombres.indexOf(c.comparsa.nombre)];
    assert.equal(c.puntajeCarros, esperado);
    assert.equal(c.detalle.carrosComputados[0].puntaje, esperado);
  }
  for (const r of rubros) {
    const { resultados } = snap.rubros.find((x) => x.rubro.nombre === r.nombre);
    const esperado = nombres
      .map((nombre, c) => [nombre, decimal(r.brutos[c] / (r.modo === "FIJO_GENERAL" ? 1 : 3))])
      .sort((a, b) => b[1] - a[1]);
    assert.deepEqual(
      resultados.map((x) => [x.comparsa.nombre, x.puntajeNeto]),
      esperado,
    );
  }
  const datos = { ...escribano, calculoId: snap.id };
  await publicarResultadoEdicion(pool, datos);
  const { acta } = await generarActa(pool, { ...datos, datos: { operationId: uuid(), confirmar: true } });
  await mkdir("dist/ensayo-2027", { recursive: true });
  for (const formato of ["CSV", "PDF"]) {
    const archivo = await descargarActa(pool, { ...escribano, actaId: acta.id, formato });
    assert.equal(createHash("sha256").update(archivo.contenido).digest("hex"), archivo.sha256);
    if (formato === "CSV")
      for (const c of referencia)
        assert.ok(
          archivo.contenido
            .toString()
            .split("\n")
            .some((l) => l.includes(c.nombre) && l.includes(c.final.toFixed(2))),
        );
    await writeFile(`dist/ensayo-2027/acta.${formato.toLowerCase()}`, archivo.contenido);
  }
  console.log("Verificados rubros, clasificación y acta CSV/PDF");
}
await withIsolatedSchema(url, ensayo);

const fmt = (x) => x.toFixed(2).replace(".", ",");
const informe = [
  "# Ensayo de votación 2027 · tres jornadas",
  "",
  "Datos ficticios. Los mismos tres jurados califican las tres noches. Sin sanciones, ausencias ni suspensiones.",
  "La referencia se calcula desde las notas antes de ejecutar el motor. Se contrastan las 75 puntuaciones por rubro y comparsa, la clasificación y los totales del CSV publicado.",
  "",
  "## Clasificación completa · 630 notas",
  "",
  "| Puesto | Comparsa | Generales | Individuales exactos | Total |",
  "|---:|---|---:|---:|---:|",
  ...referencia.map(
    (r, i) => `| ${i + 1} | ${r.nombre} | ${r.general} | ${r.individual}/3 | **${fmt(r.final)}** |`,
  ),
  "",
  "Se toman las celdas del Word (§§135–401): Coreografía tiene seis notas posibles, máximo 30 por noche. El reparto de especialidades fuera de las tablas es un supuesto del ensayo. Se usa una entrada por comparsa para cada conjunto, un solo candidato por rubro individual y cuatro nominaciones aleatorias por comparsa. De la categoría infantil se incluye la excepción confirmada del §417.",
  "",
  "Los 25 rubros incluyen un Carro Alegórico y una Carroza de Reina por comparsa. Ambos acumulan por separado. Con varios carros alegóricos solo aporta el mejor acumulado de las jornadas válidas (D24).",
  "",
  "## Control por rubro",
  "",
  "Cada celda muestra noche 1 + noche 2 + noche 3 → resultado. En Reina Infantil se muestran ambos trajes y cuenta únicamente el mejor promedio de la misma candidata para su premio propio, sin aportar a la general. El redondeo es solo de presentación.",
];
for (const [modo, titulo] of [
  ["FIJO_GENERAL", "Generales · se acumulan"],
  ["FIJO_INDIVIDUAL", "Individuales · se promedian"],
  ["ALEATORIO", "Aleatorios · se promedian y no aportan"],
]) {
  informe.push(
    "",
    `### ${titulo}`,
    "",
    `| Rubro | ${nombres.join(" | ")} | Ganadora del rubro |`,
    "|---|---|---|---|---|",
  );
  for (const r of rubros.filter((r) => r.modo === modo)) {
    const filas = r.series.map((series, c) =>
      series
        .map(
          (s, i) =>
            `${r.reina ? `T${i + 1}: ` : ""}${s.join(" + ")} → ${fmt(suma(s) / (modo === "FIJO_GENERAL" ? 1 : 3))}${r.reina && suma(s) === r.brutos[c] ? " ✓" : ""}`,
        )
        .join("<br>"),
    );
    informe.push(
      `| ${r.nombre} | ${filas.join(" | ")} | ${nombres[r.brutos.indexOf(Math.max(...r.brutos))]} |`,
    );
  }
}
const csv = ["Jornada;Jurado;Especialidad;Modalidad;Rubro;Subrubro;" + nombres.join(";")];
informe.push("", "## Nueve planillas · corrida completa");
for (const n of indices)
  for (const j of indices) {
    informe.push(
      "",
      `### Noche ${n + 1} · J${j + 1} ${especialidades[j]}`,
      "",
      `| Rubro | Subrubro | ${nombres.join(" | ")} |`,
      "|---|---|---:|---:|---:|",
    );
    for (const r of rubros)
      for (const f of r.filas.filter((f) => f.j === j)) {
        const notas = f.notas.map((ns) => ns[n]);
        informe.push(`| ${r.nombre} | ${f.item} | ${notas.join(" | ")} |`);
        csv.push([n + 1, `J${j + 1}`, especialidades[j], r.modo, r.nombre, f.item, ...notas].join(";"));
      }
  }
informe.push(
  "",
  "## Repetir la prueba",
  "",
  "Desde `api/`, con `TEST_DATABASE_URL` descartable en `.env`, ejecutar `node --env-file=.env scripts/ensayo-2027.js`. Genera el acta PDF y CSV y `planillas.csv` en `api/dist/ensayo-2027/`. Cada corrida utiliza un esquema temporal distinto. Los identificadores y las fechas del acta cambian; las notas son reproducibles.",
);
await writeFile("../docs/tasks/reglamento-2027/ensayo-2027.md", informe.join("\n") + "\n");
await writeFile("dist/ensayo-2027/planillas.csv", "\uFEFF" + csv.join("\r\n") + "\r\n");
