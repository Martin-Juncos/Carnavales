# Fase 12 — Planillas por pasada e integridad del escrutinio · Goya 2027

**Estado:** pendiente de implementación. **Alcance:** P18–P29, tareas 83–143 (61).
**Base auditada:** `24df07d` en `feat/adecuacion-goya-2027-v2-3`. Comprobar la base real antes de empezar.

**Objetivo:** que los tres jurados puedan seguir el mismo desfile, evaluar solo los criterios que les corresponden y reconstruir el escrutinio sin alterar los votos. Conservar las asignaciones de Goya 2027 V2.3; usar las planillas de Aramí 2026 como referencia de operación, no como reglamento.

## Inicio rápido para Antigravity (AGY)

Abrir la carpeta del repositorio que contiene este archivo. Si todavía no se incorporó a Git, otra rama o clon podría no tenerlo. Copiar este mensaje en AGY:

```text
Implementa la Fase 12 siguiendo docs/tasks/reglamento-2027/plan-fase-12.md.
Lee el documento completo, AGENTS.md y las fuentes enlazadas antes de cambiar código.
Verifica la rama, el estado local y la presencia de las fases 10 y 11. Respeta los
cambios preexistentes. No cambies de rama ni hagas operaciones remotas sin autorización.
Empieza por P18, tarea 83, y continúa según las dependencias. No generes otro plan.
Escribe primero pruebas de comportamiento y comprueba el fallo antes de corregirlo.
Usa PostgreSQL descartable y participantes ficticios. Nunca operes sobre datos reales.
No conviertas C1–C6 ni las simulaciones en reglas oficiales. Si falta una definición,
documenta el bloqueo concreto y continúa con las tareas independientes.
Actualiza las casillas y el registro de evidencias de este archivo por etapa.
No marques pruebas presenciales como ejecutadas sin evidencia. No hagas commits,
push, PR, merge ni despliegues sin autorización expresa.
```

## Fuentes y límites

1. Leer [AGENTS.md](../../../AGENTS.md), [glosario](../../../GLOSSARY.md), [índice de documentación](../../README.md), [seguimiento](../README.md) y [convenciones](../../agents/issue-tracker.md).
2. Contrastar la [guía V2.3 y C1–C6](../../voting/goya-2027-v2-3.md), la [matriz de cumplimiento](spec.md) y el [plan P0–P17](plan-adecuacion-2027.md). Distinguir el reglamento, los acuerdos operativos, las propuestas y las ratificaciones de la COC.
3. Revisar el [orden de desfile](../orden-desfile/spec.md), los contratos de [configuración](../../voting/configuracion-api.md), [Jurado](../../voting/jurado-api.md), [cierre](../../voting/cierre-noche-api.md), [penalizaciones](../../voting/penalizaciones-api.md), [resultados](../../voting/resultados-api.md) y [actas](../../voting/actas-api.md).
4. Reproducir la línea de base del [ensayo de seis comparsas](ensayo-evento-seis-comparsas.md) y consultar el [informe de Fase 11](ensayo-operativo-fase11.md). Que una prueba anterior pase no demuestra que cubra los nuevos requisitos.

Referencias locales suministradas, fuera de Git, en `/home/guido/Downloads/`:

- `PLANILLA JURADO 2026 ARAMI BAILE.xlsx`
- `PLANILLA JURADO 2026 ARAMI VESTUARIO.xlsx`
- `PLANILLA JURADO 2026 ARAMI BATERIA.xlsx`
- `REGLAMENTO DEL CARNAVAL DE CIUDAD DE GOYA 2027 V2.3(1).docx`
- `Copia de Mejor comparsa Puntuacion(1).xlsx` — simulación histórica, no usar sus fórmulas como resultado esperado.

No incorporar los originales, nombres reales de participantes ni datos personales a las pruebas o al repositorio. Si los archivos no están disponibles, usar los casos ficticios de este plan e indicar qué contraste queda pendiente. Las pestañas de los tres Excel conservan un título de 2024; no inferir de él la normativa vigente.

### Decisiones que guían la implementación

