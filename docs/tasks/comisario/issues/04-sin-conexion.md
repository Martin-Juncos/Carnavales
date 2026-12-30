# 04 · Recuperación y sincronización

**Implementada; ensayo físico pendiente.** [Plan](../spec.md) · [Contrato](../../../voting/comisario-api.md) · [Guía](../../../user-guide.md).

- Preparar la jornada autenticada antes del desfile. Persistir localmente las operaciones por usuario, edición y pasada antes de mostrarlas como guardadas. Diferenciar pendiente, recibida y en conflicto.
- Reenviar en orden con el mismo UUID, reintentos acotados y reintento manual. Revalidar permisos y versión; detener ante conflicto sin sobrescribir evidencia. Aislar los datos al cambiar de usuario.
- Mostrar pendientes al preparar el informe. No presentar una copia local como documento oficial.

**Aceptación:** cortar la red durante batería, reiniciar, recuperar marcas y simular respuesta perdida después de confirmar en servidor. Verificar una sola operación y auditoría; mismo UUID con datos distintos produce conflicto. Ensayar sesión expirada y designación revocada.

## Evidencia y ensayo

- `client/src/features/comisario/PanelComisario.test.jsx`: reinicio de la aplicación con la red simulada caída tras perder un acuse durante batería; reenvío ordenado y revocación.
- `client/src/features/comisario/jornada-local.test.js`: aislamiento de cuentas, expiración, revocación, falta de espacio, reintentos, conflicto persistente, conteo, incidente y ampliación.
- `api/test/modules/comisario/acceso.test.js`: idempotencia, UUID incompatible, autorización y auditoría sobre PostgreSQL descartable.
- Pendiente en tablet: instalar la PWA, preparar una jornada de ensayo con dos comparsas, cortar la red durante batería, registrar controles y reiniciar. Verificar los tiempos, reconectar y cotejar las operaciones y la auditoría. El aviso de pendientes se muestra en la jornada; la generación de informes corresponde a la fase 05.
