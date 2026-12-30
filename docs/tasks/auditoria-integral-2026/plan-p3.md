# Plan P3 revisado — Corrección integral de errores

**Proyecto:** Carnavales 2027 · **Fecha:** 21/12/2026  
**Base:** `fix/auditoria-integral-2026` · `f002227`  
**Estado:** en implementación; P3-A y P4 previos están documentados en `odd/tasks/auditoria-p3.md`.  
**Línea base:** 877 pruebas aprobadas (475 API y 402 cliente), 8 advertencias de lint en el cliente.

**Antecedentes:** olas P0–P2 (`4834dd1`, `e86c2dd`, `f002227`) y reauditoría del
21/12/2026. Este plan reemplaza la propuesta P3 anterior. Los identificadores
H01–H11 corresponden a la auditoría integral. La línea base no incluye una nueva
auditoría de dependencias ni un ensayo físico.

## 1. Objetivo

Completar una competencia de principio a fin sin perder registros, comprometer
votos ni llegar a un cierre incompatible con el cálculo de resultados.

## 2. Reglas de ejecución

- Aplicar TDD: reproducir el fallo, corregirlo y verificar la regresión.
- Hacer un commit convencional por unidad funcional, sin atribución de IA.
- No modificar votos confirmados ni eliminar evidencia.
- No inventar decisiones reglamentarias pendientes. Consultar el
  [registro de decisiones](../../voting/decision-questions.md).
- Mantener la compatibilidad con las operaciones offline existentes y sus `operationId`.
- Ejecutar las pruebas de integración con `TEST_DATABASE_URL` en PostgreSQL descartable.
- No ejecutar builds locales ni modificar bases reales.
- No hacer push sin autorización.
- Actualizar la documentación y los contratos con cada cambio funcional.
- Al cerrar cada ola de código, ejecutar `npm run lint`, `npm test` y
  `npm audit --audit-level=high` en `api/` y `client/`. Registrar fallos, omisiones
  y verificaciones no disponibles por separado.

## P3-A — Integridad de registros offline

**Prioridad crítica.** Impedir pérdidas silenciosas de información.

### A1. Exclusión entre pestañas del Comisario — H01

**Evidencia:** en una simulación sin `navigator.locks`, dos registros devolvieron
éxito, pero solo el segundo quedó guardado.

- [x] Reproducir dos pestañas sin `navigator.locks` escribiendo sobre la misma jornada.
- [x] Implementar un mecanismo seguro de exclusión alternativo.
- [x] Si no se puede garantizar exclusividad, impedir la edición y explicar el motivo.
- [x] Conservar las operaciones pendientes al cerrar o reiniciar una pestaña.
- [x] Verificar la recuperación después de un cierre inesperado.

**Archivos:** `client/src/features/comisario/jornada-local.js`, `jornada-local.test.js`
y `PanelComisario.jsx`.

**Aceptación:** ninguna operación informada como guardada desaparece por una escritura concurrente.

### A2. Sincronización del estado de jornada — H06

**Evidencia:** con la cola vacía, la sincronización mantuvo `OPEN` después de
recibir `CLOSED` en la simulación.

- [x] Reproducir las transiciones `OPEN → CLOSED` y `OPEN → SUSPENDED`.
- [x] Incorporar la respuesta actualizada del servidor a la copia local.
- [x] Deshabilitar nuevos registros cuando corresponda.
- [x] Preservar la cola pendiente, incluso ante conflictos.
- [x] Evitar que una actualización sobrescriba operaciones locales aún no recibidas.

**Aceptación:** la interfaz refleja el estado oficial sin perder información local.

### A3. Detección confiable de operaciones pendientes — H07

- [x] Diferenciar `PENDIENTES`, `SIN_PENDIENTES` y `NO_VERIFICABLE`.
- [x] Gestionar errores de IndexedDB y almacenamiento local.
- [x] Advertir al usuario si no se puede comprobar el estado.
- [x] Evitar que un error de lectura permita un cierre silencioso de sesión.
- [x] Cubrir Jurado, Comisario y usuarios con ambos roles.

