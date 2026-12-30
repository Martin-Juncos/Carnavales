# API de cálculo de resultados, empates y publicación (P6C)

> Contrato actual. Las diferencias de selección, promedio y clasificación
> frente a [Goya V2.3](goya-2027-v2-3.md) están [pendientes](../tasks/reglamento-2027/spec.md).

Todas las rutas devuelven `Cache-Control: no-store`. Ningún endpoint devuelve
puntajes ni permite calcular antes del cierre total (`409 edicion_no_cerrada`).
En ediciones `anio >= 2027` (migraciones `0047` y `0059`), después de cerrar se requiere además la apertura del escrutinio
(`409 escrutinio_no_abierto`, [D15](decision-questions.md)). Esta condición
alcanza notas, snapshots anteriores, cálculos, empates, publicación y actas
de resultados. El rol `JURADO` recibe siempre `403 sin_permiso`.

## Operación exclusiva del Escribano (`/api/escribano`)

Todas exigen sesión activa con rol `ESCRIBANO` (`401`/`403`) y cuerpo JSON con
`confirmar: true` (`400 confirmacion_requerida` si falta).

### Abrir el escrutinio (`anio >= 2027`, `0047` y `0059`)

`POST /api/escribano/ediciones/:edicionId/escrutinio` con `{ "confirmar": true }`.

- Requiere edición `CLOSED` no retirada. Otras ediciones cerradas:
  `409 apertura_no_aplicable`; mantienen el acceso por cierre total.
- `200 { edicionId, abiertoEn }` con la fecha ISO de la apertura original.
  El evento `escrutinio_abierto` de auditoría es el estado persistido:
  un único registro inmutable por edición, incluso ante reintentos concurrentes.
  PostgreSQL exige cierre y rol y bloquea cálculos previos. La apertura
  no calcula ni publica resultados por sí misma.

### Calcular nuevo snapshot de resultados

`POST /api/escribano/ediciones/:edicionId/resultados/calcular`

Para V2.3 el panel envía únicamente `{ confirmar: true }`. Los motores históricos admiten `{ maxCarrosComparsa?: 1..20, categoriasGenerales?: ["PRIMERA" | "AGRUPACION"] (default ["PRIMERA"]), confirmar: true }`.
El límite histórico predeterminado es 2. Para ediciones `anio >= 2027` se valida el rango de entrada
y se fija `maxCarrosComparsa: 1` en cálculo, parámetros persistidos y huella.

- El servidor exige una sola versión `CONGELADA`. Despacha por `edicion.version_motor`
  (migración `0063`, no solo por `anio`): `GOYA_2026_V1` y `GOYA_2027_V1` se encuentran
  habilitados. `GOYA_2027_V2_3` implementa `calcularResultados2027V23` (P3, aritmética
  racional exacta `BigInt` con truncamiento a 2 decimales sin redondear, mejor carro
  completo por noche, reutilización de Comisión de Frente y del mejor Grupo por sus
  notas originales, promedio por jurados asignados, exclusión de infantiles/Comisión
  individual/Princesas, separación de bruto/descuentos/neto y desempate de campeona
  por generales). En `GOYA_2027_V2_3`, las ausencias explícitas (`0`)
  y las sustituciones registradas por jornada y rubro marcan a la `PERSONA` como
  no elegible para el premio individual (`elegiblePremio: false`, sin afectar el
  aporte válido de la comparsa ni inferir asistencia personal en colectivos por **C2**).
  El cuerpo nunca reemplaza `edicion.version_motor`.
- **P9 · V2.3:** el catálogo interno `reglas-oficiales.js` requiere una única
  revisión ratificada por edición, motor y versión congelada del reglamento.
  Está vacío: los escenarios de ensayo no habilitan cálculos oficiales.
  La API ignora los parámetros de cálculo enviados por el cliente, incluidos
  `escenarioC1`, `divisorNochesSuspendidasC3`, categorías y criterio de desempate.
  Sin selección de nominado y acumulación de individuales ratificadas responde
  `409 motor_no_habilitado` (C1). Si hay suspensiones o menos de tres jornadas
  válidas también se exige un divisor ratificado (C3; `409 regla_pendiente_c3`
  cuando solo falta este). No se fija un máximo provisional.
  Tras abrir el escrutinio, `GET /api/resultados/ediciones/:edicionId` incluye
  `impedimentosCalculo` con los motivos del bloqueo o `[]`. La consulta conserva
  los snapshots anteriores. El cálculo incorpora `parametros.revisionReglas` y
  las decisiones aplicadas a la huella. Antes de publicar se vuelven a comprobar:
  una revisión distinta exige recalcular (`409 calculo_desactualizado`).
