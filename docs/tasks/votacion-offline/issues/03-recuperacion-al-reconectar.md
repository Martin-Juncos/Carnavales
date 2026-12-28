# 03 · Recuperar la planilla del Jurado sin reenviar desde otra cuenta

**Estado:** implementación técnica en cliente completada y verificada; pendiente integración con PostgreSQL y validación en dispositivos reales (E1–E4).  
**Origen:** auditoría del 28 de diciembre de 2026 sobre `c521ecd`.  
**Objetivo:** que el Jurado pueda resolver una confirmación pendiente después de un corte, sin editar votos, duplicar recepciones ni exponer la planilla a otra cuenta.

Orden de trabajo: **A02 → A01 → A03 → A04 → ensayo integrado**. A02 recupera el
acceso; A01 determina cuándo es seguro usarlo. No liberar la recuperación
automática sin validar ambos controles juntos.

| Hallazgo | Prioridad | Resultado verificable |
| --- | --- | --- |
| A02 · Acuse remoto y copia pendiente | P0 | Se puede volver a la operación hasta verificar el contenido o mostrar el conflicto. |
| A01 · Cambio de cuenta al reconectar | P0 | Ningún reenvío comienza antes de validar la misma cuenta. |
| A03 · Traspaso sin conexión | P1 | El aviso describe el bloqueo y la acción manual disponible. |
| A04 · Recuperación de App, Planilla y reconexión sin evento online | P1 | Al recuperar red se restablece sesión/roles y metadatos sin desmontar la planilla ni perder el acceso ante errores transitorios. |

## Alcance y reglas

Aplicar la [especificación de votación sin conexión](../spec.md), el
[contrato del Jurado](../../../voting/jurado-api.md) y el
[contrato de suplencias](../../../voting/asignaciones-api.md).
Los hallazgos provienen de inspección del código; reproducirlos antes de corregirlos.
Las 995 pruebas aprobadas en la auditoría son una referencia de partida, no evidencia de la corrección.

- Cambiar el cliente y sus pruebas. No se prevén cambios de API, migraciones, dependencias ni formatos de almacenamiento.
- Conservar la cuenta propietaria, asignación, versión, dispositivo cuando corresponda, `operationId` y puntajes originales. Nunca regenerar la operación para solucionar un error.
- No borrar la copia local al cerrar la vista, perder la sesión o recibir un conflicto. No ofrecer edición de votos confirmados.
- Solo la API acredita la recepción. Una tarjeta de recuperación no habilita nuevos votos fuera de término ni excepciones al cierre.
- Si la API no devuelve un contexto necesario, documentar la respuesta anonimizada y revisar el contrato antes de ampliar el alcance. No inventar una asignación desde la caché.

## Mapa de trabajo

Rutas relativas a `client/src/`. Las líneas corresponden a la versión auditada (`c521ecd`).

| Archivo | Responsabilidad |
| --- | --- |
| `features/jurado/components/PanelJurado/PanelJurado.jsx:60–69,136–238,264–330` | Revalidar identidad, resolver la selección activa, refrescar estado local y filtrar contextos. |
| `features/jurado/components/Planilla/Planilla.jsx:128–233,280–305,336–375,448–487` | Coordinar la vista seleccionada, telemetría de avance, refresco no destructivo y traspaso bloqueado. |
| `features/jurado/components/RecepcionPlanilla/RecepcionPlanilla.jsx:45–124,139–215` | Coordinar el envío inicial, la verificación de acuse, el reintento manual y los temporizadores. |
| `App.jsx:130–208,453–473` | Recuperar sesión/roles desde el modo offline del Jurado y tratar errores transitorios HTTP. |
| `shared/api/http.js` | Helper compartido `esErrorTransitorioHttp(status)` (`408`, `429`, `5xx`). |
| `features/jurado/components/PanelJurado/PanelJurado.test.jsx` y `App.test.jsx` | Extender pruebas de conciliación, conflictos, cambio de cuenta, traspaso y recuperación de app/planilla. |

Referencia de solo lectura: `api/src/modules/votacion/recepcion-planillas.js:56–68,95–120`.
La API verifica la pertenencia y compara la operación con el contenido; el cliente no debe sustituir esas comprobaciones.

## 1. A02 · Mantener accesible la confirmación pendiente

**Reproducción:** simular que el servidor guarda la planilla, pero se pierde
la respuesta. Conservar la confirmación local, desmontar el panel y volver a
montarlo haciendo que **el listado inicial** ya incluya el acuse. No basta
con devolver el acuse al abrir el detalle: ese caso ya tiene cobertura.