**Evidencia P3-A:** completada en `ae520f3` (A1–A2) y `d45360b` (A3); ver
L3–L10 en `odd/tasks/auditoria-p3.md`. La validación física en navegador queda
pendiente en P5.

**Archivos:** `client/src/features/jurado/utils/planilla-local.js`,
`client/src/features/comisario/jornada-local.js`, `client/src/App.jsx` y sus pruebas.

## P3-B — Integridad del reglamento y resultados

**Prioridad crítica.** Impedir que una edición alcance un estado incompatible
con el cálculo final.

### B1. Pruebas integrales de incompatibilidad

La auditoría encontró divergencias por análisis estático. Antes de cambiar reglas,
comprobar los recorridos completos con datos descartables.

- [ ] B1.1. Seleccionar filas A y B en una noche y solo A en otra.
- [ ] B1.2. Configurar cuatro noches competitivas puntuables.
- [ ] B1.3. Configurar `CARRO` con `FIJO_INDIVIDUAL` y `sumaAComparsa: true`.

Recorrer, cuando corresponda, configuración, publicación del reglamento, apertura
de jornadas, recepción de planillas, cierre de jornadas, cierre total, apertura del
escrutinio y cálculo de resultados. Registrar en qué etapa se acepta o rechaza cada caso.

Si un recorrido ya está bloqueado correctamente, documentarlo y conservar la
prueba de regresión sin introducir restricciones redundantes.

### B2. Compatibilidad de filas entre noches — H02

- [ ] Comparar las selecciones puntuables entre jornadas.
- [ ] Detectar series incompletas antes de congelar configuraciones incompatibles.
- [ ] Mostrar las filas, rubros y jornadas afectados.
- [ ] Considerar correctamente las jornadas suspendidas.
- [ ] Verificar que las suplencias válidas no produzcan falsos conflictos.

**Bloqueo reglamentario:** si se admiten participaciones parciales, definir antes
cómo se calculan. No asignar ceros ni modificar divisores automáticamente.

### B3. Cantidad de noches puntuables — H03

- [x] Al crear una edición 2027 o posterior, guardar una cantidad configurable de 1 a 3 noches puntuables, con valor predeterminado 3.
- [x] Considerar puntuables las primeras N noches `COMPETENCIA` por orden; conservar las posteriores como no puntuables.
- [x] Excluir una noche puntuable suspendida sin promover automáticamente una posterior.
- [x] Mantener el comportamiento legado para ediciones anteriores a 2027.
- [x] Mantener las restricciones actuales de creación, modificación y apertura de noches; aplicar el límite configurado al cálculo sin borrar ni promover jornadas.
- [x] Proteger la operación frente a solicitudes concurrentes y mostrar errores comprensibles en Administración.

**Evidencia B3:** `npm test` en `api/` (PostgreSQL descartable) 488/488, sin omitidas; `npm test` en `client/` 344 Vitest + 71 Node; lint API limpio y cliente con 8 advertencias preexistentes. La verificación independiente de riesgo sigue pendiente; ver L21–L22 en `odd/tasks/auditoria-p3.md`.

**Regla aprobada por el usuario (2026-12-21):** “En ediciones 2027+, guardar un número configurable de 1 a 3 noches puntuables al crear la edición (por defecto 3 para conservar la regla actual); puntúan las primeras N noches `COMPETENCIA` por orden, las posteriores se conservan pero no puntúan, y una noche puntuable suspendida se excluye sin promover automáticamente otra. Para ediciones anteriores, mantener el comportamiento legado.”

**Restricción:** no eliminar jornadas existentes ni promover automáticamente una jornada posterior si una puntuable se suspende.

### B4. Compatibilidad de modalidades — H04

- [x] Unificar las restricciones entre publicación y cálculo.
- [x] Validar `CARRO` y `CARROZA_REINA`.
- [x] Validar modalidades, sujetos y `sumaAComparsa`.
- [x] Detectar raíces incompatibles o duplicadas.
- [x] Mantener los casos válidos de múltiples carros.