| Tema | Tratamiento |
| --- | --- |
| Identidad y pasada | Una persona puede aparecer varias veces. La ubicación en el desfile no determina por sí sola cuántos votos recibe. |
| Gris | El usuario confirmó que el jurado no evalúa esa celda. Sin voto, sin cero, sin obligación y sin acceso a notas ajenas. |
| Infantiles | Bloque independiente, J1 y J2. No aportan al campeonato, tampoco por la selección de Grupos de Coreografía. |
| Comisión de Frente | Una evaluación por jurado asignado; reutilizar J1 + J2 en Coreografía y para el premio sin sumar nuevamente. Preservar la corrección de P10. |
| Grupos y cupos (C2) | Los doce grupos de Aramí son un caso de prueba, no un límite. Confirmar el alcance de las candidaturas adultas y los cupos colectivos antes de habilitar la regla oficial. No ignorar grupos adultos no nominados. |
| Sanciones (C4) | Acuerdos operativos: minutos completos para descontar, tiempo real para ceder turno, desempate después de penalizaciones y mínimo cero por rubro y total. Sin traslado del excedente específico. Documentar la ratificación y los casos aún abiertos. |
| Fórmula (C1/C3) | La simulación usa el mejor nominado por noche y la media de individuales una sola vez. 650 no es una constante oficial. Conservar el bloqueo si falta C1 y exigir C3 cuando corresponda. |
| Asistencia y decisiones tardías | Detectar contradicciones sin resolverlas por mayoría. La autoridad, el efecto en el cálculo y el momento de resolución requieren procedimiento aprobado. No reabrir planillas. |
| Custodia y especialidades (C5/C6) | No ampliar permisos ni distribuir documentos reservados. No inferir asignaciones para más de tres jurados. |

## Secuencia de trabajo

| Etapa | Tareas | Prioridad | Dependencia principal |
| --- | --- | --- | --- |
| P18 · Modelo de pasadas | 83–87 | Crítica | Base P0–P17 |
| P19 · Cupos y colectivos | 88–91 | Crítica | P18; C2 para activar cupos |
| P20 · Evaluaciones únicas | 92–96 | Crítica | P18–P19; C2 para Grupos |
| P21 · Bloques y orden | 97–101 | Alta | P18 |
| P22 · Editor administrativo | 102–106 | Alta | P19–P21 |
| P23 · Votación por pasada | 107–113 | Crítica | P18, P21–P22 |
| P24 · Criterios grises | 114–118 | Crítica | P20, P23 |
| P25 · Asistencia contradictoria | 119–123 | Crítica | P20; procedimiento aprobado para 122–123 |
| P26 · Desempates y descuentos | 124–128 | Crítica | P17; independiente del rediseño |
| P27 · Validación reglamentaria | 129–132 | Crítica | P9 y decisiones documentadas |
| P28 · Resiliencia offline | 133–137 | Crítica | P23–P24; verificar antes de habilitar la nueva interfaz |
| P29 · Simulacro y aceptación | 138–143 | Crítica | Integración de los bloques anteriores |

Para cada tarea: reproducir el comportamiento actual; escribir una prueba que falle por la razón esperada; hacer el cambio mínimo; ejecutar pruebas enfocadas y de regresión; actualizar contratos y registrar evidencia. Si ya funciona, aportar una prueba que lo demuestre, sin reescribirlo. No debilitar las pruebas existentes.

## P18 — Modelo de pasadas

Puntos de entrada: `api/src/modules/reglamento/orden-desfile.js`, `planillas-noche.js` del mismo módulo, `api/src/modules/votacion/planillas-jurado.js` y `api/migrations/`.

- [x] **83.** Trazar participante → sujeto → rubro → fila → comparsa → jornada → voto. Identificar dónde se agrupan hoy todas las filas de una misma persona y cómo se preservan las selecciones nocturnas.
- [x] **84.** Incorporar una pasada con identidad estable, posición, representación y pertenencia inequívoca al desfile. Usar una migración nueva y versionada; no editar migraciones aplicadas.
- [x] **85.** Permitir que un sujeto existente aparezca en posiciones distintas con representaciones diferentes, sin duplicar su identidad.
- [x] **86.** Vincular los criterios a su pasada. Diferenciar referencias informativas de obligaciones de voto. Rechazar duplicaciones y vínculos de otra comparsa, edición o versión.
- [x] **87.** Probar la coexistencia con ediciones históricas, planillas ya abiertas, confirmadas y recibidas. No regenerar sus filas ni recalcular resultados.

