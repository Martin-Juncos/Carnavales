# API de penalizaciones digitales (P6B)

> **Actualización P6 (`0067`):** en ediciones `GOYA_2027_V2_3`, `RETRASO_INGRESO`
> no tiene tope de 15 puntos (30 min), se admite `duracionRealSegundos` para
> separar la cesión de turno (`> 1800 s` reales) del descuento en minutos
> completos (criterio provisional C4), y `EXCESO_SHOW_BATERIA` se restringe al
> rubro Batería. Las versiones `GOYA_2026_V1` y `GOYA_2027_V1` conservan el tope
> histórico y los registros previos no se modifican.

Todas las rutas exigen una sesión activa con rol `ESCRIBANO` (`401` sin sesión,
`403` sin rol), validación UUID de `:edicionId` y `:penalizacionId` (`404` si
está mal formado) y devuelven `Cache-Control: no-store`. Ninguna respuesta
expone puntajes de jurados (`D15`).

## Consultar contexto de penalizaciones

`GET /api/escribano/ediciones/:edicionId/penalizaciones/contexto` devuelve la
edición (incluyendo `versionMotor`), sus noches `COMPETENCIA` en `OPEN` o `CLOSED` (con las comparsas
programadas en `SCHEDULED`), los rubros evaluables de la versión publicada o
congelada (usados al cargar `EXCESO_SHOW_BATERIA`) y `alertasShowBateria`
(shows `< 300 s` informativos sin sanción automática).

Responde `404 edicion_inexistente` si la edición no existe o está retirada.

## Listar penalizaciones de una edición

`GET /api/escribano/ediciones/:edicionId/penalizaciones` devuelve
`{ items: [...] }` ordenadas por `registradaEn DESC`, incluyendo activas y
anuladas (con detalle de anulación cuando corresponde).

## Registrar una penalización

`POST /api/escribano/ediciones/:edicionId/penalizaciones` requiere JSON con
`confirmar: true`, `operationId` (UUID), `nocheId`, `comparsaId`, `tipo`,
`motivo`, `referenciaActa` y, según el tipo (`D14`):

- `RETRASO_INGRESO`: `minutos` entero `> 0`, `rubroVersionId` ausente/nulo →
  en `GOYA_2026_V1`/`GOYA_2027_V1`: `0,50` pts/min con tope de `30` min (`15,00`
  pts máx.) y `cedioTurno = minutos > 30`. En `GOYA_2027_V2_3` (`0067`): `0,50`
  pts/min **sin tope** (40 min = 20,00 pts); si se informa `duracionRealSegundos`
  (entero positivo), exige `minutos = floor(duracionRealSegundos / 60)`
  (criterio provisional `PROVISIONAL_C4_MINUTOS_COMPLETOS`) y
  `cedioTurno = duracionRealSegundos > 1800` (30:00 no cede, 30:59 cede).
- `RETRASO_SALIDA`: `minutos` entero `> 0`, `rubroVersionId` ausente/nulo →
  `0,50` pts/min. En `GOYA_2027_V2_3` admite `duracionRealSegundos` coherente.
- `EXCESO_SHOW_BATERIA`: `minutos` entero `> 0` y `rubroVersionId` evaluable de
  la versión vigente → `0,50` pts/min descontados una sola vez de ese rubro.
  En `GOYA_2027_V2_3` (`0067`) solo se admite el rubro Batería (por código,
  nombre o padre raíz) y, si se informa `duracionRealSegundos`, exige
  `duracionRealSegundos > 480` y `minutos = floor((duracionRealSegundos - 480) / 60)`.
  Un show inferior a 5 minutos (`< 300 s`) genera alerta informativa en
  `alertasShowBateria` sin sanción automática (`422 penalizacion_invalida` si se
  intenta sancionar).
- Se rechazan adjuntos (`400 adjuntos_no_permitidos`) y sanciones económicas
  (`400 sancion_economica_no_permitida`). Solo se registra `referenciaActa`
  obligatoria al acta escrita.
- `MINIMO_INTEGRANTES`: sin `minutos` ni `rubroVersionId` → `puntosDescuento = 0`
  e `impidePremiosComparsa = true` (mantiene premios individuales).
  Solo en `GOYA_2027_V2_3`, la API consulta en la misma transacción el
  consolidado del Comisario. Cuenta el último conteo de cada pasada programada
  de la misma comparsa en jornadas competitivas distintas, sin suspendidas.
  Con menos de tres jornadas con incumplimiento responde
  `409 incumplimiento_integrantes_insuficiente`; si los incumplimientos son
  distintos entre jornadas, `409 regla_pendiente_c3` hasta su ratificación.
  No hay exclusión automática: el Escribano debe confirmar la resolución con acta.

