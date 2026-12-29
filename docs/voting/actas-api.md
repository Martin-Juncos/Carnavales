# API de actas oficiales de resultados PDF/CSV con SHA-256 (P6D)

> **Contrato vigente, aprobado e implementado en `0035`.** Describe los
> endpoints reales de P6D, construidos sobre el diseño aprobado en
> [actas-diseno.md](actas-diseno.md).

Todas las rutas devuelven `Cache-Control: no-store`. Ningún endpoint expone
notas individuales por jurado (`D15`) ni los bytes de un acta fuera de su
endpoint de descarga dedicado.

En ediciones `anio >= 2027` (`0047` y `0059`), todas las operaciones, incluidos reintentos, listados,
archivos previos y verificación, exigen [escrutinio abierto](resultados-api.md)
además del cierre total (`409 escrutinio_no_abierto`). Cada entrega de archivo
registra actor, edición, acta, instante y operación `acta_resultado_descargada_pdf`
o `acta_resultado_descargada_csv`, sin copiar notas.

Para `GOYA_2027_V1`, PDF y CSV usan los puestos y puntajes a dos decimales
del [snapshot publicado](resultados-api.md). La comparación exacta y la
selección del mejor traje de Reina Infantil ocurren en el motor. Las actas
no vuelven a sumar los importes visibles ni recalculan actas anteriores.

## Operación exclusiva del Escribano (`/api/escribano`)

Exige sesión activa con rol `ESCRIBANO` (`401` sin sesión, `403` sin rol),
validación UUID de `:edicionId`/`:calculoId` (`404 edicion_inexistente` /
`404 calculo_inexistente` si están mal formados, no existen o la edición está
retirada; mismo criterio `404` que `resultados-api.md` para edición
inexistente/retirada, no `409`).

### Generar una versión de acta oficial

`POST /api/escribano/ediciones/:edicionId/resultados/:calculoId/actas`

Cuerpo JSON: `{ operationId, confirmar: true }` (`400 confirmacion_requerida`
si falta `confirmar: true`; `400 operation_id_requerido` si falta o no es
UUID).

