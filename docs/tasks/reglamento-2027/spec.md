# Goya 2027 · Matriz de cumplimiento V2.3

**Fase 10 y Fase 11 completadas técnicamente (P0–P17 verificadas sobre `feat/adecuacion-goya-2027-v2-3` con migraciones `0063`–`0068`; ver [informe de aceptación Fase 11](ensayo-operativo-fase11.md); C1–C6 —incluido paso 48 de P10— y ensayo presencial con dispositivos físicos pendientes para certificación oficial).**
El escrutinio actual puede ordenar de forma distinta las mismas planillas.
El objetivo es obtener resultados reproducibles sin alterar evidencia histórica.
Consultar las [reglas, ejemplos y decisiones C1–C6](../../voting/goya-2027-v2-3.md)
y el [plan con criterios de aceptación](plan-adecuacion-2027.md).

La [auditoría inicial](auditoria-reglamento-terminado.md) conserva la evidencia
por sección y archivo. V2.3 modifica §§V–VI, no las nueve tablas. Esta matriz
actualiza la interpretación con las aclaraciones posteriores. «Parcial» indica
que existe soporte, no que se haya probado el flujo completo.

| Sección | Estado actual y evidencia | Adecuación o límite | Plan |
| --- | --- | --- | --- |
| I · Autoridad | Externo. Los permisos de usuario no acreditan decisiones de la COC. | Versionar reglas y registrar resoluciones, no sustituir a la autoridad. | P0, P7 |
| I–II · Comisario y estructura | **P5 implementado (`0066`).** [Controles y marcas](../../voting/comisario-api.md) con `resumenTiemposPasada`, `DIMENSIONES` (acta inicial, `CARRO` `2×3 m`, `CARROZA_REINA` `2×4 m`, cronómetros, JSON/PDF con SHA-256, UI `ControlDimensiones`), 5 umbrales `PRIMERA` y consolidado multinoche `GET /api/escribano/ediciones/:edicionId/incidencias-desfile` sin sanciones automáticas. | Ratificación C3 (incumplimientos distintos entre noches) y C4 (fracciones de minuto en P6). | P5 ✓ |
| II–III · Participación | **P2 implementado (`0064`).** `padron-evento.js`, `planilla.js`, `reglamento-borrador.js` y UI V2.3: solo evaluados sin DNI/nacimiento, colectivos por nombre y cantidad (pareja `2`, grupos `>=5`), trajes `PERSONA` con lectura `TRAJE` histórica, límites atómicos `4` por rubro/comparsa y `3` por persona, sin filas de Princesas. | Ratificación C2 (cupos colectivos/trajes/infantiles, asistencia colectiva). | P2 ✓ |
| III, VII · Calendario | **P0 implementado (`0063`).** `version_motor` y `version_plantilla` por edición, congeladas al abrir; `GOYA_2027_V2_3` exige 3 `COMPETENCIA` y rechaza `PREMIACION`. Coexistencia verificada con pre-`0062` y post-`0062`. | Suspensiones: C3 (P4). | P0 ✓, P4 |
| IV · Jurado | **P1 implementado.** [Asignaciones](../../voting/asignaciones-api.md) y [recepción](../../voting/jurado-api.md) separadas; escala, criterios y especialidades disponibles con y sin conexión. | Verificar cobertura formal y no duplicar cargas. | P1 ✓, P3 |
| V.1 · Generales | **P1 y P3 implementados (`GOYA_2027_V2_3`).** `CATALOGO_GOYA_V2_3` (60/60/60, Coreografía 20/10/0) y `calcularResultados2027V23` reutilizan Comisión y las notas originales del mejor Grupo (9), y eligen mejor carro completo por noche (72). | Ratificación C1 para activación oficial. | P1 ✓, P3 ✓ |
| V.2–3 · Individuales | **P1–P3 implementados.** J3 solo en Presentador, Reina y Rey del Carnaval; 12 fijos (Comisión sin aporte duplicado), 11 aleatorios (cupo 4, trajes `PERSONA`), 11 infantiles sin J3 ni aporte; motor promedia por jurados asignados (110 max). | Ratificación C1/C2. | P1 ✓, P2 ✓, P3 ✓ |
| V–VI · Cómputo | **P3 implementado (`calcularResultados2027V23`).** Aritmética racional exacta `BigInt`, mejor carro nocturno, 22 aportes de hasta 5, `650` solo como escenario C1 explícito; bloqueado con `409 motor_no_habilitado` sin `escenarioC1`. `GOYA_2026_V1` y `GOYA_2027_V1` intactos. | Ratificación C1 (650, selección A vs B). | P3 ✓ (C1 pendiente) |
| VI · Clasificación | **P3 implementado en motor.** Truncamiento exacto a 2 decimales sin redondear antes de ordenar, desempate de 1ª posición por generales y bloqueo `409 empates_pendientes` hasta resolución COC. | Ratificación C4 (bruto vs neto) y flujo UI P7. | P3 ✓, P7 |
| VI–VII · Ausencias | **P4 implementado (`0065`).** `sustitucion_participante` append-only (Admin registra en `DRAFT` sobre `PERSONA`, Escribano supervisa), distinción ausencia `0` vs celda incompleta, separación elegibilidad personal vs aporte comparsa y exclusión de jornada `SUSPENDED` con bloqueo `409 regla_pendiente_c3`. | Ratificación C2 (colectivos), C3 (divisor/reprogramaciones) y C5 (sustitución con planilla abierta). | P4 ✓ |
| VIII · Penalizaciones | **P6 implementado (`0067`).** [Contrato actualizado](../../voting/penalizaciones-api.md): sin tope de 15 pts solo en `GOYA_2027_V2_3` (V1/2026 intactos), `duracionRealSegundos` para separar cesión de turno (`> 1800 s`) de minutos completos (C4 provisional), `EXCESO_SHOW_BATERIA` restringido a Batería y alerta informativa `< 5 min`, rechazo de adjuntos/sanciones económicas y auditoría append-only. | Ratificación C4 (fracciones de minuto y desempate neto/bruto). | P6 ✓ |
| IX · Escrutinio | **P7 implementado (`0068`).** Apertura expresa obligatoria verificada por rol, `resolucion_coc` append-only exclusiva de `ESCRIBANO`, `GET /premiacion` con orden inverso y exclusión de inelegibles. | Validación física externa y C5/C6. | P7 ✓ |
| IX · Copias | **P7 implementado (`0068`).** Expediente completo (`EXPEDIENTE_PDF`) y 5 PDFs independientes emitidos en la misma versión con SHA-256 independiente, sin notas individuales en acta pública y `PLANILLAS_CUSTODIA_PDF` restringido a `ESCRIBANO`. | Distribución externa y C6. | P7 ✓ |
| X · Presentaciones oficiales | Externo. Reina y Rey del Carnaval representan al evento. | La suplencia protocolar no modifica premios ni puntajes. | P7 |
| XI · Cláusula de protección | **P0 y P8 verificados.** Reglas congeladas por `version_motor`/`version_plantilla`, ensayo integral independiente (`ensayo-integral-goya-2027-v23-p8.test.js`) y reproducción intacta de `GOYA_2027_V1` y `GOYA_2026_V1` sobre el esquema `0068`. | Ratificación formal C1–C6 y ensayo físico previo al evento. | P0 ✓, P8 ✓ |

