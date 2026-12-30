# Informe operativo y de aceptación — Fase 12 · Goya 2027 V2.3

**Fecha:** 2026-12-29
**Rama:** `feat/adecuacion-goya-2027-v2-3` (sobre base `24df07d`)
**Alcance implementado:** P18–P29 (tareas 83–143, salvo las verificaciones que requieren navegador real o dispositivos físicos presenciales, explícitamente señaladas abajo).

## 1. Resumen de cambios implementados

- **P18 y P21 (Modelo de pasadas y bloques · migración `0069`):**
  - Nuevas tablas `bloque_desfile_comparsa`, `pasada_desfile_comparsa` y `pasada_desfile_criterio` con FKs compuestas, índice parcial único para obligaciones (`pasada_desfile_criterio_obligacion_uk`), triggers de validación y editabilidad, `GRANT` para `carnavales_propietario_eliminacion` y `carnavales_servicio_apertura`, y limpieza integrada en `auditoria_atribuible_a_edicion` y `eliminar_edicion_completa`.
  - Soporte de `{ pasadas, bloques }` en `api/src/modules/reglamento/orden-desfile.js`, `planillas-noche.js`, `publicacion-reglamento.js`, `versiones-edicion.js` y `admin-planilla.routes.js` sin reagrupar `PERSONA` cuando hay pasadas explícitas, manteniendo 100 % compatibilidad con ediciones históricas y el modo legado `{ items }`.
- **P19 (Cupos y candidaturas colectivas · migración `0070`):**
  - Columna `cupo_colectivo_por_comparsa` en `rubro_version`, separando cupos personales (4) de colectivos configurables en `plantilla-goya.js`, `reglamento-borrador.js`, `versiones-edicion.js`, `PasoParticipacion.jsx` y `PasoReglamento.jsx`.
  - Validación de parejas (2 integrantes), grupos adultos (≥5) y grupo infantil independiente (≥2) sin nóminas individuales ni consumo doble por J1/J2.
- **P20 (Evaluaciones únicas y matriz de jurados):**
  - Coordinación entre `planilla.js`, `publicacion-reglamento.js` y `resultados.engine.js` para `evolucion_de_grupos` vs `mejor_grupo`: evita fila adicional cuando existen candidaturas `mejor_grupo`, conserva `evolucion_de_grupos` si faltan y bloquea duplicaciones.
  - Verificación de los 24 subrubros generales (60/60/60 = 180/noche), Comisión de Frente única por especialidad y aislamiento total de notas infantiles.
- **P22 (Editor administrativo):**
  - Nuevo componente `client/src/features/admin/ediciones/EditorPasadasBloques.jsx` integrado en `OrdenDesfileComparsa.jsx`: bloques/separadores informativos (`BLOQUE`, `INICIO_BLOQUE`, `FIN_BLOQUE`, `SEPARADOR`), segunda pasada informativa reutilizando sujeto con distinta representación, matriz J1/J2/J3 sin votos y validaciones previas.
- **P23, P24 y P28 (Votación por pasada, celdas grises y offline):**
  - `api/src/modules/votacion/planillas-jurado.js` expone `recorrido` común separando bloques y criterios grises (`corresponde: false`, `filaId: null`) de las filas propias de la especialidad.
  - Nuevos módulos `recorrido-jurado.js` y `VistaPlanillaPasadas.jsx` integrados en `Planilla.jsx` con tarjetas por pasada, vista «Planilla completa» compartiendo el mismo borrador, celdas grises compactas «No corresponde a tu especialidad», navegación «Ir a la próxima evaluación» sin saltar criterios en bloques infantiles y progreso excluyendo grises/separadores.
  - Persistencia offline de recorrido y posición/modo (`clavePosicionPlanilla`, `guardarPosicionPlanilla`, `leerPosicionPlanilla`) en `planilla-local.js`.
- **P25 (Inconsistencias de asistencia · migración `0070`):**
  - Tabla `incidencia_asistencia` (sin notas numéricas 1..5, solo flags `no_presentado`) y ampliación de `resolucion_coc.tipo` con `'INCIDENCIA_ASISTENCIA'`.
  - Nuevo servicio `api/src/modules/votacion/incidencias-asistencia.js` conectado a `recepcion-planillas.js` (idempotente, no altera votos ni rechaza recepciones), rutas Escribano protegidas por apertura expresa (`CLOSED` + `escrutinio_abierto`), bloqueo opcional de publicación en `resultados.js` cuando las reglas ratificadas lo habilitan y bloque UI en `ResultadosEdicion.jsx`.
