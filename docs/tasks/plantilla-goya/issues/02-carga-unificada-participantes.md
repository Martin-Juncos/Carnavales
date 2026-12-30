# Issue 02: carga unificada de participantes y competencias

## Problema

La configuración separaba el padrón por comparsa de la participación/nominación
por rubro. Eso duplicaba pasos y podía crear participante y sujeto sin que las
nominaciones siguientes se guardaran correctamente.

## Alcance

- Combinar comparsas y carga de participantes/competencias en un paso de
  configuración.
- Guardar por fila, en una única transacción, sujeto, participante cuando
  corresponda, integrantes de grupo, nominaciones a varias competencias,
  filas por especialidad y auditoría.
- Permitir reutilizar un sujeto existente para sumar competencias que todavía no
  tenga asociadas.
- Derivar las especialidades desde los rubros y conservar la preparación
  posterior de planillas por jornada.
- Mostrar «Batería» como nombre predeterminado de la especialidad que antes se
  llamaba «Música», conservando las asociaciones evaluativas existentes.

No se importa el Excel Ita Vera como padrón definitivo. Sus cupos y datos
incompletos no se convierten en reglas; los topes continúan editables y se
validan en API/PostgreSQL.

## Criterios de aceptación

- [x] La operación administrativa está protegida por sesión y rol
  `ADMINISTRADOR`; la identidad auditada deriva de `request.usuario.id`.
- [x] El endpoint `POST
  /api/admin/ediciones/:edicionId/versiones/:versionId/comparsas/:comparsaId/candidaturas`
  valida edición, versión borrador, comparsa activa, tipos de sujeto, hojas,
  especialidades, referencias y duplicados.
- [x] Una fila puede asociarse a varios rubros; cada nominación crea las filas
  manuales para las especialidades ya configuradas en cada rubro.
- [x] Participante/sujeto/integrantes/nominaciones/auditoría se confirman o se
  revierten en conjunto.
- [x] La interfaz carga personas, parejas, grupos y elementos desde una
  planilla por comparsa y permite reutilizar sujetos existentes.
- [x] Se elimina el paso independiente de participación del stepper, sin quitar
  la revisión de filas base y exclusiones.
- [x] La generación/sincronización de planillas por noche sigue siendo un paso
  posterior y deriva de la versión, especialidad y asignaciones.

## Verificación

- API: pruebas de integración con base descartable para guardado permitido,
  múltiples competencias, contexto inválido y rollback por tope.
- Cliente: pruebas de fila de persona/grupo, reutilización de sujeto, rechazo
  del servidor y paso unificado; suite completa y build.

## Estado

Implementación y verificación técnica completadas.
