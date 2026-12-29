# P7 · Escrutinio, premios y copias

**Completado (5/5; C5/C6 pendientes de ratificación oficial para protocolo físico y copias externas)** · [Plan](../plan-adecuacion-2027.md) · `api/migrations/0068-resoluciones-coc-y-expediente-2027.sql`, `escribano/resoluciones-coc.js`, `resultados/resultados.js`, `actas/acta-contenido.js`, `actas/expediente-documentos.js`, `actas/actas.js` y `actas/actas-resultados.routes.js`.

- [x] 32. Verificar cierres y apertura explícita con pruebas de permisos por rol (antes de abrir, `ADMINISTRADOR` recibe `409 escrutinio_no_abierto`; `COMISARIO`/`JURADO` `403`; `PLANILLAS_CUSTODIA_PDF` exclusivo de `ESCRIBANO`).
- [x] 33. Registrar decisiones de la COC sin editar planillas originales (`resolucion_coc` append-only, idempotente, sin adjuntos, auditada y sin mutar `puntaje_recibido`).
- [x] 34. Obtener premios elegibles, Princesas derivadas y orden inverso de premiación (`GET /api/resultados/ediciones/:edicionId/premiacion`, `construirOrdenPremiacionInverso`; excluye `elegiblePremio === false`, separa infantiles y deja la campeona al final).
- [x] 35. Emitir expediente completo y documentos individuales de la misma versión (en `GOYA_2027_V2_3`: `CSV`, `PDF`, `EXPEDIENTE_PDF`, `CLASIFICACION_PDF`, `PREMIOS_PDF`, `PENALIZACIONES_PDF`, `DESGLOSE_COMPARSA_PDF` y `PLANILLAS_CUSTODIA_PDF`; V1/2026 conservan `CSV`/`PDF`).
- [x] 36. Verificar integridad, historial y protocolo de entrega auditada (SHA-256 exacto por representación, reemisión versionada sin sobrescribir bytes previos, sin notas individuales en acta pública, `validar_entrega_acta` actualizado y limpieza en `eliminar_edicion_completa`).

Evidencia:
- API (`TEST_DATABASE_URL`): `api/test/modules/actas/escrutinio-premios-copias-v23-p7.test.js` (2/2), regresión completa `npm run lint && npm test` en `api/` (**543/543 passed, 0 failed, 0 skipped**, ESLint 0/0).
- Pendiente de validación externa/ratificación: **C5/C6** (sustituciones post-apertura, destinatarios externos y protocolo físico de sobres/copias con Escribano y COC).