**Evidencia B4:** la prueba RED encontró que la publicación aceptaba un `CARRO` contribuyente con `FIJO_INDIVIDUAL`; el checklist ahora comparte las precondiciones puras con el cálculo. Los casos `CARRO` y `CARROZA_REINA` incompatibles se bloquean y las pruebas de publicación/apertura pasan. La verificación independiente enfocada terminó sin bloqueos: PostgreSQL descartable, 60/60 pruebas sin omitidas (L22).

### B5. Validación preventiva compartida

- [x] Extraer las precondiciones reutilizables del motor a un módulo de dominio.
      Ubicación propuesta: `api/src/modules/resultados/precondiciones-calculo.js`.
- [x] Integrar precondiciones estáticas en publicación, apertura y cálculo; alinear el cierre con la selección de primeras N noches sin exponer puntajes.

| Etapa | Responsabilidad |
|---|---|
| Publicación | Validar estructura y modalidades. |
| Apertura | Validar compatibilidad entre jornadas. |
| Cierre total | Verificar la viabilidad del cálculo sin publicar resultados. |
| Cálculo | Mantener las validaciones defensivas finales en `resultados.engine.js`. |

**Pendiente reglamentario:** no se bloquea aún el cierre por filas variables entre noches ni se introducen divisores/notas automáticos; esa regla de participación parcial sigue sin aprobación (B2).

La validación de cierre no debe anticipar resultados, vulnerar el secreto del
voto ni sustituir la apertura del escrutinio.

**Pruebas principales:**

- `api/test/modules/reglamento/publicacion.test.js`
- `api/test/modules/ediciones/apertura-noche.test.js`
- `api/test/modules/escribano/cierre-total.test.js`
- `api/test/modules/resultados/resultados.test.js`
- `api/test/modules/resultados/motor-2027.test.js`

## P3-C — Jurado, sesiones y recuperación offline

**Prioridad alta.**

### C1. Jornada después de medianoche — H05

- [x] Ajustar `PanelJurado.jsx` y probar la visibilidad en `PanelJurado.test.jsx`.
- [x] Contrastar los contextos con el [contrato del Jurado](../../voting/jurado-api.md).

| Estado | Condición | Comportamiento |
|---|---|---|
| `OPEN` | Fecha anterior, sin acuse | Visible. |
| `OPEN` | Recepción oficial confirmada | No mostrar como pendiente. |
| `CLOSED` | Fecha anterior, sin pendiente local | Oculta del listado operativo. |
| `SUSPENDED` | Sin pendiente local | No habilitar votación. |
| `DRAFT` | Fecha anterior | Oculta. |
| Cualquiera | Confirmación local pendiente | Mostrar estado y recuperación permitida. |

Mostrar una operación pendiente no autoriza su recepción fuera de término ni
habilita la edición de una planilla confirmada localmente.

**Evidencia C1:** se mantienen visibles las noches `OPEN` pasadas y las
confirmaciones locales pendientes con estado/recuperación; acuses recibidos,
noches pasadas `CLOSED` sin pendientes, `SUSPENDED` sin pendientes y `DRAFT`
pasadas no aparecen en la lista operativa. `PanelJurado.test.jsx` y `npm test`
del cliente pasan; lint del cliente conserva ocho advertencias preexistentes.

### C2. Recuperación offline cuando fallan los roles — H08

- [x] Recuperar el acceso local ante errores de red o `5xx` al consultar roles.
- [x] Verificar que la copia corresponda a la cuenta autenticada.
- [x] No activar recuperación automática ante `401` o `403`.
- [x] Revisar pendientes aunque `roles === null`.
- [x] Comprobar usuarios con múltiples roles en `App.test.jsx`.

