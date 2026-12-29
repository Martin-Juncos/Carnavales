# Comisario de Corsos · designación y control del desfile

La migración `0048` agrega `designacion_comisario` sin crear designaciones. Ver las [decisiones](decision-questions.md) y el [ensayo de fase 01](../tasks/comisario/issues/01-acceso.md).

## Administración

Sesión con `ADMINISTRADOR` obligatoria (`401` sin sesión, `403` sin rol).

- `GET /api/admin/ediciones/comisarios/contexto`: devuelve `{ noches, comisarios }`.
  Cada noche de una edición no retirada, incluida premiación, contiene
  `{ id, nombre, tipo, edicionId, edicion, anio, designacion }`. `edicionId`
  es el UUID y `edicion` es el nombre en texto, no un objeto anidado.
  `designacion` es `{ nombre, ayudantes }` si está activa o `null`.
  Cada cuenta de `comisarios` contiene `{ id, nombre, correo }`.
- `POST /api/admin/ediciones/:edicionId/noches/:nocheId/comisario`: JSON (hasta `8 KB`) con `confirmar: true`, `operationId` UUID, `usuarioId` de la cuenta y `ayudantes` como lista de entre `3` y `50` nombres (hasta `200` caracteres cada uno) no vacíos y distinguibles al normalizar espacios y mayúsculas. No se crean cuentas para ayudantes.
- `201 { id }` al crear. El UUID identifica la designación y permite reenvío equivalente del mismo administrador (`200`) sin duplicar auditoría. El alta y `comisario_designado` se confirman en una transacción. `400` sin confirmación o datos inválidos, `404` jornada ajena, retirada o inexistente, `422` cuenta sin rol, `409` edición cerrada (`edicion_cerrada`), jornada ocupada o UUID en conflicto. No hay reemplazo implícito.

## Acceso del Comisario

| Acceso | Consultas permitidas |
| --- | --- |
| Sin sesión | `401 no_autenticado` |
| Sesión sin `COMISARIO` | `403 sin_permiso` |
| `COMISARIO` sin designación activa | Lista vacía; detalle `404 noche_no_disponible` |
| `COMISARIO` designado | Solo jornadas propias de ediciones no retiradas |
| Ayudante mencionado en el equipo | El nombre no concede permisos |

La API revalida rol y designación en cada consulta, con `Cache-Control: no-store`. La preparación inicial requiere conexión. La revocación se refleja al volver a consultar o enviar. No se otorga acceso a notas, planillas, resultados ni [penalizaciones](penalizaciones-api.md).

### Recuperación local y sincronización

El cliente prepara el programa, las marcas y los controles de cada pasada y
los incidentes generales. Guarda una instantánea y una cola en `localStorage`
(formato v1 por usuario, edición y noche). Cada registro lleva su ámbito y
versión original. Se reserva una pestaña por cuenta, edición y jornada. Se usa
Web Locks cuando está disponible y una conexión exclusiva por cambio de versión
de una base auxiliar de IndexedDB cuando existe esa API. Esta última permite
operar sin Web Locks y no contiene registros ni datos de la jornada.
Si el navegador no permite reservarla, se bloquea la apertura local sin tocar
la cola. Usar HTTPS y un navegador compatible en el mismo perfil para recuperar
pendientes. La limpieza también necesita la reserva y omite las copias en uso.
Al sincronizar, incluso con la cola vacía o en conflicto, se vuelve a consultar
el estado de la jornada. Solo `OPEN` permite agregar registros. Un cierre o
suspensión no descarta pendientes ni sustituye el acuse de recepción.
El service worker precarga los recursos de la aplicación y excluye las rutas API.

Si la consulta inicial de sesión falla por red o error del servidor, el cliente
puede abrir la jornada activa del perfil local, sin crear una sesión. La copia
no contiene credenciales y requiere custodia del dispositivo: quien tenga acceso
al perfil puede leer sus datos locales. Salir de la jornada o cerrar sesión
quita la referencia de recuperación automática, no la cola de la cuenta.
La verificación de pendientes antes de cerrar sesión o actualizar la PWA usa
estado triestado (`PENDIENTES`, `SIN_PENDIENTES`, `NO_VERIFICABLE`): ante un
error de lectura de almacenamiento local se advierte al usuario y se impide el
cierre silencioso.