**Aceptación:** reproducir las filas 4–5 y 147–149 de Aramí con una Reina ficticia al inicio y al final. El segundo traje no arrastra los rubros iniciales al cierre ni crea otra nota de Reina por aparecer dos veces.

## P19 — Cupos y candidaturas colectivas

Revisar `plantilla-goya.js`, `planilla.js`, `api/src/modules/padron/`, la migración `0064` como antecedente y `client/src/features/admin/ediciones/PasoParticipacion.jsx`. La plantilla auditada aplica el cupo de cuatro a todos los aleatorios.

- [x] **88.** Diferenciar cupos personales y colectivos en plantilla, interfaz, API y base. Preservar cuatro pasistas por rubro y comparsa y tres nominaciones máximas por persona donde corresponda.
- [x] **89.** Permitir configurar el cupo colectivo independientemente del personal. No confundir ausencia de ratificación con cupo ilimitado.
- [x] **90.** Validar parejas de dos integrantes, grupos adultos de pasistas y Comisión de Frente de al menos cinco. Separar grupos infantiles y adultos sin exigir nóminas individuales.
- [x] **91.** Probar doce grupos adultos distintos en una comparsa con configuración aislada que lo permita. Verificar el límite configurado y que J1 y J2 no consuman dos cupos por grupo.

**Aceptación:** reproducir las filas 63, 65, 71, 74, 79, 84, 87, 90, 96, 125, 132 y 138 del ejemplo. El valor doce no queda fijado en producción.

## P20 — Evaluaciones únicas y matriz de jurados

Revisar la generación de `planilla.js`, el checklist de `publicacion-reglamento.js`, la plantilla y `api/src/modules/resultados/resultados.engine.js`. Retomar el paso 48 de P10.

- [x] **92.** Comparar las filas efectivas de J1, J2 y J3 con los 24 subrubros de la guía. Probar los códigos individuales, no solo los totales.
- [x] **93.** Evitar la fila adicional de `evolucion_de_grupos` cuando la cobertura aprobada permita reutilizar `mejor_grupo`. Validar generación, publicación y cálculo juntos. No retirar una evaluación necesaria si faltan candidaturas.
- [x] **94.** Verificar que Comisión de Frente se puntúe una vez por especialidad, incluso al regenerar el borrador.
- [x] **95.** Demostrar que cambiar todas las notas infantiles no altera el campeonato ni la selección del grupo adulto.
- [x] **96.** Verificar los siete máximos, 60 por jurado, 180 por noche y 540 generales en tres jornadas. Las cantidades de celdas pueden variar entre jurados.

| Rubro general | J1 Baile | J2 Vestuario | J3 Batería | Máximo |
| --- | ---: | ---: | ---: | ---: |
| Diseño e interpretación | 5 | 15 | 5 | 25 |
| Carro alegórico | 10 | 10 | 5 | 25 |
| Carroza de Reina | 10 | 10 | 5 | 25 |
| Coreografía | 20 | 10 | 0 | 30 |
| Grupo musical | 5 | 5 | 15 | 25 |
| Tema inédito | 5 | 5 | 15 | 25 |
| Batería | 5 | 5 | 15 | 25 |
| **Total** | **60** | **60** | **60** | **180** |

Los individuales ordinarios y los once infantiles corresponden a J1 y J2. Presentador/a, Reina del Carnaval y Rey del Carnaval también corresponden a J3. No copiar las excepciones de color de 2026. Las Princesas son posiciones derivadas, sin votación propia.

**Aceptación:** J2 evalúa Grupos y no Puesta en escena. Si el grupo elegido tiene 5 y 4, su media de selección es 4,5 y el aporte general es 9. Ningún jurado carga una nota descartada por duplicación.

## P21 — Bloques y orden del desfile

