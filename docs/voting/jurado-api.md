# API del Jurado

**Estado:** contrato vigente de lectura, apertura de edición, traspaso de
borrador y recepción oficial. No es una especificación OpenAPI completa.

Todas las rutas requieren una sesión válida y que el usuario tenga el rol
`JURADO` **en la base en el momento de la petición**. Sin sesión responden
`401 { "error": "no_autenticado" }`; con sesión pero sin ese rol,
`403 { "error": "sin_permiso" }`. El jurado se deriva de la sesión: ninguna ruta
acepta un identificador de jurado ni un rol enviado por el cliente.

| Método | Ruta | Respuesta |
|---|---|---|
| `GET` | `/api/jurado/contextos` | `200` con `{ items: [...] }` de asignaciones activas del jurado. |
| `GET` | `/api/jurado/orden-pasada/:nocheId` | `200` con las comparsas en orden efectivo de pasada (incluye orden por defecto). |
| `GET` | `/api/jurado/reglamento/:edicionId` | `200` con el reglamento publicado/congelado en solo lectura. |
| `POST` | `/api/jurado/reportes-problema` | `201` al registrar un reporte operativo del jurado (límite `10/min` por usuario). |
| `GET` | `/api/jurado/planillas/:asignacionId` | `200` con la estructura de la planilla esperada. |
| `POST` | `/api/jurado/planillas/:asignacionId/abrir-edicion` | `200` habilitando edición/recepción en el dispositivo autorizado (asignaciones con suplencia). |
| `POST` | `/api/jurado/planillas/:asignacionId/borrador-traspaso` | `201` (o `200` en reenvío equivalente) al congelar el borrador de relevo. |
| `POST` | `/api/jurado/planillas/:asignacionId/confirmar-traspaso` | `200` al confirmar el acuse del borrador congelado desde el mismo dispositivo. |
| `PUT` | `/api/jurado/planillas/:asignacionId/avance` | `200` con el avance parcial de filas resueltas (sin puntajes, `D15`). |
| `POST` | `/api/jurado/planillas` | `201` al recibir una planilla; `200` con el mismo acuse al repetir el envío. |

Errores de dominio: `400 { "error": "campos_invalidos", ... }` para un
`asignacionId` mal formado; `404 { "error": "asignacion_no_encontrada", ... }`
cuando la asignación no existe, está revocada o pertenece a otro jurado. Se usa
el mismo `404` en los tres casos para no revelar la existencia de contextos que
el jurado no puede consultar. Los errores no previstos responden `500` controlado
según `docs/authentication/api-reference.md`.

## `GET /api/jurado/contextos`

Devuelve solo asignaciones con `estado = ACTIVA` del jurado de la sesión. Se
incluye el estado de la noche para que la interfaz decida qué operaciones ofrece;
esta ruta no implementa reglas de voto ni de apertura.

Ambas lecturas (`contextos` y detalle de planilla) responden con
`Cache-Control: no-store`. Cada asignación incluye `acuse: null` mientras no
haya recepción oficial y, tras recibirla, el mismo objeto de metadatos que
devuelve el POST: `{ estado: "RECIBIDA", asignacionId, operationId, recibidaEn }`.
La PWA muestra «Recibida oficialmente» incluso sin borrador local. No abre
edición, no registra avances y no expone las notas del servidor.

Un acuse no prueba que el contenido de una operación local pendiente coincida.
Si coincide el `operationId`, la PWA verifica el envío mediante el POST
idempotente original, incluso con `recepcionHabilitada: false`. Si difiere,
muestra «Conflicto de recepción», conserva la copia bloqueada y no la envía.

La lista operativa del Jurado conserva visibles las noches `OPEN` aunque su
fecha sea anterior. Un acuse oficial no se presenta como pendiente; una noche
pasada `CLOSED` se oculta si no tiene una operación local pendiente. Una
confirmación local pendiente se muestra con acceso a recuperación, pero su
visibilidad no autoriza recepción fuera de término ni edición de una planilla
confirmada. La API sigue siendo la autoridad para aceptar o rechazar el envío.

```json
{
  "items": [
    {
      "asignacionId": "uuid",
      "acuse": null,
      "noche": {
        "id": "uuid",
        "nombre": "Primera noche",
        "orden": 1,
        "estado": "DRAFT",
        "edicion": { "id": "uuid", "nombre": "Carnaval 2027", "anio": 2027 }
      },
      "especialidad": { "id": "uuid", "nombre": "Vestuario", "codigo": "J1" }
    }
  ]
}
```

## `GET /api/jurado/planillas/:asignacionId`

Devuelve las filas esperadas de la asignación: `fila_planilla` de la edición y
versión vigentes y de la especialidad de la asignación, excluidas las filas
marcadas `excluida`. Las filas con `evaluable = false` se devuelven marcadas para
que no se traten como puntuaciones requeridas (D7).

