# Agregar especialidades a rubros con filas de planilla

## Problema

En Administración, seleccionar otra especialidad (por ejemplo Vestuario) en un
rubro con filas existentes devolvía `409 con_dependencias`.
El reemplazo borraba todos los vínculos antes de reinsertarlos; la FK de
`fila_planilla` impedía borrar incluso los que seguían seleccionados.

## Corrección

Se conservan los vínculos seleccionados y solo se eliminan los retirados.
La operación bloquea la versión para serializar los reemplazos y exige
`BORRADOR` incluso si no cambia la selección. Se mantiene auditoría transaccional.
Retirar un vínculo con filas sigue bloqueado y revierte la operación.

Contrato: [configuración](../../../voting/configuracion-api.md#reglamento-en-borrador).

## Verificación

Prueba de regresión contra PostgreSQL descartable: agregar y repetir la selección
conserva las filas; retirar una especialidad usada se rechaza sin cambios;
una versión publicada rechaza guardar la misma selección.
La prueba reprodujo el `409 con_dependencias` antes de la corrección.
