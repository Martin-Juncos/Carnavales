# API

La API es la parte del sistema que recibe las solicitudes del cliente, verifica
la identidad de quien las realiza y aplica las reglas antes de guardar o devolver
información. Está construida con Node.js, Express, Better Auth y PostgreSQL.

## Cómo se reparten las responsabilidades

El punto de entrada `src/index.js` prepara la configuración y las conexiones;
`src/app.js` compone la aplicación HTTP. El código de cada funcionalidad vive
en `src/modules/`, organizado por dominio: usuarios, ediciones, votación,
resultados y las demás áreas del sistema.

Una solicitud sigue, en términos generales, este recorrido:

```text
Cliente → ruta y controles HTTP → servicio del dominio → PostgreSQL
```

La ruta interpreta la petición y construye la respuesta. El servicio resuelve la
operación de negocio. La base de datos conserva los registros y aplica las
restricciones que no deben depender de una pantalla o de una única llamada.
No todas las operaciones necesitan nuevas capas: se separa código cuando existe
una responsabilidad concreta, no para completar un árbol de carpetas.

| Carpeta | Qué contiene |
|---|---|
| `src/modules/` | Rutas `*.routes.js` y servicios de cada dominio. |
| `src/http/` | Autorización, contexto de petición y manejo HTTP de errores. |
| `src/infra/` | Configuración, conexiones a PostgreSQL y correo. |
| `src/shared/` | Utilidades comunes que no dependen de módulos de negocio. |
| `src/cli/` | Comandos operativos, como migraciones y bootstrap. |
| `test/` | Pruebas agrupadas por dominio o área, con helpers compartidos. |

Los archivos JavaScript usan kebab-case e imports relativos explícitos.
Las carpetas transversales `http/`, `infra/` y `shared/` no importan
módulos de negocio. Esta regla evita que una utilidad general termine dependiendo
de una funcionalidad específica. `ErrorConfiguracion` hereda de `ErrorDominio`
(con soporte para `detalles`) y la traducción de códigos de error a estados HTTP
se centraliza únicamente en `src/http/manejo-errores.js`, sin tablas locales
duplicadas por router (protegido por `test/http/manejo-errores.test.js`).

## Consistencia y pruebas

Una transacción agrupa cambios que deben confirmarse juntos. Si una operación
no puede completarse, no debería dejar una parte de sus registros como si hubiera
terminado. En operaciones críticas también importan la concurrencia y los
reintentos: dos solicitudes simultáneas no deben producir un resultado inválido.

Separar cálculo de persistencia permite probar cada responsabilidad con la
herramienta adecuada. Por ejemplo, `resultados.engine.js` calcula a partir de
datos de entrada sin consultar PostgreSQL; el servicio de resultados administra
las consultas, transacciones y publicación. Una prueba del cálculo no sustituye
una prueba de permisos o de restricciones de la base.

Las migraciones de `migrations/` forman el historial versionado del esquema.
No se renombran ni se modifican para acomodar un cambio de carpetas.
`migrations/pendientes/` reúne antecedentes que no se ejecutan como parte de
la secuencia vigente.

Los experimentos de autenticación están en `scripts/spikes/auth/`. Son
herramientas de investigación, no comandos de arranque ni pruebas automáticas;
solo deben usarse con bases descartables.

## Configuración

Variables principales:

- `DATABASE_URL`: URL de PostgreSQL.
- `BETTER_AUTH_SECRET`: secreto de autenticación propio, mínimo 32 caracteres.
- `BETTER_AUTH_URL`: URL pública/base de Better Auth.
- `APP_URL`: origen del cliente.
- `EMAIL_PROVIDER`: `console` para desarrollo o `gmail` con `GMAIL_USER` y
  `GMAIL_APP_PASSWORD` configurados.
- `HOST` y `PORT`: dirección de escucha; por defecto `127.0.0.1:3000`.
- `TRUST_PROXY`: proxies confiables delante de la API; no lo habilites sin
  conocer la topología del despliegue.
- `DISABLE_RATE_LIMIT`: poner en `"true"` únicamente en pruebas/entornos locales
  (fuera de `NODE_ENV=production`) si se necesita desactivar el rate limiting; en
  producción permanece siempre activo (`src/index.js`).