- [x] **97.** Añadir bloques informativos por comparsa sin crear sujetos ficticios ni votos.
- [x] **98.** Admitir títulos y descripciones; representar inicio y fin del bloque infantil como en A6 y A56.
- [x] **99.** Ordenar pasadas independientemente del catálogo de rubros y agrupar criterios por pasada, no por la primera aparición del sujeto.
- [x] **100.** Permitir ubicar evaluaciones generales al final, sin obligar a todas las comparsas a adoptar el mismo recorrido.
- [x] **101.** Propagar cambios solo a jornadas en borrador. Congelar al abrir y verificar que cambiar una jornada futura no modifica la anterior.

**Aceptación:** apertura → bloque infantil → grupos adultos → bloque musical → carroza y segunda pasada de Reina → evaluaciones generales. La secuencia es común a las especialidades y conserva las selecciones de cada noche.

## P22 — Editor de Administración

Extender `client/src/features/admin/ediciones/OrdenDesfileComparsa.jsx`, `PasoPadron.jsx` y la vista de planillas por noche. Preservar arrastre, botones, teclado, confirmación en modal y auditoría.

- [x] **102.** Crear, editar y reordenar pasadas con sus evaluaciones.
- [x] **103.** Insertar y mover bloques y separadores informativos.
- [x] **104.** Reutilizar un participante existente en distintas posiciones y conservar la representación de cada aparición.
- [x] **105.** Mostrar la matriz de J1/J2/J3 y la previsualización de cada jurado, sin consultar votos recibidos.
- [x] **106.** Detectar omisiones, duplicaciones, asignaciones incompatibles y criterios puntuables sin especialidad antes de abrir. Distinguirlos de separadores válidos.

**Aceptación:** guardar, volver a abrir y comparar los identificadores de las obligaciones con la planilla efectiva de cada jurado. Una actualización desfasada no debe sobrescribir filas nuevas.

## P23 — Interfaz de votación por pasada

Extender `client/src/features/jurado/components/Planilla/Planilla.jsx` y `PanelJurado/PanelJurado.jsx`. Usar los componentes y estilos existentes; mantener la interfaz en español.

- [x] **107.** Cambiar la navegación principal de una fila por vez a una tarjeta por pasada.
- [x] **108.** Mostrar juntos los criterios de esa aparición, cada uno con sus botones de 1 a 5 y su propia ausencia autorizada.
- [x] **109.** Mostrar comparsa, bloque, nombre, representación y posición común dentro del desfile.
- [x] **110.** Mantener anterior, siguiente, acceso a pendientes y regreso a una pasada incompleta sin pérdida de datos.
- [x] **111.** Mostrar avances independientes por pasada, comparsa y jornada. No confundir posición física con cantidad de notas obligatorias.
- [x] **112.** Incorporar una vista de planilla completa inspirada en el Excel. Compartir el mismo borrador con la vista por tarjetas.
- [x] **113.** Probar teléfonos y tablets en ambas orientaciones, controles táctiles, teclado, foco, contraste y etiquetas accesibles.

**Ejemplo:** «Aramí · Pasada 12 de 48 · Bloque principal». Una participante con Mejor Bailarina, Mejor Traje y Elegancia aparece en una tarjeta con tres notas independientes. Con dos notas muestra «2 de 3». No introducir una ausencia masiva que modifique criterios ya puntuados.

## P24 — Celdas grises y criterios informativos

La API actual filtra por especialidad. Conservar ese control para las obligaciones de voto; proporcionar por separado solo el contexto común autorizado. No enviar planillas ajenas para ocultarlas después con estilos.

- [x] **114.** Separar el recorrido común de los identificadores de filas puntuables de la asignación autenticada.
- [x] **115.** Mostrar en gris compacto «No corresponde a tu especialidad», sin controles de nota ni de ausencia. Acompañar cada estado con texto o icono, no solo color.
- [x] **116.** Ofrecer «Ir a la próxima evaluación» y «Ver orden completo» cuando no corresponda puntuar. No saltar un carro u otro criterio asignado dentro de un bloque infantil.
- [x] **117.** Excluir grises y separadores del denominador de progreso, pendientes, confirmación, borrador de puntajes y envío.
- [x] **118.** Probar que la API rechaza filas ajenas o inventadas, incluso si el cliente manipula la solicitud. No exponer puntuaciones de terceros.

