# API de cierre de noche

## Apertura por Escribano

El Escribano puede abrir la edición con `POST
/api/escribano/ediciones/:edicionId/apertura` y una jornada competitiva con
`POST /api/escribano/ediciones/:edicionId/noches/:nocheId/apertura`.
Ambas rutas requieren sesión `ESCRIBANO`, `{ "confirmar": true,
"claveOperacion": "uuid" }` y devuelven el mismo resultado idempotente y
aplican las mismas precondiciones transaccionales que las rutas administrativas
de apertura. La apertura no configura el reglamento, los jurados ni las
comparsas: estos requisitos se validan antes de abrir la noche.

`GET /api/escribano/noches` lista las noches competitivas por edición y orden
de noche. Devuelve solo su identificador, nombre, estado y edición.
El panel **Cierre de noche** usa esa lista para consultar el estado y solicita
confirmación explícita antes de ejecutar el cierre.

## Consultar si la noche se puede cerrar

`GET /api/escribano/ediciones/:edicionId/noches/:nocheId/cierre` requiere una
sesión activa con rol `ESCRIBANO`. Devuelve `401` sin sesión, `403` sin ese rol
y `404` si la noche competitiva no existe en la edición.

La respuesta `200` contiene `nocheId`, `puedeCerrar` y `motivo`.
`motivo` es `null` si se cumplen los requisitos; de lo contrario es
`noche_cerrada`, `noche_no_abierta`, `instantanea_no_disponible`, `sin_planillas_esperadas`
o `planillas_pendientes`.

Si la noche tiene instantánea de planillas esperadas, la respuesta incluye además
`avance`: `{ esperadas, recibidas, planillas }`. Cada elemento de `planillas`
corresponde a una obligación de la instantánea y contiene `id`, `jurado` (nombre
de quien debe entregarla, o del suplente si hay relevo), `especialidad`,
`relevo`, `recibida` y `recibidaEn` (o `null`). Aplica la misma regla que el
motivo de bloqueo: solo cuenta un acuse oficial de la versión congelada. Sin
instantánea, `avance` se omite. **Nunca se devuelven puntajes** (D15); la
ampliación a conteos y estado de recepción por jurado fue aprobada el
2026-11-30.

Cada obligación de la instantánea requiere un acuse oficial de la versión
congelada. Una planilla recibida de un suplente con relevo registrado satisface
la misma obligación. Los borradores y las confirmaciones locales no cuentan.
Una instantánea vacía o ausente bloquea el cierre.

Esta consulta no modifica ni cierra una noche.

## Cerrar la noche

`POST /api/escribano/ediciones/:edicionId/noches/:nocheId/cierre` exige el
mismo rol y requiere el cuerpo JSON `{ "confirmar": true }`. Sin confirmación
devuelve `400 confirmacion_cierre_requerida`. Vuelve a verificar el estado
de la noche y sus acuses oficiales en la misma transacción que el cierre.
Si todavía no puede cerrar, responde `409` con `{ error: motivo }`.

Al cerrar, responde `200` con `{ nocheId, estado: "CLOSED", cerradaEn }`.
Repetir la solicitud devuelve el mismo cierre y no duplica el evento
`noche_cerrada`. La auditoría y el cambio de estado se guardan juntos.
No se modifican los votos ni se cierra la votación completa.

El cierre bloquea primero la noche y después comprueba que la edición siga
operativa, dentro de la misma transacción. Así puede coincidir con un reintento
de apertura sin invertir el orden de bloqueos. El reintento conserva su acuse
original de apertura: no vuelve a abrir una noche cerrada.

## Suspender una noche competitiva abierta

`POST /api/escribano/ediciones/:edicionId/noches/:nocheId/suspender` (migración
`0043`) es exclusivo de `ESCRIBANO` (`403 sin_permiso` para otros roles,
incluido `ADMINISTRADOR`). Requiere `{ confirmar: true, motivo, referenciaActa }`;
sin `confirmar: true` responde `400 confirmacion_requerida`, y si falta motivo
o referencia responde `400 campos_invalidos`.

- Solo transiciona una noche `COMPETENCIA` desde `OPEN` hacia `SUSPENDED` mientras
  la edición está `OPEN` (`409 noche_cerrada`, `noche_no_abierta`,
  `edicion_retirada` o `edicion_no_abierta`).
- Responde `200` con `{ nocheId, estado: "SUSPENDED", suspendidaEn, motivoSuspension, referenciaActaSuspension }`.
  Es idempotente si se repite con exactamente los mismos `motivo` y
  `referenciaActa` (`409 noche_ya_suspendida` si difieren).
- Es irreversible: bloquea nuevas recepciones de planillas y penalizaciones sobre
  esa jornada, conserva intactas en solo lectura las planillas ya recibidas,
  excluye sus puntajes y penalizaciones del cálculo oficial y audita
  `noche_suspendida` en la misma transacción.
