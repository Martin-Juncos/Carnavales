# API de configuración de una edición

**Estado:** implementado para noches, especialidades, padrón (sin pasadas), apertura
de edición, contenido de reglamento y publicación (sin catálogo de reglas de cálculo).
La apertura de noche está implementada. El cierre se realiza por separado
desde la [API del Escribano](cierre-noche-api.md).

En `GOYA_2027_V2_3`, Comisión de Frente se evalúa mediante la candidatura
del grupo. Generar la planilla no agrega otra fila por comparsa. Antes de
publicar, el checklist exige la candidatura activa por especialidad y detecta
filas generales duplicadas en borradores anteriores. No se borran filas históricas.

En el padrón de la comparsa, abre Participantes y competencias → Sustituciones.
Elige la jornada en borrador y la candidatura, completa el reemplazante, el motivo
y la referencia de respaldo. Revisa la confirmación antes de registrar. El historial
indica si el Escribano supervisó la sustitución.

## Creación y listado de ediciones

| Método | Ruta | Qué hace |
| --- | --- | --- |
| `GET` | `/` | Lista las ediciones operativas ordenadas por `anio` y fecha de creación descendentes; incluye `versionMotor`, `versionPlantilla` y `version` (`{ id, numero, estado }` o `null`). |
| `POST` | `/` | Crea una edición en `CONFIGURING` con su primera versión en `BORRADOR`, `versionMotor` y `versionPlantilla` explícitas (valores por defecto según `anio`). |
| `PATCH` | `/:edicionId` | Actualiza `versionMotor` y/o `versionPlantilla` únicamente mientras la edición está en `CONFIGURING` y todas sus noches siguen en `DRAFT`. |

- `POST /api/admin/ediciones` requiere `nombre` (`400 nombre_invalido` si falta o está vacío). `anio` es opcional (`2027` por defecto); si se informa explícitamente, debe ser un entero positivo (`400 anio_invalido`). Se admite crear más de una edición con el mismo año (migración `0056`).
- `versionMotor` (`GOYA_2026_V1`, `GOYA_2027_V1` o `GOYA_2027_V2_3`; defecto `GOYA_2027_V1` para `anio >= 2027` y `GOYA_2026_V1` para `anio < 2027`) y `versionPlantilla` (`GOYA_BASE_V1`, `GOYA_PROYECTO_2027_V1` o `GOYA_2027_V2_3`) se guardan en `edicion` (migración `0063`) para no deducir reglas solo del año. Valores inválidos responden `400 version_motor_invalida` o `400 version_plantilla_invalida`.
- `PATCH /api/admin/ediciones/:edicionId` actualiza `versionMotor`/`versionPlantilla` solo en `CONFIGURING` sin noches fuera de `DRAFT` y audita `edicion_version_reglas_actualizada`. Al abrir la edición (o en BD) quedan congeladas (`409 version_reglas_congelada`). Cambiar a `GOYA_2027_V2_3` con noches `PREMIACION` o más de 3 `COMPETENCIA` responde `409 premiacion_no_admitida` o `409 limite_noches_competitivas`.
- Para motores modernos (`versionMotor !== "GOYA_2026_V1"`), omitir `nochesPuntuables` al crear. Desde `0062`, la creación y el listado devuelven `null` para el modo automático y el listado conserva el entero de las ediciones anteriores. Enviar el campo, incluso con `null` o un límite anteriormente válido, responde `400 noches_puntuables_invalidas` sin crear la edición. En `GOYA_2026_V1` no se devuelve este campo.
- En ediciones `GOYA_2027_V2_3`, solo se admiten hasta 3 noches `COMPETENCIA` y ninguna de tipo `PREMIACION` (`409 premiacion_no_admitida` / `409 limite_noches_competitivas`). Abrir la edición o publicar exige exactamente 3 jornadas competitivas (`409 calendario_incompleto_2027`), sin requerir jornada de premiación; en `OPEN` no se permite borrar ninguna de las 3.

## Retirar una edición

`POST /api/admin/ediciones/:edicionId/retiro` exige rol `ADMINISTRADOR` y el
cuerpo JSON `{ "confirmar": true }`. Retira definitivamente una edición en
`CONFIGURING` u `OPEN`, incluso con reglamento publicado. No borra datos ni
ofrece restauración. Devuelve `200` con `{ edicionId, retiradaEn }`; una
repetición devuelve el mismo resultado sin duplicar la auditoría.

Devuelve `400 confirmacion_retiro_requerida` sin confirmación, `404
edicion_inexistente` si no existe y `409 edicion_en_votacion` si tiene una
jornada competitiva en `OPEN`. La edición deja de aparecer en el listado
operativo. `GET /api/admin/ediciones/retiradas` permite consultar las ediciones
retiradas y su versión de reglamento; las escrituras sobre la edición quedan
bloqueadas. La consulta de cierre del Escribano sigue disponible para jornadas
cerradas y no revela puntajes. Un reenvío idéntico de una planilla ya recibida
puede recuperar su acuse sin escribir.

Para habilitar el retiro en un entorno, aplica la migración `0023` y verifica
que la cuenta de la API pueda actualizar la edición, bloquear la fila de
`usuario_rol` que acredita al administrador e insertar el registro en
`auditoria`. Si falla la auditoría, el retiro se revierte.

Antes de desplegar, verifica esos permisos con la cuenta de ejecución en una
base descartable y confirma por separado el entorno de destino. Prueba también
el cruce entre cierre y reintento de apertura con la versión que se desplegará.
Después del primer retiro, no reviertas únicamente la API a una versión que
desconozca `retirada_en`: volvería a listar ediciones retiradas como operativas.
Si falla el despliegue, suspende las escrituras afectadas y conserva la migración,
los marcadores de retiro y la auditoría mientras se prepara una corrección
compatible. No elimines esos registros ni reactives ediciones para recuperar
el servicio.

### Eliminación física completa de una edición

`DELETE /api/admin/ediciones/:edicionId` exige el rol `ADMINISTRADOR` y el
cuerpo JSON `{ "confirmar": true }`. Devuelve `204` sin cuerpo al eliminar
definitivamente la edición completa, incluidas noches abiertas que no estén en
votación, votos confirmados, cierres y reglamentos publicados.

Devuelve `400 confirmacion_eliminacion_requerida` sin la confirmación,
`404 edicion_inexistente` si no existe y `409 edicion_en_votacion` si una noche
competitiva está en `OPEN`. El borrado es atómico: un fallo conserva la
edición y todos sus datos. No se crea una auditoría de eliminación.

Se eliminan los registros auditables atribuibles con certeza a la edición. Los
registros heredados ambiguos permanecen. Las cuentas de usuario y demás
ediciones se conservan; si otra edición copió el reglamento eliminado, solo se
desvincula el origen y se preservan su contenido y estado. La inmutabilidad de
votos y la auditoría append-only siguen vigentes fuera de esta operación.