Con `EMAIL_PROVIDER=console`, los códigos y enlaces se escriben en la terminal;
usa esta opción solo en desarrollo y pruebas.

## Comandos

Desde este directorio:

```sh
npm ci
npm run migrate
npm run dev
```

`npm start` inicia el servidor sin modo watch. `npm run lint` ejecuta ESLint y
`npm test` ejecuta las pruebas. `npm run bootstrap-admin` crea el primer
administrador y debe usarse solo durante la configuración inicial, con una base
controlada.

Si existe `client/dist/index.html`, Express también sirve el cliente desde el
mismo origen. El servidor no compila el cliente: genera `client/dist/` con
`npm run build` desde `client/`.

Las pruebas de integración requieren `TEST_DATABASE_URL` apuntando a una base
PostgreSQL descartable con permisos para crear y eliminar esquemas. No ejecutes
pruebas ni `api/scripts/spikes/auth/session-race.mjs` contra producción. La aplicación no aplica
migraciones automáticamente al arrancar.

La migración `0024-retirar-enmienda-reglamento.sql` retira la tabla de
enmiendas solo si está vacía. Si existe historial o una dependencia ajena
a su estructura original, la migración se revierte y queda pendiente.
Conservá los registros y revisá la dependencia antes de volver a ejecutarla; no
vacíes la tabla ni fuerces el borrado con `CASCADE`.

Más detalle: [diseño y estado de autenticación](../docs/authentication/README.md)
y [referencia de rutas](../docs/authentication/api-reference.md).

## Votación, cierres, penalizaciones y resultados

