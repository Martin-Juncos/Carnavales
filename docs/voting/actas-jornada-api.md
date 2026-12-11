# API de actas individuales de registro de votación por jornada (`0039`)

> **Contrato vigente e implementado en la migración `0039`.** Todas las rutas
> viven bajo `/api/escribano`, exigen sesión activa con rol `ESCRIBANO`
> (`401` sin sesión, `403 sin_permiso` para `JURADO` y `ADMINISTRADOR`) y
> devuelven `Cache-Control: no-store`. Ningún endpoint JSON devuelve puntajes ni
> bytes de archivo fuera de las rutas de descarga PDF.

## Listar actas de planilla emitidas en una jornada

`GET /api/escribano/ediciones/:edicionId/noches/:nocheId/actas`

- Valida `:edicionId` y `:nocheId` como UUID (`404 edicion_inexistente` /
  `noche_inexistente`) y verifica que la noche competitiva sea visible
  (`retirada_en IS NULL OR n.estado = 'CLOSED'`).
- Responde `200` con `{ items: [...] }` ordenadas por `numero DESC`:

```json
{
  "items": [
    {
      "id": "uuid",
      "edicionId": "uuid",
      "nocheId": "uuid",
      "planillaId": "uuid",
      "numero": 1,
      "generadaEn": "2027-01-10T02:15:30.000Z",
      "generadaPorNombre": "Escribano Oficial",
      "hashPlanillaOrigen": "64-hex",
      "sha256": "64-hex",
      "tamanioBytes": 547043,
      "contentType": "application/pdf"
    }
  ]
}
```

## Emitir un acta individual para una planilla recibida

`POST /api/escribano/ediciones/:edicionId/noches/:nocheId/planillas/:planillaId/actas`

Cuerpo JSON: `{ "operationId": "uuid", "confirmar": true }`.

- `400 confirmacion_requerida` si falta `confirmar: true`; `400 operation_id_requerido`
  si `operationId` falta o no es UUID.
- **Idempotencia:** busca primero por `operationId`. Si coincide `(edicionId,
  nocheId, planillaId, generadaPor)` responde `200` con los metadatos previos sin
  duplicar auditoría; si difiere alguno responde `409 operacion_conflictiva` sin
  exponer datos del acta original.
- Precondiciones de nueva emisión: edición existente (`404 edicion_inexistente`) y
  no retirada (`409 edicion_retirada`), noche competitiva existente (`404
  noche_inexistente`) en estado `OPEN` o `CLOSED` (`409 noche_no_habilitada`), y
  planilla recibida perteneciente a esa edición y noche (`404 planilla_inexistente`).
- Genera el PDF oficial con número correlativo `numero` único por edición,
  calcula su SHA-256, persiste la fila inmutable junto a la auditoría
  `acta_planilla_jornada_generada` y responde `201` con los metadatos.

## Emitir e imprimir el lote de actas de la jornada

`POST /api/escribano/ediciones/:edicionId/noches/:nocheId/actas/lote`

Cuerpo JSON: `{ "confirmar": true }`.

- Valida edición no retirada y noche competitiva en `OPEN` o `CLOSED`.
- Si todavía no hay planillas recibidas en la jornada, responde
  `409 sin_planillas_recibidas`.
- Para cada planilla recibida de la noche (ordenada por especialidad y jurado),
  reutiliza su última acta oficial emitida o genera su primera versión dentro de
  la misma transacción, y concatena todas en un único PDF multipágina.
- Responde `200` binario `application/pdf` con:
  - `Content-Disposition: attachment; filename="actas-jornada-noche-<orden>.pdf"`
  - `X-Actas-Cantidad`: cantidad de planillas incluidas
  - `X-Actas-Numeros`: lista separada por comas de los números correlativos incluidos

## Descargar un acta individual

`GET /api/escribano/ediciones/:edicionId/noches/:nocheId/actas/:actaId/descargar`

- Responde `404 acta_inexistente` si no existe o no es visible para esa noche y
  edición.
- Responde `200` binario `application/pdf` con:
  - `Content-Disposition: attachment; filename="acta-jornada-<NNNN>.pdf"`
  - `X-Acta-SHA256`: hash SHA-256 almacenado

## Verificar integridad SHA-256 de un acta almacenada

`GET /api/escribano/ediciones/:edicionId/noches/:nocheId/actas/:actaId/verificar`

- Recalcula SHA-256 sobre los bytes almacenados en PostgreSQL y lo compara contra
  `hash_sha256`.
- Responde `200` siempre con la misma forma:
  `{ "coincide": boolean, "hashAlmacenado": "...", "hashRecalculado": "..." }`.