### Comportamiento esperado

| Estado local | Acuse remoto | Acción |
| --- | --- | --- |
| Pendiente | Mismo `operationId` | Mostrar acceso a verificación. Repetir el POST original tras validar la sesión, incluso con `recepcionHabilitada: false`. |
| Pendiente | Otro `operationId` | Mostrar «Conflicto de recepción», mantener la copia bloqueada y no enviar. |
| Pendiente | Sin acuse | Mantener acceso a recuperación, incluso si la fecha pasó. Respetar las restricciones de recepción vigentes. |
| Conflicto persistido | Cualquiera | Mantener el aviso y la copia. No reintentar al recargar ni al recuperar red. |
| Sin pendiente verificado | Presente | No presentar la operación como pendiente ni duplicar el envío. |
| Lectura local en curso o fallida | Presente | No concluir que todo terminó. Distinguir comprobación en curso de error de lectura; no enviar contenido no verificado. |

### Pasos

- [x] Reproducir el fallo con la respuesta del listado y la copia local de la misma asignación. Verificar que la tarjeta es accesible y que no aparece un agradecimiento final prematuro.
- [x] Ajustar el caso de `PanelJurado.test.jsx:424–437`: conservar la comprobación de que la copia no se altera, pero exigir acceso a recuperación al volver durante la conciliación.
- [x] Resolver el estado local antes de excluir un contexto por `acuse`. Aplicar el filtro histórico de fecha solo cuando no exista una operación que requiera atención.
- [x] Refrescar `estadosLocales` al volver desde `Planilla` (`seleccion` vuelve a `null`) para reflejar confirmaciones o traspasos locales sin esperar una recarga del listado.
- [x] Reutilizar la conciliación existente al abrir la planilla. No crear un segundo emisor desde el listado. Distinguir «Verificar recepción» de «Enviar planilla».
- [x] Tras un acuse válido, persistir el estado recibido y actualizar de inmediato `contextos` y `claveCacheContextos` (con blindaje `prev ?? []` en `volverAlInicio`), sin esperar a pulsar «Volver a las asignaciones». Si falla el guardado local, no presentar la conciliación como terminada ni invocar la actualización del listado.
- [x] Confirmar que volver al listado, cerrar la aplicación y reiniciar durante la verificación ofrecen el mismo camino de recuperación.

**Aceptación:** al repetir el envío equivalente se obtiene el acuse original,
queda una sola recepción oficial y la copia local pasa a recibida. Un UUID
distinto o un `409` no modifica los puntajes ni provoca nuevos intentos.
Verificar también una noche pasada `OPEN` y una `CLOSED` sin pendientes.

## 2. A01 · Revalidar la cuenta antes de cualquier reenvío

**Reproducción:** abrir una planilla pendiente con la cuenta A, desconectar
el dispositivo, mantener la vista seleccionada y demorar la respuesta de
`api.obtenerSesion()` al reconectar. Resolver primero con A y repetir con
otra cuenta B. Registrar el orden de las peticiones, no solo el estado final.

- [x] Ampliar las pruebas del listado con la planilla montada. Usar una promesa controlada para mantener la consulta de sesión pendiente y contar los POST (y `PUT /avance`) antes de resolverla.
- [x] Centralizar en `PanelJurado` la autorización del nuevo ciclo de conexión. El evento `online` inicia una comprobación, no autoriza el envío por sí solo.
- [x] Propagar la autorización a `Planilla` y `RecepcionPlanilla`. Aplicarla al montaje, la reconexión, los temporizadores, el envío de `PUT /avance` (eliminando su listener `online` independiente), el reintento manual de `guardarTraspaso` y el botón manual de recepción. Evitar que dos suscripciones disparen la misma operación.
- [x] Invalidar temporizadores y respuestas obsoletas al desconectar, cambiar de cuenta o desmontar. Si un POST pudo llegar al servidor, conservar la copia para A02; cancelar una solicitud no prueba que se haya revertido.
- [x] Si la identidad cambia o vence (`401`, `403`, `user === null`, `user.id !== juradoId`), ejecutar `olvidarAccesoJurado()` y ocultar selección, encabezado con datos anteriores y contextos antes de mostrar la reautenticación. Conservar el almacenamiento de A sin mezclarlo con B.
- [x] Distinguir una sesión inválida de errores transitorios (`408`, `429`, `5xx`) o de red (`catch`). Permitir volver a comprobar la sesión sin habilitar envíos anticipados ni borrar el acceso ni el contexto visible. Mantener el trabajo local sin conexión previsto por el contrato.

