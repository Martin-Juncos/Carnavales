# Custodia nocturna del Escribano

El Escribano puede abrir una edición configurada y cada jornada competitiva
desde su panel. Ambas aperturas reutilizan las precondiciones transaccionales y
las claves idempotentes de la API administrativa. No modifican la configuración.

Al cerrar una jornada, el Escribano imprime el lote de actas individuales,
recaba las firmas de los jurados y descarga el resumen nocturno de notas y
subtotales. Firma ese resumen y lo guarda en el mismo sobre, para entrega de
custodia a la policía. El sistema registra la descarga, pero no acredita la
impresión, las firmas, el lacrado ni la entrega física.

El PDF nocturno es una constancia de control aritmético de las notas recibidas.
Los resultados oficiales y su desglose por noche permanecen en la vista de
resultados tras el cierre total y el escrutinio.

Contrato: [actas de jornada](../../voting/actas-jornada-api.md).
