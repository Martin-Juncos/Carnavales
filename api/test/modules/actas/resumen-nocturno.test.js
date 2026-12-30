import assert from "node:assert/strict";
import test from "node:test";
import { PDFDocument } from "pdf-lib";
import { generarPdfResumenNocturno, obtenerResumenNocturno } from "../../../src/modules/actas/resumen-nocturno.js";

test("el resumen nocturno genera un PDF imprimible para una planilla recibida", async () => {
  const pdf = await generarPdfResumenNocturno({
    edicion: { nombre: "Carnaval", anio: 2027 },
    noche: { nombre: "Primera noche", orden: 1, fecha: new Date("2027-01-01T00:00:00Z") },
    actor: { nombre: "Escribano" },
    planillas: [{
      id: "planilla-1", especialidad_nombre: "Bateria", jurado_nombre: "Jurado Uno",
      items: [
        { comparsa: "Comparsa A", rubro: "Musica", itemEvaluado: "Bateria", participanteGrupo: "Comparsa completa", autorNombre: "Jurado Uno", valor: 5 },
        { comparsa: "Comparsa A", rubro: "Musica", itemEvaluado: "Ritmo", participanteGrupo: "Comparsa completa", autorNombre: "Jurado Uno", valor: 0, noPresentado: true },
      ],
    }],
  });
  assert.ok(pdf.length > 500);
  const documento = await PDFDocument.load(pdf);
  assert.ok(documento.getPageCount() >= 1);
  assert.match(documento.getTitle(), /Primera noche/);
});

test("no revela el resumen mientras la noche está abierta", async () => {
  const consultas = [];
  const client = {
    query: async (sql) => {
      consultas.push(sql);
      if (sql.includes("FROM noche n JOIN edicion e")) {
        return { rows: [{ id: "noche", estado: "OPEN", tipo: "COMPETENCIA" }] };
      }
      return { rows: [] };
    },
    release() {},
  };
  const pool = { connect: async () => client };
  await assert.rejects(
    obtenerResumenNocturno(pool, {
      edicionId: "00000000-0000-4000-8000-000000000001",
      nocheId: "00000000-0000-4000-8000-000000000002",
      actorId: "escribano",
    }),
    (error) => error.codigo === "noche_no_habilitada" && error.status === 409,
  );
  assert.ok(consultas.includes("ROLLBACK"));
  assert.equal(consultas.some((sql) => sql.includes("FROM puntaje_recibido")), false);
});