**Aceptación global:** reproducir desde planillas recibidas los parciales,
descuentos, clasificación, premios y documentos; comprobar permisos y auditoría
sin mutar votos ni resultados anteriores. Ningún ensayo sustituye una decisión
reglamentaria. No ampliar el programa a gestión de expedientes administrativos.

## Antecedentes de implementación

> **28/12/2026.** La [matriz del reglamento terminado](auditoria-reglamento-terminado.md) es anterior a V2.3.
> El corte de aprobación y las decisiones que siguen describen el desarrollo anterior.
> No aplicar R1–R12 ni D24 para completar silencios del documento terminado.

[Plan P0: cálculo y secreto del voto](plan-p0.md) · P0.1–P0.3 implementados para los casos definidos, incluido D24 para carros. Pendientes: otros fijos con varios sujetos y ensayo de custodia en papel.

**Estado al 2026-12-14:** el responsable confirmó la aprobación del texto anterior al encabezado rojo «PROCEDIMIENTO PARA LA PUNTUACION DEL JURADO». Ese encabezado y todo lo posterior siguen en borrador. Ver [auditoría del tramo aprobado](auditoria-proyecto-2027.md). La base v1 y las decisiones R1–R11 de abajo describen el antecedente de implementación, no la aprobación integral de las reglas 2027.

**Motivo:** el usuario no cuenta todavía con el reglamento 2027 definitivo. El 2026-11-24 se decidió adoptar formalmente la base Goya (titulada 2026) junto con las reglas ya confirmadas (`D22`, `D24`, `D13`, `D14`) como motor de cálculo v1, manteniendo los parámetros configurables por versión de reglamento para adaptarlos cuando exista el texto definitivo 2027.

**Qué desbloquea:** con las decisiones del 2026-11-24 queda habilitado el diseño físico de P6 (cierre total, penalizaciones digitales, cálculo de resultados v1 con parámetros por versión, resolución manual de empates y actas oficiales PDF/CSV con SHA-256). El catálogo de `tipo_rubro` (`NOMINATIVO`, `ALEATORIO`) está confirmado por el responsable del proyecto (H9).

**Uso actual en el diseño (base v1 confirmada el 2026-11-24):**