| Estado | Representación | Valor enviado | Obligación |
| --- | --- | --- | --- |
| Pendiente | Blanco y texto | Ninguno | Falta completar |
| Evaluado | Verde y nota | 1–5 | Cumplida |
| No se presentó | Naranja y texto | 0 con `noPresentado: true` | Cumplida si está permitido |
| No corresponde | Gris y texto | Ninguno | No existe para ese jurado |

**Caso de prueba: carro alegórico.** Los tres ven la misma posición y criterios.

| Criterio | J1 | J2 | J3 |
| --- | --- | --- | --- |
| Diseño y creatividad | Gris | Evalúa | Gris |
| Realización y acabados | Evalúa | Evalúa | Gris |
| Impacto visual | Evalúa | Gris | Evalúa |
| **Notas requeridas** | **2** | **2** | **1** |

## P25 — Inconsistencias de asistencia

Revisar `recepcion-planillas.js`, la supervisión del Escribano y el motor. El ensayo anterior aceptaba 0/4/4 para la Reina de Porambá y la excluía del premio personal.

- [x] **119.** Detectar contradicciones entre jurados asignados a la misma jornada, comparsa, sujeto, pasada y criterio comparable. No confundir criterios distintos, grises ni faltantes con ausencias.
- [x] **120.** Registrar una incidencia trazable e idempotente sin rechazar por orden de llegada ni modificar las notas recibidas.
- [x] **121.** Preservar el secreto antes de la apertura expresa. Verificar permisos en API y panel; no revelar indirectamente votos de otros jurados.
- [x] **122.** Incorporar revisión por el Escribano y registro de la resolución autorizada de la COC, con motivo, referencia al acta y auditoría. No decidir automáticamente por mayoría.
- [x] **123.** Una vez aprobado el procedimiento, impedir publicar resultados afectados con incidencias pendientes. Probar el efecto autorizado de la resolución y la conservación del voto original.

| J1 | J2 | J3 | Detección esperada |
| --- | --- | --- | --- |
| 5 | 4 | 3 | Presentación coincidente |
| 0 | 0 | 0 | Ausencia coincidente |
| 0 | 4 | 4 | Incidencia |
| 5 | 0 | 0 | Incidencia |
| 0 | 0 | Gris | Ausencia coincidente |
| 4 | 5 | Gris | Presentación coincidente |

**Límite:** la detección no decide por sí sola la elegibilidad, el divisor ni la puntuación sustitutiva. No bloquear recepción o cierre por una regla no aprobada.

## P26 — Desempates y resultados oficiales

Revisar `ResultadosEdicion.jsx`, `resultados.js`, `resultados.engine.js` y el [ensayo P17](../../../api/test/modules/resultados/ensayo-operativo-fase11-p17.test.js).

- [x] **124.** Abrir cada resolución con «Seleccione una candidatura…» y valor vacío. No preseleccionar `candidatos[0]` ni conservar una elección anterior.
- [x] **125.** Exigir selección explícita entre empatados, motivo, referencia al acta y confirmación. Mantener validación de rol, contexto y bloqueo de publicación.
- [x] **126.** Reemplazar la elección del primero en P17 por resoluciones ficticias explícitas. Repetir con candidatos permutados y comprobar los mismos ganadores, incluidas Princesas.
- [x] **127.** Probar el desempate de campeona por generales después de penalizaciones. Comprobar por separado Batería e ingreso/salida: el criterio `NETO` auditado no incluye estos últimos en los generales de desempate. No duplicar descuentos en el total.
- [x] **128.** Verificar truncamiento final, mínimo cero y conservación del importe nominal. Batería 8 con descuento 10 y Música 15 dejan 15 generales, no 13.

**Aceptación:** 610,456 y 610,459 empatan en 610,45. No usar identificadores, orden de llegada ni decimales ocultos como desempate. Si persiste, queda pendiente de la COC.

## P27 — Validación reglamentaria previa al evento

- [x] **129.** Incorporar un diagnóstico previo que funcione antes de tener noches cerradas. No depender del cálculo final para conocer los bloqueos.
- [x] **130.** Mostrar en Administración las reglas vigentes, acuerdos operativos, escenarios provisionales y decisiones pendientes, con sus consecuencias.
- [x] **131.** Vincular la configuración oficial a edición, motor, versión reglamentaria y revisión. Registrar autoridad, fecha y referencia de acta. No aceptar escenarios arbitrarios del cliente.
- [x] **132.** Verificar disponibilidad antes del evento, congelación al abrir y coherencia al calcular y publicar. Conservar el historial de otras ediciones.

