# Parejas en el flujo de participantes

## Alcance confirmado

El responsable del proyecto solicita registrar parejas desde el mismo flujo que
las figuras individuales: elegir rubro, ingresar ambos nombres y conservar una
puntuación conjunta. Incluye cordoneras y evita cruces con otros rubros de parejas.

## Implementación

- Alta contextual dentro de Participantes: rubros primero, dos campos para parejas,
  confirmación y ficha conjunta. Los rubros de persona y pareja no se mezclan.
- Parejas anteriores visibles aunque no tengan filas; edición de nombres sin
  interpretar ni dividir automáticamente el texto anterior.
- API admite nominación directa de parejas nominativas y no genera cruces de
  parejas por tipo. El checklist aplica la misma exclusión.
- Se conservan filas anteriores. Las generadas se excluyen/restauran en borrador;
  las manuales usan el contrato existente de nominaciones.
- No cambia el esquema: los nombres se guardan como nombre conjunto de un único
  sujeto evaluable. No hay puntuaciones individuales de los integrantes.

Contrato: [configuración y planilla](../../../voting/configuracion-api.md#planilla).
Flujo: [guía de uso](../../../user-guide.md#anotar-cordoneras-u-otras-parejas).

## Verificación

Pruebas de API y cliente cubren nominación explícita, ausencia de cruces,
conservación de filas previas, permisos, congelación, confirmación, edición de
parejas anteriores y recuperación de una nominación fallida sin duplicar el sujeto.

Resultado: `api/npm test` 388/388; `client/npm test` 245 pruebas de Vitest y
57 de Node aprobadas; `client/npm run build` correcto.
Revisión visual del componente real con datos de ejemplo a 1280 y 390 px,
incluido el modal de edición en tema oscuro. No se operó sobre los datos del
administrador: el navegador de verificación no compartía su sesión.
