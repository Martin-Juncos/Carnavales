import { PDFDocument, StandardFonts } from "pdf-lib";
import { ErrorDominio } from "../../shared/errores.js";
import { registrarAuditoria } from "../../shared/auditoria.js";
import { cargarItemsPlanilla } from "./actas-jornada.js";
import { sha256 } from "./acta-jornada-contenido.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validarId(valor) {
  if (!uuid.test(valor ?? "")) throw new ErrorDominio("noche_inexistente", "La noche no existe.", 404);
  return valor;
}

function texto(valor) {
  return String(valor ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7e]/g, "?");
}

export async function generarPdfResumenNocturno({ edicion, noche, planillas, actor }) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Resumen nocturno - ${noche.nombre}`);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  let pagina;
  let y;
  let numeroPagina = 0;
  function nuevaPagina() {
    pagina = pdf.addPage([595, 842]);
    numeroPagina += 1;
    y = 795;
    pagina.drawText(texto(`RESUMEN DE VOTACION - ${edicion.nombre} ${edicion.anio}`), { x: 35, y, size: 12, font: negrita });
    y -= 22;
    pagina.drawText(texto(`${noche.nombre} | Noche ${noche.orden} | ${noche.fecha?.toISOString?.().slice(0, 10) ?? ""}`), { x: 35, y, size: 10, font: normal });
    y -= 28;
  }
  function linea(valor, { negrita: fuerte = false, sangria = 0 } = {}) {
    if (y < 105) nuevaPagina();
    const fuente = fuerte ? negrita : normal;
    const limpio = texto(valor);
    let resto = limpio;
    while (resto.length) {
      if (y < 105) nuevaPagina();
      let fin = Math.min(resto.length, 105);
      while (fin > 1 && fuente.widthOfTextAtSize(resto.slice(0, fin), 9) > 520 - sangria) fin -= 1;
      pagina.drawText(resto.slice(0, fin), { x: 35 + sangria, y, size: 9, font: fuente });
      resto = resto.slice(fin);
      y -= 14;
    }
  }
  nuevaPagina();
  linea(`Planillas recibidas: ${planillas.length}`, { negrita: true });
  y -= 10;
  const totalesComparsa = new Map();
  let totalNoche = 0;
  for (const planilla of planillas) {
    linea(`${planilla.especialidad_nombre} | Jurado: ${planilla.jurado_nombre} | Planilla: ${planilla.id}`, { negrita: true });
    let subtotalPlanilla = 0;
    const subtotales = new Map();
    for (const item of planilla.items) {
      const valor = item.noPresentado ? 0 : Number(item.valor);
      if (!Number.isFinite(valor)) throw new Error("Puntaje recibido invalido");
      linea(`${item.comparsa} | ${item.rubro} / ${item.itemEvaluado} | ${item.participanteGrupo} | ${item.autorNombre}: ${item.noPresentado ? "No se presento (0)" : valor}`, { sangria: 10 });
      subtotalPlanilla += valor;
      subtotales.set(item.comparsa, (subtotales.get(item.comparsa) ?? 0) + valor);
      totalesComparsa.set(item.comparsa, (totalesComparsa.get(item.comparsa) ?? 0) + valor);
    }
    for (const [comparsa, subtotal] of subtotales) linea(`Subtotal ${comparsa}: ${subtotal}`, { negrita: true, sangria: 10 });
    linea(`Subtotal jurado / especialidad: ${subtotalPlanilla}`, { negrita: true });
    totalNoche += subtotalPlanilla;
    y -= 12;
  }
  linea("TOTALES DE CONTROL DE NOTAS RECIBIDAS", { negrita: true });
  for (const [comparsa, total] of totalesComparsa) linea(`${comparsa}: ${total}`);
  linea(`Total aritmetico de la noche: ${totalNoche}`, { negrita: true });
  linea("Estos subtotales son de control. No aplican formulas, penalizaciones ni premios finales.");
  if (y < 150) nuevaPagina();
  y -= 35;
  linea("Firma del Escribano: ________________________    Aclaracion: ________________________");
    linea(`Escribano: ${actor?.nombre ?? ""} | Fecha de emision: ${new Date().toISOString()}`);
  for (const [indice, hoja] of pdf.getPages().entries()) {
    hoja.drawText(`Pagina ${indice + 1} de ${pdf.getPageCount()}`, { x: 480, y: 35, size: 8, font: normal });
  }
  return Buffer.from(await pdf.save());
}

export async function obtenerResumenNocturno(pool, { edicionId, nocheId, actorId }) {
  validarId(edicionId);
  validarId(nocheId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [noche] } = await client.query(
      `SELECT n.id, n.nombre, n.orden, n.fecha, n.estado, n.tipo,
              e.id AS edicion_id, e.nombre AS edicion_nombre, e.anio
         FROM noche n JOIN edicion e ON e.id = n.edicion_id
        WHERE n.id = $1 AND e.id = $2 AND e.retirada_en IS NULL FOR SHARE OF n, e`,
      [nocheId, edicionId],
    );
    if (!noche || noche.tipo !== "COMPETENCIA") throw new ErrorDominio("noche_inexistente", "La noche no existe.", 404);
    if (noche.estado !== "CLOSED") throw new ErrorDominio("noche_no_habilitada", "El resumen requiere la noche cerrada.", 409);
    let { rows: [resumen] } = await client.query("SELECT id, contenido, hash_sha256 FROM resumen_nocturno WHERE noche_id = $1", [nocheId]);
    if (!resumen) {
      const { rows: planillas } = await client.query(
        `SELECT pr.id, pr.version_id, a.especialidad_id, u.nombre AS jurado_nombre,
                esp.nombre AS especialidad_nombre
           FROM planilla_recibida pr
           JOIN asignacion_jurado a ON a.id = pr.asignacion_id
           JOIN usuario u ON u.id = a.jurado_id
           JOIN especialidad esp ON esp.id = a.especialidad_id
          WHERE a.edicion_id = $1 AND a.noche_id = $2
          ORDER BY esp.orden, u.nombre, pr.id FOR SHARE OF pr`,
        [edicionId, nocheId],
      );
      if (!planillas.length) throw new ErrorDominio("sin_planillas_recibidas", "No hay planillas recibidas.", 409);
      for (const planilla of planillas) {
        planilla.items = await cargarItemsPlanilla(client, { edicionId, nocheId, planilla });
      }
      const { rows: [actor] } = await client.query("SELECT nombre FROM usuario WHERE id = $1", [actorId]);
      const contenido = await generarPdfResumenNocturno({
        edicion: { nombre: noche.edicion_nombre, anio: noche.anio }, noche, planillas, actor,
      });
      const hash = sha256(contenido);
      const resultado = await client.query(
        `INSERT INTO resumen_nocturno (edicion_id, noche_id, generado_por, contenido, hash_sha256)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT (noche_id) DO NOTHING RETURNING id, contenido, hash_sha256`,
        [edicionId, nocheId, actorId, contenido, hash],
      );
      resumen = resultado.rows[0] ?? (await client.query("SELECT id, contenido, hash_sha256 FROM resumen_nocturno WHERE noche_id = $1", [nocheId])).rows[0];
      if (resultado.rows[0]) {
        await registrarAuditoria(client, { actorId, operacion: "resumen_nocturno_generado", entidadTipo: "resumen_nocturno", entidadId: resumen.id, edicionId });
      }
    }
    await registrarAuditoria(client, { actorId, operacion: "resumen_nocturno_descargado", entidadTipo: "resumen_nocturno", entidadId: resumen.id, edicionId });
    await client.query("COMMIT");
    return { contenido: resumen.contenido, sha256: resumen.hash_sha256, filename: `resumen-nocturno-${noche.orden}.pdf` };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