- **P26 (Desempates y resultados oficiales):**
  - Modal de desempate en `ResultadosEdicion.jsx` inicia con `ganadorId = ""` y `<option value="">Seleccione una candidatura…</option>`.
  - `calcularResultados2027V23` en `resultados.engine.js` conserva `generalesNeto` (neto de descuentos por rubro, compatible con P3/C4) y expone `generalesDesempateNeto` (incluye `descuentoGeneral` bajo criterio `NETO`, sin duplicarlo en `totalNetoExacto` y manteniendo piso 0 por rubro sin trasladar excedentes).
  - `ensayo-operativo-fase11-p17.test.js` reemplazó `candidatos[0].id` por resoluciones explícitas invariantes ante permutación.
- **P27 (Diagnóstico reglamentario previo):**
  - `reglas-oficiales.js` expone `diagnosticarPreparacionReglamentaria` y exige metadatos completos de ratificación cuando se declaran.
  - Endpoint `GET /api/admin/ediciones/:edicionId/diagnostico-reglamentario` (conectado en `admin-ediciones.routes.js` y `app.js`) y tarjeta de diagnóstico en `PasoPlanillaYHabilitacion.jsx` operable antes de tener noches cerradas.

## 2. Comparación con P17 y cálculo independiente

- En `ensayo-integral-fase12-p29.test.js`, la reconstrucción de Aramí ficticio V2.3 con 12 grupos adultos (`cupoColectivoPorComparsa: 12` en escenario aislado), bloque infantil, dos pasadas de Reina, carros y evaluaciones de cierre genera exactamente las filas asignadas sin duplicar `coreografia_comision_de_frente` ni `evolucion_de_grupos`.
- Las 1.941 filas de P17 correspondían al escenario de 6 comparsas × 3 noches sin pasadas informativas ni los 12 grupos adultos por comparsa; en P29 se valida por recuento exacto contra las filas generadas y la vista previa administrativa (coincidencia ID por ID en J1, J2 y J3) y la imposibilidad de recibir filas ajenas o grises.
- El truncamiento exacto a dos decimales (`610,456` y `610,459` → `610,45`), el desempate por generales `NETO` vs `BRUTO` y el piso cero (`Batería 8 − 10 + Música 15 = 15`, descuento nominal 10) quedaron verificados por aritmética racional independiente (`BigInt`) sin importar `resultados.engine.js`.

## 3. Estabilización P30–P36 y hallazgos corregidos

- **P30/P34 (Congelación por noche e incidencias · migración `0071-recorrido-por-noche.sql`):** tablas de instantánea por noche (`instantanea_bloque_desfile_comparsa`, `instantanea_pasada_desfile_comparsa`, `instantanea_pasada_desfile_criterio`), vistas `*_noche`, bloqueo asesor por noche en detección de `incidencias-asistencia.js` e idempotencia estricta con `operationId`, actor y efecto autorizado.
- **P31 (Diagnóstico y catálogo reglamentario):** `reglas-oficiales.js` exige una única revisión válida con autoridad, fecha ISO real y referencia al acta; `const ratificadas = Object.freeze([]);` permanece intacto.
- **P32 (Cobertura de grupos y regeneración):** nuevo helper `api/src/modules/reglamento/cobertura-grupos.js` reutilizado por `planilla.js`, `publicacion-reglamento.js` y `apertura-noche.js`.
- **P33 (Editor administrativo, cupos y vista inicial del Jurado):** reasignación/agrupación/separación de criterios entre pasadas del mismo sujeto en `EditorPasadasBloques.jsx`, campo `cupoColectivoPorComparsa` (1–200) independiente del personal en `PasoReglamento.jsx`, y vista inicial por tarjetas para pasadas explícitas en `recorrido-jurado.js`.
- **P35 (Ensayo P17 actualizado):** `ensayo-operativo-fase11-p17.test.js` ejercita pasadas explícitas, bloques, segunda pasada informativa y 12 grupos adultos en escenario aislado.
- **Bug real detectado y corregido durante el ensayo en navegador (tarea 142):** `diagnosticoOrdenComparsa` en `client/src/features/admin/ediciones/sincronizar-planilla.js` no contemplaba la reutilización V2.3 de `coreografia_comision_de_frente` y `evolucion_de_grupos`, dejando deshabilitado «Guardar orden de desfile» en ediciones `GOYA_2027_V2_3` en `BORRADOR`. Se corrigió pasando `{ versionMotor: edicion?.versionMotor }` desde `OrdenDesfileComparsa.jsx` y replicando la regla de `cobertura-grupos.js`, con regresión TDD en `OrdenDesfileComparsa.test.jsx`.

