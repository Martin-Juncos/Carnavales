# 01 — Validar y sincronizar

## Estado
Validación completada; apto para integrar. La publicación y sincronización se registran en los PR de esta tarea.

## Criterios de aceptación
- Todas las pruebas de API y cliente pasan, sin omisiones de integración.
- Migración 0035 probada desde cero y sobre esquema 0034 con registros preservados.
- Build y revisión de diff correctos; dependencias auditadas.
- Guías docentes alineadas con actas P6D, configuración real y límites offline.
- main/developer y copia local terminan en el mismo commit; no se pierde trabajo ajeno.

## Evidencia verificada (2026-12-02)
- npm ci y npm audit: cero vulnerabilidades en API y cliente.
- Cliente: 183 pruebas Vitest y 47 node:test aprobadas; build aprobado.
- Servidor de demostración: 6 pruebas aprobadas en esa fecha. El simulador se retiró el 2026-12-04; el desarrollo local usa la API y PostgreSQL.
- API: 347 pruebas aprobadas, cero fallos y cero omisiones, sobre PostgreSQL 18 nuevo y descartable. Incluye instalación desde cero y prueba 0034→0035 con preservación de registros e idempotencia de la migración. El servidor temporal quedó detenido.

## Comentarios
Guías reconciliadas mediante merge de docs/general-project-guides, conservando historial y configuración vigente. Se verificaron 56 enlaces locales, bloques de código y git diff --check. No se ejecutaron migraciones en bases existentes. No se copiaron secretos al clon de revisión.