La escritura local precede al envío. Las versiones avanzan por separado para
marcas, controles de pasada y controles generales. Antes de cada POST el cliente
comprueba la identidad de sesión; el servidor valida permisos y secuencia.
Un GET no descarga operaciones de la cola. Se exige acuse del POST original o
de su reenvío idéntico. Ante errores transitorios hay dos reintentos (2 y 6 s),
reanudación al reconectar y reintento manual. `400` o `409` detienen la cola
sin reescribir registros. `401`, `403` o `404` ocultan la copia y requieren
revalidar el acceso. La recepción oficial solo ocurre en la API.

## `GET /api/comisario/noches`

Devuelve `{ items: [{ id, nombre, estado, edicion: { id, nombre } }] }` por año descendente, edición y orden de jornada. La edición de cada jornada se deriva de la designación.

## `GET /api/comisario/noches/:nocheId`

Devuelve los mismos campos de jornada más `ayudantes` (nombres) y `pasadas` (lista de `{ id, orden, comparsa, programadoEn, ingresoEn }`). El identificador es `orden_presentacion.id`. Se incluyen comparsas activas en estado de programación `SCHEDULED`, en orden oficial. El horario programado y el ingreso observado admiten `null` de forma independiente. UUID inválido, jornada inexistente, ajena, revocada o retirada devuelven el mismo `404`.

La base admite una designación activa por jornada y al menos tres ayudantes. La revocación conserva la fila. El historial bloquea el borrado individual de la noche y del usuario; solo la eliminación completa autorizada de la edición retira las designaciones asociadas.

## `GET` y `POST /api/comisario/noches/:nocheId/pasadas/:pasadaId/marcas`

La migración `0049` conserva marcas inmutables por programación. Se requiere el
mismo acceso que para consultar la jornada y una pasada activa de esa noche.
`GET` devuelve `{ servidorEn, estado, marcas, resumenTiempos }`. Cada marca incluye `tipo`,
`version`, `fuente` (`DISPOSITIVO`), `observadaEn`, `recibidaEn` y copia de
`programadoEn` al registrarla. La API indica `CLOSED` si la edición está cerrada.
`resumenTiempos` es estrictamente informativo (`sinSancionAutomatica: true`) y calcula:
- `concentracionAnticipacionSegundos` (`PRESENCIA` vs `programadoEn`; alerta `CONCENTRACION_TARDIA` si `< 900 s` / 15 min).
- `retrasoIngresoSegundos` (`max(0, INGRESO - programadoEn)`; alerta `RETRASO_INGRESO` si `> 0`).
- `cedeTurno` (`true` y alerta `RETRASO_INGRESO_SUPERA_30_MIN` si `> 1800 s` / 30 min).
- `desfileSegundos` (`INGRESO` a `SALIDA`; alerta `DESFILE_SUPERA_60_MIN` si `> 3600 s` / 60 min).
- `bateriaSegundos` (`INICIO_BATERIA` a `FIN_BATERIA`; alertas `BATERIA_INFERIOR_5_MIN` si `< 300 s` y `BATERIA_SUPERA_8_MIN` si `> 480 s`).
- `interrupcionesSegundos` (suma de tramos cerrados `INTERRUPCION`/`REANUDACION`).

Ejemplo de `POST` al registrar la primera marca:

```json
{
  "operationId": "89bd4780-3146-42d9-89af-7cb6c322e343",
  "tipo": "PRESENCIA",
  "observadaEn": "2027-01-31T02:45:00.000Z",
  "version": 0
}
```

- `version` es el número de marcas ya recibidas. La hora observada se envía en UTC
  con milisegundos. El servidor registra recepción y actor autenticado y audita
  `marca_desfile_registrada` en la misma transacción.
- `PRESENCIA` solo antes de `INGRESO`. El desfile se mide de `INGRESO` a `SALIDA`.
  `INICIO_BATERIA` y `FIN_BATERIA` delimitan un único tramo dentro del desfile.
  `INTERRUPCION` y `REANUDACION` admiten varios pares. Para registrar la salida
  deben estar terminados los tramos iniciados. Las horas no pueden retroceder.
- `201` con el detalle actualizado o `200` al repetir el mismo UUID con igual actor,
  pasada, versión, tipo y hora. `400` formato inválido; `404` fuera de contexto;
  `409` conflicto de versión, operación, secuencia o nueva marca tras cierre o
  suspensión. La migración `0059` refuerza esta invariante en PostgreSQL
  validando que la noche no esté `CLOSED` ni `SUSPENDED` y que el actor tenga
  una designación activa de `COMISARIO`. Las marcas confirmadas se conservan
  hasta la eliminación completa.