## 4. Evidencias y pruebas pendientes

- **Automatizado (BD descartable y Vitest):**
  - `api`: **568/568** pruebas (0 fallos, 0 omitidos) y `eslint .` limpio.
  - `client`: **463/463** pruebas Vitest (64 archivos), **82/82** pruebas `node --test`, `eslint .` limpio y `vite build` exitoso (701 ms).
  - `git diff --check`: limpio.
  - Detalle por etapa en la tabla de evidencias de `docs/tasks/reglamento-2027/plan-fase-12.md`.
- **Recorrido real en navegador Chromium (tarea 142 — completada):**
  - Ejecutado contra un servidor temporal fuera del repositorio con PostgreSQL descartable (`e2e_f12_41389edbe42f`, eliminado al finalizar), Better Auth real con 2FA OTP y `client/dist` compilado.
  - **Administración:** login 2FA, creación de edición `GOYA_2027_V2_3`, 3 jornadas y 3 especialidades, plantilla V2.3, edición de cupo colectivo (`mejor_grupo` 4 → 6), carga por UI de 2 comparsas (23 y 22 participaciones), diagnóstico previo con 0 noches cerradas (`C1–C6` pendientes), sincronización (`Lista para abrir`), orden de desfile en **Modo pasadas y bloques** (bloques infantiles, agrupación de 3 criterios de Reina, pasada informativa), asignaciones de 9 titulares y 3 comisarios con modales de confirmación, apertura de edición y Noche 1.
  - **Congelación `0071` en vivo:** editado el bloque infantil de Comparsa Alfa E2E con Noche 1 `OPEN`; Noche 1 conservó «Inicio bloque infantil» mientras que Noche 2 recibió «Bloque infantil N2 (editado)».
  - **Jurado + Offline real:** J1 verificó tarjetas por pasada, celdas grises sin controles y planilla completa; en modo `Offline` cargó votos (incluyendo `No se presentó` en Reina Alfa), recargó la PWA desde el Service Worker recuperando `2 de 89`, completó `89 de 89`, confirmó localmente (`Pendiente de recepción`), reconectó y sincronizó (`Recibida oficialmente`), verificando en el payload `POST /api/jurado/planillas` exactamente 89 `filaId`s autorizadas (0 grises/separadores, 1 `noPresentado: true`). J2 y J3 completaron N1–N3 (`624` votos en total).
  - **Comisario:** registró marcas de desfile y show de batería en Noche 1 sin exposición de notas ni actas.
  - **Escribano:** cerró N1, N2, N3 y la edición; abrió escrutinio; verificó bloqueo de C1 y detección de incidencia de asistencia P25 (`0/4/4`); activó fixture C1 solo en memoria del harness temporal; calculó Snapshot #1 (33 empates); verificó selector vacío inicial «Seleccione una candidatura…» (P26) y resolvió los 33 empates; verificó rechazo `409` al intentar publicar con P25 pendiente; resolvió P25 con motivo y acta; publicó resultados oficiales; emitió acta con 8 representaciones y verificó descarga `200` + coincidencia SHA-256 en `PDF`, `CSV` y `EXPEDIENTE_PDF`.
  - **Observaciones no bloqueantes detectadas:** `VistaPlanillaPasadas.jsx` no renderiza marcadores `BLOQUE` como filas `<tr>` en «Planilla completa»; en el harness local el 7.º login detrás de `127.0.0.1` alcanzó el límite por defecto `maximoPorIp = 5` de `limite_envio_otp`.
- **Pendiente de ratificación reglamentaria (COC):** decisiones **C1–C6** (incluido cupo colectivo oficial en C2, fórmula oficial 650/selección nocturna en C1, divisor de noches suspendidas en C3, criterio definitivo bruto/neto en C4, y activación del procedimiento de bloqueo por incidencias de asistencia en C5).
- **Pendiente de ejecución presencial:**
  - **Tarea 143 (ensayo presencial con dispositivos físicos reales):** pendiente antes de habilitar el sistema para competencia oficial.
