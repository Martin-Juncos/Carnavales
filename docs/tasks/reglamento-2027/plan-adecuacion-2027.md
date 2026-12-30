# Plan de adecuación · Goya 2027

**Fase 10 y Fase 11 completadas técnicamente (P0–P8 y P9–P17 verificadas sobre base descartable; ver [informe de aceptación Fase 11](ensayo-operativo-fase11.md); C1–C6 —incluido paso 48 de P10— y ensayo presencial con dispositivos físicos pendientes para certificación oficial).**
Partir de la [matriz](spec.md) y la [guía funcional](../../voting/goya-2027-v2-3.md).
P0–P8 son etapas de este plan, no las fases de revisión ni el antiguo plan P0.

| Orden y prioridad | Entrega | Pasos | Estado | Requiere |
| --- | --- | ---: | --- | --- |
| P0 · crítica | [Versión y calendario](issues/01-version.md) | 4 | **Completado** (4/4) | Identificar ediciones destinatarias |
| P1 · crítica | [Plantilla](issues/02-plantilla.md) | 4 | **Completado** (4/4) | P0 |
| P2 · alta | [Padrón y nominaciones](issues/03-padron.md) | 5 | **Completado** (5/5) | P1 (C2 pendiente de ratificación) |
| P3 · crítica | [Motor y clasificación](issues/04-motor.md) | 6 | **Completado** (6/6; C1/C4 pendientes) | P1, P2 |
| P4 · alta | [Ausencias y suspensiones](issues/05-ausencias.md) | 4 | **Completado** (4/4; C2/C3/C5 pendientes) | P2 |
| P5 · alta | [Control del Comisario](issues/06-controles.md) | 4 | **Completado** (4/4; C3/C4 pendientes) | P0, C3 |
| P6 · crítica | [Sanciones](issues/07-sanciones.md) | 4 | **Completado** (4/4; C4 pendiente) | P3, P5, C4, C5 |
| P7 · alta | [Escrutinio y copias](issues/08-escrutinio.md) | 5 | **Completado** (5/5; C5/C6 pendientes) | P3–P6, C5, C6 |
| P8 · obligatoria | [Ensayo integral](issues/09-ensayo.md) | 4 | **Completado** (4/4; C1–C6 pendientes) | P0–P7 |

Empezar por versión, plantilla y ejemplos numéricos independientes. Las C1–C6
bloquean solo las reglas afectadas. No activar una variante provisional en una
competencia real. Registrar la ratificación antes de congelar la edición.

Para cada entrega: reproducir el desvío con una prueba pública, implementar el
cambio mínimo y ejecutar la prueba enfocada y la suite del módulo (`npm test`
desde `api/` o `client/`). Probar migraciones solo en PostgreSQL descartable.
Actualizar contrato y guía del operador, adjuntar evidencia y marcar el estado
en el índice. Conservar la versión anterior y no reescribir migraciones aplicadas.