### Pruebas de aceptación

| Escenario | Verificación observable |
| --- | --- |
| Consulta de sesión demorada | Cero POST mientras está pendiente, incluso al vencer un temporizador o pulsar reintento. |
| Regresa A | Un solo inicio de envío para la operación elegible; mismo UUID y contenido. |
| Regresa B o hay `401` | Cero envíos de A desde B; ni datos de A ni acciones de su planilla visibles. A puede recuperarla al volver a autenticarse. |
| Falla la consulta por red | No se descarta la copia, no se afirma que la sesión venció y no se envía hasta verificarla. |
| Dos reconexiones seguidas | Resolver la consulta antigua después de la nueva no reactiva una sesión descartada ni duplica el envío. |
| Conflicto anterior `409` | La sesión válida no reactiva los reintentos detenidos. |

## 3. A03 · Informar el estado real del traspaso

**Reproducción:** preparar un traspaso de borrador, interrumpir la red antes
de recibir el acuse y volver a la vista sin conexión. Comparar el aviso con
las acciones efectivamente disponibles.

- [x] Añadir una prueba para el borrador pendiente y otra para el ya congelado. Exigir ausencia de controles de puntuación y de promesas de envío automático.
- [x] Sustituir el aviso genérico solo en la rama `esTraspaso(local)`. Conservar el mensaje normal de trabajo sin conexión para una planilla editable.
- [x] Para el pendiente, proponer: **«El borrador está bloqueado para el traspaso. Cuando recuperes la conexión, selecciona “Reintentar guardar borrador”.»**
- [x] Para el guardado, conservar **«Borrador guardado en el servidor. La planilla quedó bloqueada.»** No mostrar un reintento de guardado innecesario.
- [x] Verificar que recuperar la red por sí solo no guarda el borrador. El reintento manual desde el dispositivo autorizado debe respetar el gate de sesión, conservar el identificador y completar el flujo de acuse vigente.
- [x] Ante `401` en `guardarTraspaso`, ejecutar `olvidarAccesoJurado()`, informar sesión vencida, ofrecer «Volver a iniciar sesión» y conservar `traspaso_pendiente` con su `operationId`.

**Aceptación:** el aviso, los botones y las solicitudes coinciden en ambos estados.
No se habilita el relevo únicamente por un guardado local ni se convierte el traspaso en una confirmación de votos.

## 4. A04 · Recuperación de App, Planilla y reconexión sin evento online

**Reproducción:** (1) iniciar la PWA sin conexión (o con `408`/`429`/`5xx`) con
un usuario multirol guardado en `jurado:activa:v1` y luego reconectar; (2) iniciar
con `navigator.onLine === true` y API en `503` con caché; (3) abrir una planilla
desde caché y luego recuperar conexión.

- [x] Tratar `408` y `429` como transitorios (junto a `5xx`) mediante `esErrorTransitorioHttp(status)` en `App.jsx`, `PanelJurado.jsx` y `Planilla.jsx`, evitando borrar `jurado:activa:v1` ante esos estados.
- [x] En `App.jsx`, salir de `recuperadoJurado` de forma segura al revalidar la sesión: recargar `usuario` y `roles` **sin desmontar `PanelJurado`** durante la votación/conciliación, habilitando «Cambiar rol» para multirol y verificación de pendientes al cerrar sesión; si `obtenerMisRoles` excluye `JURADO` o responde `401`/`403`, limpiar `jurado:activa:v1` y salir del panel.
- [x] En `PanelJurado.jsx`, agregar el botón «Reintentar conexión» en el banner offline / de error de red para revalidar cuando `navigator.onLine` nunca cambió de `false` a `true`.
- [x] En `Planilla.jsx`, ejecutar un refresco no destructivo al autorizarse un nuevo ciclo de conexión mientras `modoOffline` está activo, actualizando metadatos y limpiando `planillaOffline` (indicador del encabezado) sin pisar el borrador local ni reiniciar la navegación; manejar `401` y `409 dispositivo_no_autorizado`.

**Aceptación:** el indicador de conexión, el banner offline y los controles de rol se actualizan al recuperar red sin interrumpir una planilla en edición ni perder el estado local.

## 5. Verificación técnica

Para cada hallazgo, ejecutar primero la prueba que reproduce el problema,
registrar el fallo esperado, aplicar el cambio mínimo y repetir la prueba.
No aceptar como reproducción un fallo de entorno o una prueba que no llega al escenario.