| Migraciones | Alcance |
|---|---|
| `0006`–`0014` | Configuración de ediciones, asignaciones de jurado, padrón, reglamento, filas de planilla, apertura de noches y catálogo del jurado. |
| `0015`–`0016` | Filas definitivas por noche y especialidad, y confirmación explícita de listas vacías. |
| `0017` | Recepción oficial, idempotencia e inmutabilidad de la planilla. |
| `0018`–`0019` | Suplencias, dispositivo de edición, traspaso de borradores y autoría. |
| `0020`–`0021` | Verificación de planillas esperadas y cierre de noche con auditoría (P5). |
| `0022`–`0025` | Auditoría por edición, retiro de edición, retiro de tabla de enmiendas y eliminación física completa de ediciones. |
| `0026`–`0028` | Cierre total irreversible (P6A), penalizaciones digitales append-only (P6B) y cálculo versionado de resultados, empates y publicación oficial (P6C). |
| `0029`–`0032` | Eliminación completa y aperturas unificadas sobre `DATABASE_URL` (sin cuentas dedicadas), tope `nominados_maximos_por_comparsa` en rubros `ALEATORIO` y logo visual opcional por comparsa (`logo_data_url`). |
| `0033`–`0034` | Categorías de agrupación de rubros (`categoria_rubro`, `rubro.categoria_id` opcional) e integrantes de sujetos `GRUPO` (`integrante_grupo`) con representación textual opcional por sujeto (`sujeto_evaluable.representacion`). |
| `0035` | Actas oficiales PDF/CSV con SHA-256 (P6D): `acta_resultado` y `acta_representacion` sobre el snapshot publicado de resultados. |
| `0036` | Telemetría operativa de avance parcial por jurado (`avance_planilla_jurado`, solo `fila_ids_resueltas` sin puntajes) para la supervisión de jornada. |
| `0037` | Color primario visual opcional por comparsa (`comparsa.color_primario`, hexadecimal `#rrggbb`) para tematizar las tarjetas de votación del jurado sin conexión. |
| `0038` | Orden de presentación por noche (`orden_presentacion`) editable mientras su propia jornada sigue en `DRAFT`. |
| `0039` | Actas individuales de registro de votación por jornada (`acta_planilla_jornada`, PDF con SHA-256 y descarga en lote) para firma manuscrita del jurado y escribano. |
| `0040` | Protección en BD contra la revocación directa de asignaciones de jurado una vez abierta la noche (`NOCHE_ABIERTA`), preservando relevos por suplencia. |
| `0041` | Protección de ediciones retiradas sobre `avance_planilla_jurado` (y su limpieza en `eliminar_edicion_completa`), auditoría por edición en cierres/traspasos, validación BD de `permite_no_presentado = false` y menor privilegio en `eliminar_edicion_completa`. |
| `0042` | Backfill de filas en `doble_factor` para cuentas con OTP activo y default `true` en `usuario.doble_factor_habilitado`. |
| `0043` | Suspensión auditada de noches competitivas abiertas (`SUSPENDED`) exclusiva de `ESCRIBANO`, conservando custodia en solo lectura y excluyéndolas de cómputo y bloqueo de cierre total. |
| `0044` | Puestos premiados configurables por rubro raíz (`rubro_version.puestos_premiados` entre `1` y `10`) para podios multi-puesto y empates por puesto. |
| `0045` | Modalidad de cálculo de raíces en `rubro_version`, coherencia del aporte y bloqueo de publicación de borradores 2027 incompletos. No reclasifica históricos. |
| `0046` | `GOYA_2027_V1`: detalle exacto por rubro y sujeto, selección del mejor traje infantil y validación de sus trajes antes de publicar. Ver [resultados](../docs/voting/resultados-api.md). |
| `0047` | 2027: apertura explícita de escrutinio, PDF de custodia solo desde el cierre de la jornada y auditoría de entregas. Una edición 2027 ya cerrada requiere apertura expresa para leer resultados previos. |
| `0048`–`0052` | Comisario de Corsos: designación por jornada (`0048`), marcas de pasada (`0049`), controles de desfile (`0050`), documentos PDF versionados (`0051`) y avisos de informe en cierre total (`0052`). |
| `0053` | Reportes de problema operativo enviados por el Jurado (`reporte_problema_jurado`). |
| `0054` | Endurecimiento adicional de auditoría e invariantes en base de datos. |
| `0055` | Permite fijos individuales como premios propios sin aporte a la comparsa; Reina Infantil queda fuera del puntaje general. |
| `0056` | Elimina la restricción única de `edicion.anio` para permitir múltiples eventos/ediciones en un mismo año. |
| `0057` | Orden de desfile por comparsa (`orden_desfile_comparsa`), propagado a jornadas en `DRAFT`. |
| `0058` | Endurecimiento P0 de integridad y auditoría (eliminación/protecciones de evidencia y reglas de cálculo infantil). |
| `0059` | Endurecimiento P1: generalización `anio >= 2027`, auditoría de descargas de Comisario, bloqueo de marcas/controles sin comisario o en noche cerrada, `AMPLIACION` no vacía e índices parciales de `limite_envio_otp`. |
| `0060` | Cantidad configurable de noches puntuables por edición (`edicion.noches_puntuables`, `1`–`3`, defecto `3` en `anio >= 2027`); selecciona las primeras N noches `COMPETENCIA` por `(orden, id)` también en el cierre total sin promover otras si una se suspende. |
| `0061` | Flag explícito `categoria_rubro.es_infantil` (backfill seguro solo en borradores no retirados sin rubros incompatibles) y triggers que bloquean `suma_a_comparsa = true` o `FIJO_GENERAL` en raíces infantiles, subrubros/descendientes y cambios de categoría o flag. |
| `0062` | Las ediciones nuevas 2027+ computan todas las noches competitivas cerradas (`noches_puntuables IS NULL`). Las ya creadas conservan su límite. |
| `0063` | Versión explícita `version_motor` (`GOYA_2026_V1`, `GOYA_2027_V1`, `GOYA_2027_V2_3`) y `version_plantilla` (`GOYA_BASE_V1`, `GOYA_PROYECTO_2027_V1`, `GOYA_2027_V2_3`) por edición, congelamiento al abrir y validación de calendario de 3 jornadas competitivas sin premiación para `GOYA_2027_V2_3`. Reemplaza los despachos SQL basados solo en `anio >= 2027` por `version_motor`. |
| `0064` | P2 (`GOYA_2027_V2_3`): columna `sujeto_evaluable.cantidad_integrantes` para `PAREJA` (`2`) y `GRUPO` (`2`–`500`, mínimo `5` en comisión de frente/grupos de pasistas), topes atómicos de 4 nominados personales por rubro aleatorio/comparsa y 3 rubros distintos por persona (respetando C2), y bloqueo de rubros separados de Princesas (`RUBRO_PREMIO_DERIVADO`). |
| `0065` | P4: tabla `sustitucion_participante` append-only (registro por `ADMINISTRADOR` en jornadas `DRAFT` sobre sujetos `PERSONA` respetando C2/C5, supervisión única por `ESCRIBANO`, auditoría e integración con `eliminar_edicion_completa`). |
| `0066` | P5: función `dimensiones_coherentes(jsonb)` y soporte de `tipo = 'DIMENSIONES'` en `control_desfile` (solo ámbito de pasada, referencia al acta inicial, medidas de `CARRO` y `CARROZA_REINA`, cronómetros sincronizados opcionales) manteniendo triggers append-only. |
| `0067` | P6 (`GOYA_2027_V2_3`): agrega `duracion_real_segundos` opcional en `penalizacion`, elimina el tope de 15 pts en `RETRASO_INGRESO` solo para `GOYA_2027_V2_3` (preservando V1/2026), separa cesión de turno (`> 1800 s`) de minutos completos (C4 provisional) y restringe `EXCESO_SHOW_BATERIA` al rubro Batería. |
| `0068` | P7 (`GOYA_2027_V2_3`): tabla `resolucion_coc` append-only (exclusiva de `ESCRIBANO`), ampliación de formatos en `acta_representacion` (`EXPEDIENTE_PDF`, `CLASIFICACION_PDF`, `PREMIOS_PDF`, `PENALIZACIONES_PDF`, `DESGLOSE_COMPARSA_PDF`, `PLANILLAS_CUSTODIA_PDF`), actualización de `validar_entrega_acta` e integración con `eliminar_edicion_completa` (base `0065`). |

