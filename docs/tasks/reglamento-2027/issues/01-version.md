# P0 · Versión y calendario

Completado (4/4 pasos verificados) · [Plan](../plan-adecuacion-2027.md) · `ediciones`, `reglamento`, `resultados.js`, `0063-version-reglas-edicion.sql`.

- [x] 01. Identificar versión de plantilla y motor sin deducirla solo del año.
- [x] 02. Vincular la versión a la edición y congelarla con la apertura.
- [x] 03. Validar las tres jornadas competitivas en panel y API.
- [x] 04. Probar coexistencia con ediciones previas a `0062` y posteriores.

Aceptación: dos ediciones del mismo año mantienen reglas diferentes; abrir la
nueva no modifica la anterior ni exige una jornada de premiación.

## Evidencia de verificación

- Migración nueva: `api/migrations/0063-version-reglas-edicion.sql` (sin modificar `0001`–`0062`).
- Módulo compartido: `api/src/shared/version-reglas.js` y `client/src/shared/version-reglas.js`.
- Bloqueo explícito de cálculo prematuro en `GOYA_2027_V2_3`: `409 motor_no_habilitado` (hasta P3).
- Pruebas P0: `api/test/modules/ediciones/version-reglas-p0.test.js` (4/4 OK), `api/test/migrations/migrations.test.js` y `api/test/modules/escribano/cierre-total.test.js` (16/16 OK).
- Regresión API completa: 514/516 pasaron en la corrida inicial; las 2 restantes (`migrations.test.js` y `cierre-total.test.js`) se actualizaron para incluir `0063` y `versionMotor`/`versionPlantilla` y pasaron 16/16 con 0 omitidas.
- Cliente: ESLint limpio (0 errores, 0 advertencias), Vitest 55/55 archivos (425/425 pruebas) y `node:test` 82/82 OK.
