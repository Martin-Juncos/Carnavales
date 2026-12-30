# Simulación de resultados para el Escribano

Implementada como consulta no oficial para ensayos locales Goya V2.3. No ratifica C1 ni modifica sus bloqueos oficiales.

## Comportamiento

El panel de resultados ofrece comparar A (mejor nominado por noche + promedio), B (mejor promedio final + promedio), C (mejor por noche + suma) y D (mejor promedio final + suma). La acumulación se refiere a los individuales de las tres noches. Se muestran comparsas alfabéticamente, generales brutos, individuales computados, descuentos, total y detalle nocturno con nominados seleccionados. No se adjudican posiciones ni premios.

Si varios nominados empatan en promedio final, se conservan todos. Cuando sus parciales difieren, el subtotal nocturno individual se informa como no único; nunca se combinan las mejores noches de candidatos distintos en B/D. Los parciales son representaciones truncadas, no entradas para recalcular el total.

## Configuración y contrato

- `ENABLE_RESULT_SIMULATION=true` habilita la capacidad fuera de `NODE_ENV=production`; ausente o cualquier otro valor la deshabilita. En producción no se habilita aunque el flag sea verdadero.
- `GET /api/resultados/ediciones/:edicionId` incorpora `simulacionDisponible`.
- `POST /api/resultados/ediciones/:edicionId/simulaciones`, cuerpo vacío `{}`, requiere sesión de Escribano o Administrador. No acepta parámetros de fórmulas.
- Exige edición V2.3 cerrada, escrutinio abierto, tres noches competitivas cerradas, una versión congelada y filas oficialmente recibidas que coincidan con las esperadas. No admite suspensiones ni resuelve C3.
- Respuesta `200`: `tipo: SIMULACION`, `oficial: false`, `edicion`, `versionId`, `generadoEn`, `noches` y cuatro `escenarios`, cada uno con `codigo`, `formula` y `comparsas`. Los detalles incluyen `rubrosIndividuales`, noches y candidatos, sin identificadores de cálculo publicable ni posiciones.
- Errores: `401/403` de sesión/rol; `400 campos_invalidos` por cuerpo no vacío; `404 simulacion_no_disponible`; `409` por edición no cerrada, escrutinio no abierto, motor no compatible, noches incompletas o inconsistencias de recepción. Respuestas `Cache-Control: no-store`.

La lectura usa una transacción consistente y reutiliza las entradas y el motor oficiales. Solo persiste auditoría `simulacion_resultados_consultada`; no guarda resultados, empates ni actas. No requiere migraciones. El criterio interno de desempate del motor no se expone: no se proyectan clasificaciones.

## Verificación

Pruebas unitarias de cuatro fórmulas con aritmética independiente, nominado único, promedio entre jurados, descuentos, truncamiento y empates finales. El ensayo P17 comprueba permisos, confidencialidad previa al escrutinio, configuración, ausencia de snapshots publicables, conservación de votos y equivalencia del escenario A con el cálculo ratificado del fixture. Las pruebas históricas P8 conservan su comportamiento. Pruebas React de comparación, cambio de escenario, errores y ausencia de publicación.

## Límites

No hay historial de simulaciones, exportación ni PDF. Una simulación desaparece al recargar y se puede volver a ejecutar. La aprobación reglamentaria y el flujo oficial siguen separados. Referencia: [reglas V2.3](../../voting/goya-2027-v2-3.md).