- Sin cuenta regresiva oficial, tolerancias ni sanción automática. El reloj de
  referencia, el protocolo de sincronización y la captura de premiación posterior
  al cierre total requieren definición antes de su uso oficial.

## `GET` y `POST` de controles (`0050`, `0066`)

- `/api/comisario/noches/:nocheId/controles`: incidentes generales y sus ampliaciones.
- `/api/comisario/noches/:nocheId/pasadas/:pasadaId/controles`: conteos, dimensiones, incidentes y ampliaciones de la programación activa de esa jornada.

La cuenta requiere rol y designación activos. Los dos métodos devuelven
`{ categoria, limites, limitesDimensiones?, soloLectura, items }` (`limitesDimensiones` se incluye cuando el ámbito es una pasada). Los registros se ordenan por
`version` e incluyen `recibidaEn` del servidor. Cada ámbito tiene su propia
secuencia, independiente de las marcas de tiempo.

Ejemplo de `POST` para una pasada:

```json
{
  "operationId": "cd300bbc-45d7-42b8-beb0-1ba127f11c90",
  "version": 0,
  "observadaEn": "2027-02-01T02:59:00.000Z",
  "tipo": "CONTEO",
  "datos": {
    "declarado": { "total": 120, "bailarines": 90, "menores": 30, "ritmistas": 30, "mayores11": 25 },
    "observado": { "total": 119, "bailarines": 89, "menores": 30, "ritmistas": 30, "mayores11": 25 },
    "listaConsultada": true
  }
}
```

- `CONTEO`: cantidades enteras no negativas. La suma de bailarines y ritmistas no
  supera el total y los subgrupos de edad no superan su grupo. Admite
  `observaciones`. La API calcula `diferencias` (observado menos declarado) y
  `alertas` sobre lo observado. Solo para `PRIMERA`: mínimo 120 integrantes,
  90 bailarines, máximo 30 menores de 4 a 11 años entre bailarines, mínimo
  30 ritmistas y 25 mayores de 11 entre ellos. Se registra incluso si no alcanza
  un mínimo. No modifica puntajes ni define elegibilidad.
- `INCIDENTE`: `datos.descripcion` obligatoria. Opcionales: `participantes`,
  `evidencia` (referencia), `servicio`, `coc`, `descargo`, `resolucion`.
- `DIMENSIONES` (`0066`, solo en ámbito de pasada): `datos.referenciaActaInicial`
  obligatoria (1–500 caracteres), `datos.estructuras` (1 a 50 elementos con
  `tipo` en `CARRO` o `CARROZA_REINA`, `nombre` 1–200 caracteres, `anchoM` y
  `largoM` numéricos `> 0` y `<= 50`). Opcionales: `cronometrosSincronizados`
  (booleano) y `observaciones` (1–2000 caracteres). La API evalúa alertas
  informativas (`CARRO` base `2 × 3 m`, `CARROZA_REINA` mínimo `2 × 4 m`, y
  `cronometros_no_sincronizados` si es `false`) con `sinSancionAutomatica: true`.
  Los registros `DIMENSIONES` se incluyen en la planilla de pasada y en el
  informe nocturno PDF/JSON.
- `AMPLIACION`: `datos.incidenteId` es el `operationId` del incidente del mismo
  ámbito. Requiere al menos uno de los campos opcionales anteriores. Todos
  los textos suministrados deben ser no vacíos y de hasta 2000 caracteres. La
  migración `0059` refuerza en PostgreSQL el estado operativo de la noche, la
  designación activa del `COMISARIO` y el rechazo de ampliaciones vacías.

`version` enviada es la cantidad de registros recibidos en el ámbito. La API
guarda `observadaEn` (UTC con milisegundos), actor de sesión y recepción,
y audita `control_desfile_registrado` en la misma transacción. `201` al crear,
`200` ante reenvío idéntico del mismo actor, `400` datos inválidos, `404` fuera
de contexto, `409` si hay cierre, suspensión, versión obsoleta, UUID reutilizado
con otros datos o incidente de origen incompatible. No se editan ni eliminan
registros individuales. El borrado completo de edición conserva su excepción.

## Documentos de muestra (`0051`)

