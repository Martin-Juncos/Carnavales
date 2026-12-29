# P6 · Sanciones sobre el puntaje

Pendiente · [Plan](../plan-adecuacion-2027.md) · `penalizaciones.js`,
`PenalizacionesEscribano.jsx`, nueva migración y motor.

- [ ] 28. Sustituir el tope de `0027` para la versión nueva, preservando registros previos.
- [ ] 29. Separar tiempo para cesión de turno de minutos para descuento.
- [ ] 30. Aplicar exceso del show únicamente a Batería y alertar si dura menos de cinco minutos.
- [ ] 31. Exigir referencia al acta y auditar aplicación y anulación sin adjuntos.

Aceptación: 40 minutos descuentan 20 y obligan a ceder. Probar 30:00 y 30:59
según C4. Un show de 10 minutos descuenta 1 una sola vez; uno de 4 genera
alerta. Repetir o anular una operación no altera votos ni duplica descuentos.