Desde la raíz, con las dependencias del proyecto instaladas:

```bash
# Prueba enfocada después de cada cambio
(cd client && npm run test:watch -- --run src/features/jurado/components/PanelJurado/PanelJurado.test.jsx)

# Regresión completa del cliente
(cd client && npm run lint && npm test && npm run build)
```

Para comprobar la recepción idempotente de extremo a extremo, usar una
instancia local aislada con PostgreSQL descartable y datos ficticios. Ejecutar
la suite de API solo después de comprobar el destino de `TEST_DATABASE_URL`
según la [guía de integración](../../../../api/README.md).

```bash
(cd api && npm run lint && npm test)
```

- [ ] Registrar pruebas aprobadas, fallidas y omitidas por módulo. Una suite sin integración no acredita unicidad en PostgreSQL. *(Cliente verificado el 2026-12-28; falta API con PostgreSQL descartable.)*
- [ ] Verificar desde la supervisión y las pruebas de integración que solo hay una recepción por asignación y que los reenvíos equivalentes no duplican puntajes.
- [x] Revisar la [guía de uso](../../../user-guide.md) y actualizar las instrucciones si cambian los pasos visibles para el Jurado.

## 6. Ensayo en dispositivos y decisión de salida

Repetir con la PWA instalada en los modelos y navegadores previstos para el
evento. Usar cuentas de prueba y una edición descartable. No cortar la red
de una jornada real ni borrar el almacenamiento para resolver un pendiente.

| Caso | Procedimiento | Evidencia de éxito |
| --- | --- | --- |
| E1 · Respuesta perdida | Confirmar recepción en el servidor de ensayo, interrumpir la respuesta al cliente y reiniciar la PWA. | Acceso a verificación, mismo acuse, una recepción y ninguna edición. |
| E2 · Cambio de cuenta | Dejar una planilla pendiente, cambiar la sesión en el mismo navegador y reconectar con la vista abierta. | B no ve ni envía datos de A. A recupera su copia al autenticarse. |
| E3 · Red intermitente | Alternar conexión, suspender y reabrir la aplicación durante la validación. | Sin envíos simultáneos de la misma operación ni pérdida de la copia. |
| E4 · Suplencia | Desconectar durante el traspaso y seguir el aviso al reconectar. | Reintento manual comprensible y acuse confirmado desde el dispositivo original. |

Registrar por caso: versión, fecha, dispositivo, navegador, responsable,
resultado observado y evidencia anonimizada. No adjuntar votos reales,
credenciales, cookies ni códigos de autenticación.

**No recomendar la salida** si una copia pendiente queda inaccesible, se
envía desde otra cuenta, se presenta como recibida sin verificación o se
duplica la recepción. Ante una incidencia, preservar el dispositivo y la
evidencia, notificar al Escribano y seguir la contingencia aprobada. No
autorizar un segundo voto ni forzar un cierre.

### Pendientes operativos independientes

- [ ] Revisar el plan local `docs/tasks/pruebas-pre-evento/plan-pruebas.md` antes de incorporarlo al control de versiones. En la auditoría figuraba sin seguimiento.
- [ ] Completar la verificación de HTTPS, OTP real, límites de solicitudes y restauración de respaldos en un entorno autorizado.
- [ ] Realizar el simulacro presencial con los roles del evento y el respaldo en papel. Registrar la decisión de habilitación de los responsables.

Cerrar esta tarea técnica cuando A01–A04 y E1–E4 tengan evidencia favorable.
El cierre técnico no sustituye la autorización operativa del evento.

## Comentarios

- 2026-12-28: tarea creada a partir de la auditoría. No se implementaron correcciones ni se ejecutaron los escenarios nuevos al redactar este documento.
- 2026-12-28: incorporados los hallazgos adicionales (A04 y extensiones de A01/A02/A03) e implementados **A02 → A01 → A03 → A04** exclusivamente en el cliente (sin cambios en `api/`, migraciones ni formatos de almacenamiento). Se actualizó `docs/user-guide.md` con «Verificar recepción», «Revisar conflicto», «Reintentar conexión» y el comportamiento manual del traspaso. Verificación cliente: `npm run lint` sin errores, Vitest `55/55` archivos (`421` aprobadas, `0` fallidas, `0` omitidas), `node --test "test/**/*.test.js"` `82/82` aprobadas (`0` fallidas, `0` omitidas), `npm run build` exitoso (`576ms`). Pendientes: verificación de integración con PostgreSQL descartable y ensayos en dispositivos reales E1–E4.