| Tema | Base aplicada en v1 | Referencia |
|---|---|---|
| Fuente general y fórmula de comparsas | Base Goya 2026 + reglas confirmadas (`D24`) | [Registro de decisiones](../../voting/decision-questions.md) |
| Escala 1 a 5 (`0` = «No se presentó») | Goya (`D22`, `R5`) | H13 |
| Planillas incompletas / faltantes | Bloqueadas en carga (`D23`) y cierre (`D11` estricto) | [Cierre de noche](../../voting/cierre-noche-api.md) |
| Premios individuales y múltiples pasadas | Suma por `sujeto × rubro × especialidad` entre jurados y noches puntuables; sin duplicar puntaje dentro del mismo rubro (`D6`/`R9`) | [Registro de decisiones](../../voting/decision-questions.md) |

## Decisiones pendientes y resueltas

| ID | Decisión | Fuentes en conflicto | Impacto / Estado |
|---|---|---|---|
| R1 | ¿Qué reglamento rige 2027? | Goya 2025/2026 vs proyecto 2027 | **Resuelto para v1 (2026-11-24):** motor de cálculo v1 sobre base Goya 2026 + reglas confirmadas, parametrizado por versión de reglamento; validar con el texto oficial 2027 cuando llegue |
| R2 | Carros: ¿cuenta uno o dos? | Históricos: dos por defecto. 2027: uno | [D24 del 15/12](../../voting/decision-questions.md): mejor acumulado por comparsa y Carroza de Reina aparte. |
| R3 | Fórmula de puntaje de comparsa: qué rubros se suman | En 2027 se acumulan generales y se promedian individuales; los aleatorios no aportan. | [Contrato de resultados](../../voting/resultados-api.md). Pendiente la selección para otros fijos con varios sujetos. |
| R4 | Resuelto: los fijos son requisitos de presentación, no tipo de rubro. R4b resuelto por el responsable del proyecto: cada requisito puntúa o no, decidido por el administrador desde la app (`requisito_version.puede_puntuar`), en borrador | Proyecto (sección E y VII) | `requisito_version` (§5.15b) |
| R5 | Escala: 1 a 5 o 1 a 10 | Goya (1 a 5, D22) vs proyecto (1 a 10) | **Resuelto por el responsable del proyecto: escala 1 a 5.** `escala_puntaje_version` (H13) |
| R6 | Equidad: quitar puntaje de las demás comparsas o asignar 5 | Goya vs proyecto | **Acotado en v1 (2026-11-24):** `D23` y la política estricta de `D11` impiden planillas incompletas o faltantes en el flujo ordinario; no se implementa ajuste automático de equidad en v1 |
| R7 | Nominados por rubro aleatorio: 3 o 4 | Proyecto: 3. Goya: 4 | **Resuelto por el responsable del proyecto: configurable por el administrador en la aplicación, no fijo en el esquema.** `nominados_maximos` (A13) |
| R8 | Momento en que se nominan los rubros aleatorios | **Resuelto por el responsable del proyecto: antes de abrir la primera noche, en el padrón (H11)**, editables hasta esa apertura | Flujo previo a la planilla (H11) |
| R9 | Consolidación de premios individuales entre jurados y noches | Ambas fuentes: suma y mayor puntaje | **Resuelto para v1 (2026-11-24):** suma entre jurados y noches puntuables por `sujeto × rubro × especialidad`; un participante puede sumar en varios rubros distintos, pero dentro de un mismo rubro tiene una sola evaluación por jurado y noche (D6) |
| R10 | Nombre y función de cada jurado (J1, J2, J3) | Planilla: J1 Vestuario, J2 Puesta en escena, J3 Batería. Proyecto: J1 Baile, J2 Vestuario, J3 Batería | **Resuelto operativamente:** `especialidad` es configurable por edición en la API vigente; fijar los nombres oficiales 2027 al cargar la edición |
| R11 | «Impacto visual» del carro aparece en J1 y en J3 en la planilla | **Resuelto por el responsable del proyecto: cada fila es sujeto × rubro × especialidad; el mismo sujeto y rubro pueden aparecer en dos especialidades** | `objetivo_rubro` por especialidad |
| R12 | ¿La Categoría Infantil aporta al puntaje general de comparsa? | El §417 dice que Reina Infantil suma su mejor traje; los otros rubros infantiles no indican aporte | **Aclarado por el responsable del proyecto:** ninguno de los rubros infantiles, incluida Reina Infantil, aporta al puntaje general. La redacción del §417 debe corregirse para coincidir. |

## Criterio de cierre

Cerrar definitivamente este documento cuando se reciba el reglamento 2027 oficial, contrastando cada `R#` contra el artículo y página exactos y ajustando, si corresponde, los parámetros de la versión de reglamento 2027.