En V2.3 el panel envía el tiempo real en `duracionRealSegundos` y los minutos
completos descontables por separado. A los 30:00 y 30:01 de retraso de ingreso
descuenta 15,00 puntos; solo en el segundo caso se cede el turno. A los 45:00
descuenta 22,50 puntos. Para Batería se carga la duración total: 4:59 genera
una alerta, 8:00 no tiene exceso y 9:00 descuenta 0,50 puntos. No se registra
un descuento si no hay un minuto completo sancionable (C4 provisional).

Respuestas:
- `201` creada; `200` si se repite exactamente el mismo `operationId` con los
  mismos datos (idempotente, sin duplicar auditoría).
- `400 confirmacion_requerida` / `400 campos_invalidos` / `422 penalizacion_invalida`.
- `404 edicion_inexistente` / `noche_inexistente` / `comparsa_inexistente`.
- `409 operacion_conflictiva` (mismo `operationId` con otros datos),
  `edicion_cerrada`, `edicion_retirada`, `edicion_no_abierta`,
  `noche_no_penalizable`, `comparsa_no_programada_en_noche` o
  `rubro_penalizacion_invalido`.

## Anular una penalización (append-only)

`POST /api/escribano/ediciones/:edicionId/penalizaciones/:penalizacionId/anular`
requiere JSON con `confirmar: true`, `motivoAnulacion` y
`referenciaActaAnulacion`.

Nunca borra la fila original ni altera sus datos; transiciona `ACTIVA → ANULADA`
y registra `penalizacion_anulada` en `auditoria` dentro de la misma transacción.

- `200` anulada (o repetición idempotente con el mismo motivo y acta).
- `400 confirmacion_requerida` / `campos_invalidos`.
- `404 penalizacion_inexistente`.
- `409 edicion_cerrada`, `edicion_retirada`, `edicion_no_abierta` o
  `penalizacion_ya_anulada`.

Al cerrar la votación completa (`CLOSED`), tanto el registro nuevo como la
anulación quedan bloqueados definitivamente (`409 edicion_cerrada`), mientras
que el listado permanece en solo lectura y los reenvíos idempotentes exactos de
un `operationId` ya registrado antes del cierre devuelven `200` sin mutar datos.

## Informes del Comisario y vínculo con el acta (`0052`)

El `GET` de contexto incluye `informes` de la edición por orden de noche y versión
descendente, también después del cierre total. Cada entrada incluye `id`, `nocheId`,
`nombre`, `version`, `generadoEn`, `autor`, `motivo`, `sha256`, `referencias`
(firmantes con referencia), `pendientes`, `incidentesGenerales` y `pasadas`.
Las pasadas incluyen marcas, conteos e incidentes con sus ampliaciones. La lista
de comparsas del formulario agrega `pasadaId`. Los [informes](comisario-api.md)
son muestras para consulta: su emisión no certifica recepción, firma ni infracción.

En el `POST` de registro se pueden agregar **juntos** `informeId` e `incidenteId`
(UUID de la versión revisada y `operacionId` del incidente). `referenciaActa`
y `motivo` siguen siendo obligatorios. Los incidentes generales no identifican
una comparsa y no se ofrecen para vincular. El servidor comprueba que ambos UUID
sean válidos (`400 campos_invalidos`); PostgreSQL verifica el hecho original,
su presencia en esa versión y la coincidencia de edición, noche y comparsa de
la pasada programada (`409 incidente_invalido`).

El reenvío exige idénticos actor, operación, vínculo y demás datos. Un segundo
registro activo del mismo tipo para el mismo incidente, incluso desde otra
versión, devuelve `409 incidente_ya_penalizado`. Dos incidentes distintos pueden
tener igual tipo. Alta, listado y anulación devuelven `informeId`, `informeVersion`
e `incidenteId` cuando hay vínculo. La anulación conserva el vínculo y el acta.

En una edición abierta, «Registrar penalización desde este incidente» prepara
el formulario para la noche, comparsa, versión e incidente de una pasada
programada. No registra una sanción. Los informes no contienen tipo ni minutos
estructurados: solo se sugieren valores editables para descripciones explícitas
como «Retraso de ingreso de 6 minutos» o «Exceso en show de batería: 4 minutos».
Ante ambigüedad, el Escribano los completa. El formulario advierte sobre
vínculos previos, incluso de otras versiones. La tabla identifica la versión
original, el número y la descripción; el UUID se conserva como detalle técnico.
