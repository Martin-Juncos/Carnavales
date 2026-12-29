# P6 · Sanciones sobre el puntaje

**Completado (4/4; C4 pendiente de ratificación oficial)** · [Plan](../plan-adecuacion-2027.md) · `api/migrations/0067-penalizaciones-goya-2027-v2-3.sql`, `escribano/penalizaciones.js`, `http/manejo-errores.js`, `resultados/resultados.engine.js` y `PenalizacionesEscribano.jsx`.

- [x] 28. Sustituir el tope de `0027` para la versión nueva (`GOYA_2027_V2_3`: 40 min = 20,00 pts sin tope en ingreso y salida), preservando íntegramente registros y tope de 15,00 pts en `GOYA_2027_V1`/`GOYA_2026_V1`.
- [x] 29. Separar tiempo real para cesión de turno (`> 1800 s`) de minutos completos para descuento (`30:00` → 15 pts, no cede; `30:59` → 15 pts, cede; `40:00` → 20 pts, cede) etiquetando `PROVISIONAL_C4_MINUTOS_COMPLETOS`.
- [x] 30. Aplicar exceso del show únicamente a Batería (10:00 = 1,00 pt descontado una sola vez en Batería sin duplicar en `descuentoGeneral` ni alterar votos) y alertar en `alertasShowBateria` / `evaluarDuracionShowBateria` cuando dura `< 5 min` sin sanción automática.
- [x] 31. Exigir `referenciaActa` obligatoria, rechazar adjuntos (`400 adjuntos_no_permitidos`) y sanciones económicas (`400 sancion_economica_no_permitida`), mantener idempotencia (`200` sin duplicar fila/auditoría) y auditoría append-only de aplicación y anulación.

Evidencia:
- API (`TEST_DATABASE_URL`): `api/test/modules/escribano/sanciones-goya-2027-v23-p6.test.js` (4/4), regresión completa `npm run lint && npm test` en `api/` (**541/541 passed, 0 failed, 0 skipped**, ESLint 0/0).
- Cliente: `client/src/features/escribano/components/PenalizacionesEscribano/PenalizacionesV23.test.jsx` (2/2) y `PenalizacionesEscribano.test.jsx` (8/8), regresión completa `npm run lint && npm test` en `client/` (**59/59 Vitest 434/434**, **82/82 `node:test`**, ESLint 0/0).
- Pendiente preservado sin activación definitiva: **C4** (ratificación de fracciones de minuto y criterio neto/bruto de desempate).