- En motores modernos (`!== GOYA_2026_V1`), las ediciones nuevas desde `0062` seleccionan todas las
  noches `COMPETENCIA` (`nochesPuntuables: null`). Solo las ediciones con
  límite histórico (1–3) seleccionan las primeras N noches `COMPETENCIA`
  por orden antes de comprobar el estado. Solo las elegidas que están `CLOSED`
  aportan planillas y penalizaciones; si una elegida está `SUSPENDED`, se
  excluye y no se promueve una posterior. Las noches competitivas posteriores
  se conservan, pero no puntúan. Antes de 2027 se mantiene el filtro legado
  `cuenta_para_puntaje = true` y `estado = 'CLOSED'`. Admite `EXCESO_SHOW_BATERIA` tanto
  sobre rubros evaluables como sobre rubros padre con sub-rubros evaluables.
- Crea un nuevo snapshot inmutable (`numero` incremental) con `hashEntradas`
  SHA-256, tablas `resultado_comparsa`, `resultado_rubro_sujeto` y los empates
  en el primer puesto (`posicion = 1`) del ranking general y en cada puesto
  premiado (`posicion <= puestosPremiados`, configurable de `1` a `10` en
  `rubro_version`, migración `0044`) de cada rubro raíz.
- Responde `201` con el snapshot completo; `409 edicion_no_cerrada`,
  `409 resultado_ya_publicado`, `409 edicion_retirada` o `409 sin_datos_calculo`.

### Cálculo `anio >= 2027` (`GOYA_2027_V1`, `0045`–`0046`, `0059`–`0061`)

- Se cotejan las filas evaluables de cada obligación de la instantánea con
  la recepción oficial de la asignación efectiva, incluido el relevo. Se
  requiere al menos una noche válida. Cada fila puntuable observada debe
  estar en todas ellas. Un cero explícito cuenta. Una fila faltante, duplicada
  o inconsistente o una versión sin clasificar bloquea con `409 filas_incompletas`.
- Por raíz, sujeto y noche se suman especialidades e hijos. El fijo general
  acumula noches; el individual y el aleatorio promedian por noches válidas.
  Los hijos no producen puestos ni aportes separados. Los fijos individuales
  pueden ser premios propios sin aportar al total general de comparsa (`0055`).
  En categorías infantiles (`categoria_rubro.es_infantil = true`, migración `0061`),
  ningún rubro raíz, subrubro ni `reinaInfantil` aporta al puntaje general de
  comparsa (`sumaAComparsa: false`) ni puede usar modalidad `FIJO_GENERAL`.
  `reinaInfantil` conserva la serie de cada traje y elige el mayor promedio de
  la misma niña para el premio; no aporta al puntaje general de comparsa.
- [D24](decision-questions.md): cada `CARRO` conserva su puesto y desglose.
  Solo el mayor acumulado por comparsa aporta a `puntajeCarros`. En
  `detalle.carrosComputados` se informa el puntaje y las unidades exactas;
  si varios igualan el máximo, `sujetoId: null` y `candidatosIds` identifican
  el empate sin multiplicar el aporte. `CARROZA_REINA` aporta aparte.
- `409 seleccion_pendiente`: las estructuras con aporte requieren una raíz
  `FIJO_GENERAL` por tipo y subrubros del mismo tipo. Solo `CARRO` admite
  varios sujetos de la misma comparsa en un fijo. No se crea un snapshot parcial.
  Las precondiciones estructurales estáticas de `CARRO`, `CARROZA_REINA`,
  modalidades y categorías infantiles están compartidas en
  `api/src/modules/resultados/precondiciones-calculo.js` y también bloquean en
  publicación y apertura de noche, manteniéndose la validación defensiva final
  en `resultados.engine.js`.
