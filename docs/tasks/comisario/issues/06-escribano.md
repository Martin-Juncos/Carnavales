# 06 · Entrega del informe y penalizaciones

**Implementada para ensayo con muestras y D14 vigente.** [Plan](../spec.md) · [Guía](../../../user-guide.md) · [Cierre total](../../../voting/cierre-total-api.md).

- Presentar al Escribano los informes por noche con versión, evidencia, resoluciones y pendientes. Vincular la constatación al registro existente mediante referencia de acta y relación verificable con la misma edición, noche y comparsa.
- Reutilizar el flujo de confirmación y anulación de [penalizaciones](../../../voting/penalizaciones-api.md). Prevenir duplicados por reenvío; distinguir incidentes diferentes del mismo tipo.
- Advertir antes del cierre total si hay informes pendientes conocidos. Tras el cierre, permitir lectura de informes para el escrutinio dentro de los permisos vigentes.

**Aceptación:** una falla justificada queda documentada sin descuento; una infracción confirmada por el Escribano se computa una vez. Probar anulación con historial, cierre concurrente, referencia cruzada y rechazo al Comisario que intenta sancionar.

## Evidencia

- `0052-penalizacion-informe.sql`: vínculo inmutable a versión e incidente de la pasada, con control de duplicados activos por tipo.
- `api/test/modules/escribano/penalizaciones.test.js`: consulta exclusiva, incidente ausente en versión previa, distintos hechos del mismo tipo, reenvío, anulación, carrera con cierre total, lectura posterior y eliminación completa en esquema descartable.
- `PenalizacionesEscribano.test.jsx` y `PanelEscribano.test.jsx`: consulta de evidencia, confirmación del vínculo, lectura tras cierre y avisos sin bloqueo.
- Revisión de dominio: se alineó la validación de `EXCESO_SHOW_BATERIA` con la restricción `0027`; un rubro padre con hijos evaluables no se ofrece ni se acepta (`409`) y no produce `500`.
- Pendiente: validación institucional de modelos y circuito físico. Se mantiene D14 hasta que se documenten las decisiones sobre batería, mínimos y tratamiento de informes al cierre.
