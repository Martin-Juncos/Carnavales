# API de supervisión de la jornada (Escribano)

**Estado:** contrato vigente e implementado sobre la migración `0036`. Todas
las rutas exigen una sesión activa con rol `ESCRIBANO` (`401` sin sesión,
`403 sin_permiso` para cualquier otro rol) y devuelven `Cache-Control: no-store`.

**Invariante de privacidad (`D15`):** ninguna respuesta incluye valores numéricos
de puntaje, calificaciones individuales ni indicadores de `noPresentado`. Solo se
exponen conteos de filas resueltas, estados operativos y metadatos de custodia.

## Consultar supervisión de una jornada

`GET /api/escribano/ediciones/:edicionId/noches/:nocheId/supervision`

- Valida formato UUID de `:edicionId` y `:nocheId` (`404 edicion_inexistente` /
  `404 noche_inexistente`).
- Verifica que la noche competitiva exista en la edición y siga visible
  (`retirada_en IS NULL OR noche.estado IN ('CLOSED', 'SUSPENDED')`); de lo contrario responde
  `404 noche_inexistente`.
- Si la noche todavía no fue abierta y carece de instantánea congelada, responde
  `200` con `instantaneaDisponible: false`, `resumen` en cero y `planillas: []`.
- Cuando existe instantánea, devuelve:
  - `edicion` y `noche` (incluidos `puedeCerrar`, `motivoBloqueo`, `puedeSuspender`,
    `suspendidaEn`, `motivoSuspension` y `referenciaActaSuspension`). La suspensión
    se ejecuta vía `POST /api/escribano/ediciones/:edicionId/noches/:nocheId/suspender`.
  - `actualizadoEn` (timestamp ISO del servidor).
  - `resumen`: `{ enCarga, confirmadas, reemplazadas, totalVotante, porcentajeConfirmacion }`.
    Las planillas recibidas son inmutables (`D12`), por lo que no existe estado
    ni contador de planillas reabiertas.
  - `planillas`: una entrada por obligación de la instantánea con:
    - `id` (detalle de instantánea), `asignacionId` (activa), `especialidad`,
      `jurado` (`{ nombre, correo }`), `rol` (`"TITULAR" | "SUPLENTE"`),
      `relevo` (`boolean`), `estado` (`"EN_CARGA" | "TRASPASO_EN_CURSO" | "RECIBIDA"`).
    - `progreso`: `{ resueltas, total, porcentaje, ultimoReporteEn, comparsas }`,
      donde cada elemento de `comparsas` informa `{ id, nombre, resueltas, total }`.
      El progreso parcial combina `avance_planilla_jurado`, filas presentes en
      `borrador_traspaso_jurado` (solo por su `filaId`) y filas heredadas de
      relevos previos; una vez recibida la planilla, `resueltas` iguala a `total`.
    - `custodia`: `{ estado: "EN_VOTACION" | "EN_CUSTODIA", planillaId, operationId, hashSha256, recibidaEn }`.

## Verificar integridad SHA-256 de una planilla en custodia

`GET /api/escribano/ediciones/:edicionId/noches/:nocheId/planillas/:planillaId/verificar`

- Valida UUID de `:edicionId`, `:nocheId` y `:planillaId` (`404 planilla_inexistente`
  si no corresponde a una `planilla_recibida` de esa noche y edición).
- Recalcula en servidor la huella SHA-256 canónica sobre los votos propios de
  `puntaje_recibido` (excluyendo las filas heredadas de relevos anteriores, que
  se verifican por separado contra `puntajes_heredados_traspaso` en valor,
  `no_presentado` y `autor_id`) y la compara contra `planilla_recibida.hash_contenido`.
- Responde `200` con
  `{ planillaId, coincide, hashAlmacenado, hashRecalculado, verificadaEn }` sin
  exponer ningún puntaje ni autoría.

## Actas individuales por jornada para firma manuscrita

La pestaña **Custodia** permite además al `ESCRIBANO` emitir, listar,
descargar, verificar por SHA-256 e imprimir en lote las actas individuales en
PDF de las planillas `RECIBIDA` (excepción acotada a `D15`, migración `0039`).
Para ediciones `anio >= 2027` solo desde `CLOSED` de esa jornada (`0047` y `0059`). Comprobar la
huella de la planilla recibida no requiere acceder al PDF.
Consultar el contrato completo en [actas-jornada-api.md](actas-jornada-api.md).