Base: `/api/comisario/noches/:nocheId`. Se requiere sesión, rol `COMISARIO` y
designación activa en la jornada de una edición no retirada. Las muestras
no contienen datos del jurado, no aplican sanciones ni cierran la votación.

| Ruta relativa | Operación |
| --- | --- |
| `/pasadas/:pasadaId/documentos` | `GET` o `POST` de planillas de una pasada activa. |
| `/documentos` | `GET` o `POST` de informes nocturnos, incluso sin incidentes. |
| `/documentos/:documentoId` | `GET` de la versión con su `contenido` congelado y las referencias registradas. |
| `/documentos/:documentoId/descargar` | `GET` del PDF original con `X-Documento-SHA256`, `X-Documento-Version` y `X-Documento-Muestra: true`. |
| `/documentos/:documentoId/verificar` | `GET` recalcula SHA-256 de los bytes en el servidor y devuelve `coincide`, `hashAlmacenado` y `hashRecalculado`. |
| `/documentos/:documentoId/firmas` | `POST` de referencia de un ejemplar manuscrito de esa versión. |

Los listados devuelven `{ muestra: true, items, pendientes }`. Cada serie se
ordena por versión descendente. Los pendientes actuales (por ejemplo, falta de
salida o resolución) son informativos. La PWA bloquea la emisión si su cola
local tiene registros sin acuse. El servidor solo conoce los datos recibidos.

Para emitir, enviar `{ operationId, confirmar: true }` tras revisar el modal.
Para rectificar, agregar `reemplazaId` (UUID de la última versión revisada) y
`motivoRectificacion` (1–2000 caracteres). Se conservan autor, datos originales,
ampliaciones, PDF y `sha256` de cada versión. `hashContenido` identifica el JSON
con claves ordenadas; el código corto impreso no sustituye el hash del PDF.

Para registrar una referencia, enviar `{ operationId, confirmar: true, firmante,
referencia }`. Una por versión y firmante (`COMISARIO` o `REPRESENTANTE_LEGAL`),
de 1–500 caracteres. `firmas` y `firmasPendientes` indican referencias, no
firmas digitales. La línea de recepción del Escribano es solo para papel.

Ambos POST exigen `operationId` UUID: `201` al crear, `200` al repetir la misma
operación, `400` ante datos inválidos, `404` fuera de contexto y `409` ante UUID
incompatible, versión obsoleta o referencia duplicada. Se auditan emisión,
descarga (`documento_comisario_descargado`, validada por el trigger
`validar_entrega_acta` desde `0059`) y alta de referencia. Las rutas de
documentos aplican rate limiting de `30/min` por usuario en emisión y `60/min`
en descarga (`/descargar`) en PostgreSQL (siempre activo en producción y por
defecto fuera de ella salvo `DISABLE_RATE_LIMIT=true`). Las
versiones y referencias son inmutables salvo la eliminación completa autorizada
de la edición.

Las versiones del informe nocturno quedan disponibles para consulta del
Escribano en [Penalizaciones](penalizaciones-api.md). La consulta no equivale a
recepción firmada. Ninguna de estas rutas concede al Comisario facultad de
sancionar o acceso a las planillas del Jurado.

## Consolidado multinoche para el Escribano

- `GET /api/escribano/ediciones/:edicionId/incidencias-desfile`: exclusivo de
  `ESCRIBANO` (`401` sin sesión, `403` para `COMISARIO`, `ADMINISTRADOR` y
  `JURADO`, `Cache-Control: no-store`). Consolida marcas (`resumenTiempos`),
  último `CONTEO`, último `DIMENSIONES` e incidentes de las noches
  `COMPETENCIA` no suspendidas (las `SUSPENDED` y `PREMIACION` se listan en
  `nochesOmitidas`).
- Por comparsa devuelve `nochesConIncumplimientoIntegrantes`,
  `estadoIntegrantes` (`SIN_INCUMPLIMIENTOS`, `ALERTA_NO_EXCLUYENTE` con 1–2
  noches, `REQUIERE_RESOLUCION_EXCLUSION` con 3 noches),
  `requiereResolucionExclusion`, `excluidaAutomaticamente: false`,
  `elegibilidadIndividualAfectada: false` e
  `incumplimientosDistintosEntreNoches` (señalando la decisión pendiente C3).
  Siempre devuelve `sinSancionAutomatica: true` y nunca consulta planillas ni
  puntajes del jurado.
