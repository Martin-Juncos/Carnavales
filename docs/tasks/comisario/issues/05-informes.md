# 05 · Planilla por pasada e informe nocturno

**Implementada para validación; ensayo en papel y aprobación pendientes.** [Plan](../spec.md) · [Contrato](../../../voting/comisario-api.md) · [Guía](../../../user-guide.md).

- Consolidar horarios, conteos, hechos, descargos y referencias. Revisar pendientes antes de confirmar la planilla de control en modal. Distinguir esta acción del cierre de votación.
- Imprimir planilla de conteo con espacios para Comisario y representante legal, constancias por incidente e informe por noche, incluso sin novedades. Registrar referencia del ejemplar firmado y firmas pendientes.
- Para documentos oficiales, conservar bytes, versión y SHA-256. Toda rectificación agrega motivo, autor y referencia a la versión anterior.

**Aceptación:** reconstruir una pasada desde el informe, verificar el hash descargado, recuperar la primera versión tras rectificar y demostrar que los PDF no contienen notas. Ensayar impresión y firma en papel.

## Evidencia y ensayo

- `api/test/modules/comisario/documentos.test.js`: lectura del texto de ambos PDF, SHA-256 de la descarga, conservación de bytes tras rectificar, autorización, reenvío concurrente, referencias y noche sin novedades.
- `client/src/features/comisario/Documentos.test.jsx`: cola sin acuse, revisión en modal, reintento con UUID estable, motivo, descarga, verificación y referencia.
- Pendiente con COC y Escribano: imprimir ambas muestras, cotejar una pasada y sus ampliaciones, ensayar firmas, negativa y recepción, validar rectificaciones, adjuntos y custodia.