**Evidencia C2:** con una sesión autenticada, una respuesta de red fallida o
`5xx` permite recuperar el panel Jurado solo si el acceso local pertenece a esa
misma cuenta. `401`/`403` no recuperan y limpian el acceso local. El cierre
consulta planillas pendientes si `roles` sigue siendo `null` y hay un acceso
Jurado local coincidente; los usuarios con múltiples roles conservan el selector
y la comprobación existente de cierre. `App.test.jsx` pasó 12/12; el verificador
independiente confirmó C2 sin bloqueos. La suite completa del cliente pasó
350/350 y lint no reportó errores (ocho advertencias preexistentes).

### C3. Reautenticación del Jurado

- [x] Gestionar sesiones vencidas al listar contextos y abrir planillas.
- [x] Ofrecer reautenticación y reintento.
- [x] Preservar borradores y confirmaciones pendientes.
- [x] Revalidar la sesión al recuperar conectividad y volver a consultar contextos.
- [x] Mantener el mismo `operationId` durante los reintentos y detenerlos ante `409`.

**Evidencia C3:** los 401 al listar contextos, cargar una planilla y reclamar
edición ofrecen volver a iniciar sesión sin presentar la caché como autorizada
ni alterar borradores o confirmaciones locales. Al reconectar se verifica que la
sesión corresponda al mismo Jurado antes de recargar; si es otra cuenta, se
ocultan los contextos y no se permite reintentar la consulta desde esa sesión.
Los reintentos de recepción conservan el `operationId` y se detienen ante `409`.
La prueba enfocada pasó 50/50, la suite cliente 356/356 y lint sin errores
(ocho advertencias existentes). El verificador independiente confirmó el
bloqueo de identidad resuelto. Riesgo: item 2 (límite de autenticación y
autorización).

### C4. Cierre seguro de sesión

- [x] Esperar la limpieza de cachés de lectura sin borrar los registros pendientes.
- [x] Evitar dobles ejecuciones del cierre.
- [x] Diferenciar reautenticación de cierre voluntario.
- [x] Verificar el cambio de usuario en un mismo dispositivo.

**Evidencia C4:** el cierre espera a que termine la limpieza de caché de lectura
antes de revocar la sesión; esa limpieza opera solo sobre `carnavales-cache-offline`
y conserva las planillas locales pendientes. La solicitud voluntaria comprueba
pendientes y puede pedir confirmación; la reautenticación cierra directamente sin
confundirla con una salida voluntaria. Se bloquean solicitudes de cierre
duplicadas. Las pruebas enfocadas de `App.test.jsx` pasaron 4/4; la suite cliente
pasó 359 Vitest y 71 Node; lint terminó con 0 errores y 8 advertencias
preexistentes. La verificación independiente pasó 2/2 probes en copia aislada y
confirmó el orden de limpieza y el aislamiento al cambiar de cuenta. Riesgo:
item 2 (límite de autenticación y aislamiento de cuentas).

## P3-D — Service Worker y actualización de la PWA

**Prioridad alta.**

### D1. Actualizaciones controladas — H10

- [x] Detectar nuevas versiones disponibles y mostrar un aviso de actualización.
- [x] Implementar el emisor de `SKIP_WAITING` y coordinar la actualización entre pestañas.
- [x] Evitar recargas automáticas durante una votación o con operaciones pendientes.
- [x] Conservar temporalmente los recursos necesarios para clientes anteriores.
- [x] Limpiar cachés obsoletas cuando sea seguro.

**Decisión aprobada por el usuario (2026-12-21):** «Sí, botón manual». La
actualización se ofrece mediante el botón «Actualizar» y solo se aplica tras una
acción explícita, sin recargas automáticas.

### D2. Recuperación ante errores del servidor — H09

- [x] Servir el shell almacenado ante fallos de navegación `5xx`.
- [x] Mantener la exclusión de rutas API y autenticación.
- [x] Gestionar recursos de carga diferida que no estén disponibles.
- [x] Mostrar un estado de recuperación si no existe una copia utilizable.

### D3. Ensayo de actualización