```json
{
  "asignacionId": "uuid",
  "acuse": null,
  "versionId": "uuid",
  "escala": { "minimo": 1, "maximo": 5 },
  "recepcionHabilitada": false,
  "noche": { "id": "uuid", "nombre": "Primera noche", "orden": 1, "estado": "DRAFT" },
  "especialidad": { "id": "uuid", "nombre": "Vestuario", "codigo": "J1" },
  "comparsas": [
    { "id": "uuid", "nombre": "Comparsa Uno", "logoDataUrl": "data:image/webp;base64,...", "colorPrimario": "#1a73e8" }
  ],
  "filas": [
    {
      "id": "uuid",
      "orden": 1,
      "origen": "GENERADA",
      "evaluable": true,
      "rubro": { "id": "uuid", "codigo": "R1", "nombre": "Rubro uno", "tipo": "ALEATORIO", "padreId": null, "padreCodigo": null, "padreNombre": null, "permiteNoPresentado": true },
      "sujeto": {
        "id": "uuid",
        "tipo": "PERSONA",
        "nombre": "Persona Uno",
        "representacion": null,
        "integrantes": [],
        "comparsa": { "id": "uuid", "nombre": "Comparsa Uno", "colorPrimario": "#1a73e8" }
      }
    }
  ]
}
```

`rubro.permiteNoPresentado` indica si el rubro admite «No se presentó» (`0`);
cuando es `false`, la PWA oculta y bloquea esa opción offline en paridad con
la validación del servidor y PostgreSQL.

`comparsas[].logoDataUrl` es opcional (migración `0032`): se entrega normalizado
una sola vez por comparsa en la lista de nivel superior `comparsas` (no se duplica
por fila) cuando la comparsa tiene un logo visual cargado (PNG, JPEG o WebP en base64)
para que la PWA lo muestre también sin conexión; se omite cuando es `null`.
`colorPrimario` es opcional (migración `0037`): color hexadecimal `#rrggbb`
usado para derivar la paleta visual de la tarjeta en la PWA sin conexión; se
omite cuando es `null`.

**La respuesta no contiene puntajes numéricos**, ni siquiera después de que una
planilla haya sido recibida: D15 exige que solo se entreguen estados hasta el
cierre total. Tampoco expone secretos ni datos de la sesión.

Para una asignación con suplentes, la lectura devuelve `requiereDispositivo: true`
y deshabilita la recepción en la vista previa. Para habilitar edición y recepción,
el jurado activo llama a `POST /api/jurado/planillas/:asignacionId/abrir-edicion`
con `{ "dispositivoId": "<uuid>" }`, que persiste en el dispositivo antes de
enviar la primera solicitud. El mismo identificador permite volver a abrir la
planilla y debe acompañar el envío de la planilla. Otro identificador devuelve
`409 dispositivo_no_autorizado`. El identificador no se devuelve en respuestas
ni se incluye en el acuse.

`POST /api/jurado/planillas/:asignacionId/borrador-traspaso` guarda un borrador
congelado. Recibe `operationId`, `versionId`, `dispositivoId` y `puntajes`
(un subconjunto de filas puntuables, que puede estar vacío). Solo lo puede
enviar el jurado activo desde el dispositivo que abrió la planilla. La autoría
se toma de la sesión, no del cuerpo. Responde `201` con
`{ estado: "BORRADOR_CONGELADO", asignacionId, operationId, confirmacionId }`; el reenvío
equivalente responde `200` con el mismo acuse. No devuelve puntajes.
Si algún rubro del reglamento congelado no admite «No se presentó», un
borrador que use ese valor se rechaza con `422 puntajes_invalidos`, sin
congelar el borrador ni emitir un acuse.
El borrador congelado bloquea la reapertura para editar y el envío oficial
de la asignación saliente; una planilla ya recibida no se puede congelar.
Este endpoint no activa al suplente ni confirma la planilla.

Una vez recibido y validado el acuse, el mismo dispositivo llama a
`POST /api/jurado/planillas/:asignacionId/confirmar-traspaso` con
`operationId`, `dispositivoId` y el `confirmacionId` devuelto por el servidor.
Responde `200` con `{ estado: "TRASPASO_CONFIRMADO", asignacionId, operationId }`;
la repetición equivalente devuelve el mismo resultado. Sin este paso, el
relevo sigue bloqueado aunque el borrador ya exista en el servidor.

Al confirmar **Preparar traspaso**, el cliente bloquea el borrador local antes
de enviarlo. Si falla la conexión, conserva el contenido y el identificador
de operación para **Reintentar guardar borrador**. La confirmación oficial de
la planilla y la preparación del traspaso no se pueden aplicar al mismo registro local.

