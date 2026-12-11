// Fixture visual de desarrollo. No forma parte de la entrada de producción.
import React from "react";
import { createRoot } from "react-dom/client";
import { ImportarNomina } from "../../src/features/admin/ediciones/importacion/ImportarNomina.jsx";
import "../../src/styles/tokens.css";

const rubros = [{ id: "baile", nombre: "Mejor Bailarina", tipoSujeto: "PERSONA" }];
const api = {
  async previsualizarImportacionNomina(_edicion, _comparsa, cuerpo) {
    return { ok: true, cuerpo: { revision: "fixture", nuevos: cuerpo.items.length, existentes: 0, sinRubros: 0,
      distribucion: cuerpo.items.map((i) => ({ nombre: i.nombre, asignaciones: i.rubroIds.map((id) => ({
        rubroId: id, nombre: rubros[0].nombre, especialidades: [{ nombre: "Danza" }],
      })) })) } };
  },
  async confirmarImportacionNomina() { return { ok: true, cuerpo: { nuevos: 1, filasCreadas: 1 } }; },
};
createRoot(document.getElementById("root")).render(
  <main style={{ padding: "1rem", maxWidth: "1100px", margin: "auto", fontFamily: "system-ui" }}>
    <h1>Prueba de importación</h1><p>Datos sintéticos. Esta pantalla no guarda en la API.</p>
    <ImportarNomina edicion={{ id: "fixture", nombre: "Edición de prueba", anio: 2027 }}
      comparsa={{ id: "fixture", nombre: "Comparsa de prueba" }} versionId="fixture" rubros={rubros} api={api} />
  </main>,
);