- En `GOYA_2027_V2_3`, cada rubro y el total final tienen mínimo cero.
  `descuentoRubros` y `descuentoGeneral` conservan los importes completos.
  Si Batería obtiene 8 y la sanción es 10, aporta 0 y los 2 restantes no
  se descuentan de los demás rubros. `generalesNeto` suma los aportes netos.
- Los descuentos se aplican sobre puntajes consolidados. La clasificación y
  los empates usan unidades enteras de escala `100 × noches válidas`. Solo
  se redondea la presentación a dos decimales (mitades hacia arriba).
  `rubros[].resultados[].detalle` contiene `modalidadCalculo`, `noches`
  (`nocheId`, `total`), `suma`, `divisor`, `netoUnidades`, `escala` y, para
  Reina Infantil, `trajes` con las series por `rubroId`. El artístico exacto
  es `suma/divisor`. `comparsas[].detalle` conserva `totalUnidades`, `escala`
  y las `unidades` por aporte. No sumar los valores visibles para reconstruir el total.
- La huella SHA-256 incluye algoritmo, versión, parámetros, comparsas, sujetos,
  rubros con modalidades y jerarquía, noches, notas oficiales y penalizaciones
  en orden estable. Los snapshots históricos mantienen su huella y formato.

### Resolver un empate manualmente (`D16`)

`POST /api/escribano/ediciones/:edicionId/resultados/:calculoId/empates/:empateId/resolver`

Cuerpo JSON: `{ ganadorId, motivoResolucion, referenciaActa, confirmar: true }`.

- Valida que `ganadorId` pertenezca a los candidatos empatados
  (`422 candidato_empate_invalido`), registra la resolución sin alterar votos
  ni puntajes y audita `empate_resuelto`.
- Responde `200` con el empate resuelto (idempotente si se repite con los
  mismos datos; `409 empate_ya_resuelto` si difieren; `409 resultado_ya_publicado`
  si el snapshot ya fue publicado).

### Publicar resultados oficiales

`POST /api/escribano/ediciones/:edicionId/resultados/:calculoId/publicar`

- Bloquea si existen empates pendientes (`409 empates_pendientes`) o si la
  edición ya tiene otro snapshot publicado (`409 resultado_ya_publicado`).
- Para publicar por primera vez en ediciones `anio >= 2027` exige `GOYA_2027_V1` (`409 calculo_desactualizado`).
- Transiciona `CALCULADO → PUBLICADO`, audita `resultado_publicado` en la misma
  transacción y responde `200` (idempotente sobre el mismo snapshot).

## Consulta post-cierre (`/api/resultados`, `ESCRIBANO` y `ADMINISTRADOR`)

### Consultar resultados y snapshots

`GET /api/resultados/ediciones/:edicionId` (acepta `?calculoId=<uuid>`).

- `401` sin sesión, `403` para `JURADO`, `404` si no existe o está retirada,
  `409 edicion_no_cerrada` antes del cierre total.
- Responde `200` con `{ edicion, snapshots, activo }` (el snapshot publicado,
  el solicitado o el último calculado).

### Consultar puntajes detallados del escrutinio

`GET /api/resultados/ediciones/:edicionId/puntajes`

- Mismo RBAC (`ESCRIBANO` o `ADMINISTRADOR`) y barrera `CLOSED`.
- Devuelve el detalle completo de notas recibidas por noche, especialidad,
  jurado, comparsa, rubro y sujeto para verificación del escrutinio.

## Extensiones Fase 12 (P25–P27)

- `GET /api/escribano/ediciones/:edicionId/incidencias-asistencia` y `POST /api/escribano/ediciones/:edicionId/incidencias-asistencia/:incidenciaId/resolver` (migración `0070`) solo están disponibles tras el cierre total (`CLOSED`) y apertura expresa (`escrutinio_abierto`) en V2.3. Las incidencias solo registran banderas `noPresentado` por especialidad (nunca notas 1–5) y su resolución no altera `puntaje_recibido`.
- En `calcularResultados2027V23`, bajo criterio `NETO`, `generalesNeto` descuenta tanto los descuentos de rubros generales (con piso cero por rubro sin trasladar excedentes) como `descuentoGeneral` (ingreso/salida), sin duplicar `descuentoGeneral` en `totalNetoExacto`.
