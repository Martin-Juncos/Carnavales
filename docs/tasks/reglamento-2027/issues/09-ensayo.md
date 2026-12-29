# P8 · Ensayo integral y aceptación

**Completado técnicamente (4/4; C1–C6 y pruebas físicas pre-evento pendientes para certificación oficial)** · [Plan](../plan-adecuacion-2027.md) · `api/test/modules/resultados/ensayo-integral-goya-2027-v23-p8.test.js` y `api/src/modules/actas/acta-contenido.js`.

- [x] 37. Preparar tres noches ficticias y resultados esperados calculados fuera del motor (Aramí, Aymará y Porambá con 3 especialidades J1/J2/J3, 2 carros por comparsa = 72 nocturno, reutilización de Coreografía = 9, `mejor_grupo` independiente como `ALEATORIO`, `reina_del_carnaval` por 3 jurados, `reina_infantil` J1+J2 sin aporte, sustitución supervisada y `0` «No se presentó»).
- [x] 38. Ensayar desconexión, reenvío idempotente y bloqueo de cierre por faltantes (reenvío `200`, conflicto `409` al alterar nota, cierre de Noche 1 bloqueado `409 planillas_pendientes` hasta recibir J3, Comisario idempotente con `DIMENSIONES` y `403` en rutas ajenas).
- [x] 39. Contrastar clasificación, premios, sanciones, copias y auditoría con los parciales (contraste exacto con aritmética independiente: Aramí `228,16`, Aymará `228,16` con empate exacto en generales netos `219`, Porambá `213,00` con `40` min = `20` pts sin tope; anulación en Aramí; `EXCESO_SHOW_BATERIA` `10:00` = `1` pt una sola vez en Aymará; resolución COC sin mutar `puntaje_recibido`; orden inverso con campeona Aramí al final; 8 representaciones verificadas por SHA-256 sin notas individuales en acta pública y reemisión v2 preservando v1).
- [x] 40. Reproducir ediciones históricas (`GOYA_2027_V1` con tope `15,00` pts sin `escenarioC1` y `GOYA_2026_V1` sin apertura de escrutinio obligatoria, ambas emitiendo `CSV` y `PDF`) sobre el esquema migrado hasta `0068`.

Hallazgo real corregido durante P8:
- `construirOrdenPremiacionInverso` ([acta-contenido.js](../../../../api/src/modules/actas/acta-contenido.js)) no consultaba `empates` resueltos al ordenar comparsas empatadas en posición `1`; ahora deja siempre a la ganadora resuelta por la COC al final de `ordenPremiacionInverso`.

Evidencia:
- API (`TEST_DATABASE_URL`, `npm run lint && npm test`): ESLint 0/0; **545/545 passed, 0 failed, 0 skipped** (incluye `ensayo-integral-goya-2027-v23-p8.test.js` 2/2).
- Cliente (`npm run lint && npm test`): ESLint 0/0; **59/59 Vitest (434/434 passed)** y **82/82 `node:test` passed**.
- **Separación de alcance:** las pruebas técnicas aprueban en PostgreSQL descartable; la certificación oficial para el evento requiere ratificar por escrito **C1–C6** y completar las pruebas físicas en campo (dispositivos Android/iOS, reloj oficial, sobres lacrados y entorno productivo HTTPS/Gmail) listadas en [plan-pruebas.md](../../pruebas-pre-evento/plan-pruebas.md).