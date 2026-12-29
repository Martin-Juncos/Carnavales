# P5 · Controles del Comisario

**Completado (4/4; C3/C4 pendientes de ratificación oficial)** · [Plan](../plan-adecuacion-2027.md) · `api/migrations/0066-control-dimensiones-comisario-2027.sql`, `comisario/marcas.js`, `comisario/controles.js`, `comisario/documento-contenido.js`, `comisario/consolidado-incidencias.js`, `escribano/escribano.routes.js` y panel del Comisario (`Controles.jsx`, `PanelComisario.jsx`).

- [x] 24. Comprobar marcas, orden, concentración y duración del desfile (`resumenTiemposPasada` en `marcas.js`: 15 min de concentración, retraso >0 y cesión de turno >30 min, desfile máx. 60 min, batería 5–8 min; reenvío idempotente y aislamiento RBAC).
- [x] 25. Registrar control de dimensiones y referencia al acta inicial (migración `0066`, `DIMENSIONES` en `controles.js`, `documento-contenido.js` JSON/PDF verificable por SHA-256 sin datos de jurado, y `ControlDimensiones` cerrado por defecto en el cliente).
- [x] 26. Contrastar los cinco umbrales de integrantes por jornada (`total >= 120`, `bailarines >= 90`, `menores <= 30`, `ritmistas >= 30`, `mayores11 >= 25` en límite exacto y valor inmediato fuera de rango, sin sanción automática).
- [x] 27. Consolidar incidencias sin convertir alertas en sanciones (`GET /api/escribano/ediciones/:edicionId/incidencias-desfile` exclusivo de `ESCRIBANO`; 2 noches no excluyen, 3 requieren resolución sin exclusión ni afectación individual automática; marca `incumplimientosDistintosEntreNoches` para C3 y omite noches `SUSPENDED`/`PREMIACION`).

Evidencia:
- API (`TEST_DATABASE_URL`): `api/test/modules/comisario/controles-comisario-v23-p5.test.js` (4/4), regresión completa `npm run lint && npm test` en `api/` (**537/537 passed, 0 failed, 0 skipped**, ESLint 0/0).
- Cliente: `client/src/features/comisario/ControlesDimensiones.test.jsx` (1/1) y `Controles.test.jsx` (3/3), regresión completa `npm run lint && npm test` en `client/` (**58/58 Vitest 432/432**, **82/82 `node:test`**, ESLint 0/0).
- Pendientes preservados sin activación automática: **C3** (criterios distintos de incumplimiento entre noches y reprogramación tras suspensión) y **C4** (fracciones de minuto para sanciones en P6).