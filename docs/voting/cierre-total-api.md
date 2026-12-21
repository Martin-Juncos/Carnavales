# API de cierre total de la votación (P6A)

En ediciones `anio >= 2027` (`0059`), `CLOSED` finaliza la votación. El acceso a puntajes y resultados
requiere la [apertura expresa del escrutinio](resultados-api.md) por el
Escribano (`0047`), una acción posterior e independiente.

`GET /api/escribano/ediciones` lista las ediciones no retiradas ordenadas por
año descendente. Devuelve únicamente `id`, `nombre`, `anio`, `estado` y
`cerradaEn` (`string | null`). El panel **Cierre total de la votación** usa esa
lista para consultar elegibilidad y exigir confirmación explícita antes de
cerrar definitivamente la votación.

## Consultar si la votación completa se puede cerrar

`GET /api/escribano/ediciones/:edicionId/cierre` requiere una sesión activa con
rol `ESCRIBANO`. Devuelve `401` sin sesión, `403` sin ese rol y `404` si la
edición no existe, está retirada o `:edicionId` no es un UUID válido. Todas las
respuestas incluyen `Cache-Control: no-store`.

La respuesta `200` contiene `edicionId`, `estado`, `puedeCerrar`, `motivo` y
`cerradaEn`. Si hay avisos conocidos, agrega `avisosInformes` (lista de textos
por noche): falta informe con designación activa, pendientes o referencias de
firma faltantes en la última versión, o marcas o controles recibidos después
de emitirla. La API no conoce las colas locales sin sincronizar. Estos avisos
se muestran antes de confirmar y no modifican `puedeCerrar` ni `motivo`.

`motivo` es `null` cuando se cumplen todos los
requisitos; de lo contrario es:

- `edicion_cerrada`
- `edicion_no_abierta`
- `sin_noches_puntuables`
- `noches_en_votacion`
- `noches_puntuables_pendientes`

No se devuelven puntajes ni conteos de votación (`D15`).

Condiciones verificadas (`D10` y migración `0043`): debe existir al menos una
noche `COMPETENCIA` con `cuenta_para_puntaje = true` y estado `CLOSED`, todas
las noches `COMPETENCIA` con `cuenta_para_puntaje = true` deben estar en
`CLOSED` o `SUSPENDED`, y ninguna noche `COMPETENCIA` de la edición puede estar
en `OPEN`. Las noches en `SUSPENDED` no bloquean el cierre total (aunque si
todas las noches puntuables quedan suspendidas, bloquea con
`sin_noches_puntuables`). Las noches `PREMIACION` no bloquean el cierre total.

Esta consulta no modifica ni cierra la edición.

## Cerrar la votación completa

`POST /api/escribano/ediciones/:edicionId/cierre` exige el mismo rol y requiere
el cuerpo JSON `{ "confirmar": true }`. Sin confirmación válida responde `400`
con `{ error: "confirmacion_cierre_requerida" }`.

La transacción toma primero un bloqueo compartido sobre las noches de la edición
en orden determinístico (`ORDER BY id FOR SHARE`) y luego bloquea la edición
(`FOR UPDATE`), evitando inversión de bloqueos frente a aperturas, cierres de
noche, consultas de padrón y eliminaciones.

- `404 edicion_inexistente` si la edición no existe.
- `409 edicion_retirada` si la edición fue retirada.
- `409 { error: motivo }` si todavía no cumple las condiciones de cierre total.
- `200` con `{ edicionId, estado: "CLOSED", cerradaEn }` al cerrar.

Repetir la solicitud sobre una edición ya cerrada devuelve `200` con el mismo
`cerradaEn` original y no duplica el evento `votacion_cerrada` en `auditoria`.

El cierre total es irreversible: congela cambios operativos, creación/apertura
de noches, asignaciones, retiro de edición y recepción de nuevas planillas
(`409 edicion_cerrada`), preservando acuses históricos idempotentes de planillas
ya recibidas y la eliminación completa administrativa fuera de votación activa.