- [x] Dos pestañas con versiones diferentes.
- [x] Actualización con planilla en edición.
- [x] Actualización con una confirmación pendiente.
- [x] Reinicio del navegador sin conexión.
- [x] Pérdida de conectividad durante la actualización.
- [x] Recuperación después de un error `503`.

**Evidencia P3-D:** `client/public/sw.js` conserva los marcadores de
`vite.config.js`, elimina la caché parcial ante fallo de `install`, retiene la
última caché anterior mientras haya pestañas sin `CLIENT_READY` y sirve sus
recursos antes de limpiarla de forma segura; las navegaciones `5xx` caen al shell
guardado o `503` HTML, y los `/assets/*` con `5xx`, `404` o `200 text/html`
devuelven `503` sin envenenar caché. El coordinador
`client/src/shared/pwa/actualizacion-sw.js` detecta `waiting`/`updatefound`,
coordina pestañas con `BroadcastChannel`, envía `SKIP_WAITING` solo bajo acción
manual, recarga únicamente la pestaña que confirmó y reporta errores/`redundant`/
timeout sin recargar. `ErrorBoundary` distingue fallos de carga diferida y
`App.jsx` muestra `AvisoActualizacion` en todas las vistas, exigiendo
confirmación en modal con planilla en curso, pendientes de Jurado/Comisario o
estado `NO_VERIFICABLE`. Verificación automatizada: `cd client && npm test`
376/376 Vitest + 80/80 Node (0 fallos, 0 omitidas); `npm run lint` 0 errores y
las mismas 8 advertencias preexistentes. El ensayo físico en dispositivos
reales queda pendiente en P5.

**Archivos:** `client/public/sw.js`, `client/src/main.jsx`, `client/vite.config.js`
y `client/test/pwa/sw.test.js`.

## P3-E — Integridad de categorías infantiles