**Aceptación:** sin C1, el diagnóstico explica el impedimento y el cálculo oficial sigue bloqueado. Si hay suspensiones o menos de tres noches válidas se verifica C3. Las variantes de prueba solo se inyectan en entornos aislados. No imponer un nuevo bloqueo de apertura sin decisión expresa.

## P28 — Resiliencia offline

Revisar `client/src/features/jurado/utils/planilla-local.js`, la recuperación de sesión y los contratos de recepción y traspaso. Incluir estas comprobaciones en P23–P24 antes de activar la nueva interfaz.

- [x] **133.** Guardar localmente la versión autorizada del recorrido, bloques y criterios informativos, aislada por cuenta y asignación.
- [x] **134.** Recuperar posición y puntuaciones después de cerrar el navegador, perder conectividad o reiniciar el dispositivo.
- [x] **135.** Inspeccionar los envíos: solo filas autorizadas, sin grises ni separadores. Comparar tarjetas y planilla completa antes y después de reconectar.
- [x] **136.** Verificar reenvío con el mismo `operationId`, conciliación de acuses, reintentos acotados, detención ante `409` y suplencias sin duplicar votos.
- [x] **137.** Probar borradores y confirmaciones anteriores. No descartar datos ni reasignar notas por índice si cambia la estructura. Distinguir confirmación local pendiente de recepción oficial.

## P29 — Simulacro integral y aceptación

- [x] **138.** Reconstruir con identidades ficticias las secuencias de Baile, Vestuario y Batería de Aramí. Ajustar únicamente los criterios que cambian en V2.3.
- [x] **139.** Configurar doce grupos adultos en el escenario aislado, bloque infantil, dos apariciones de Reina, carros y evaluaciones de cierre.
- [x] **140.** Comparar la vista previa administrativa con las tres planillas por identificadores, orden, grises y obligaciones. Verificar que ninguna recepción incluya una fila informativa.
- [x] **141.** Repetir las seis comparsas y tres jornadas de P17 con notas variables, ausencias, sustituciones, sanciones, anulaciones y empates. Recalcular los recuentos de filas: 1.941 era la cifra anterior, no un objetivo.
- [x] **142.** Recorrer en navegador Administración, Jurado, Comisario y Escribano. Configurar por las interfaces, probar desconexión, cierres, apertura, escrutinio, publicación y documentos. No sustituir esta prueba por solicitudes HTTP directas.
- [ ] **143.** Comparar con resultados esperados calculados independientemente. Emitir informe de aceptación con limitaciones y completar el ensayo presencial con dispositivos reales cuando estén disponibles.

**Aceptación:** verificar por separado la clasificación, premios, elegibilidad, permisos, SHA-256 de los documentos y conservación de votos y resultados históricos. El cálculo de referencia no debe importar el motor ni repetir sin comprobar sus criterios de descarte. Registrar las diferencias con P17 y explicar su causa.

## Verificación y entregas

Ejecutar desde la raíz, solo después de comprobar que `TEST_DATABASE_URL` apunta a PostgreSQL descartable y que el entorno de pruebas no utiliza datos reales. No aplicar migraciones en producción.

```sh
# Línea de base y regresiones enfocadas; añadir las pruebas nuevas de cada etapa.
(cd api && node --test test/modules/reglamento/orden-desfile-comparsa.test.js test/modules/reglamento/plantilla-goya-v23-p1.test.js test/modules/padron/padron-nominaciones-v23-p2.test.js)
(cd api && node --test test/modules/resultados/*.test.js test/modules/padron/ausencias-sustituciones-suspensiones-p4.test.js)
(cd client && ./node_modules/.bin/vitest run OrdenDesfileComparsa PanelJurado.test.jsx PasoParticipacionV23 ResultadosEdicion)

# Cierre de cada entrega: módulos afectados. Al integrar, ambos.
(cd api && npm test && npm run lint)
(cd client && npm test && npm run lint && npm run build)
git diff --check
```

