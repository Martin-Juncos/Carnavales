# Comisario de Corsos · plan de implementación

**Estado: fases 01–06 implementadas y verificadas; 07 con verificación técnica completada y pasos presenciales pendientes, 15/12/2026.** Administración registra la designación para cada una de las cuatro noches, incluida premiación. El [panel del Comisario](../../voting/comisario-api.md) recupera tiempos orientativos, conteos e incidentes pendientes en el dispositivo. Tras sincronizar permite emitir y rectificar planillas e informes en PDF. El Escribano consulta las muestras en Penalizaciones y puede vincular incidentes con un acta según D14. Quedan pendientes los ensayos de campo e impresión, el reloj oficial y la aprobación documental.

## Alcance y autoridad

El [proyecto 2027](../reglamento-2027/spec.md) tiene aprobación parcial. La [auditoría, secciones 5 y 6](../reglamento-2027/auditoria-proyecto-2027.md) distingue los controles presenciales aprobados de las sanciones y horarios en borrador. Las siguientes pantallas, permisos nuevos y estados son propuestas de diseño.

- **Comisario:** controla orden, horarios, integrantes e incidentes; responde por la planilla junto con las firmas que correspondan. Coordina al menos tres ayudantes. Registrar sus nombres no les concede acceso.
- **COC:** designa al Comisario y resuelve excepciones. Referenciar sus resoluciones sin crear una cuenta colectiva.
- **Escribano:** recibe el informe y conserva la exclusividad para registrar o anular penalizaciones antes del cierre total. El informe no modifica puntos, votos, orden oficial ni cierres.
- **Custodia:** acompañar el traslado físico y el escrutinio no otorga acceso a notas, PDF de jurados ni resultados internos.

Contratos: [decisiones D14 y D15 para 2027](../../voting/decision-questions.md), [configuración](../../voting/configuracion-api.md), [penalizaciones](../../voting/penalizaciones-api.md), [cierre total](../../voting/cierre-total-api.md), [actas de jornada](../../voting/actas-jornada-api.md) y [resultados](../../voting/resultados-api.md).

## Entregas y dependencias

| Hito | Trabajo | Criterio para avanzar |
| --- | --- | --- |
| A. Una pasada en entorno de prueba | [01 Acceso y jornada](issues/01-acceso.md) → [02 Cronometraje](issues/02-tiempo.md) y [03 Conteo e incidentes](issues/03-control.md) en paralelo | En tablet se identifica la comparsa, se registran tiempos, conteo y una falla de sonido y se recupera todo al recargar. |
| B. Ensayo de una noche | Tras 02 y 03: [04 Operación sin conexión](issues/04-sin-conexion.md) y [05 Planillas e informes](issues/05-informes.md) | Dos comparsas, pérdida de red y reinicio: datos reconciliados, planillas imprimibles y un informe sin duplicados. |
| C. Integración y habilitación | Tras 04 y 05: [06 Entrega al Escribano](issues/06-escribano.md) → [07 Custodia y ensayo general](issues/07-ensayo.md) | Trazar un caso justificado y uno penalizado hasta el informe y verificar el secreto del voto y el cierre total. El secreto del voto quedó cubierto por prueba automatizada; el resto del cotejo y la habilitación son presenciales. |

Desde 01 diseñar la sincronización. En cada tarea entregar migraciones versionadas cuando correspondan, API, interfaz responsive, pruebas y actualización de contratos. Usar el patrón modular de [API](../../../api/README.md) y [cliente](../../../client/README.md). Probar con datos descartables. Habilitar por edición tras el ensayo; ante fallas seguir el protocolo en papel y conservar los registros para conciliación.

## Decisiones que requieren confirmación

| Antes de | Pregunta y responsable | Mientras esté abierta |
| --- | --- | --- |
| Relevos de Comisario | COC y responsable del sistema: ¿cómo se autorizan y documentan revocaciones y suplencias? | Alta única por jornada, sin reemplazo automático. |
| 02 como reloj oficial | Organización: ¿qué equipo marca la hora, cómo se sincronizan los extremos y qué hacer ante discrepancias o cortes? COC: confirmar límites, tolerancias, interrupciones y fracciones de minuto. | Registrar marcas reales y fuente. Sin reglas automáticas de descuento, pausa o cambio de turno. |
| 05 oficial | COC y Escribano: validar modelos, firmantes por documento, negativa de firma, rectificaciones, conservación de adjuntos y circuito físico. | Generar muestras para firma manuscrita. No equiparar un clic con una firma. |
| 06 y 07 | COC: aclarar batería (1 punto fijo o 0,50 por minuto), efecto del mínimo en premios y tratamiento de informes pendientes al cierre. ¿La lectura en escrutinio solo comunica decisiones previas? | Mantener D14. Cualquier modificación de cálculo, bloqueo de cierre o reapertura requiere decisión documentada y tarea propia. |

Registrar las respuestas en el registro de decisiones enlazado arriba. Pantallas públicas y captura simultánea por ayudantes quedan para una segunda entrega, una vez validado el reloj y la atribución de cada operación.
