# Orden de desfile antes de votar

**Estado:** implementado en cliente y API y verificado con pruebas
automatizadas (API, cliente, build y ensayos en base descartable). La
preparación requiere confirmación en borrador, señala rubros manuales o
nominativos sin registrar sin bloquear el guardado, valida el orden al abrir y
permite previsualizar la selección por noche. Ensayo presencial con jurado
humano pendiente.

## Problema

El administrador pudo ordenar desde Reina de Comparsa y después vio cuatro
filas generales por encima en el resumen del jurado. La apertura en borrador
ejecutaba una sincronización que podía crear sujetos, generar filas y ampliar
selecciones. La API admitía una jornada sin orden interno confirmado.
Las pruebas reproducen ambos problemas por separado. No se reconstruyó la
edición original de la captura.

## Alcance y secuencia

1. [Preparar el catálogo antes de ordenar](issues/01-preparacion.md).
2. [Confirmar el orden y revisar las planillas](issues/02-orden.md).
3. [Validar la apertura y comprobar la vista del jurado](issues/03-apertura.md).

Se conserva el [orden por comparsa y versión](../../voting/configuracion-api.md#orden-de-desfile-por-comparsa),
separado del orden de salida de las comparsas. Se mantienen las reglas de
[apertura por noche](../../voting/configuracion-api.md#apertura-de-noche).
La propuesta exige confirmar el orden aunque se acepte el predeterminado.
Los órdenes existentes completos se conservan. No se reconstruyen noches históricas.

## Criterios de aceptación

- Antes de guardar, se ven los participantes y todos los subrubros evaluables
  aplicables. Se pueden intercalar y revisar por especialidad.
- Una incorporación posterior en borrador aparece pendiente al final y conserva
  el orden relativo previo. La apertura indica qué falta y dónde resolverlo.
- La vista previa por noche y especialidad y el resumen del jurado coinciden
  fila por fila. Abrir no incorpora, quita ni reordena filas.
- Cambiar una jornada pendiente deja intactas las abiertas, cerradas y suspendidas.
  No se modifican votos, puntajes, reglas de evaluación ni premios.
