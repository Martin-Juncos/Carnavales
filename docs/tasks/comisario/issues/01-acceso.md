# 01 · Acceso y selección de jornada

**Alta y consulta implementadas.** [Contrato](../../../voting/comisario-api.md) · [Plan](../spec.md) · [Decisiones](../../../voting/decision-questions.md).

- Reutilizar `COMISARIO`. Conciliar la mención histórica de penalidades en `docs/authentication/flows.md` con D14 y documentar la matriz de permisos.
- Proponer `/api/comisario` con sesión, rol y designación verificados en servidor. Mostrar edición, jornada, orden oficial, comparsa y equipo de control. Diferenciar orden programado y observado.
- Identificar cada pasada por su programación, no solo por comparsa. Prever versión, `operationId`, actor de sesión, hora observada y recepción del servidor. Auditar escrituras y proteger ediciones retiradas y eliminación completa.

**Aceptación:** probar sesión ausente, otro rol, designación revocada y cruce de jornadas; el operador autorizado solo ve su contexto, sin DNI innecesarios, votos ni enlaces a planillas de jurados.

## Evidencia

- `client/src/features/admin/asignaciones/Comisarios.test.jsx`: el alta de premiación requiere confirmación explícita. La prueba de API verifica autorización, rol de destino, ayudantes, concurrencia, reenvíos y auditoría.

- `api/test/modules/comisario/acceso.test.js`: escenario descartable con designación, revocación, retiro y eliminación completa. Desde `api/`, ejecutar `npm test -- test/modules/comisario/acceso.test.js` con `TEST_DATABASE_URL`.
- `client/src/features/comisario/PanelComisario.test.jsx`: selección desde la aplicación y retiro de datos al actualizar tras perder acceso.
- Las escrituras operativas de 02–03 deberán incluir la programación, versión esperada, UUID estable y hora observada; el servidor incorporará el actor de sesión y la hora de recepción en la misma transacción que la auditoría.