La ruta usa la conexión principal de la API (`DATABASE_URL`) invocando la rutina
`SECURITY DEFINER` `eliminar_edicion_completa` (instalada por `0025`, habilitada sin cuenta dedicada en `0029-eliminar-edicion-sin-cuenta-dedicada.sql` y endurecida con menor privilegio y limpieza de `avance_planilla_jurado` en `0041`),
protegida por sesión de `ADMINISTRADOR` y confirmación explícita en el modal.

## Reglamento en borrador

Implementación: `api/src/modules/reglamento/reglamento-borrador.js` y `api/src/modules/reglamento/admin-reglamento.routes.js`. Todas las rutas
viven bajo `/api/admin/ediciones/:edicionId/versiones/:versionId/` y exigen rol `ADMINISTRADOR`.
Toda escritura exige que la versión esté en `BORRADOR`; si no, responde `409 version_no_borrador`.

| Método | Ruta | Qué hace |
| --- | --- | --- |
| `GET` / `POST` | `rubros` | Lista o crea un rubro. |
| `PATCH` / `DELETE` | `rubros/:rubroId` | Modifica o borra un rubro (el borrado se bloquea si tiene especialidades). |
| `PUT` | `rubros/orden` | Reordena todos los rubros de la versión en una sola operación (`{ "items": [{ "rubroId", "orden" }] }`). Permite intercambiar posiciones. |
| `PUT` | `rubros/:rubroId/especialidades` | Reemplaza las especialidades que evalúan el rubro (`{ "especialidadIds": [...] }`). |
| `GET` / `PUT` | `escala` | Lee o guarda la escala de la versión (`{ "minimo", "maximo" }`). Una sola por versión. |
| `GET` / `POST` | `requisitos` | Lista o crea un requisito de presentación. `puedePuntuar` es `false` por defecto. |
| `PATCH` / `DELETE` | `requisitos/:requisitoId` | Modifica o borra un requisito. |
| `GET` / `POST` | `premios` | Lista o crea un premio. |
| `PATCH` / `DELETE` | `premios/:premioId` | Modifica o borra un premio. |
| `GET` / `POST` | `categorias` | Lista o crea una categoría de agrupación de rubros (`{ "nombre", "orden", "esInfantil"? }`), migraciones `0033` y `0061`. |
| `PATCH` / `DELETE` | `categorias/:categoriaId` | Modifica nombre, orden o `esInfantil`, o borra una categoría sin rubros asignados. |

- Un rubro tiene `tipoSujeto` del catálogo de sujetos. Su `tipoRubro` es `NOMINATIVO`, `ALEATORIO` o `null` (rubro fijo);
  un rubro `ALEATORIO` exige `nominadosMaximosPorComparsa` o `nominadosMaximos` (R7: configurable). La interfaz web configura `nominadosMaximosPorComparsa` (migración `0030`).