Cuando se activa al suplente, la lectura de su asignación devuelve
`filasHeredadas` con solo los identificadores de las filas bloqueadas, sin
valores ni autoría. El suplente envía todas y solo las filas puntuables
restantes. El servidor combina los puntajes, conserva la autoría de cada
fila y rechaza los intentos de reenviar filas heredadas.

Mientras la noche está en `DRAFT`, se usa la última versión vigente de la edición
(`BORRADOR`, `PUBLICADA` o `CONGELADA`). Al abrir la noche, el servidor registra
la versión y las asignaciones activas en una instantánea. A partir de entonces
la lectura usa la versión de esa instantánea. Para noches competitivas abiertas
con la migración `0015`, devuelve solo las filas guardadas para esa noche y
especialidad, en el orden configurado. Para noches abiertas previamente
mantiene la lectura histórica. Si la noche fue declarada `SUSPENDED` (migración
`0043`), `recepcionHabilitada` queda en `false` y cualquier intento de envío nuevo
responde `409 planilla_no_receptiva`, conservando solo consulta de lectura y acuses
históricos ya recibidos.

`versionId` identifica el reglamento usado para resolver las filas, o es
`null` si no hay versión. `recepcionHabilitada` distingue una noche abierta
con selección congelada de una vista previa o lectura histórica. Es `false`
si ya existe una recepción oficial, incluso durante la noche abierta.

La respuesta incluye la comparsa del sujeto, pero **no** comprueba que esa
comparsa tenga `orden_presentacion` en la noche: validar el contexto para votar
pertenece a la recepción de planillas, no a esta lectura.

`sujeto.representacion` es texto o `null`. `sujeto.integrantes` es una lista
ordenada de nombres, vacía para los sujetos que no son grupos. Se entregan con
la planilla para que la PWA los conserve sin conexión. No son puntajes y no
modifican el cálculo. El resumen de la planilla distingue por nombre a los
sujetos que comparten rubro y comparsa, y permite navegar hasta cada fila.
Cada voto confirmado sigue siendo inmutable, incluso en el borrador local;
«Seguir revisando» solo cierra el diálogo de cierre.

`fila_planilla` sigue siendo un catálogo compartido por edición, versión y
especialidad. La selección por noche limita ese catálogo después de la
apertura; no duplica los IDs de las filas.

## `PUT /api/jurado/planillas/:asignacionId/avance`

Telemetría operativa no bloqueante que reporta en segundo plano qué filas
evaluables ya tienen una selección local en el dispositivo del jurado. **Nunca
acepta ni persiste valores numéricos de puntuación (`D15`)**; si el cuerpo
incluye la propiedad `puntajes`, responde `400 campos_invalidos`.

Enviar `{ versionId, filaIdsResueltas: ["uuid", ...], dispositivoId? }`:

- `versionId` debe coincidir con la versión congelada en la instantánea de la
  noche (`409 version_no_coincide`).
- Cada UUID en `filaIdsResueltas` se deduplica y debe pertenecer a una fila
  evaluable de la planilla congelada (`422 filas_avance_invalidas`).
- Si la asignación tiene suplentes registrados, exige `dispositivoId` coincidente
  con el dispositivo que abrió la edición (`409 dispositivo_no_autorizado`).
- Si la noche no está `OPEN` o no tiene filas configuradas, responde
  `409 planilla_no_receptiva`; si el borrador de traspaso está congelado,
  `409 borrador_traspaso_congelado`.
- Si la planilla ya fue recibida oficialmente, responde `200` con
  `estado: "RECIBIDA"` sin modificar registros.
- En curso responde `200` con
  `{ estado: "EN_CARGA", asignacionId, resueltas, totalRequeridas, actualizadoEn }`.
  Si hay relevo activo, `resueltas` suma las filas heredadas del borrador previo.

Ante cortes de conectividad en la PWA del Jurado, el fallo de este endpoint no
bloquea la carga local ni la confirmación offline; al recuperarse la conexión, la
PWA vuelve a sincronizar el conjunto actual de filas resueltas.

## `POST /api/jurado/planillas`

Enviar `{ operationId, asignacionId, versionId, puntajes: [{ filaId, valor,
noPresentado }] }`. Los identificadores son UUID. Cada fila evaluable congelada
debe aparecer una sola vez; no se puntúan las informativas. `valor: 0` requiere
`noPresentado: true`; los valores de `1` a `5` requieren `false`. Una selección
no vacía con solo filas informativas se envía con `puntajes: []`.

El acuse contiene únicamente `estado: "RECIBIDA"`, `asignacionId`, `operationId`
y `recibidaEn`. Repetir el mismo UUID y los mismos puntajes, en cualquier orden,
devuelve el acuse original sin duplicar el voto. El UUID no vence mientras se
conserve el acuse. No se devuelve ningún puntaje ni el hash.

