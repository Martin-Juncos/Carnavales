# P1 · Plantilla y planillas por especialidad

Completado (4/4 pasos verificados) · [Plan](../plan-adecuacion-2027.md) · `plantilla-goya.js`, `planillas-jurado.js`, `consulta-jurado.js` y PWA.

- [x] 05. Contrastar cada asignación con las siete tablas de generales.
- [x] 06. Mover J2 de Puesta en escena a Grupos en la plantilla nueva.
- [x] 07. Conservar J3 en Presentador, Reina y Rey del Carnaval; excluirlo de infantiles.
- [x] 08. Verificar criterios, escala y campos asignados con y sin conexión.

Aceptación: 60/60/60, Coreografía 20/10/0 y 11 infantiles sin aporte.
Intercambiar Grupos y Puesta en escena debe fallar aunque los totales coincidan.

## Evidencia de verificación

- `api/src/modules/reglamento/plantilla-goya.js`: `CATALOGO_GOYA_V2_3`, `MATRIZ_GENERALES_V2_3` y `contrastarMatrizPlantillaV23(filas)` (detecta intercambios entre `evolucion_de_grupos` y `puesta_en_escena`), manteniendo intacto `CATALOGO_GOYA` (`GOYA_PROYECTO_2027_V1`).
- `api/src/modules/votacion/planillas-jurado.js` y `consulta-jurado.js`: incluyen `escala`, `especialidadesAsignadas` y `especialidades` por rubro.
- Cliente: `PasoReglamento.jsx` ofrece **Plantilla Goya 2027 V2.3** en ediciones `GOYA_2027_V2_3`; `ReglamentoJurado` y `Planilla` muestran escala (`1 a 5 · 0 = No se presentó`), especialidades y criterios tanto en línea como offline desde `carnavales-cache-offline`.
- Nota de compatibilidad: los 11 aleatorios mantienen `sumaAComparsa: false` en BD por restricción `0055` hasta resolver su aporte en P3.
- Pruebas enfocadas P1 API (`plantilla-goya-v23-p1.test.js`, `plantilla-goya.test.js`, `consulta-jurado.test.js`): 17/17 OK, 0 omitidas.
- Pruebas enfocadas cliente (`PasoReglamentoPlantilla.test.jsx`, `SeccionesJurado.test.jsx`, `PanelJurado.test.jsx`): 79/79 OK.
- Regresión completa API: 518/518 OK, 0 omitidas; ESLint 0 errores / 0 advertencias.
- Regresión completa cliente: Vitest 56/56 archivos (428/428 OK), `node:test` 82/82 OK; ESLint 0 errores / 0 advertencias.
