# P3 · Motor de escrutinio

**Completado en motor y pruebas aisladas (6/6)** · [Plan](../plan-adecuacion-2027.md) · `resultados.engine.js`,
`resultados.js` y `api/test/modules/resultados/motor-2027-v23-p3.test.js`.

- [x] 14. Probar y seleccionar el carro completo de mayor total por noche.
- [x] 15. Reutilizar Comisión y las notas del mejor grupo sin segunda carga.
- [x] 16. Promediar por jurados asignados; incluir aleatorios y excluir premios sin aporte.
- [x] 17. Ensayar selección nocturna y acumulación con datos independientes de la simulación.
- [x] 18. Separar parciales, descuentos y total truncado antes de ordenar.
- [x] 19. Desempatar la primera posición por generales y bloquear proclamación si persiste.

Aceptación verificada con cálculos independientes (`motor-2027-v23-p3.test.js`):
carros `72` (vs `62` en D24), Grupos `9`, máximo nocturno `180`, individuales `110`,
`5/5/5` y `5/5` equivalentes (`5`), truncamiento exacto `BigInt` sin redondear
(`610,456` y `610,459` -> `610,45`; escenario real `104,4555…` y `104,4583…` ->
`104,45`), desempate de 1ª posición por generales y bloqueo `409 empates_pendientes`
si persiste. `GOYA_2026_V1` y `GOYA_2027_V1` conservan sus resultados intactos.

**Pendiente de ratificación oficial (C1 y C4):** `650`, `MEJOR_POR_NOCHE` y
`PROMEDIO_NOCHES` no se fijan como constante ni default implícito; la API bloquea
`GOYA_2027_V2_3` con `409 motor_no_habilitado` si no se envía `escenarioC1`
explícitamente. `criterioDesempateGenerales` admite `"NETO"`/`"BRUTO"` (C4).