- **Orden de verificación (ver [actas-diseno.md §4.2](actas-diseno.md#42-idempotencia-propuesta-con-vínculo-al-actor)
  para el antecedente):** primero se comprueba que la edición sea visible,
  esté `CLOSED` y, en ediciones `anio >= 2027`, tenga escrutinio abierto. Luego se busca una fila existente por
  `operationId` (`operation_id` es `UNIQUE` global, igual que
  `penalizacion.operation_id`). Si existe y coincide con `edicionId`,
  `calculoId` **y** el actor de la sesión actual (`generada_por`), responde
  `200` con los metadatos ya generados, sin reevaluar el estado actual del
  snapshot. Si existe pero no coincide alguno de los tres (otra edición, otro
  cálculo u otro `ESCRIBANO`), responde `409 operacion_conflictiva` con un
  mensaje genérico, **sin incluir ningún dato del acta original** (ni
  número, ni hashes, ni fecha).
- Solo si no existe ninguna fila con ese `operationId` se valida
  que el `calculoId` indicado corresponda a un snapshot en estado
  `PUBLICADO` de esa edición (`409 resultado_no_publicado` si el snapshot
  existe pero no está publicado, `404 calculo_inexistente` si no pertenece a
  la edición).
- Genera en una única transacción la cabecera del acta y sus dos
  representaciones (PDF y CSV); si falla cualquiera de las dos, no se
  conserva ningún registro parcial. La sección `Premios` en ambas
  representaciones se puebla desde el snapshot publicado (`derivarPremiosDeSnapshot`,
  incluidos podios multi-puesto según `puestosPremiados` y resoluciones de
  empate), y la representación PDF agrega al pie el bloque visual de
  `Firmas de conformidad` sin romper la paridad de secciones de datos con CSV.
- Responde `201` con los metadatos de la nueva versión (ver forma de
  respuesta abajo). En `GOYA_2027_V2_3` (`0068`), además de `PDF` y `CSV`
  emite en la misma transacción los seis PDFs adicionales del expediente:
  `EXPEDIENTE_PDF`, `CLASIFICACION_PDF`, `PREMIOS_PDF`, `PENALIZACIONES_PDF`,
  `DESGLOSE_COMPARSA_PDF` y `PLANILLAS_CUSTODIA_PDF`, todos verificables por
  SHA-256 sobre sus bytes exactos. Las ediciones `GOYA_2026_V1` y `GOYA_2027_V1`
  conservan exclusivamente `CSV` y `PDF`.
- `PLANILLAS_CUSTODIA_PDF` queda restringido al rol `ESCRIBANO` (`403 sin_permiso`
  para `ADMINISTRADOR` en descarga y verificación, y omitido en `GET /actas`
  para usuarios sin rol `ESCRIBANO`). El acta pública (`PDF` y `CSV`) y el
  expediente (`EXPEDIENTE_PDF`) no divulgan notas individuales por jurado.

Forma de la respuesta `201`/`200` (sin bytes):

```json
{
  "id": "uuid",
  "edicionId": "uuid",
  "calculoId": "uuid",
  "numero": 1,
  "generadaEn": "2027-02-01T03:00:00.000Z",
  "representaciones": [
    { "formato": "PDF", "contentType": "application/pdf", "tamanioBytes": 48213, "sha256": "..." },
    { "formato": "CSV", "contentType": "text/csv; charset=utf-8", "tamanioBytes": 2140, "sha256": "..." }
  ]
}
```

## Consulta, descarga y verificación (`/api/resultados`, `ESCRIBANO` y `ADMINISTRADOR`)

Mismo RBAC que [resultados-api.md](resultados-api.md): `401` sin sesión,
`403` para `JURADO` siempre, `409 edicion_no_cerrada` si la edición no está
`CLOSED`.

### Listar versiones de acta de una edición

`GET /api/resultados/ediciones/:edicionId/actas`

- `200 { items: [ { id, calculoId, numero, generadaEn, representaciones: [...] } ] }`,
  mismos metadatos que la generación, sin bytes, ordenadas por `numero DESC`.
  Para usuarios sin rol `ESCRIBANO` se filtra `PLANILLAS_CUSTODIA_PDF` de
  `representaciones`.

### Descargar una representación

`GET /api/resultados/ediciones/:edicionId/actas/:actaId/:formato/descargar`

`:formato` es `pdf` o `csv` (`400 formato_invalido` para cualquier otro
valor). `404 acta_inexistente` si la versión de acta no existe para esa
edición, o si no tiene representación generada en ese formato.

- Responde el binario exacto almacenado con:
  - `Content-Type: application/pdf` o `Content-Type: text/csv; charset=utf-8`
    según `:formato`.
  - `Content-Disposition: attachment; filename="acta-<edicionId>-v<numero>.<formato>"`.
  - Encabezado `X-Acta-SHA256` con el hash almacenado, para
    comparación manual sin depender del endpoint de verificación.
- Nunca envuelve el binario en una respuesta JSON; es la única ruta que
  devuelve bytes de archivo. Aplica rate limiting de `60/min` por usuario
  autenticado en PostgreSQL (activo en producción y por defecto fuera de ella
  salvo `DISABLE_RATE_LIMIT=true`).

### Verificar integridad de una representación

`GET /api/resultados/ediciones/:edicionId/actas/:actaId/:formato/verificar`

- Recalcula SHA-256 sobre los bytes almacenados en ese momento y lo compara
  contra el hash guardado al generarlo.
- La respuesta `200` tiene **siempre la misma forma**, coincida o no:
  `{ coincide: boolean, hashAlmacenado: "...", hashRecalculado: "..." }`. No
  se omite ningún campo según el resultado (evidencia de corrupción interna
  de los bytes almacenados, no de manipulación de una copia descargada fuera
  del sistema — ver [actas-diseno.md §6](actas-diseno.md#6-verificación-de-integridad)
  sobre la distinción entre integridad y autenticidad).
- `404 acta_inexistente` en las mismas condiciones que la descarga.
- `403 sin_permiso` al verificar `PLANILLAS_CUSTODIA_PDF` sin rol `ESCRIBANO`.

### Consultar premiación en orden inverso

`GET /api/resultados/ediciones/:edicionId/premiacion` (`ESCRIBANO` y
`ADMINISTRADOR` tras apertura explícita del escrutinio): devuelve
`{ edicionId, calculoId, premios, premiosIndividuales, premiosInfantiles, princesas, ordenPremiacionInverso }`.
Excluye de premios personales a sujetos con `detalle.elegiblePremio === false`,
deriva `Primera Princesa` y `Segunda Princesa` de `reina_del_carnaval`, separa
los premios infantiles y deja a la comparsa campeona (posición 1) al final de
`ordenPremiacionInverso`.

## Resoluciones de la COC (`0068`, exclusivo `ESCRIBANO`)

- `GET /api/escribano/ediciones/:edicionId/resoluciones-coc`: historial
  append-only ordenado por `registradaEn DESC`.
- `POST /api/escribano/ediciones/:edicionId/resoluciones-coc`: requiere
  `confirmar: true`, `operationId` UUID, `tipo` (`EMPATE`,
  `EXCLUSION_COMPARSA`, `IMPUGNACION`, `ACLARACION_REGLAMENTO`, `OTRA`),
  `alcance`, `decision` y `referenciaActa` (rechaza adjuntos con
  `400 adjuntos_no_permitidos`). Idempotente (`201`/`200`, conflicto `409`),
  auditada (`resolucion_coc_registrada`), inmutable y sin modificar
  `puntaje_recibido`.

## Errores comunes

| Código | Causa |
|---|---|
| `401` | Sin sesión activa |
| `403 sin_permiso` | Rol sin autorización para la ruta (`JURADO` siempre; `ADMINISTRADOR` en la ruta de generación) |
| `400 confirmacion_requerida` | Falta `confirmar: true` en la generación |
| `400 operation_id_requerido` | Falta o es inválido `operationId` |
| `400 formato_invalido` | `:formato` distinto de `pdf`/`csv` |
| `404 edicion_inexistente` | Edición no existe o está retirada (nunca `409` para este caso, en las dos rutas) |
| `404 calculo_inexistente` | `:calculoId` no pertenece a la edición |
| `404 acta_inexistente` | Acta o representación solicitada no existe |
| `409 edicion_no_cerrada` | Edición existe, no retirada, pero no está `CLOSED` |
| `409 escrutinio_no_abierto` | Edición `anio >= 2027` cerrada, pendiente de apertura por el Escribano |
| `409 resultado_no_publicado` | El snapshot indicado no está `PUBLICADO` |
| `409 operacion_conflictiva` | `operationId` ya usado por otra edición, otro cálculo u otro actor; la respuesta no incluye datos del acta original |

Ninguna respuesta de error incluye trazas internas, SQL ni rutas de archivo
(`AGENTS.md` §10). Los códigos, campos y encabezados documentados son los
implementados en `0035`.