**Prioridad alta.** Regla [confirmada](../../voting/decision-questions.md#aclaración-posterior--categoría-infantil):
ningún rubro infantil aporta al puntaje general de comparsa.

- [x] Confirmar el criterio técnico de identificación de categorías infantiles.
- [x] Validar rubros raíz, subrubros y modalidades pendientes.
- [x] Validar creación, edición y cambio de categoría.
- [x] Garantizar `sumaAComparsa: false` en `PasoReglamento.jsx`.
- [x] Aplicar la misma regla en `reglamento-borrador.js`, incluso si el campo se omite.
- [x] Rechazar valores explícitamente incompatibles.
- [x] Verificar el cálculo final con categorías infantiles.
- [x] Corregir textos contradictorios del formulario.
- [x] Sincronizar el [contrato de configuración](../../voting/configuracion-api.md).

**Criterio aprobado por el usuario (2026-12-21):** opción 1 — flag explícito
`categoria_rubro.es_infantil` (migración `0061`), preservado al clonar
versiones y marcado en `GOYA_PROYECTO_2027_V1` para «Categoría infantil».

**Evidencia P3-E:** migración `api/migrations/0061-categoria-infantil.sql` agrega
`categoria_rubro.es_infantil` (backfill seguro solo en borradores no retirados
sin rubros incompatibles) y triggers que impiden `suma_a_comparsa = true` o
`FIJO_GENERAL` en raíces, subrubros/descendientes y cambios de categoría o flag.
`reglamento-borrador.js`, `admin-reglamento.routes.js`, `plantilla-goya.js`,
`versiones-edicion.js`, `precondiciones-calculo.js`, `publicacion-reglamento.js`
y `resultados.js` aplican y exponen el flag sin depender del nombre de la
categoría. `PasoReglamento.jsx` elimina la regex `/infantil/i`, agrega checkbox
en «Nueva categoría», propaga `sumaAComparsa: false` a subrubros y modalidades
pendientes y corrige el resumen de la plantilla Goya. Se actualizaron
`docs/voting/configuracion-api.md` y las pruebas de migración, API, motor y
cliente. Verificación: API 494/494 (493/494 en corrida completa + `resultados.test.js`
9/9 tras corregir `cerrada_por` en el fixture del test nuevo), 0 omitidas, lint
API limpio; cliente 378/378 Vitest + 80/80 Node (0 fallos, 0 omitidas), lint
cliente 0 errores y 8 advertencias preexistentes.

## P3-F — Administración, Escribano y experiencia de usuario

**Prioridad media.** Cada corrección de comportamiento debe incluir su prueba.

- [x] F1. Actualizar `SupervisionJornada.jsx` cuando cambia el estado de la jornada.
- [x] F2. Informar errores de consulta de actas aunque la supervisión haya sido exitosa.
- [x] F3. Separar errores de carga de ediciones y noches en `PanelEscribano.jsx`.
- [x] F4. Limpiar mensajes obsoletos tras recargas exitosas en `PasoPlanillaYHabilitacion.jsx`.
- [x] F5. Evitar solicitudes redundantes en `PasoPadron.jsx` e informar respuestas fallidas.
- [x] F6. Impedir la edición de participantes sin identificador válido.
- [x] F7. Corregir la gestión de foco y cierre de `MenuLateral.jsx` sin romper el bloqueo de desplazamiento.
- [x] F8. Mejorar la accesibilidad de errores en `PanelInvitaciones.jsx`.
- [x] F9. Permitir reordenamiento mediante teclado en `OrdenDesfileComparsa.jsx`.
- [x] F10. Evitar descargas y verificaciones de integridad duplicadas en `ResultadosEdicion.jsx`.
- [x] F11. Resolver las ocho advertencias de ESLint en `MenuLateral`, `SujetosSinPersona`,
      `PlanillasNoche`, `SupervisionJornada` y `Planilla`.

**Aceptación:** cero advertencias de lint, sin silenciar reglas ni alterar el
guardado diferido de 1500 ms de las planillas.

**Evidencia P3-F:** resueltos F1–F11 con pruebas de regresión en cada flujo
(incluida la prueba de `PasoPlanillaYHabilitacion.test.jsx` y corrección de
carrera en `App.pwa.test.jsx`). `SupervisionJornada` re-consulta al cambiar
`nocheActiva.estado` e informa fallos de actas con `role="alert"`;
`PanelEscribano` y `PasoPadron` separan errores por recurso para evitar
pisarlos entre respuestas concurrentes; `PasoPadron` elimina `comparsaActivaId`
del `useEffect` de sujetos y oculta/bloquea edición sin `participanteId`;
`PanelInvitaciones` separa `role="alert"` y `role="status"`;
`OrdenDesfileComparsa` soporta `↑`/`↓`/`Inicio`/`Fin` conservando foco;
`MenuLateral` estabiliza `cerrar` y respeta modales activos al cerrar;
`ResultadosEdicion` bloquea descargas y verificaciones duplicadas en curso;
se resolvieron las 8 advertencias de ESLint sin `eslint-disable` ni alterar el
temporizador de 1500 ms de `Planilla.jsx`. Verificación: `cd client && npm run lint`
0 errores y 0 advertencias; `cd client && npm test` **385/385 Vitest**
(56 archivos) + **80/80 Node** (0 fallos, 0 omitidas).

## P3-G — Arquitectura y calidad técnica

**Prioridad media.**

- [x] Unificar `ErrorConfiguracion` y `ErrorDominio` preservando los estados HTTP.
- [x] Eliminar tablas duplicadas de traducción de errores.
- [x] Incorporar pruebas de compatibilidad por código de error.
- [x] Detectar dependencias circulares entre funcionalidades del cliente.
- [x] Corregir las comprobaciones de rutas en `client/test/architecture/dependencias.test.js`.
- [x] Evaluar la actualización de ESLint por separado.
- [x] Incorporar `.mjs` y `.cjs` al análisis correspondiente.
- [x] Alinear las versiones requeridas de Node.
- [x] Revisar entradas redundantes de `.gitignore`.

No mezclar actualizaciones de dependencias con correcciones de dominio.

**Evidencia P3-G:** `ErrorConfiguracion` hereda ahora de `ErrorDominio`
(con soporte para `detalles`) y se consolidaron las 5 tablas locales de
`admin-apertura`, `admin-ediciones`, `admin-padron`, `admin-planilla` y
`admin-reglamento` en `api/src/http/manejo-errores.js`, montando
`router.use(manejarErrores)` en cada router. Se normalizó
`noche_inexistente: 404` globalmente preservando `400` explícito en
`asignaciones.js:178` (`ErrorAsignacion`). Se agregaron pruebas de
compatibilidad y un guard contra tablas `estadosDeError` locales en
`api/test/http/manejo-errores.test.js`. `client/test/architecture/dependencias.test.js`
usa separador de ruta en el prefijo de `features/`, cubre `.mjs`/`.cjs` y
verifica ausencia de ciclos entre features; `api/test/architecture/dependencias.test.js`,
`api/eslint.config.js` y `client/eslint.config.js` incluyen `.mjs`/`.cjs`.
`api/package.json` alinea `engines.node` a `^22.22.2 || ^24.15.0 || >=26.0.0`
y `.gitignore` elimina las entradas redundantes `client/dist/`,
`api/dist/ensayo-2027/` y `client/node_modules/`. **Evaluación ESLint:** ambos
paquetes están en ESLint `^9.39.5` / `@eslint/js ^9.39.5` (cliente con
`eslint-plugin-react ^7.37.5` y `eslint-plugin-react-hooks ^5.2.0`); cualquier
salto a ESLint 10 debe hacerse en un PR de dependencias separado tras confirmar
compatibilidad de plugins. Verificación: API **496/496** (0 fallos, 0 omitidas,
PostgreSQL descartable en `/home/guido/opencode-temp/pg-p3g`, ya eliminado),
API lint 0/0; cliente **385/385 Vitest** (56 archivos) + **82/82 Node**
(0 fallos, 0 omitidas), cliente lint 0/0.

## P3-H — Documentación y contratos

**Prioridad media.** Contrastar los documentos con la implementación y conservar
como pendientes las decisiones aún no aprobadas.

- [x] Autenticación, sesiones, auditoría y OTP en `docs/authentication/` y `api/README.md`.
- [x] Aplicación de reglas para `anio >= 2027` en resultados, actas y supervisión.
- [x] Modalidades individuales sin aporte a comparsa y categorías infantiles.
- [x] Cálculo de carros y carrozas.
- [x] Plantilla `GOYA_PROYECTO_2027_V1` y etapas del asistente.
- [x] Contratos de traspaso y reportes del Jurado.
- [x] Cierre total y apertura del escrutinio.
- [x] Operación offline del Comisario.
- [x] Recuperación y actualización de la PWA.
- [x] `README.md`, `client/README.md`, `MEMORY.md` e índices de documentación y tareas.

**Evidencia P3-H:** sincronizados `docs/authentication/{README,database,flows,api-reference}.md`,
`api/README.md`, `docs/voting/{resultados-api,actas-api,actas-jornada-api,supervision-noche-api,configuracion-api,jurado-api,comisario-api,flujo-creacion-evento}.md`,
`README.md`, `client/README.md`, `docs/user-guide.md`, `MEMORY.md`, `docs/README.md` y
`docs/tasks/README.md` contra el código, migraciones (`0001`–`0061`) y pruebas vigentes,
manteniendo como pendientes B2 (participación parcial entre noches), otros fijos con
múltiples sujetos distintos de `CARRO`, impugnaciones y el ensayo físico P5. Se
reconciliaron además los checkboxes de `P3-A` con `ae520f3` y `d45360b`.

## P4 — Verificaciones complementarias

Puede avanzar en paralelo con P3. Documentar cada hallazgo con evidencia de
archivo y línea, alcance y límites. Incorporar los bloqueantes sin esperar al final de P3.

### P4-A. Seguridad y autenticación

- [x] Revisar cobertura defensiva de autorización y sesiones.
- [x] Verificar aislamiento de responsabilidades por rol.
- [x] Revisar protección de información sensible.
- [x] Comprobar trazabilidad de operaciones administrativas.
- [x] Evaluar dependencias y configuración de producción.

### P4-B. PostgreSQL e integridad

- [x] Verificar el historial completo de migraciones sobre bases descartables.
- [x] Comprobar conservación de evidencia y auditoría.
- [x] Validar la eliminación completa de ediciones conforme a su excepción.
- [x] Revisar consistencia de cierres, suplencias y operaciones idempotentes.
- [x] Ampliar pruebas de concurrencia e integridad transaccional.

**Evidencia P4:** informe detallado en [verificacion-p4.md](verificacion-p4.md).
Se corrigió el orden `requerirAdministrador` antes de `validarIdentificadores` en
los 6 routers admin, se endureció `comisario/designaciones.js` (`manejarErrores`,
tope `8kb` / `3..50` ayudantes `<= 200` chars y `409 edicion_cerrada`) y se agregó
rate limiting `60/min` en las 3 rutas de descarga auditada (`escribano-descargas`,
`actas-descargas`, `comisario-descargas`). Se ampliaron pruebas de matriz de
aislamiento de roles, orden auth-antes-de-UUID, `429` de descargas, eliminación
completa con rol no-superusuario sobre `0001`–`0061` y concurrencia
(`abrirNoche` vs `eliminarEdicion`, `cerrarNoche` vs `suspenderNoche`).
Verificación sobre PostgreSQL descartable: **499/501** en corrida completa +
reescritura de 2 fixtures nuevos (**24/24** `ediciones.test.js`, **6/6**
`acceso.test.js` → **501/501** cubiertas, 0 omitidas), ESLint **0/0** en `api/`
y `client/`. Dependencias: `npm audit --audit-level=high` reportó **0 vulnerabilidades**
en `api/` y `client/` (`exit 0`, ejecutado con autorización del usuario).

## P5 — Ensayo integral previo al evento

Última etapa obligatoria antes de recomendar el uso real. Incluir dispositivos
físicos y condiciones de conectividad similares a las del carnaval. Las pruebas
automáticas no reemplazan el ensayo presencial.

| Ensayo | Resultado esperado |
|---|---|
| Competencia completa de tres noches | Resultados y actas correctos. |
| Jornada abierta después de medianoche | Votación disponible. |
| Pérdida de conexión | Trabajo local conservado. |
| Reinicio del navegador | Recuperación del estado. |
| Reenvío de una confirmación | Sin duplicación. |
| Sesión vencida | Reautenticación sin pérdida. |
| Suplencia de jurado | Obligaciones correctamente cubiertas. |
| Suspensión de jornada | Cálculo conforme a las reglas. |
| Dos pestañas simultáneas | Sin sobrescrituras. |
| Actualización de la PWA | Sin pérdida de operaciones. |
| Configuración incompatible | Bloqueo preventivo. |
| Emisión de actas | Integridad verificable. |

## 3. Orden de ejecución

```text
P3-A  Integridad offline
  ↓
P3-B  Reglamento y resultados
  ↓
P3-C  Jurado y sesiones
  ↓
P3-D  Service Worker
  ↓
P3-E  Categorías infantiles
  ↓
P3-F  Administración y UX
  ↓
P3-G  Arquitectura
  ↓
P3-H  Documentación
  ↓
P5    Ensayo integral
```

P4 se ejecuta en paralelo y debe finalizar antes de P5.

## 4. Criterios de finalización

- [ ] Todos los hallazgos críticos corregidos o descartados mediante evidencia.
- [ ] Ninguna pérdida silenciosa de registros.
- [ ] Ninguna configuración incompatible conocida alcanza el cierre definitivo.
- [ ] Todas las pruebas existentes y nuevas aprobadas, sin omisiones.
- [ ] Cero advertencias de lint.
- [ ] Contratos actualizados.
- [ ] Sin decisiones reglamentarias inventadas.
- [ ] Ensayo integral satisfactorio.
- [ ] Verificaciones de seguridad e integridad completadas.
