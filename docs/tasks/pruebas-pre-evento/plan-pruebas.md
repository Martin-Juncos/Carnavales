# Plan de pruebas previas al evento · Carnavales 2027

**Estado:** pendiente de ejecución.  
**Base verificada actualmente:** las pruebas automatizadas de API (`511/511`), cliente (`394` Vitest + `82` Node), `vite build`, la auditoría técnica [P4](../auditoria-integral-2026/verificacion-p4.md) y la auditoría local con Chrome DevTools sobre base descartable ya aprobaron.

Este documento lista las **pruebas previas de puesta en marcha y ensayo real** que faltan ejecutar antes de habilitar el sistema para el carnaval. Complementa [plan-p3.md §P5](../auditoria-integral-2026/plan-p3.md#p5--ensayo-integral-previo-al-evento), [orden-desfile/spec.md](../orden-desfile/spec.md), [comisario/issues/07-ensayo.md](../comisario/issues/07-ensayo.md) y la [guía de operación](../../user-guide.md).

---

## Prerrequisitos y bloqueos antes del uso real

### Infraestructura y configuración (staging / producción)

- Entorno desplegado con **HTTPS real**, proxy inverso y `TRUST_PROXY` correctamente configurado.
- `NODE_ENV=production`, `BETTER_AUTH_SECRET` de alta entropía (`>= 32` caracteres), `APP_URL` y `BETTER_AUTH_URL` apuntando al dominio real.
- `EMAIL_PROVIDER=gmail` con cuenta y contraseña de aplicación válidas (el modo `console` está bloqueado en producción).
- PostgreSQL con migraciones `0001`–`0062` aplicadas, rol de aplicación con privilegios mínimos (sin superusuario) y estrategia de backups periódicos probada.
- Datos reales separados de cualquier edición de ensayo (nunca probar borrados ni migraciones destructivas sobre producción).

### Decisiones reglamentarias y operativas abiertas

No improvisar en código ni en operación; confirmar por escrito antes de habilitar el evento:

- **Reglamento 2027 definitivo:** validar el tramo posterior al encabezado «PROCEDIMIENTO PARA LA PUNTUACION DEL JURADO» ([reglamento-2027/spec.md](../reglamento-2027/spec.md)).
- **Participación parcial entre noches (B2):** definir cómo tratar filas variables o ausencias entre noches puntuables ([plan-p3.md](../auditoria-integral-2026/plan-p3.md)).
- **Otros rubros fijos con varios sujetos:** confirmar criterios de selección más allá de carros (`D24`) ([decision-questions.md](../../voting/decision-questions.md)).
- **Impugnaciones y votos fuera de término:** mantener como bloqueo explícito hasta contar con regla aprobada.
- **Reloj oficial y custodia física con la COC:** acordar sobres, responsables, lugar, entrega, recepción, asistencia al escrutinio, modelos y firmantes ([comisario/issues/07-ensayo.md](../comisario/issues/07-ensayo.md)).
- **Mínimo de integrantes y sanciones:** confirmar flujo de evidencia y autorización de penalizaciones antes del evento.

---

## Parte 1 — Entorno productivo, autenticación y seguridad

- [ ] **T1.1 · Arranque, salud y cabeceras de seguridad** (`Infra / Admin`)
  - Qué probar: levantar API + `client/dist` detrás del proxy HTTPS; consultar `/health` y revisar cabeceras de respuesta (`Cache-Control: no-store` en `/api`, `nosniff`, `DENY`, `no-referrer`, `CSP`, `HSTS`).
  - Aceptación: `/health` responde sano sin exponer datos internos; cookies con atributos seguros; ningún error en logs ni consola.
- [ ] **T1.2 · Alta inicial, OTP real por Gmail y sesión única** (`Admin / Todos los roles`)
  - Qué probar: ejecutar `bootstrap-admin` en una base limpia, invitar cuentas reales para `JURADO`, `ESCRIBANO` y `COMISARIO`, iniciar sesión con **OTP real recibido por correo**, probar bloqueo tras 5 intentos fallidos, recuperación de contraseña y cierre de la sesión previa al ingresar en otro dispositivo.
  - Aceptación: correos entregados sin exponer OTP/tokens en logs; sesión única activa; rate limiting operativo (`NODE_ENV=production`).
- [ ] **T1.3 · Matriz real de aislamiento por rol** (`Admin / Jurado / Escribano / Comisario`)
  - Qué probar: sin sesión (`401`) y con cada rol intentar acceder por URL directa a rutas y PDFs de los otros roles (especialmente desde `COMISARIO` hacia `/api/jurado/*`, `/api/escribano/*`, resultados y actas). Probar también exceso de descargas auditadas (`429`).
  - Aceptación: `401` anónimo, `403` sin permiso (sin bytes `%PDF` ni filtración de puntajes), `429` al superar `60/min`.

---

## Parte 2 — Configuración, padrón, orden de desfile y apertura

- [x] **T2.1 · Alta de edición 2027, noches y rubros** (`Admin`)
  - Qué probar: crear una edición de ensayo con 3 o 4 noches `COMPETENCIA`, especialidades reales (`J1`, `J2`, `J3`), rubros padre/hijo (solo hojas puntuables), rubros generales, individuales, aleatorios e **infantiles** (`es_infantil = true`). Verificar que en ediciones nuevas desde `0062` no se pide límite manual de noches puntuables.
  - Aceptación: estructura completa guardada y editable mientras esté en borrador. *(Verificado en DevTools: edición creada sin selector de noches puntuables, `Noche 1`/`Noche 2`, Plantilla Goya 2027 aplicada con `61` rubros, `4` categorías incluida Infantil sin aporte, `3` especialidades `Baile`/`Vestuario`/`Batería` y escala `1–5`.)*
- [x] **T2.2 · Padrón, parejas, carros y exclusiones** (`Admin`)
  - Qué probar: cargar participantes `PERSONA`, `PAREJA`, `GRUPO`, `CARRO` / `CARROZA_REINA` (carga manual), excluir una fila generada y comprobar que no reaparece al regenerar.
  - Aceptación: cupos respetados, sin duplicados, exclusiones preservadas. *(Verificado en DevTools: `PERSONA`, `PAREJA`, `GRUPO` y `CARRO` cargados; al excluir las 5 filas de `Batería`, `Orden de desfile` bajó de `24` a `19` sin marcarlas pendientes y `Generar filas automáticas` respondió `No había nuevas filas automáticas pendientes.`)*
- [x] **T2.3 · Orden de desfile y diagnóstico sin escrituras** (`Admin`)
  - Qué probar: abrir **Orden de desfile** con rubros generales faltantes y un `CARRO` sin registrar; verificar en DevTools que solo se ejecutan `GET`, que el aviso de generales bloquea el guardado y que el aviso de manuales/nominativos **no** bloquea. Confirmar generación en modal, intercalar Reina con `Puesta en escena`, `Animación`, `Letra` y `Vestuario de Batería`, revisar el filtro por especialidad y guardar.
  - Aceptación: sujetos `1:1` creados sin crear `CARRO`; filas nuevas al final como `Pendiente de ordenar`; orden guardado y confirmado; sin errores de red ni consola. *(Verificado en DevTools: solo `GET` al abrir, aviso bloqueante y aviso no bloqueante con `Carroza de reina` sin crear, `31` filas generadas, filtro `Batería` y guardado confirmado con `0` pendientes.)*
- [x] **T2.4 · Asignaciones, suplentes y comisario** (`Admin`)
  - Qué probar: asignar para cada noche y especialidad un titular activo con sus **2 suplentes registrados**, y designar comisario con al menos 3 ayudantes.
  - Aceptación: cobertura completa en el panel de asignaciones. *(Verificado en DevTools: `Noche 1` con `3/3` especialidades completas `100%` — titular + `2` suplentes cada una — y `Comisario Uno` con `3` ayudantes.)*
- [x] **T2.5 · Bloqueantes de apertura y congelación selectiva** (`Admin`)
  - Qué probar: intentar abrir `Noche 1` con un pendiente (sin orden de pasada, sin orden de desfile o con selección desactualizada) y confirmar bloqueo `409 apertura_con_bloqueantes` sin cambios persistidos. Luego corregir, abrir `Noche 1` y comprobar que `Noche 2` sigue editable en `DRAFT` mientras el reglamento y padrón quedan congelados. *(Verificar visualmente que, al volver a abrir «Ajustar excepciones por noche», `Noche 1` figura ya bloqueada.)*
  - Aceptación: `Noche 1` abierta con instantánea verificable; `Noche 2` independiente en borrador. *(Verificado en DevTools: `409` al abrir `Noche 1` sin planillas sincronizadas, alerta de bloqueo en UI, `Abrir Noche 2` deshabilitado sin comisario, apertura correcta de `Noche 1` tras guardar orden y sincronizar, `Versión 1 · CONGELADA`, `Noche 1 · Abierta` solo lectura con checkboxes deshabilitados y `Noche 2 · Borrador` editable.)*

---

## Parte 3 — Operación del Jurado y PWA offline (celulares reales)

Probar en al menos **1 Android (Chrome)** y **1 iOS (Safari)** con red Wi-Fi/4G real y modo avión.

- [ ] **T3.1 · Instalación PWA y paridad de secuencia** (`Jurado`)
  - Qué probar: instalar/anclar la PWA, abrir `Noche 1` en cada especialidad y comparar fila por fila **RESUMEN** lateral y **Revisá tu planilla** contra la vista previa del administrador.
  - Aceptación: secuencia idéntica; ninguna fila general aparece arriba de Reina; contraste y botones cómodos en pantalla chica. *(Verificado en Chromium DevTools: SW activo `carnavales-shell-*`, `manifest.webmanifest` presente, `390x844` sin desborde horizontal y orden exacto en `Revisá tu planilla`. Pendiente: instalación en Android/iOS físicos.)*
- [ ] **T3.2 · Pérdida de conexión, confirmación local y reinicio** (`Jurado`)
  - Qué probar: activar modo avión, puntuar todas las filas (`1`–`5` y `No se presentó` solo donde esté permitido), intentar confirmar incompleta (debe bloquear), completar y confirmar localmente; cerrar por completo el navegador y reabrir sin conexión.
  - Aceptación: estado **pendiente de recepción** persistente (nunca presentado como recibido oficial); datos intactos tras reinicio; sin edición ordinaria después de confirmar localmente. *(Verificado en Chromium DevTools: votación y confirmación local offline, estado `Planilla pendiente de envío` sin mostrar notas ni permitir edición, y recarga offline preservando borrador vía SW/IndexedDB. Hallazgo `permite_no_presentado = false` corregido en la rama `fix/jurado-permite-no-presentado`: la API ahora expone `rubro.permiteNoPresentado`, `planilla-local.js` bloquea `0` en `puntuar`/`planillaCompleta`/`confirmar`/`vincularBorrador`/`bloquearBorradorParaTraspaso` y `Planilla.jsx` oculta «No se presentó» cuando es `false`. Pendiente: modo avión en celular físico.)*
- [x] **T3.3 · Reconexión y reenvío idempotente** (`Jurado`)
  - Qué probar: restaurar conexión, esperar reintento automático o disparar reintento manual, y provocar un timeout/reenvío con el mismo `operationId`.
  - Aceptación: una sola planilla recibida oficialmente y un solo acuse; sin puntajes duplicados ni expuestos en el acuse. *(Verificado en DevTools: tras reconectar y pulsar «Reintentar ahora», quedó `Recibida oficialmente` sin exponer puntajes; en BD `1` fila en `planilla_recibida` y `4` en `puntaje_recibido`; el reenvío idéntico a `POST /api/jurado/planillas` devolvió HTTP `200` con el mismo `recibidaEn`.)*
- [x] **T3.4 · Sesión vencida con borrador o pendiente local** (`Jurado`)
  - Qué probar: simular expiración de cookie/sesión durante la evaluación o con planilla pendiente; reautenticar con la misma cuenta y también probar intentar reautenticar con otra cuenta.
  - Aceptación: no se pierde el trabajo local; la identidad diferente no puede apropiarse del borrador ajeno. *(Verificado en DevTools: tras borrar la fila en `sesion` y recargar, pidió iniciar sesión; `jurado2` vio solo `Coreografía` en `0/4` sin acceso a `Vestuario` ni al borrador ajeno; al volver como `jurado1`, el borrador `2/2` de `Vestuario` siguió intacto y listo para confirmar.)*
- [ ] **T3.5 · Dos pestañas simultáneas y actualización manual de la PWA** (`Jurado`)
  - Qué probar: abrir la misma planilla en dos pestañas, trabajar en una y verificar sincronización/bloqueo sin sobrescrituras; publicar una actualización de build y comprobar el aviso manual **Actualizar** sin recarga automática destructiva.
  - Aceptación: sin pérdida de datos ni caché rota tras actualizar. *(Verificado en Chromium DevTools: dos pestañas simultáneas sobre `Vestuario` — la pestaña B puntuó ítem `2` = `5` y la pestaña A se actualizó sola de `1/2` a `2/2` manteniendo ítem `1` = `4 pts` intacto. Pendiente: prueba con actualización real de build del SW.)*
- [x] **T3.6 · Cruce de medianoche y reporte de problema** (`Jurado`)
  - Qué probar: mantener una jornada abierta después de las `00:00` y verificar acceso y evaluación normal; enviar un reporte de problema desde la UI.
  - Aceptación: la jornada sigue disponible tras medianoche y el reporte queda asociado al jurado autenticado e inmutable. *(Verificado en DevTools: `Noche 1` con `fecha = 2026-12-27` siguió visible y operable el `2026-12-28`; reporte enviado por UI con `POST /api/jurado/reportes-problema` `201`, aviso de éxito y fila persistida en `reporte_problema_jurado` asociada a `jurado1` y `Noche 1`.)*

> **Observaciones menores detectadas en Parte 3 (corregidas en `fix/observaciones-menores-ui`):**
> - Texto singular/plural en `Planilla.jsx`: corregido a `"Falta 1 puntuación"` / `"Faltan N puntuaciones"`.
> - Tras recargar en modo offline, la insignia del encabezado refleja `"Sin conexión"` desde el arranque (`iniciarSinConexion`) y también al operar con caché local.
> - En `MenuLateral.jsx`, el foco regresa al disparador (o se desenfoca) antes de aplicar `aria-hidden="true"` al overlay durante la animación de salida.

---

## Parte 4 — Suplencias, traspasos y Comisario de Corsos

- [x] **T4.1 · Relevo por suplencia (borrador y noche abierta)** (`Admin / Jurado`)
  - Qué probar: ejecutar un relevo con la noche en `DRAFT` y otro con la noche `OPEN` cuando el titular ya tiene borrador parcial: congelar borrador en el dispositivo del titular, emitir acuse, habilitar al suplente en su dispositivo y completar filas faltantes.
  - Aceptación: el suplente no ve los valores numéricos heredados del titular; ambos autores quedan trazados; una sola planilla recibida satisface la obligación congelada. *(Verificado en DevTools + PostgreSQL: relevo `DRAFT` en `Noche 2 · Baile (J1)` dejó `Jurado Uno` `REVOCADA` y `Jurado Dos` `ACTIVA` con auditoría `asignacion_reemplazada`/`asignacion_creada`/`suplente_jurado_activado`; relevo `OPEN` en `Noche 1 · Baile (J1)` con 2 filas congeladas por `Jurado Uno` `[4, 5]` mostró `"Puntaje heredado (no editable)"` en ambas filas sin exponer valores a `Jurado Dos` ni a Administración, rechazó reenvío de heredadas con `422 puntajes_invalidos`, aceptó las 13 restantes con `201 RECIBIDA` y persistió `1` `planilla_recibida` con autoría separada en `puntaje_recibido`: `Jurado Uno` `2` filas, `Jurado Dos` `13` filas.)*
- [ ] **T4.2 · Operación del Comisario en circuito con red intermitente** (`Comisario + 3 ayudantes`)
  - Qué probar: en dos extremos del circuito, registrar marcas de pasada, controles e informes con cortes de red y dos pestañas; reintentar al recuperar señal; generar documentos/PDF del Comisario.
  - Aceptación: cola offline sincronizada sin duplicados; horarios cotejados contra reloj acordado; respaldo en papel coincidente. *(Verificado en DevTools + PostgreSQL: bloqueo exclusivo entre dos pestañas `"La jornada está abierta en otra pestaña. Cerrala y actualizá."`; cola offline con `9 pendientes de envío` (`PRESENCIA`→`INGRESO`→`INICIO_BATERIA`→`FIN_BATERIA`→`SALIDA`, `CONTEO`, `INCIDENTE` `"Retraso de ingreso de 6 minutos"`, `AMPLIACION` e incidente general) sincronizada al reconectar con `5` filas en `marca_desfile` y `4` en `control_desfile` sin duplicados; `INFORME_NOCHE` v1 (`549888` B, firma `COMISARIO` `201`) y `PLANILLA_PASADA` v1 (`548034` B) verificados con `X-Documento-SHA256` coincidente y `/verificar` `coincide: true`. Pendiente: cotejo en campo con reloj oficial y respaldo en papel.)*
- [x] **T4.3 · Secreto del voto en campo** (`Comisario`)
  - Qué probar: con sesión de Comisario en el mismo dispositivo o red del evento, intentar acceder a rutas/pantallas de Jurado, Escribano, resultados y actas PDF/CSV.
  - Aceptación: denegación consistente (`403 sin_permiso`) sin filtrar datos. *(Verificado en DevTools: `10/10` sondas a `/api/jurado/*`, `/api/escribano/*` y `/api/resultados/*` —incluidos `/puntajes` y `/actas`— devolvieron `403 {"error":"sin_permiso"}` sin `%PDF` ni filtración de puntajes.)*

> **Observaciones menores detectadas en Parte 4 (corregidas en `fix/observaciones-menores-ui`):**
> - Tras un relevo por suplencia en `PanelAsignaciones.jsx`, la tarjeta y el modal excluyen al titular promovido de la lista visible de `Suplentes:` manteniendo el estado de cobertura `Completo`.
> - En la cola offline del Comisario (`PanelComisario.jsx`), corregido a `"1 pendiente de envío"` / `"N pendientes de envío"`.

---

## Parte 5 — Supervisión, penalizaciones, cierres, resultados y actas

- [x] **T5.1 · Supervisión en vivo y cierre de noche bloqueado** (`Escribano`)
  - Qué probar: monitorear avance por especialidad mientras votan los jurados (sin exponer notas individuales) e intentar cerrar la noche faltando una planilla oficial.
  - Aceptación: el avance refleja estado real; el cierre se bloquea si falta una recepción oficial o la instantánea está vacía. *(Verificado en DevTools: `Noche 1` `OPEN` mostró `1/2` recibidas con `Jurado Dos` `relevo: true`, cero puntajes, `puedeCerrar: false`; `POST .../cierre` → `409 planillas_pendientes` y `GET .../actas` → `409 noche_no_habilitada`.)*
- [x] **T5.2 · Cierre de noche y actas por jornada (`0039`)** (`Escribano`)
  - Qué probar: con todas las planillas recibidas, cerrar `Noche 1`, descargar los PDF individuales por jornada y verificar sus hashes `SHA-256` sobre los bytes exactos.
  - Aceptación: hash coincidente; archivo legible y apto para firma manuscrita; imposibilidad de modificar votos recibidos. *(Verificado en DevTools + PostgreSQL: `Noche 1` cerrada vía modal, envío tardío rechazado `409`, lote PDF `1096670` B (`X-Actas-Cantidad: 2`, `X-Actas-Numeros: 1,2`), PDFs individuales `549679` y `548074` B con `X-Acta-SHA256` coincidente y `/verificar` `coincide: true`; auditoría: `noche_cerrada: 1`, `acta_planilla_jornada_generada: 2`, `acta_jornada_descargada: 2`, `acta_jornada_descargada_lote: 2`.)*
- [x] **T5.3 · Suspensión de jornada** (`Escribano`)
  - Qué probar: en una edición de ensayo, suspender una noche competitiva y comprobar que no puntúa ni promueve otra noche automáticamente.
  - Aceptación: auditoría registrada y cálculo ajustado a las noches `COMPETENCIA` cerradas restantes. *(Verificado en DevTools + PostgreSQL: `Noche 2` cerrada (`200 CLOSED`) y `Noche 3` suspendida (`200 SUSPENDED`) conservando la planilla `N3·J1` ya recibida; envío posterior `N3·J2` bloqueado (`recepcionHabilitada: false`, `409 planilla_no_receptiva`), penalización sobre `Noche 3` bloqueada `409 noche_no_penalizable`, auditoría `noche_suspendida: 1` y exclusión total en el cálculo con `divisor = 2`.)*
- [x] **T5.4 · Penalizaciones digitales** (`Escribano`)
  - Qué probar: registrar una penalización (retraso de ingreso/salida o exceso de batería) y anular otra con motivo auditable.
  - Aceptación: no altera la evaluación artística del jurado; ambas operaciones quedan en auditoría append-only. *(Verificado en DevTools + PostgreSQL: informe `Noche 1` del Comisario e incidente `"Retraso de ingreso de 6 minutos"` visibles en contexto; `RETRASO_INGRESO` 6 min (`-3,00` Alfa) vinculado a `informeId`+`incidenteId` (`201`), `EXCESO_SHOW_BATERIA` 4 min (`-2,00` sobre rubro padre `Batería` de Beta, `201`), y `RETRASO_SALIDA` 2 min creada (`201`) y anulada (`200 ANULADA`, append-only `3` registros; auditoría `penalizacion_registrada: 3`, `penalizacion_anulada: 1`).)*
- [x] **T5.5 · Cierre total, escrutinio y control matemático** (`Escribano / Admin`)
  - Qué probar: cerrar la edición completa, realizar la apertura expresa del escrutinio y cotejar los resultados contra el cálculo independiente de referencia ([ensayo-2027.md](../reglamento-2027/ensayo-2027.md)): generales acumulados, individuales promediados, aleatorios sin aporte, **infantiles sin aporte** (`R12`), carros según `D24` y resolución manual de empates.
  - Aceptación: totales exactos sin diferencias de fórmula ni redondeo indebido; sin descarte automático de nota máxima/mínima. *(Verificado en DevTools + control matemático exacto: cierre total `200 CLOSED`; `/resultados` y `/puntajes` bloqueados `409 escrutinio_no_abierto` antes de abrir escrutinio; apertura `200` y cálculo `GOYA_2027_V1` con escala exacta `200` (`N1`+`N2`, `N3` excluida) y `0` discrepancias — `Batería`: Alfa `16,00` vs Beta `18−2=16,00` (empate exacto); `Carro Alegórico` (`D24`): Alfa `Carro Sol 18,00` (único aporte) y `Carro Luna 8,00` (solo desglose), Beta `Carro Río 16,00`; `Carroza de Reina`: `16,00` vs `13,00`; `Reina de Comparsa`: `9,00` vs `8,00`; `Mejor Bailarina` (aleatorio, 0 aporte): `3,50` vs `3,50` (empate exacto); `Reina Infantil` (`es_infantil=true`, `R12`, 0 aporte): mejores trajes `9,00` (T2 Alfa) y `8,00` (T1 Beta); totales generales `Alfa 56,00` (`11200` u) y `Beta 53,00` (`10600` u); publicación bloqueada `409 empates_pendientes` y ambos empates resueltos manualmente `200 RESUELTO`.)*
- [x] **T5.6 · Publicación y actas oficiales PDF/CSV con SHA-256** (`Escribano`)
  - Qué probar: publicar resultados, emitir actas PDF y CSV, verificar `SHA-256` con `sha256sum` sobre los archivos descargados y emitir una nueva versión si hubo corrección/resolución.
  - Aceptación: hashes coincidentes; la nueva versión crea un nuevo registro sin sobrescribir la emisión anterior. *(Verificado en DevTools: publicación `200 PUBLICADO`, Acta v1 (`201`, PDF `554485` B + CSV `3873` B) y Acta v2 (`201`, PDF `554486` B + CSV `3873` B) coexistiendo sin sobrescritura y todas con `X-Acta-SHA256` coincidente y `/verificar` `coincide: true`; `ADMINISTRADOR` con lectura/descarga `200` y emisión bloqueada `403 sin_permiso`.)*

---

## Parte 6 — Concurrencia, respaldos y limpieza post-ensayo

- [x] **T6.1 · Carga simultánea de cierre de noche** (`Todos los jurados + Escribano`)
  - Qué probar: disparar la confirmación oficial de todos los jurados en una ventana de pocos segundos mientras el Escribano consulta supervisión e intenta cerrar.
  - Aceptación: sin errores `500`, sin deadlocks (`40P01`), conteo final exacto y cierre coherente. *(Verificado en `Carnaval Control 2027 · Noche Control 1`: ráfaga concurrente de `J1` (`201`), `J2` (`201`), `3× GET .../cierre` (`200`) y `3× POST .../cierre` (`200 CLOSED`, mismo `cerradaEn`) en la misma ventana de `0,35 s`, con `0` HTTP `500`, `0` deadlocks `40P01` y `2/2` planillas exactas.)*
- [x] **T6.2 · Backup y restauración verificada** (`Infra / Admin`)
  - Qué probar: generar `pg_dump` de la base de ensayo, restaurar en una base descartable nueva y comprobar integridad de tablas, auditoría, actas y hashes.
  - Aceptación: restauración completa y sistema operativo leyendo la copia restaurada. *(Verificado: `pg_dump --no-owner --no-privileges` y restauración `psql -v ON_ERROR_STOP=1` en esquema descartable independiente con paridad exacta en `13/13` tablas —incl. `auditoria: 189`, `planilla_recibida: 7`, `puntaje_recibido: 75`, `acta_resultado: 2`, `acta_representacion: 4`—, API efímera `/health` `200` y hashes SHA-256 recalculados sobre bytes restaurados `CSV: true` / `PDF: true`.)*
- [x] **T6.3 · Retiro operativo y eliminación completa de edición de ensayo** (`Admin`)
  - Qué probar: verificar bloqueo de eliminación mientras una noche esté `OPEN`; luego cerrar/retirar, ejecutar **Eliminar definitivamente** (doble modal) y confirmar que no quedan datos propios ni auditoría atribuible, pero se conservan usuarios y otras ediciones.
  - Aceptación: aislamiento exacto conforme a la política de eliminación completa de `AGENTS.md`. *(Verificado en DevTools + PostgreSQL: bloqueo `409 edicion_en_votacion` mientras `Noche Control 1` estuvo `OPEN`; tras cerrar, retiro vía modal de `Carnaval Control 2027` conservando `retirada_en`, `2` planillas y `27` registros de auditoría; eliminación definitiva por doble modal de `Carnaval E2E 2027` dejando `0` filas en todas sus tablas y `0` auditoría atribuible sin crear registro de eliminación, conservando los `9` usuarios, `9` asignaciones de rol y la edición retirada.)*

---

## Parte 7 — Ensayo general presencial y criterio Go / No-Go

- [ ] **T7.1 · Simulacro general con personas y respaldo en papel** (`COC / Admin / Jurados / Comisario / Escribano`)
  - Qué probar: correr una jornada completa de punta a punta con dispositivos reales, red real, planillas de respaldo en papel, custodia de sobres, lectura de informe y cierre; registrar cada incidencia y diferencia de reloj.
  - Aceptación: todas las diferencias explicadas y corregidas o mitigadas operativamente.
- [ ] **T7.2 · Acta de decisión Go / No-Go** (`Responsables del evento`)
  - Criterio mínimo para habilitar (**Go**):
    - Sin hallazgos críticos ni pérdida silenciosa de registros.
    - Todas las decisiones reglamentarias aplicables confirmadas y documentadas.
    - Entorno productivo con HTTPS, Gmail OTP real, rate limiting y backup restaurable probado.
    - Plan de contingencia en papel acordado con Escribano y Comisario.
    - PRs pendientes revisados, fusionados y desplegados en la versión que se va a usar.

---

## Seguimiento rápido

| Parte | Estado | Responsable | Fecha / Evidencia |
| --- | --- | --- | --- |
| 1. Entorno, auth y seguridad | Pendiente | | |
| 2. Configuración, orden y apertura | Verificada (DevTools) | DevTools MCP | 2026-12-27 · `T2.1`–`T2.5` OK sobre esquema descartable (`914` requests: `913` `200`/`201`, `1` `409` esperado, `0` `5xx`, `0` errores JS) |
| 3. Jurado y PWA offline | Parcial (DevTools · fix listo) | DevTools MCP | 2026-12-28 · `T3.3`/`T3.4`/`T3.6` OK; `T3.1`/`T3.2`/`T3.5` verificados en Chromium con pendientes físicos/SW; `0` `5xx`/`0` errores JS; fix `permite_no_presentado` verificado en `fix/jurado-permite-no-presentado` (`512/512` API, `396` Vitest + `82` Node) |
| 4. Suplencias y Comisario | Verificada (DevTools · pendiente campo `T4.2`) | DevTools MCP | 2026-12-28 · `T4.1`/`T4.3` OK (`403 sin_permiso` 10/10); `T4.2` verificado en DevTools/BD (2 pestañas, cola offline `9`→`0`, PDFs `coincide: true`), pendiente reloj oficial/papel |
| 5. Supervisión, cierres y actas | Verificada (DevTools) | DevTools MCP | 2026-12-28 · `T5.1`–`T5.6` OK (`GOYA_2027_V1` `0` discrepancias, `2` empates resueltos, actas jornada/resultado v1+v2 `coincide: true`, `0` `5xx`) |
| 6. Concurrencia, backups y limpieza | Verificada (DevTools) | DevTools MCP | 2026-12-28 · `T6.1`–`T6.3` OK (`0` `5xx`/`40P01`, `pg_dump`/restore `13/13` tablas + SHA-256 OK, retiro y eliminación completa aislados) |
| 7. Ensayo presencial y Go / No-Go | Pendiente | | |
