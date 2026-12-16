# 02 · Cronometraje de la pasada

**Registro y cronómetros orientativos implementados.** [Plan](../spec.md) · [Contrato](../../../voting/comisario-api.md).

- Registrar presencia, horario previsto y fuente, ingreso, primer pitazo y fin de batería, salida del último integrante e interrupciones. Mantener las marcas originales aunque haya una justificación.
- Mostrar en tablet tiempo transcurrido y, con parámetros aprobados, cuenta regresiva sincronizada para ambos extremos. Reconstruir desde las marcas al reanudar la pantalla. Señalar reloj desfasado o sin sincronizar.
- Validar secuencia en servidor y detectar conflictos concurrentes. La batería está dentro del desfile: no sumar dos veces su duración.

**Aceptación:** ensayar paso de medianoche, suspensión del navegador, doble pulsación, fin anterior al inicio y discrepancia entre equipos. Una interrupción no altera por sí sola el tiempo computable.

## Evidencia y pendientes

- `api/test/modules/comisario/acceso.test.js`: medianoche, carrera de dos ingresos, reenvío, retroceso temporal, autorización, inmutabilidad, auditoría y eliminación completa.
- `client/src/features/comisario/Cronometro.test.jsx`: recuperación al reanudar, desfase simulado, conectividad, reintento y tiempos de batería y desfile.
- Pendiente ensayo en los dos extremos físicos. Acordar reloj de referencia, cuenta regresiva, límites y tratamiento de discrepancias. Confirmar el circuito de premiación si la edición ya está cerrada.
