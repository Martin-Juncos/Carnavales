# P4 · Ausencias, sustituciones y suspensiones

**Completado en API, BD y motor (4/4; C2, C3 y C5 pendientes de ratificación)** · [Plan](../plan-adecuacion-2027.md) · `0065-sustituciones-participantes-2027.sql`, `sustituciones-participante.js`, `resultados.engine.js` y `resultados.js`.

- [x] 20. Distinguir ausencia explícita, celda incompleta y atributo presentado.
- [x] 21. Registrar sustitución justificada por jornada y rubro con auditoría.
- [x] 22. Separar elegibilidad personal de aportes válidos a la comparsa.
- [x] 23. Excluir la jornada suspendida para todos sin promover otra.

Aceptación verificada (`api/test/modules/padron/ausencias-sustituciones-suspensiones-p4.test.js`, 4/4):
- Celda vacía/nula/omitida nunca se convierte en cero (`puntajes_invalidos`).
- Sustitución en Noche 2 (`DRAFT`, solo `PERSONA`) conserva intacta Noche 1,
  registra auditoría y permite supervisión única/idempotente del Escribano.
- Comparsa conserva el aporte válido de la sustitución; la titular `PERSONA`
  queda no elegible para el premio individual (sin inferir asistencia colectiva).
- Jornada `SUSPENDED` conserva sus planillas en solo lectura, impide agregar una
  4ª noche o premiación y exige `divisorNochesSuspendidasC3` explícito
  (`409 regla_pendiente_c3`) cuando no hay tres jornadas válidas.

Pendiente de ratificación: **C2** (asistencia de colectivos), **C3** (divisor y
reprogramaciones) y **C5** (sustituciones tras abrir una planilla).
