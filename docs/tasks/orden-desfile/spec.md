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

## Trazabilidad de pasadas (Fase 12 · P18 tarea 83)

Cadena actual de datos del desfile hasta el voto persistido:

`participante → sujeto_evaluable → fila_planilla (rubro_version × sujeto_evaluable × especialidad) → orden_desfile_comparsa → configuracion_planilla_noche_fila → puntaje_recibido`

Puntos auditados que agrupaban todas las filas de una misma `PERSONA` por su
primera aparición (`MIN(odc.orden) OVER (PARTITION BY f.sujeto_id)` o
agrupación de bloques en UI):

1. `api/src/modules/reglamento/orden-desfile.js` (`cargarOrdenDesfile`, `propagarOrdenANochesDraft`, `agruparItemsDePersona`)
2. `api/src/modules/reglamento/planillas-noche.js` (`listarCandidatasPlanillaNoche`, `consultarPlanillaNoche`)
3. `api/src/modules/reglamento/publicacion-reglamento.js` (`obtenerVistaPrevia`)
4. `client/src/features/admin/ediciones/OrdenDesfileComparsa.jsx` (`agruparEnBloques`)

Cuando una comparsa define pasadas explícitas en `pasada_desfile_comparsa` y
`pasada_desfile_criterio` (migración `0069`), las consultas y la propagación
ordenan por `(pasada.orden, criterio.orden)` sin reagrupar por `sujeto_id`.
Las ediciones históricas y pruebas legadas sin pasadas explícitas conservan el
ordenamiento anterior intacto.

## Administración y Jurado (P33)

En **Modo pasadas y bloques**, cada criterio obligatorio se puede trasladar
a otra posición del mismo sujeto. Elegir la misma posición agrupa criterios;
**Nueva pasada** separa uno y conserva el bloque y la representación iniciales.
Las especialidades acompañan al criterio. Si ya hay una referencia al mismo
rubro en destino, se activa sin duplicarla. Las demás referencias no puntúan.

Al trasladar la última obligación, la aparición de origen se conserva como
informativa si quedan referencias o cambia el bloque o la representación.
Si queda vacía y ambos coinciden, se integra en el destino. El guardado requiere
validación de cobertura y confirmación en modal.

El Jurado comienza con tarjetas para pasadas explícitas, incluso sin bloques,
grises ni referencias. Un recorrido solo sintético conserva la vista por ítem.
La preferencia guardada del Jurado prevalece sobre la vista inicial.

En Reglamento, el alta y la edición de rubros aleatorios de grupo o pareja
requieren un cupo colectivo por comparsa (entero de 1 a 200). El alta no envía
el máximo personal. Este intervalo técnico no ratifica C2.
