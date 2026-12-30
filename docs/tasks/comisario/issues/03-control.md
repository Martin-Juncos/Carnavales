# 03 · Conteo e incidentes

**Implementada en línea.** [Plan](../spec.md) · [Contrato](../../../voting/comisario-api.md) · [Guía](../../../user-guide.md).

- Comparar planilla declarada y conteo observado desde el pitido hasta el último ingreso. Registrar consulta a lista de buena fe y diferencias. Separar total, bailarines, menores entre bailarines, ritmistas y mayores de 11 entre ritmistas.
- Mostrar los controles de composición aprobados según la [auditoría](../../reglamento-2027/auditoria-proyecto-2027.md), sin decidir elegibilidad para premios.
- Registrar hechos por jornada o pasada: momento, descripción, participantes, evidencia referenciada, comunicación al servicio y COC, descargo y resolución si existen. Permitir una falla general y varios incidentes en la misma pasada.

**Aceptación:** probar 119 y 120 integrantes, subgrupos inconsistentes, una falla de sonido justificada y una demora sin resolución. Ninguna observación genera una sanción.

## Evidencia

- Migración `0050-controles-desfile.sql`: registros inmutables, versiones por ámbito y vínculo de ampliaciones con su incidente.
- `api/test/modules/comisario/acceso.test.js`: límites, composición por categoría, autorización, conflictos, reenvío, múltiples incidentes, auditoría y eliminación completa.
- `client/src/features/comisario/Controles.test.jsx`: diferencias, lista de buena fe, resolución posterior y conservación del conteo al informar una incidencia.
- Ensayo pendiente en tablet: alternar entre el cronómetro, un conteo y una incidencia general. Volver a entrar y cotejar con la planilla de control. Usar datos descartables.
