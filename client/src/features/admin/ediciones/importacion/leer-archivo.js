import { interpretarTabla, interpretarLineasPdf } from "./interpretar-nomina.js";

export async function leerArchivo(archivo, alProgreso, signal) {
  if (archivo.size > 15 * 1024 * 1024) throw new Error("El archivo supera el máximo de 15 MB.");
  const extension = archivo.name.split(".").at(-1).toLowerCase();
  if (!["pdf", "xlsx", "csv"].includes(extension)) throw new Error("Elegí un archivo PDF, XLSX o CSV.");
  const bytes = await archivo.arrayBuffer();
  const huellaArchivo = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
  let filas;
  let fuente;
  if (extension === "csv") {
    const { default: Papa } = await import("papaparse");
    const resultado = Papa.parse(new TextDecoder().decode(bytes), { skipEmptyLines: "greedy" });
    if (resultado.errors.length) throw new Error("El CSV tiene comillas o columnas mal formadas.");
    filas = interpretarTabla(resultado.data);
    fuente = resultado.data.map((r) => r.join(" | ")).join("\n");
  } else if (extension === "xlsx") {
    const { default: leer } = await import("read-excel-file/browser");
    const hojas = await leer(archivo);
    filas = [];
    const textos = [];
    for (const { sheet: hoja, data: tabla } of hojas) {
      signal?.throwIfAborted();
      if (!tabla.length) continue;
      filas.push(...interpretarTabla(tabla, hoja));
      textos.push(`${hoja}\n${tabla.map((r) => r.join(" | ")).join("\n")}`);
    }
    fuente = textos.join("\n\n");
  } else {
    ({ filas, fuente } = await leerPdf(bytes, alProgreso, signal));
  }
  if (filas.length > 500) throw new Error("La importación admite hasta 500 registros. Dividí el archivo.");
  return { filas, fuente, huellaArchivo, nombreArchivo: archivo.name };
}

function agruparLineas(items, pagina, ancho) {
  const lineas = [];
  for (const item of items.filter((i) => i.str?.trim()).sort((a, b) => b.transform[5] - a.transform[5] || a.transform[4] - b.transform[4])) {
    const y = item.transform[5];
    let linea = lineas.find((l) => Math.abs(l.y - y) < 4);
    if (!linea) { linea = { y, pagina, izquierda: "", centro: "", derecha: "" }; lineas.push(linea); }
    const x = item.transform[4] / ancho;
    const columna = x < 0.40 ? "izquierda" : x < 0.73 ? "centro" : "derecha";
    linea[columna] += `${linea[columna] ? " " : ""}${item.str}`;
  }
  return lineas;
}

async function crearOcr(alProgreso) {
  const [{ createWorker }, { default: workerPath }, { default: corePath }, { default: idioma }] = await Promise.all([
    import("tesseract.js"),
    import("tesseract.js/dist/worker.min.js?url"),
    import("tesseract.js-core/tesseract-core-lstm.wasm.js?url"),
    import("@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz?url"),
  ]);
  // Los recursos se sirven desde el propio sitio. El documento nunca sale del navegador.
  return createWorker("spa", 1, {
    workerPath, corePath, langPath: new URL(".", new URL(idioma, location.href)).href,
    workerBlobURL: false, gzip: true,
    logger: (m) => alProgreso?.(`Reconociendo texto: ${Math.round((m.progress ?? 0) * 100)} %`),
  });
}

async function leerPdf(bytes, alProgreso, signal) {
  const [pdfjs, { default: workerSrc }] = await Promise.all([
    import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
  const tarea = pdfjs.getDocument({ data: bytes, isEvalSupported: false });
  let ocr;
  const cancelar = () => { tarea.destroy(); ocr?.terminate(); };
  signal?.addEventListener("abort", cancelar, { once: true });
  try {
    const documento = await tarea.promise;
    if (documento.numPages > 40) throw new Error("El PDF admite hasta 40 páginas por importación.");
    const lineas = [];
    const textos = [];
    for (let numero = 1; numero <= documento.numPages; numero++) {
      signal?.throwIfAborted();
      alProgreso?.(`Leyendo página ${numero} de ${documento.numPages}…`);
      const pagina = await documento.getPage(numero);
      const contenido = await pagina.getTextContent();
      let actuales = agruparLineas(contenido.items, numero, pagina.view[2] - pagina.view[0]);
      if (contenido.items.map((i) => i.str ?? "").join("").trim().length < 20) {
        ocr ??= await crearOcr(alProgreso);
        const original = pagina.getViewport({ scale: 1 });
        const vista = pagina.getViewport({ scale: Math.min(2, 2200 / Math.max(original.width, original.height)) });
        const canvas = document.createElement("canvas");
        canvas.width = vista.width; canvas.height = vista.height;
        await pagina.render({ canvasContext: canvas.getContext("2d"), viewport: vista }).promise;
        const { data } = await ocr.recognize(canvas, {}, { blocks: true });
        const items = (data.blocks ?? []).flatMap((b) => b.paragraphs ?? []).flatMap((p) => p.lines ?? [])
          .flatMap((l) => l.words ?? []).map((w) => ({ str: w.text, transform: [1, 0, 0, 1, w.bbox.x0, canvas.height - w.bbox.y0] }));
        actuales = agruparLineas(items, numero, canvas.width);
        canvas.width = 0; canvas.height = 0;
      }
      lineas.push(...actuales);
      textos.push(`Página ${numero}\n${actuales.map((l) => `${l.izquierda} | ${l.centro} | ${l.derecha}`).join("\n")}`);
      pagina.cleanup();
    }
    return { filas: interpretarLineasPdf(lineas), fuente: textos.join("\n\n") };
  } finally {
    signal?.removeEventListener("abort", cancelar);
    await ocr?.terminate();
    await tarea.destroy();
  }
}