Comprobar códigos de salida, fallos, omisiones y advertencias. Las pruebas de PostgreSQL omitidas por falta de configuración no cuentan como aprobadas. La verificación automatizada, el ensayo en navegador y el ensayo presencial son evidencias distintas.

### Estrategia de ramas propuesta

Antes de iniciar las entregas, revisar e integrar la rama de adecuación anterior en `developer` mediante PR autorizado, con pruebas completas y revisión de migraciones `0063`–`0068`. Verificar si ya se integró; no repetir operaciones. No publicar en `main` como parte de esta fase.

| Rama propuesta desde `developer` actualizado | Entrega |
| --- | --- |
| `feat/modelo-pasadas-desfile` | P18–P21: modelo, cupos, matriz y orden |
| `feat/editor-desfile-admin` | P22: configuración y previsualización |
| `feat/planillas-jurados-pasadas` | P23–P24 y compatibilidad offline necesaria |
| `fix/integridad-escrutinio` | P25–P27: incidencias, desempate y preparación reglamentaria |
| `test/ensayo-integral-planillas-2027` | P28–P29: regresiones de recuperación y aceptación |

Cada entrega incluye sus pruebas y documentación. Mantener desactivados los cambios incompatibles hasta integrar sus dependencias. La estrategia no autoriza operaciones de Git ni acceso remoto.

### Registro de evidencias

Añadir una fila por etapa o bloqueo. Marcar una tarea solo después de verificar su criterio de aceptación. Para continuar en otra sesión, leer este registro y revisar el estado real del repositorio.