Todas las rutas (incluidas aperturas, cierres y eliminación completa) usan la
conexión principal `DATABASE_URL` con verificación de sesión y rol en base de
datos. Si producción utiliza un rol PostgreSQL distinto del propietario de las
migraciones, ese rol debe pertenecer a `carnavales_servicio_eliminar_edicion`
para ejecutar `eliminar_edicion_completa`. Los tokens públicos de invitación y
recuperación se prevalidan vía `POST /api/invitaciones/consultar` y
`POST /api/recuperacion/validar` (con el token en el cuerpo JSON), sujetos a
limitación de peticiones en PostgreSQL y política de contraseñas de 10+
caracteres. Consultá los contratos vigentes de
[configuración y apertura](../docs/voting/configuracion-api.md),
[asignaciones y suplencias](../docs/voting/asignaciones-api.md),
[Jurado](../docs/voting/jurado-api.md),
[Comisario](../docs/voting/comisario-api.md),
[supervisión de la jornada](../docs/voting/supervision-noche-api.md),
[actas por jornada](../docs/voting/actas-jornada-api.md),
[cierre de noche (P5)](../docs/voting/cierre-noche-api.md),
[cierre total (P6A)](../docs/voting/cierre-total-api.md),
[penalizaciones (P6B)](../docs/voting/penalizaciones-api.md),
[resultados y publicación (P6C)](../docs/voting/resultados-api.md) y
[actas oficiales (P6D)](../docs/voting/actas-api.md).


## Desarrollo y pruebas de integración

El comando `npm test` ejecuta node:test y descubre las pruebas de forma
recursiva; carga las variables de `api/.env` si el archivo existe. Para incluir
las pruebas que usan PostgreSQL, definí `TEST_DATABASE_URL` en `.env` o en el
entorno de la terminal, apuntando a una base descartable. Sin esa variable se
omiten pruebas de integración: que el proceso termine correctamente no demuestra
que esas operaciones se hayan probado.

La base de pruebas debe ser descartable y permitir crear y eliminar esquemas.
Mantenela separada de la base de desarrollo y de producción. No elimines datos
reales para preparar una prueba.

Si trabajaste con catálogos experimentales de versiones anteriores, prepará una
base descartable nueva para verificar la secuencia vigente desde cero. Ejecutar
las migraciones actuales no convierte automáticamente cualquier base histórica;
una actualización sobre datos existentes requiere revisar compatibilidad y
conservar una copia de seguridad.

Los contratos por funcionalidad se consultan desde el
[índice de documentación](../docs/README.md). Las reglas generales de integridad
y auditoría están en [AGENTS.md](../AGENTS.md).