- `GET`, `POST` y `PATCH` de rubros incluyen `modalidadCalculo` (`0045`). Solo las raíces pueden declararla. Los subrubros llevan `null` y se suman a su padre. Al convertir una raíz en hija, enviar también `modalidadCalculo: null`.
  - `FIJO_INDIVIDUAL` (promedio de todas las noches puntuables válidas) o `FIJO_GENERAL` (suma de noches): `tipoRubro` nulo o `NOMINATIVO`. `FIJO_GENERAL` suma a comparsa; `FIJO_INDIVIDUAL` admite `sumaAComparsa: false` (`0055`), obligatorio en categorías infantiles (`0061`).
  - `ALEATORIO` (promedio de tres noches): `tipoRubro: "ALEATORIO"`, `sumaAComparsa: false`.
  - Al crear con modalidad, el aporte se completa si se omite. `PATCH` conserva campos omitidos: al cambiar entre fijo y aleatorio enviar juntos modalidad, tipo, aporte y cupo correspondiente. Valores o combinaciones incompatibles: `400 modalidad_calculo_invalida`.
  - Se admite `null` en borrador. Para `edicion.anio >= 2027` (`0059`) el checklist identifica cada raíz pendiente con `rubro_sin_modalidad_calculo` y `elementoId`; publicar responde `409 publicacion_con_bloqueantes`. La base también rechaza la transición. La copia conserva modalidades, incluidos los nulos históricos que deben revisarse antes de publicar. Las versiones ya publicadas o congeladas no se modifican.
  - Los rubros pertenecientes a la categoría **Infantil** (`esInfantil` en la UI) se configuran con `sumaAComparsa: false` para no aportar al puntaje general de comparsa (ver aclaración en [decision-questions.md](decision-questions.md#aclaración-posterior--categoría-infantil)).
  - El [motor 2027](resultados-api.md) divide por las noches válidas si hay suspensión.
  - `reinaInfantil` (`0046`, booleano, por defecto `false`) identifica la excepción
    del §417. Solo una raíz `FIJO_INDIVIDUAL` de `PERSONA` puede activarla
    (`400 reina_infantil_invalida`). Al publicar se exige uno o dos hijos
    directos evaluables de `PERSONA` sin descendientes, uno por traje, y
    como máximo una persona distinta por comparsa en esas filas no excluidas.
    El checklist informa `reina_infantil_invalida` si la estructura es incorrecta.
    Cada traje se promedia aparte; se toma el mejor en lugar de sumarlos.
- Jerarquía padre-hijo y puestos premiados (migraciones `0014` y `0044`): un rubro puede referenciar opcionalmente a otro de la misma versión vía `padreId` (`null` en rubros raíz). Un rubro con filas ya generadas en planilla no puede recibir sub-rubros (`409 rubro_con_filas`), se rechazan auto-referencias (`400 rubro_padre_invalido`) y ciclos (`409 rubro_jerarquia_ciclica`). Los rubros padre con sub-rubros no admiten especialidades directas (`409 rubro_con_subitems`) y suman sus hijos en el cálculo. Los rubros raíz definen `puestosPremiados` entero entre `1` y `10` (por defecto `1`; p. ej. `3` para Reina y Princesas), validado con `400 puestos_premiados_invalidos`.
- La escala admitida por la API en toda versión es `minimo: 1, maximo: 5`. Otro rango devuelve `400 escala_invalida`.
- Cada rubro define `evaluable` (por defecto `true`). Todas sus filas heredan ese valor.
- Las especialidades de un rubro deben pertenecer a la misma edición.
- Al guardar especialidades se conservan los vínculos que siguen seleccionados:
  agregar otra especialidad en borrador no borra ni recrea las filas existentes.
  Quitar una especialidad referenciada por filas de planilla devuelve `409 con_dependencias`
  y revierte toda la operación. Una selección sin cambios también exige `BORRADOR`.
- El orden de los rubros es único dentro de la versión (migración `0011`). Un orden repetido responde
  `409 orden_existente`; para cambiarlo de varios rubros a la vez, usar `PUT rubros/orden`.
- Códigos nuevos: `version_inexistente` (404), `rubro_inexistente`, `requisito_inexistente`,
  `premio_inexistente` (404), `version_no_borrador` (409), `codigo_existente` (409),
  `nombre_existente` (409), `con_dependencias` (409), `rubro_con_filas` (409), `rubro_jerarquia_ciclica` (409),
  `rubro_con_subitems` (409), y validaciones 400 como `tipo_sujeto_invalido`, `rubro_padre_invalido`,
  `puestos_premiados_invalidos`, `tipo_rubro_invalido`, `nominados_requeridos`, `escala_invalida`, `modalidad_invalida`.
- Los premios son independientes: no existe relación premio ↔ rubro (decisión del responsable del proyecto).
- Esa independencia es una decisión de esquema de datos (sin tabla ni columna
  de vínculo); no implica que el reglamento carezca de reglas propias de
  asignación entre cargos, rubros, clasificaciones y premios. Ver los
  hallazgos verificados en
  [decision-questions.md](decision-questions.md#hallazgos-del-reglamento-aportado)
  y la propuesta de vinculación en
  [actas-diseno.md §2.1](actas-diseno.md#21-vinculación-de-premios-a-resultados-propuesta-técnica).
- Un rubro admite `categoriaId` opcional (nulo por defecto), referido a una categoría de la misma
  versión y edición; un valor inválido o vacío responde `400 categoria_invalida`.
- Cada categoría incluye `esInfantil` (booleano, `false` por defecto; migración `0061`). Un valor
  no booleano responde `400 es_infantil_invalido`. Al clonar una versión publicada se conserva
  `esInfantil`, y la plantilla Goya marca `esInfantil: true` en «Categoría infantil».
- Todo rubro raíz o subrubro perteneciente a una categoría con `esInfantil: true` (o descendiente
  de una raíz infantil / `reinaInfantil`) tiene prohibido sumar al puntaje general de comparsa
  y usar modalidad `FIJO_GENERAL`: si se omite `sumaAComparsa` el servidor guarda `false`, y si
  se envía `sumaAComparsa: true` o `modalidadCalculo: "FIJO_GENERAL"` responde
  `400 rubro_infantil_invalido`. Marcar `esInfantil: true` en una categoría que ya contiene rubros
  (o descendientes) incompatibles responde `409 categoria_infantil_con_rubros_incompatibles`. El reordenamiento
  y el borrado de rubros no cambian por tener categoría.
- Nombre y orden de categoría son únicos por versión: `409 nombre_existente` / `409 orden_existente`.
  Borrar una categoría con rubros asignados responde `409 categoria_con_rubros`; hay que quitarles
  la categoría (o reasignarlos) antes de borrarla. Una categoría inexistente responde
  `404 categoria_inexistente`. La interfaz web (`PasoReglamento`) crea categorías proponiendo el
  siguiente orden automáticamente y asigna rubros a una categoría existente, sin editor de
  renombrado en esta primera versión.

## Plantilla Goya (editable)

`POST /api/admin/ediciones/:edicionId/versiones/:versionId/plantilla-goya` precarga
en **una sola transacción** el catálogo de referencia del proyecto de reglamento
Goya 2027 (`GOYA_PROYECTO_2027_V1`). Está montada dentro de
`crearRutasAdminReglamento`: exige sesión de `ADMINISTRADOR`, valida los UUID de
ruta y toma la identidad del actor de `request.usuario.id`, nunca del cuerpo.
El cuerpo es `{}` y su contenido se ignora. Implementación:
`api/src/modules/reglamento/plantilla-goya.js`.

La plantilla es **editable**: carga datos en el borrador, no fija el reglamento
2027 ni adjudica premios. Todo lo insertado se puede corregir con las rutas de
rubros, categorías, escala y especialidades descritas más arriba.

| Estado previo | Respuesta |
| --- | --- |
| `version_reglamento.estado <> 'BORRADOR'` | `409 { error: "version_no_borrador" }` |
| Fuente `GOYA_2027_V2_3`, `GOYA_PROYECTO_2027_V1` o `GOYA_BASE_V1` | `200 { aplicada: false, razon: "ya_aplicada", resumen }`; conserva el catálogo y el formato del resumen de su versión |
| Primera aplicación con categorías o rubros existentes | `409 { error: "plantilla_no_vacia" }` |
| Primera aplicación en borrador sin categorías ni rubros | `200 { aplicada: true, resumen }` |
| Fallo durante la carga | Se revierte todo; error traducido con los códigos existentes (p. ej. `409 codigo_existente`), sin SQL ni stack traces |

Cuando `edicion.version_plantilla = 'GOYA_2027_V2_3'` (P1), se precarga `CATALOGO_GOYA_V2_3` con `fuente = 'GOYA_2027_V2_3'`: 4 categorías (`Categoría infantil` con `esInfantil: true`), 7 rubros generales con 24 subrubros (**60/60/60 = 180 puntos/noche**, Coreografía **20/10/0** con J2 en **Grupos** y no en Puesta en escena), 12 fijos individuales (`comision_de_frente` con `sumaAComparsa: false` para no duplicar su aporte), 11 aleatorios con cupo 4 (incluidos Elegancia, Simpatía y Mejor Grupo de Pasistas; trajes identificados con `PERSONA`, Reina del Carnaval con 3 puestos y sin filas separadas de Princesas) y 11 rubros infantiles (`sumaAComparsa: false`, solo Baile y Vestuario, sin Batería/J3). Los aleatorios conservan `sumaAComparsa: false` en BD por compatibilidad con `0055` hasta P3. La función `contrastarMatrizPlantillaV23(filas)` valida las 24 hojas celda por celda, detectando intercambios aunque los totales coincidan.

Ejemplo con las tres especialidades de referencia:

```json
{
  "aplicada": true,
  "resumen": {
    "categorias": 4,
    "rubrosGenerales": 7,
    "subrubros": 24,
    "individuales": 13,
    "aleatorios": 8,
    "infantiles": 9,
    "premiaciones": 32,
    "adicionales": 0,
    "especialidades": 3
  }
}
```

`especialidades` cuenta las especialidades distintas vinculadas por la
plantilla. La idempotencia se decide por la fuente de la versión, nunca por
marcas de tiempo: un reenvío con la misma versión no duplica filas ni auditoría.
La versión se bloquea durante la operación para serializar reintentos
concurrentes.

**Qué carga:**

- «Rubros fijos generales»: Diseño e Interpretación, Carro Alegórico, Carroza
  de Reina, Coreografía, Grupo Musical, Tema Inédito y Batería. Las siete
  raíces `FIJO_GENERAL` suman a comparsa. Sus 24 hojas tienen 36 vínculos
  según las tablas del proyecto, 12 por especialidad. Puesta en escena es
  parte de Coreografía; Grupo Musical se evalúa sobre `BANDA_MUSICAL`.
- «Rubros fijos individuales»: 13 `FIJO_INDIVIDUAL` nominativos con aporte
  a comparsa. Comisión de Frente (`GRUPO`) también aparece en Coreografía
  (`COMPARSA`); el checklist advierte que se revisen ambas evaluaciones.
- «Rubros aleatorios»: 8 `ALEATORIO` sin aporte a comparsa y con tope de 3
  por rubro y comparsa. Reina del Carnaval tiene 3 puestos. El tope de cuatro
  rubros distintos por comparsa no se valida mediante este campo.
- «Categoría infantil»: 9 raíces precargadas como `FIJO_INDIVIDUAL` nominativo
  y sin aporte al puntaje general de comparsa. `premiaciones` cuenta los puestos
  fuera de generales, sin adjudicar resultados.
- Escala `1..5` (`D22`) solo si la versión no tenía escala; si ya existía, se
  conserva.
- Especialidades: reutiliza las activas por nombre y completa las faltantes
  de Baile, Vestuario y Batería. Reconoce Coreografía y Música como equivalentes
  de Baile y Batería. Las 30 hojas fuera de generales se asocian a Baile y
  Vestuario, más Batería en Reina del Carnaval, Rey del Carnaval y Mejor
  Presentador/a de Comparsa (editables antes de publicar).

Sin sesión responde `401` y con sesión sin el rol `ADMINISTRADOR`, `403`. La
auditoría `plantilla_goya_aplicada` se registra en la misma transacción, con el
actor de la sesión y sin secretos. No se crea auditoría en el reenvío
idempotente. No se agregan migraciones: la operación usa solo tablas y columnas
existentes.

Para `GOYA_BASE_V1`, el checklist advierte sobre los valores provisionales
(`plantilla_goya_configuracion`), los aleatorios sin nominaciones activas
(`plantilla_goya_sin_nominados`) y los rubros que quedan en «A revisar»
(`plantilla_goya_pendiente_revision`). Son advertencias no bloqueantes.
Los valores provisionales y las decisiones técnicas están registrados en
[la spec](../tasks/plantilla-goya/spec.md).

## Participación en la planilla base

`PUT /api/admin/ediciones/:edicionId/versiones/:versionId/participacion`
requiere sesión de Administrador y versión en borrador. Recibe
`{ "filaIds": ["<UUID>"], "excluida": true }` (`false` para reincorporar).
La interfaz envía juntas las filas de la comparsa y el rubro raíz, incluidos
subrubros y especialidades. La API valida el lote de 1 a 1000 UUID y el booleano
(`400 participacion_invalida`); rechaza filas repetidas, inexistentes o de otra
versión o edición (`409 filas_fuera_de_contexto`). Actualiza y audita cada cambio
en una única transacción. Devuelve `200 { actualizadas }`, cero al repetirlo.
Regenerar conserva las exclusiones de las filas existentes.

## Versión nueva desde una publicada

`POST /api/admin/ediciones/:edicionId/versiones` con cuerpo
`{ "fuenteVersionId": "<UUID>" }` crea una **versión nueva en `BORRADOR`** copiando
escala, categorías, rubros, especialidades por rubro, premios, requisitos y filas
base de la versión indicada. Exige `ADMINISTRADOR` y devuelve `201` con
`{ id, numero, estado, copiadaDe, resumen }` en la misma transacción que la
auditoría. Es la salida para corregir una planilla base incompleta después de
haber publicado: la versión anterior queda intacta.

**No copia** las selecciones de planilla por noche (`configuracion_planilla_noche`):
sus filas pertenecen a la versión anterior, así que hay que volver a sincronizar
con `Preparar y sincronizar planillas`.

Bloquea con: `404 version_inexistente` si la fuente no es de la edición, `400
fuente_invalida` si el ID no es un UUID o la versión no está `PUBLICADA`/`SUPERSEDIDA`,
`409 borrador_existente` si ya hay un borrador, `409 noche_abierta` si alguna
jornada no está en `DRAFT`, `409 edicion_cerrada` / `edicion_retirada` según el
estado de la edición.

## Planilla

Implementación: `api/src/modules/reglamento/planilla.js` y `api/src/modules/reglamento/admin-planilla.routes.js`, con la migración `0012`.
Cada fila es sujeto × rubro × especialidad. Las nominaciones `MANUAL` se pueden editar aunque
la versión esté publicada, hasta abrir la primera noche (H11); las filas generadas solo se
pueden generar o excluir mientras la versión está en `BORRADOR`.

| Método | Ruta | Qué hace |
| --- | --- | --- |
| `GET` | `/:edicionId/versiones/:versionId/planilla` | Lista las filas con nombres de rubro, comparsa y especialidad. |
| `POST` | `/:edicionId/versiones/:versionId/planilla/generar` | Crea las filas `GENERADA` de los rubros nominativos. No toca lo existente. |
| `POST` | `/:edicionId/versiones/:versionId/comparsas/:comparsaId/candidaturas` | Registra sujeto y nominaciones de una fila en una transacción. |
| `POST` | `/:edicionId/versiones/:versionId/rubros/:rubroId/nominaciones` | Nomina un sujeto en un rubro aleatorio (`{ "sujetoId", "especialidadId" }`). Fila `MANUAL`. |
| `PATCH` | `/:edicionId/versiones/:versionId/planilla/:filaId` | Cambia `excluida`. Enviar `evaluable` devuelve `400 evaluable_por_rubro`; se configura en el rubro. |
| `DELETE` | `/:edicionId/versiones/:versionId/planilla/:filaId` | Borra una nominación `MANUAL`. Las generadas se excluyen, no se borran. |

- Con la versión publicada, solo se nominan y modifican las filas `MANUAL` (H11); generar o
  excluir filas generadas responde `409 version_no_borrador`.
- El orden de las filas generadas continúa después de las existentes al regenerar.
- El alta de candidaturas recibe `{ "sujeto": ..., "rubroIds": [...] }`. Para una
  persona nueva, `sujeto` contiene `{ "tipoSujeto": "PERSONA", "nombreCompleto",
  "esMenor" }`; para una existente, `{ "tipoSujeto": "PERSONA",
  "participanteId" }`. Parejas y otros sujetos con nombre usan
  `{ "tipoSujeto", "nombre", "representacion" }`; la representación es opcional
  también para personas. Los grupos nuevos requieren `integrantes: ["Nombre 1", ...]`
  (entre 1 y 100 nombres distintos por solicitud). Se puede usar `{ "sujetoId" }` para sumar
  competencias a un sujeto existente de esa comparsa. `rubroIds` es una lista
  sin duplicados, vacía solo para un elemento nuevo con rubros automáticos.
  Cada rubro indicado debe ser hoja, coincidir con el tipo de sujeto y
  tener especialidades configuradas. Se crean filas manuales para sus
  especialidades asociadas. Los topes y la integridad de las referencias siguen
  validados por PostgreSQL. Errores de contexto, tipo, cupo o duplicación
  revierten también los sujetos, participantes y auditoría de esa operación.
- Un identificador de ruta que no es UUID responde `404` con el código de su recurso.
- Un nominado es un sujeto distinto: el mismo sujeto en J1 y en J3 cuenta una vez para el tope.
- Los topes (`nominadosMaximos` por edición y `nominadosMaximosPorComparsa`) se aplican solo a
  las nominaciones manuales. La generación automática no se limita por topes.
- Solo se nomina manualmente en rubros `ALEATORIO` o en rubros `NOMINATIVO` o fijos (`tipoRubro: null`) de tipo `PERSONA`, `PAREJA` o `GRUPO` (evitando cruces entre figuras o grupos y rubros distintos); un sujeto debe ser del tipo del rubro. `POST .../planilla/generar` genera automáticamente los sub-rubros hoja evaluables `NOMINATIVO` o fijos (`tipoRubro: null`) cuyo tipo de sujeto no es `PERSONA`, `PAREJA` ni `GRUPO` (omitiendo rubros padre con hijos). El checklist tampoco exige esos cruces automáticos.
- Las parejas se registran en el mismo panel de participantes: se eligen rubros de
  tipo `PAREJA` y se ingresan dos nombres. Se conserva un único sujeto evaluable
  con nombre conjunto y una fila por rubro/especialidad seleccionada; no se
  crean dos puntuaciones individuales ni dos registros de participante.
  Las parejas y grupos anteriores mantienen sus IDs, nombres y filas. Las filas
  `GENERADA` anteriores se pueden excluir/restaurar en borrador, nunca borrar;
  no se reclasifican automáticamente como nominaciones manuales, y la
  sincronización automática conserva las selecciones por noche ya guardadas.
- Códigos nuevos: `fila_inexistente` (404), `padron_congelado`, `sujeto_no_corresponde`,
  `especialidad_no_corresponde`, `nominados_excedidos`, `nominados_comparsa_excedidos`,
  `fila_existente`, `rubro_no_aleatorio`, `solo_manual_se_borra` (409).
- El alta por fila responde `400 candidatura_invalida`; los conflictos de
  contexto, sujeto/tipo, rubro, especialidad, cupo o nominación duplicada
  responden `409` con `rubros_fuera_de_contexto`, `sujeto_no_corresponde`,
  `rubro_no_nominable`, `rubro_sin_especialidad`, los códigos de cupo o
  `fila_existente`. Si falla cualquier inserción, la transacción también revierte
  el participante, sujeto, integrantes y auditoría.
- `GET /:edicionId/versiones/:versionId/checklist-publicacion` devuelve `publicable`, `bloqueantes`,
  `advertencias` y `resumen`. Bloquea escala inexistente, rubros hoja sin especialidad, rubros padre
  con especialidades directas (`rubro_padre_con_especialidades`), filas nominativas o fijas
  faltantes y noches de competencia sin orden. Advierte especialidades sin rubros
  y comparsas activas sin noche de competencia.
- `GET /:edicionId/versiones/:versionId/vista-previa` agrupa filas por especialidad y comparsa (incluyendo `rubroPadre` cuando corresponde);
  no devuelve campos de puntaje.
- `POST /:edicionId/versiones/:versionId/publicar` publica solo si no hay bloqueantes, cambia la
  versión activa anterior a `SUPERSEDIDA` y audita en la misma transacción. Errores: `409
  publicacion_con_bloqueantes` o `version_no_borrador`.
- Para ediciones `anio >= 2027` configurar Carro Alegórico (`CARRO`) y Carroza de Reina
  (`CARROZA_REINA`) como fijos generales separados. Registrar cada carro
  como sujeto de la misma raíz, no como rubro adicional. El checklist de publicación
  y apertura valida las precondiciones estructurales compartidas
  (`api/src/modules/resultados/precondiciones-calculo.js`: raíz `FIJO_GENERAL` única
  por tipo contribuyente y subrubros del mismo tipo), y el [motor](resultados-api.md)
  aplica D24 al calcular; el checklist no valida parámetros del algoritmo.

## Planilla por noche y especialidad

`GET` y `PUT /:edicionId/versiones/:versionId/noches/:nocheId/planilla/:especialidadId`
requieren `ADMINISTRADOR`. Ambos devuelven `{ "configurada": true, "filaIds": [...] }`
si hay una selección guardada. Si la noche está en `DRAFT` y aún no se guardó,
`GET` devuelve `configurada: false` y propone filas del catálogo de comparsas
activas programadas en su orden de desfile. En una noche ya abierta sin
configuración histórica devuelve `configurada: false` y `filaIds: []`.

`PUT` reemplaza toda la selección con `{ "filaIds": ["<UUID>", ...] }`, en el
orden enviado, y audita el cambio. Enviar `filaIds: []` confirma explícitamente
que no hay nada para evaluar en esa especialidad. Devuelve `400 filas_invalidas` para IDs mal formados o
repetidos, `409 filas_fuera_de_contexto` para filas inelegibles y
`409 noche_no_editable` si la noche ya no está en `DRAFT`.
Si se elimina del catálogo una nominación que todavía es editable, se quita
también de las selecciones en borrador que la incluían.

Para el panel de planillas por noche, dos rutas de lectura de apoyo:

- `GET /api/admin/ediciones/:edicionId/versiones` devuelve `{ "items": [{ "id", "numero", "estado" }] }`, de la versión más nueva a la más antigua. Exige `ADMINISTRADOR`; una edición inexistente responde `404 edicion_inexistente`.
- `GET /api/admin/ediciones/:edicionId/versiones/:versionId/noches/:nocheId/planilla/:especialidadId/candidatas` devuelve `{ "items": [{ "id", "rubroNombre", "rubroPadreNombre", "comparsaNombre", "sujetoId", "sujetoNombre" }] }` en orden de desfile (primero `orden_presentacion` de comparsas y luego `orden_desfile_comparsa` cuando está configurado). Lista las filas elegibles aunque ya haya una selección guardada; el `GET` de la planilla por noche no cambia su contrato. Usa los mismos códigos de error que esa ruta (`noche_inexistente`, `version_inexistente`, `especialidad_inexistente`).

## Orden de desfile por comparsa

Implementación: `api/src/modules/reglamento/orden-desfile.js`, `api/src/modules/reglamento/admin-planilla.routes.js` y migración `0057`.
Permite definir por comparsa y versión de reglamento la secuencia real en la que pasan los pares `(sujetoId, rubroId)` (por ejemplo, distintos rubros o elementos en diferente posición por comparsa). Los rubros de una misma `PERSONA` siempre se mantienen agrupados contiguamente en su posición de pasada (tanto en el orden por defecto como al normalizar un `PUT`), mientras que distintas personas y los demás sujetos (`COMPARSA`, `CARRO`, `BATERIA`, etc.) pueden ordenarse de forma independiente. Ese orden se proyecta a todas las especialidades evaluadoras y a las jornadas competitivas en `DRAFT`.

| Método | Ruta | Qué hace |
| --- | --- | --- |
| `GET` | `/:edicionId/versiones/:versionId/comparsas/:comparsaId/orden-desfile` | Lista los pares `(sujetoId, rubroId)` activos de la comparsa en la versión con su orden actual, `personalizado`, `editable` y especialidades evaluadoras. |
| `PUT` | `/:edicionId/versiones/:versionId/comparsas/:comparsaId/orden-desfile` | Reemplaza el orden completo `{ "items": [{ "sujetoId", "rubroId" }] }`, propaga atómicamente el reordenamiento a las selecciones ya guardadas de jornadas competitivas en `DRAFT`, audita la operación y devuelve `nochesActualizadas`. |

- Cada elemento del `GET` y del resultado del `PUT` incluye `pendiente`: vale
  `true` si el par todavía no tiene posición guardada. `personalizado` indica
  que al menos una posición está guardada. Para confirmar el orden propuesto
  también se usa `PUT`. Los sujetos nuevos quedan al final y las competencias
  nuevas de una persona ya ordenada permanecen en su bloque.
- **Congelamiento por noche:** toda jornada que ya salió de `DRAFT` (`OPEN`, `CLOSED` o `SUSPENDED`) mantiene intacto su orden en `configuracion_planilla_noche_fila`. La edición sigue habilitada mientras la edición no esté cerrada ni retirada y exista al menos una jornada competitiva en `DRAFT` (o ninguna creada aún).
- **Códigos de error:** `400 orden_desfile_invalido` (formato inválido o pares repetidos), `404` (`edicion_inexistente`, `version_inexistente`, `comparsa_inexistente`), `409 orden_desfile_congelado` (todas las jornadas competitivas salieron de `DRAFT`), `409 orden_desfile_fuera_de_contexto` (elementos ajenos/excluidos), `409 orden_desfile_incompleto` (faltan pares activos de la comparsa), `409 edicion_cerrada` / `edicion_retirada`.

## Apertura de noche

Antes de abrir una noche competitiva, la API comprueba en la transacción de
apertura que las comparsas programadas tengan sus filas preparadas y su orden
de desfile confirmado. Devuelve `409 apertura_con_bloqueantes` cuando detecta:

- `generales_sin_preparar` con `comparsas`: falta un sujeto automático de
  comparsa, batería, grupo musical o tema inédito para un criterio evaluable.
- `orden_desfile_incompleto` con `comparsas`: hay pares activos sin posición
  confirmada, incluso si se propone el orden predeterminado.
- `orden_planilla_desactualizado` con `especialidades`: las filas seleccionadas
  siguen una secuencia distinta al orden de pasada y desfile confirmado.

La validación respeta las selecciones parciales y las reglas de listas vacías.
El cliente prepara las filas en borrador con confirmación y conserva la
selección existente al sincronizar. La apertura no genera ni reordena filas.

Implementación: `api/src/modules/ediciones/apertura-noche.js`, `api/src/modules/ediciones/admin-apertura.routes.js` y migraciones `0013` y `0031`.
La ruta usa la conexión principal `DATABASE_URL`, requiere rol `ADMINISTRADOR` y recibe
`{ "claveOperacion": "<UUID>" }`:

| Método | Ruta | Qué hace |
| --- | --- | --- |
| `POST` | `/:edicionId/noches/:nocheId/apertura` | Abre la noche y fija su versión y sus asignaciones activas en una instantánea, en la misma transacción que la auditoría. Un reenvío equivalente no la duplica. |

Bloquea si no hay versión publicada, si faltan condiciones bloqueantes del checklist de publicación
(el orden de presentación faltante en otras noches futuras es solo advertencia en el checklist),
si alguna especialidad usada por un rubro no tiene jurado activo asignado a esa noche
(salvo en una noche competitiva si su lista está confirmada como vacía),
si la propia noche competitiva no tiene orden de presentación (`noche_sin_orden`),
o si alguna comparsa activa carece de fila `SCHEDULED` en el orden de esa noche. Al abrir la primera
noche, la versión pasa a `CONGELADA`; las comparsas, participantes y sujetos quedan congelados
al abrir la primera noche, mientras que `orden_presentacion` se congela por cada jornada al salir de `DRAFT` (migración `0038`). Errores de checklist: `409 apertura_con_bloqueantes` (incluye
`bloqueantes`). Una noche competitiva también necesita una selección guardada
para cada especialidad requerida por el reglamento o por una asignación activa
(`especialidades_sin_planilla`). Una lista vacía bloquea si tiene un jurado
asignado activamente o si quedó vacía sin confirmación explícita
(`especialidades_con_planilla_vacia`). Las listas vacías en borrador anteriores
a la migración `0016` deben confirmarse de nuevo. Aunque se eximan especialidades
individuales, la jornada competitiva debe tener al menos una planilla esperada
en la instantánea (`sin_planillas_esperadas`). Si la instantánea queda vacía,
se revierte toda la apertura. Si alguna fila guardada ya no corresponde al
desfile, la apertura se bloquea con `filas_planilla_fuera_de_contexto`. No se
usa la propuesta automática como respaldo. Repetir la misma clave y noche devuelve el resultado idempotente; reutilizarla
en otra operación responde `409 clave_reutilizada`. Abrir la noche no la habilita
para cerrar automáticamente: el Escribano debe confirmar el cierre cuando el
servidor haya recibido todas las planillas esperadas.

## Apertura de edición

| Método | Ruta | Qué hace |
| --- | --- | --- |
| `POST` | `/:edicionId/apertura` | Pasa la edición de `CONFIGURING` a `OPEN`. Cuerpo: `{ "claveOperacion": "<UUID>" }`. |

- Usa la conexión principal `DATABASE_URL` (migración `0031`).
- Repetir la misma `claveOperacion` sobre la misma edición responde `200` con `repetida: true`
  y el mismo `abiertaEn`, sin volver a escribir.
- Abrir no congela reglamento ni padrón: eso ocurre al abrir la primera noche.
- Respuestas de error: `clave_operacion_invalida` (400), `edicion_inexistente` (404),
  `clave_reutilizada` (409, la clave ya se usó con otra edición), `edicion_ya_abierta` (409).
- Permisos que usa la apertura según el código: `edicion` (lectura y actualización),
  `operacion_apertura` (lectura e inserción) y `auditoria` (inserción).

Todas las rutas viven bajo `/api/admin/ediciones` y exigen sesión autenticada con
rol `ADMINISTRADOR`, verificado en la base en cada petición. Sin sesión responden
`401`; con sesión sin el rol, `403`.

## Noches

| Método | Ruta | Qué hace |
| --- | --- | --- |
| `GET` | `/:edicionId/noches` | Lista las noches de la edición por `orden`. |
| `POST` | `/:edicionId/noches` | Crea una noche en `DRAFT`. |
| `PATCH` | `/:edicionId/noches/:nocheId` | Modifica una noche en `DRAFT`. |
| `DELETE` | `/:edicionId/noches/:nocheId` | Borra una noche en `DRAFT` sin asignaciones. |

Cuerpo de creación:

```json
{
  "orden": 1,
  "nombre": "Primera noche",
  "fecha": "2027-02-06",
  "tipo": "COMPETENCIA",
  "cuentaParaPuntaje": true
}
```

- `orden` es un entero positivo y único por edición.
- `fecha` es opcional, con formato `AAAA-MM-DD`.
- `tipo` acepta `COMPETENCIA` o `PREMIACION` (migración `0007`). Para 2027+ cuentan todas las noches `COMPETENCIA` cerradas, salvo en ediciones con límite histórico, que seleccionan las primeras N por orden antes de excluir las suspendidas. `PREMIACION` nunca puntúa.
- `cuentaParaPuntaje` sigue siendo `true` al crear o modificar una noche; enviar `false` o un valor no booleano responde `400 cuenta_para_puntaje_invalido`. Para 2027+, el límite de puntuación lo determina el conteo guardado en la edición, no este campo.
- La noche nace en `DRAFT`; esta API no abre ni cierra noches.
- Una noche que no está en `DRAFT` no se modifica ni se borra.
- El borrado se bloquea si la noche tiene asignaciones de jurado.

## Especialidades

| Método | Ruta | Qué hace |
| --- | --- | --- |
| `GET` | `/:edicionId/especialidades` | Lista las especialidades por `orden`. |
| `POST` | `/:edicionId/especialidades` | Crea una especialidad activa. |
| `PATCH` | `/:edicionId/especialidades/:especialidadId` | Modifica nombre, código, orden o estado. |
| `DELETE` | `/:edicionId/especialidades/:especialidadId` | Borra una especialidad sin asignaciones. |

Cuerpo de creación:

```json
{ "nombre": "Vestuario", "codigo": "J1", "orden": 1 }
```

- `nombre` y `codigo` son obligatorios; `codigo` y `orden` son únicos por edición.
- `activa` se puede cambiar con `PATCH`.
- Si alguna noche de la edición ya no está en `DRAFT`, el padrón está congelado:
  crear, modificar o borrar responde `409 padron_congelado`.
- El borrado se bloquea si la especialidad tiene asignaciones de jurado.

## Padrón

Implementación: `api/src/modules/padron/padron-evento.js` (servicio) y `api/src/modules/padron/admin-padron.routes.js` (rutas),
montadas bajo el mismo prefijo `/api/admin/ediciones`. Mismas reglas de sesión y rol.

| Método | Ruta | Qué hace |
| --- | --- | --- |
| `GET` / `POST` | `/:edicionId/comparsas` | Lista o crea una comparsa (`nombre`, `categoria` `PRIMERA`/`AGRUPACION`, `activa`, `logoDataUrl` opcional PNG/JPG/WebP hasta 300 KB, `colorPrimario` opcional `#RRGGBB`). |
| `PATCH` / `DELETE` | `/:edicionId/comparsas/:comparsaId` | Modifica o borra. El borrado se bloquea si hay historial. |
| `GET` / `POST` | `/:edicionId/participantes` | Lista o crea un participante (`nombreCompleto`, `esMenor`, `activo`). |
| `PATCH` | `/:edicionId/participantes/:participanteId` | Modifica un participante. |
| `GET` / `POST` | `/:edicionId/comparsas/:comparsaId/sujetos` | Lista o crea un sujeto evaluable de la comparsa (acepta `representacion` opcional y `cantidadIntegrantes` para `PAREJA`/`GRUPO`, migración `0064`). |
| `PATCH` / `DELETE` | `/:edicionId/sujetos/:sujetoId` | Cambia el nombre, la `representacion` y/o `cantidadIntegrantes`, o borra un sujeto sin historial. |
| `GET` / `POST` | `/:edicionId/sujetos/:sujetoId/integrantes` | Lista o agrega un integrante (`participanteId`) de un sujeto `GRUPO`. Migración `0034`. |
| `DELETE` | `/:edicionId/sujetos/:sujetoId/integrantes/:participanteId` | Quita un integrante del grupo. |
| `GET` / `PUT` | `/:edicionId/noches/:nocheId/orden` | Lee o reemplaza el orden de presentación de una noche. |

- Un sujeto `PERSONA` exige `participanteId` y no lleva nombre; el resto de tipos exige `nombre`.
  El tipo y el participante se fijan al crear; para cambiarlos se borra y se crea de nuevo.
- **Reglas Goya 2027 V2.3 (P2, migración `0064`):**
  - El padrón solo registra participantes evaluados: enviar `dni`, `documento`, `fechaNacimiento` o `fecha_nacimiento` en `/participantes` o `/candidaturas` responde `400 datos_personales_no_permitidos`.
  - Los cuatro rubros de traje (mayores e infantiles) usan `PERSONA` (con `representacion` opcional) en `GOYA_2027_V2_3`; los sujetos `TRAJE` históricos siguen leyéndose y editándose sin reconversión.
  - `PAREJA` (exactamente `2`) y `GRUPO` (`2` a `500`; mínimo `5` en `comision_de_frente`, `evolucion_de_grupos` y `mejor_grupo`) se registran por nombre colectivo y `cantidadIntegrantes` sin exigir nómina individual ni participantes ficticios. Un valor inválido responde `400 cantidad_integrantes_invalida`.
  - Límites de nominaciones V2.3 (atómicos en API y BD, orden de bloqueo `version_reglamento → rubro_version`): máximo `4` nominados personales por rubro aleatorio y comparsa (`409 nominados_comparsa_excedidos`) y máximo `3` rubros distintos por persona en la versión (`409 nominaciones_persona_excedidas`, sin contar filas por especialidad). Respetando C2, un `GRUPO` cuenta como 1 nominado y los colectivos no quedan alcanzados por el tope de 3 por persona.
  - En `GOYA_2027_V2_3`, Primera y Segunda Princesa son puestos derivados de Reina del Carnaval: crear o renombrar un rubro con código `primera_princesa`/`segunda_princesa` o nombre con `princesa` responde `409 rubro_premio_derivado`.
- **Sustituciones justificadas de participantes (P4, migración `0065`):**
  - `GET /api/admin/ediciones/:edicionId/sustituciones` y `POST /api/admin/ediciones/:edicionId/sustituciones` (solo `ADMINISTRADOR`): registran y listan sustituciones por jornada (`nocheId` en `DRAFT`, **C5**) y rubro sobre sujetos `PERSONA` nominados (**C2**), con `sustitutoNombre`, `motivo` y `respaldo` obligatorios, sin alterar el padrón histórico ni desbloquear votos.
  - `GET /api/escribano/ediciones/:edicionId/sustituciones` y `POST /api/escribano/ediciones/:edicionId/sustituciones/:sustitucionId/supervisar` (solo `ESCRIBANO`, exige `confirmar: true`): permiten auditar y supervisar cada sustitución de forma única e idempotente (`observacionEscribano` opcional). Ambas operaciones son append-only y auditan `sustitucion_participante_registrada` y `sustitucion_participante_supervisada`.
- Un sujeto no se desactiva: `activo` no se acepta al crear ni al modificar (`400 sujeto_activo_no_editable`).
  Un error de carga se corrige borrando el sujeto, lo que solo se permite sin historial (`409 con_dependencias`).
  Las sanciones se registran como penalizaciones, no cambiando el sujeto.
- `PUT .../orden` recibe `{ "items": [{ "comparsaId", "orden" }] }`, reemplaza el orden completo
  y solo funciona con esa noche en `DRAFT` (incluso si otras noches ya están abiertas). El intercambio de lugares se resuelve en una sola transacción.
- Con una noche fuera de `DRAFT`, el padrón general (comparsas, participantes y sujetos)
  queda congelado (`409 padron_congelado`); el orden de presentación responde `409 noche_no_editable`
  únicamente cuando la noche modificada ya salió de `DRAFT` (migración `0038`).
- Una comparsa inactiva no admite sujetos ni orden (`409 comparsa_inactiva`), y una con padrón
  cargado no se desactiva (`409 comparsa_con_padron`).
- Las pasadas (apariciones repetidas de un sujeto) todavía no tienen API; quedan para una issue propia.
- `representacion` es un texto opcional (hasta 1000 caracteres, recortado; vacío equivale a nulo) de
  cualquier tipo de sujeto; un valor no textual o demasiado largo responde
  `400 representacion_invalida`. No se usa para calcular puntajes.
- Los integrantes de un sujeto `GRUPO` son información de planilla (quiénes lo integran); el puntaje
  lo recibe el grupo, no cada integrante. Un sujeto que no es `GRUPO` responde `409 sujeto_no_grupo`.
  Agregar un participante que ya es integrante responde `409 integrante_ya_en_grupo`; quitar uno
  ausente responde `404 integrante_inexistente`. Igual que el resto del padrón, las escrituras se
  bloquean con `409 padron_congelado` si alguna noche de la edición ya no está en `DRAFT`. La
  interfaz web (`SujetosSinPersona` y `RepresentacionSujeto`) permite listar integrantes, renombrar sujetos y editar su representación exigiendo confirmación explícita en modal para cada cambio. Con la migración `0041`, además, el historial operativo asociado (`avance_planilla_jurado`) queda protegido frente a escrituras tras retirar la edición y la recepción rechaza `No se presentó` (`0`) cuando el rubro tiene `permite_no_presentado = false`.

Códigos nuevos: `categoria_invalida` (del campo `categoria` de la comparsa, distinto de las
categorías de rubro del reglamento), `tipo_sujeto_invalido`, `sujeto_datos_invalidos`,
`es_menor_invalido`, `activo_invalido`, `representacion_invalida` (400); `comparsa_inexistente`,
`participante_inexistente`, `sujeto_inexistente`, `referencia_inexistente`,
`integrante_inexistente` (404); `comparsa_con_padron`, `comparsa_inactiva`,
`participante_ya_en_comparsa`, `con_dependencias`, `sujeto_no_grupo`,
`integrante_ya_en_grupo` (409).

## Errores

| Código | HTTP | Cuándo |
| --- | --- | --- |
| `nombre_invalido` | 400 | Nombre vacío. |
| `codigo_invalido` | 400 | Código vacío. |
| `orden_invalido` | 400 | Orden no entero o menor que 1. |
| `fecha_invalida` | 400 | Fecha con formato o calendario inválido. |
| `tipo_invalido` | 400 | Tipo de noche desconocido. |
| `cuenta_para_puntaje_invalido` | 400 | Valor no booleano. |
| `activa_invalida` | 400 | Valor no booleano. |
| `sin_cambios` | 400 | `PATCH` sin campos conocidos. |
| `edicion_inexistente` | 404 | La edición no existe. |
| `noche_inexistente` | 404 | La noche no pertenece a la edición. |
| `especialidad_inexistente` | 404 | La especialidad no pertenece a la edición. |
| `orden_existente` | 409 | Ya hay una fila con ese orden en la edición. |
| `codigo_existente` | 409 | Ya hay una especialidad con ese código. |
| `noche_no_editable` | 409 | La noche no está en `DRAFT`. |
| `noche_con_dependencias` | 409 | La noche tiene asignaciones de jurado. |
| `especialidad_con_dependencias` | 409 | La especialidad tiene asignaciones de jurado. |
| `padron_congelado` | 409 | Hay una noche abierta en la edición. |

## Auditoría

Crear, modificar y borrar noches o especialidades registra una fila en
`auditoria` dentro de la misma transacción, con el actor de la sesión y la
entidad afectada. No se guardan secretos, tokens ni datos sensibles.

## Implementación

- Servicio de dominio: `api/src/modules/ediciones/configuracion-edicion.js`.
- Rutas: `api/src/modules/ediciones/admin-ediciones.routes.js`.
- Pruebas: `api/test/modules/ediciones/noches.test.js` y `api/test/modules/ediciones/especialidades.test.js`.

## Extensiones Fase 12 (P18–P22, P27)

- `PUT /api/admin/ediciones/:edicionId/versiones/:versionId/comparsas/:comparsaId/orden-desfile` admite `{ bloques, pasadas }` (migración `0069`) además del formato legado `{ items }`. Cuando una comparsa tiene pasadas explícitas, las consultas y la propagación ordenan por `(pasada.orden, criterio.orden)` sin reagrupar por `sujeto_id`.
- Los rubros `ALEATORIO` exponen `cupoColectivoPorComparsa` (migración `0070`) separado de `nominadosMaximosPorComparsa` para `PAREJA` y `GRUPO`.
- `GET /api/admin/ediciones/:edicionId/diagnostico-reglamentario` informa reglas vigentes, acuerdos operativos, escenarios provisionales y estado de decisiones C1–C6 antes de tener noches cerradas.
