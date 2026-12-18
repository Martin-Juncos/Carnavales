# Especificación: plantilla Goya para el reglamento en borrador

**Estado:** implementada en la API y en el cliente; contrato vigente en
[API de configuración de una edición](../../voting/configuracion-api.md#plantilla-goya-editable)
y flujo visible descrito en la [guía de uso](../../user-guide.md). Este documento
registra el alcance y las decisiones técnicas tomadas, no aprueba reglas
reglamentarias.

## Vigente: proyecto Goya 2027

La [precarga 2027](issues/03-proyecto-2027.md) sustituye el catálogo inicial
para nuevas aplicaciones. Los borradores anteriores se conservan. La guía y el
contrato enlazados arriba describen el flujo vigente.

Los nueve rubros infantiles se precargan como `FIJO_INDIVIDUAL` nominativo y
`suma_a_comparsa = false`. Son premios propios de la categoría y no contribuyen
al puntaje general; Reina Infantil conserva la selección del mejor traje solo
para su premio.

---

**Historial de la primera versión (`GOYA_BASE_V1`).** Lo que sigue documenta
el catálogo anterior, no los valores de la nueva precarga.

## Problema

La versión de reglamento de una edición 2027 nace vacía. Cargar a mano las
categorías, los rubros generales con sus subrubros, las premiaciones individuales
y la escala es repetitivo y propenso a errores. El reglamento de Goya (base
provisional aprobada para el motor v1, `D1`) y el Excel de premiaciones aportan
un catálogo de referencia, pero el texto oficial 2027 todavía no está disponible.

## Solución

Un endpoint administrativo aplica, en una sola transacción, una **plantilla
editable** sobre una versión en `BORRADOR`. La plantilla precarga datos; no fija
el reglamento definitivo ni adjudica premios. El administrador puede corregir,
reordenar, quitar o completar todo lo cargado antes de publicar, usando las
rutas existentes de reglamento.

La operación es idempotente por `version_reglamento.fuente = 'GOYA_BASE_V1'`,
no por marcas de tiempo, y registra auditoría en la misma transacción. Los
rubros del reglamento que no figuran en el Excel quedan en la categoría
«A revisar» y generan una advertencia no bloqueante en el checklist de
publicación: la decisión sobre si son premios derivados o competencias
separadas la toma el administrador editando la plantilla.

## Criterios de aceptación

- [x] Solo una versión en `BORRADOR` acepta la plantilla; cualquier otro estado
      responde `409 version_no_borrador`.
- [x] La identidad del actor se toma de la sesión (`request.usuario.id`),
      nunca del cuerpo; sin sesión responde `401` y sin rol `ADMINISTRADOR`, `403`.
- [x] Un reenvío sobre una versión ya marcada con la fuente de la plantilla no
      escribe nada y responde `200` con `{ aplicada: false, razon: "ya_aplicada", resumen }`.
- [x] La primera aplicación inserta el catálogo, la escala y las asociaciones de
      especialidades, marca la fuente y audita, todo en una transacción; un
      fallo revierte todo sin dejar filas parciales ni auditoría.
- [x] El resumen informa `categorias`, `rubrosGenerales`, `subrubros`,
      `premiaciones`, `adicionales` y `especialidades`.
- [x] La escala se crea con `1..5` (`D22`) solo si la versión no tenía escala;
      si ya existía, se conserva.
- [x] Se reutilizan las especialidades existentes de la edición; si no hay
      ninguna, se crean tres provisionales. Los nombres oficiales 2027 siguen
      pendientes (`R10`).
- [x] El checklist agrega una advertencia no bloqueante cuando aparece la
      categoría «A revisar».
- [x] Sin migraciones nuevas: se usan solo columnas y tablas existentes.

## Catálogo precargado

| Grupo | Cantidad | Modalidad provisional | Categoría |
| --- | ---: | --- | --- |
| Rubros generales raíz | 8 | `FIJO_GENERAL`, suman a comparsa | Rubros generales |
| Subrubros | 23 | sin modalidad, se suman al padre | Rubros generales |
| Competencias individuales | 22 (24 puestos) | `ALEATORIO`, cupo 1 por comparsa | Premiaciones individuales |
| Rubros a revisar | 9 | `ALEATORIO`, cupo 4 | A revisar |

La escala queda en `1..5`. Los códigos son slugs estables en español. El orden
de rubros es correlativo y único dentro de la versión, incluidos los hijos,
por la restricción `rubro_version_orden_uk`.

## Decisiones técnicas adoptadas por falta de regla definitiva

Estos valores son **provisionales y editables**; no constituyen una regla
reglamentaria aprobada:

- Los nueve rubros «A revisar» se cargan como `ALEATORIO` con cupo 4 y sin
  aporte a comparsa, para no adjudicar nada automáticamente. La instrucción
  permitía también `FIJO_INDIVIDUAL` «cuando corresponda»; como esa
  correspondencia depende de la decisión pendiente, se eligió la opción que no
  presume un resultado.
- `Reina del carnaval` recibe `puestos_premiados = 3` según el contrato; el
  resto de las premiaciones recibe `1`. Primera y Segunda princesa son los
  puestos 2 y 3 de Reina del carnaval, sin votaciones separadas.
- «SIN nota manual» en los subrubros se interpretó como «sin modalidad de
  cálculo propia»: los subrubros son hojas evaluables y se suman al padre,
  según la regla confirmada de ítems padre/hijo.
- Las especialidades provisionales son Coreografía, Vestuario y Batería. Si la
  edición ya tiene especialidades con otros nombres, se reutiliza la primera
  por `orden` para las que no coincidan por nombre; los nombres existentes
  «Música» y «Batería» se consideran equivalentes para mantener la asociación
  evaluativa. Siempre se puede cambiar después desde la API.
- En el resumen, `especialidades` es la cantidad de especialidades distintas
  vinculadas. Con las tres de referencia hay 36 vínculos generales según el
  Excel y 31 provisionales en premiaciones y adicionales, solo en hojas.

## Bloqueos que siguen abiertos

- Texto oficial del reglamento 2027: las cláusulas todavía no aprobadas no se
  convierten en reglas por estar precargadas.
- `R10`: nombres oficiales de las especialidades 2027.
- Decisión del administrador sobre los nueve rubros «A revisar» antes de
  publicar. La publicación no se bloquea por esta advertencia.
- No se definen desempates, impugnaciones, votos fuera de término ni
  excepciones reglamentarias.

## Cliente

`PasoReglamento` ofrece «Aplicar plantilla Goya (base 2026)» solo en borrador,
con confirmación explícita, recarga de rubros/categorías/escala y aviso de los
nueve rubros «A revisar». El paso «Comparsas y figuras, participantes y
competencias» combina la administración de comparsas con una carga tipo
planilla: por fila se registra o reutiliza el sujeto y se asocian una o más
competencias mediante `POST .../comparsas/:comparsaId/candidaturas`. La API
guarda participante, sujeto, integrantes de grupo, nominaciones, filas por
especialidad y auditoría en una sola transacción. La asignación de especialidad
se deriva de cada rubro. La planilla de jurado se prepara después desde las
asignaciones por noche y especialidad. La sección de participación base y
exclusiones queda disponible para revisar y excluir/restaurar filas existentes.
Los cupos no se derivan de Excel y los valida la base de datos.

## Pruebas

`api/test/modules/reglamento/plantilla-goya.test.js` cubre autorización,
aplicación y resumen, estructura del catálogo, idempotencia, versión no
borrador, rollback ante un fallo de inserción, reutilización de especialidades
y la advertencia del checklist. Usa únicamente `TEST_DATABASE_URL`.
`api/test/modules/reglamento/planilla.test.js` cubre el guardado transaccional
de candidaturas, varias competencias y rollback ante una violación de cupo.

En el cliente, `PasoParticipacion.test.jsx`, `PasoPadronIntegrantes.test.jsx` y
`PasoReglamentoPlantilla.test.jsx` cubren la carga unificada y la llamada
transaccional, más la exclusión de filas al marcar «No compite» y el botón de
plantilla; `client/test/api/cliente-api.test.js` verifica el envoltorio HTTP.

## Fuera de alcance

- Modificar votos, planillas recibidas, cierres ni auditoría existente.
- Agregar migraciones o ejecutar SQL de esquema desde la aplicación.
- Decidir el reglamento definitivo, adjudicar premios ni generar actas.