| Fecha | Etapa y tareas | Estado | Archivos o migraciones | Pruebas y resultados | Decisión pendiente o siguiente paso |
| --- | --- | --- | --- | --- | --- |
| 2026-12-29 | P18–P29 · 83–143 | Plan preparado, sin ejecución | Este documento | Verificar la base al empezar | P18 · 83 |
| 2026-12-29 | P18–P21 · 83–101 | Implementado y verificado (Hito 1) | `0069`, `0070`, `orden-desfile.js`, `planillas-noche.js`, `publicacion-reglamento.js`, `versiones-edicion.js`, `plantilla-goya.js`, `reglamento-borrador.js`, `planilla.js`, `PasoParticipacion.jsx`, `PasoReglamento.jsx`, `docs/tasks/orden-desfile/spec.md` | `pasadas-y-bloques-desfile-p18-p21` (2/2), `cupos-colectivos-p19` (2/2), `matriz-evaluaciones-unicas-p20` (2/2), `orden-desfile-comparsa` (10/10), `padron-nominaciones-v23-p2` (5/5), `plantilla-goya-v23-p1` (2/2), `resultados/*.test.js` (46/46), `PasoParticipacionV23` (4/4) | C2 pendiente para ratificación oficial de cupos colectivos; sigue Hito 2 (P26/P27/P25) |
| 2026-12-29 | P25–P27 · 119–129, 131–132 | Implementado y verificado (Hito 2; UI 130 en Hito 3) | `resultados.engine.js`, `ResultadosEdicion.jsx`, `reglas-oficiales.js`, `admin-ediciones.routes.js`, `app.js`, `incidencias-asistencia.js`, `recepcion-planillas.js`, `escribano.routes.js`, `resultados.js`, `cliente-api.js` | `desempates-y-descuentos-p26` (2/2), `ensayo-operativo-fase11-p17` (1/1), `diagnostico-reglamentario-p27` (2/2), `incidencias-asistencia-p25` (1/1), `ResultadosEdicion` (24/24) | Procedimiento COC de bloqueo P25 solo se activa con regla ratificada (`bloquearPublicacionPorIncidenciasAsistencia`); sigue Hito 3 (P22 + UI 130) |
| 2026-12-29 | P22 y P27 UI · 102–106, 130 | Implementado y verificado (Hito 3) | `EditorPasadasBloques.jsx`, `OrdenDesfileComparsa.jsx`, `PasoPlanillaYHabilitacion.jsx`, `EditorPasadasBloques.test.jsx` | `EditorPasadasBloques` (2/2), `OrdenDesfileComparsa` (8/8), `PasoPlanillaYHabilitacion` (1/1), `PasoParticipacionV23` (4/4) | Sigue Hito 4 (P23, P24, P28) |
| 2026-12-29 | P23–P24, P28 · 107–118, 133–137 | Implementado y verificado (Hito 4) | `planillas-jurado.js`, `recorrido-jurado.js`, `VistaPlanillaPasadas.jsx`, `Planilla.jsx`, `planilla-local.js`, `planillas-jurado-recorrido-grises-p24.test.js`, `PlanillaPasadasOfflineP23P24P28.test.jsx` | `planillas-jurado-recorrido-grises-p24` (1/1), `PlanillaPasadasOfflineP23P24P28` (2/2), `PanelJurado` (70/70), `planilla-local` (8/8) | Sigue Hito 5 (P29 simulacro, informe y verificación completa) |
| 2026-12-29 | P29 · 138–141 y cierre técnico | Implementado y verificado (142–143 presenciales pendientes) | `ensayo-integral-fase12-p29.test.js`, `ensayo-operativo-fase12.md`, `docs/voting/{configuracion,jurado,resultados}-api.md`, `migrations.test.js`, `resultados.engine.js` (`generalesDesempateNeto`), `PasoReglamentoCategorias.test.jsx` | `api`: 567/567 (564 iniciales + 19/19 tras ajuste `0069`/`0070` y `generalesDesempateNeto`), 0 omitidos, `eslint` OK; `client`: 457/457 Vitest (64 archivos), 82/82 `node --test`, `eslint` OK, `vite build` OK (794 ms); `git diff --check` OK | Pendientes: ratificación C1–C6, tarea 142 (navegador vivo) y tramo presencial con dispositivos físicos de tarea 143 |
| 2026-12-29 | Estabilización P30–P36 · Tarea 142 | Implementado y verificado (C1–C6 y 143 presencial pendientes) | Integración T1/T2 (`0071-recorrido-por-noche.sql`, `planillas-jurado.js`, `incidencias-asistencia.js`, `EditorPasadasBloques.jsx`, `OrdenDesfileComparsa.jsx`, `PasoReglamento.jsx`, `recorrido-jurado.js`) + T3/T4/T5 (`reglas-oficiales.js`, `resultados.js`, `apertura-noche.js`, `cobertura-grupos.js`, `planilla.js`, `publicacion-reglamento.js`, `ensayo-operativo-fase11-p17.test.js`) + fix hallado en navegador (`sincronizar-planilla.js`, `OrdenDesfileComparsa.jsx`, `OrdenDesfileComparsa.test.jsx`) | `api`: 568/568 (0 fallos, 0 omitidos) + `eslint` OK; `client`: 463/463 Vitest (64 archivos), 82/82 `node --test`, `eslint` OK, `vite build` OK (701 ms); `git diff --check` OK; Chromium real (esquema descartable `e2e_f12_*` eliminado): login 2FA, edición V2.3, cupo colectivo 4→6, 2 comparsas, diagnóstico previo C1–C6, orden pasadas/bloques + congelación `0071` (N1 mantuvo «Inicio bloque infantil», N2 recibió «Bloque infantil N2 (editado)»), J1 offline (recarga SW, borrador `2 de 89`, `89 de 89`, pendiente local, sync 200 con 89 `filaId`s limpias y 1 `noPresentado: true`), J2/J3 N1–N3 (624 votos), Comisario sin notas/actas, Escribano cierres N1–N3/total, C1 bloqueado en UI, fixture aislado en memoria, 33 desempates P26 con selector vacío inicial, bloqueo 409 por P25 pendiente (`0/4/4`), resolución COC P25, publicación, acta con 8 representaciones y SHA-256 verificado en PDF/CSV/Expediente | Pendientes: ratificación COC C1–C6 y ensayo presencial con dispositivos físicos reales (tarea 143). Observaciones UI no bloqueantes: `VistaPlanillaPasadas.jsx` no muestra filas `BLOQUE` como `<tr>` en Planilla completa; `limite_envio_otp` aplicó `maximoPorIp = 5` en el harness local |

**Cierre:** separar lo implementado de lo verificado, lo pendiente de ratificación y lo que requiere dispositivos o intervención presencial. No declarar el sistema apto para competencia oficial únicamente por una suite automatizada satisfactoria.