Se devuelve `409 operacion_conflictiva` si se reutiliza el UUID con otro
contenido y `409 planilla_ya_recibida` si se usa un UUID distinto para una
asignación ya recibida. No reintentar automáticamente ante `409`. Una noche sin
selección congelada devuelve `409 planilla_no_receptiva`; una versión distinta,
`409 version_no_coincide`; los puntajes incompletos o inválidos, `422
puntajes_invalidos`. Una asignación ajena, revocada o inexistente devuelve el
mismo `404` que en lectura. No se completan versiones faltantes retroactivamente.

## `GET /api/jurado/orden-pasada/:nocheId`

Requiere sesión `JURADO` con asignación activa en esa noche. Responde `200` con
`Cache-Control: no-store` y la lista de comparsas en el orden efectivo de pasada
(personalizado o por defecto). No expone puntajes ni asignaciones de otros jurados.

## `GET /api/jurado/reglamento/:edicionId`

Requiere sesión `JURADO` con asignación activa en esa edición. Responde `200` con
`Cache-Control: no-store` y el reglamento publicado o congelado en solo lectura,
incluyendo `escala`, `especialidadesAsignadas` del jurado autenticado y
`especialidades` asignadas en cada rubro. La PWA conserva una copia de solo
lectura por `(juradoId, edicionId)` en `carnavales-cache-offline` para mostrar
escala, criterios y especialidades también sin conexión (se limpia al cerrar sesión).

## `POST /api/jurado/reportes-problema`

Requiere sesión `JURADO`, cuerpo JSON de hasta `16 KB` con
`{ descripcion, nocheId? }` (`descripcion` de `1` a `2000` caracteres; `nocheId`
opcional, debe ser UUID con asignación activa del jurado) y está limitado a `10`
peticiones por minuto por usuario (en PostgreSQL). Asocia el reporte al jurado
de la sesión, deriva `edicion_id` en el servidor y devuelve
`201 { id, recibidoEn }` (inmutable; se elimina únicamente con la edición
completa). Errores: `400 descripcion_invalida`, `404 noche_inexistente` o
`404 noche_no_disponible`.

## Recuperación de sesión y cierre seguro en la PWA

- Si la consulta de roles falla por red o `5xx` teniendo sesión autenticada, el
  cliente recupera el acceso local únicamente cuando el registro guardado
  pertenece a la misma cuenta; nunca recupera ni mantiene el acceso ante `401`
  o `403`.
- Ante un `401` al listar contextos, cargar una planilla o abrir edición, la
  PWA ofrece volver a iniciar sesión sin presentar la caché como autorizada y
  conserva intactos los borradores y confirmaciones locales pendientes. Al
  reconectar revalida que la sesión siga siendo la misma cuenta; si cambió,
  oculta los contextos y bloquea el reintento desde esa sesión.
- El cierre voluntario verifica operaciones pendientes en modo triestado
  (`PENDIENTES`, `SIN_PENDIENTES`, `NO_VERIFICABLE`) —pidiendo confirmación
  cuando hay pendientes o no puede verificarse el almacenamiento—, evita
  solicitudes duplicadas y espera la limpieza de `carnavales-cache-offline`
  antes de revocar la sesión, sin borrar planillas locales pendientes.

## Extensiones Fase 12 (P23–P24, P28)

- `GET /api/jurado/asignaciones/:asignacionId/planilla` mantiene `filas` filtradas estrictamente por la especialidad autenticada y agrega `recorrido` común (`BLOQUE` y `PASADA`). Los criterios que no corresponden a la especialidad o pertenecen a pasadas informativas devuelven `corresponde: false` y `filaId: null`, sin exponer identificadores ni puntajes de terceros.
- La PWA conserva localmente el recorrido y la posición de navegación (`comparsaActiva`, `pasadaActivaId`, `vistaModo`) aislados por cuenta y asignación. Los envíos de confirmación solo incluyen `filaId`s requeridas.
- Al abrir una noche se congelan sus bloques, pasadas y criterios, incluso si el recorrido no tiene pasadas explícitas. Los cambios posteriores solo afectan a jornadas en `DRAFT`. Para aperturas anteriores, `0071` conserva la estructura disponible al migrar; no reconstruye identificadores ya perdidos.
- La recepción compara las ausencias por noche de forma serializada. Una contradicción conserva la referencia a la pasada de esa noche sin modificar votos. El Escribano solo puede repetir una resolución con el mismo `operationId`, actor, incidencia, motivo, referencia de acta y efecto autorizado. Cambiar esos datos o reutilizar la operación para otra incidencia devuelve `409`.
