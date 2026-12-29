# Seguimiento de tareas

Punto de entrada único para tareas, especificaciones y evidencias de trabajo.
Para operar el sistema o consultar sus contratos, usa el [índice de documentación](../README.md).

## Pendiente

- [Recuperación del Jurado al reconectar](votacion-offline/issues/03-recuperacion-al-reconectar.md): pendientes la conciliación de acuses, la validación de la cuenta antes del reenvío y el aviso de traspaso sin conexión.
- [Orden de desfile antes de votar](orden-desfile/spec.md): preparación y validación implementadas; pendiente ensayo presencial con jurado.
- [Comisario de Corsos](comisario/spec.md): fases 01–06 implementadas y verificadas; [07 Custodia y ensayo general](comisario/issues/07-ensayo.md) con verificación técnica completada y pasos presenciales pendientes. Pendientes el reloj oficial, la aprobación documental y el ensayo físico.
- [Reglamento 2027](reglamento-2027/spec.md): aprobación parcial. La
  [auditoría](reglamento-2027/auditoria-proyecto-2027.md) contrasta el tramo aprobado
  con `24b349a`. Desde «Procedimiento para la puntuación del jurado» sigue en borrador.
  [Plan P0: cálculo y secreto del voto](reglamento-2027/plan-p0.md): modalidades, motor y apertura del escrutinio (`0045`–`0047`); [ensayo con carros](reglamento-2027/ensayo-2027.md). Aclarado que ningún rubro infantil aporta al total de comparsa (`R12`). Pendientes otros fijos con varios sujetos y ensayo físico de custodia.
- [Auditoría integral 2026 · Plan P3](auditoria-integral-2026/plan-p3.md): P3-A..P3-H y P4 ([verificacion-p4.md](auditoria-integral-2026/verificacion-p4.md)) completados en `fix/auditoria-integral-2026` (P3-B..P4 sin commit local aún): integridad offline del Comisario, noches puntuables configurables (`0060`), precondiciones compartidas, recuperación y reautenticación del Jurado, actualización manual de la PWA, flag `categoria_rubro.es_infantil` (`0061`), mejoras de paneles/lint 0/0, errores HTTP unificados, contratos actualizados y verificación de seguridad/PostgreSQL. Quedan pendientes la regla reglamentaria B2 (participación parcial entre noches) y el ensayo físico P5.
- [Decisiones funcionales](../voting/decision-questions.md): fuente de verdad para
  reglas abiertas y confirmadas.
- [Custodia nocturna del Escribano](escribano-custodia/spec.md): apertura de
  evento/jornada y resumen firmado de las notas al cierre de cada noche.
- La creación de una edición conserva un pendiente de verificación de extremo
  a extremo en su [ticket original](crear-edicion/issues/01-crear-consultar-edicion.md).

## Estado por funcionalidad

| Funcionalidad | Estado actual |
| --- | --- |
| [Crear edición](crear-edicion/spec.md) | Creación de una edición vacía implementada. El [ticket original](crear-edicion/issues/01-crear-consultar-edicion.md) conserva su pendiente de verificación de extremo a extremo. |
| [Configurar edición](configurar-edicion/spec.md) | Configuración, publicación y apertura implementadas dentro del [contrato vigente](../voting/configuracion-api.md). |
| [Plantilla Goya](plantilla-goya/spec.md) | [Precarga del proyecto 2027](plantilla-goya/issues/03-proyecto-2027.md) para borradores vacíos y carga unificada de participantes. Infantiles como premios individuales sin aporte a comparsa. |
| [Asignar jurados](asignaciones-jurado/spec.md) | Asignaciones y suplencias implementadas, incluido el traspaso de borradores. Consultar la [API vigente](../voting/asignaciones-api.md). |
| [Votación sin conexión](votacion-offline/spec.md) | Confirmación local y recepción oficial idempotente implementadas. No hay excepción aprobada para dispositivos que no pueden sincronizar. |
| [Cierre y resultados](cierre-resultados/spec.md) | Cierre de noche (P5), cierre total irreversible (P6A), penalizaciones digitales (P6B), cálculo/empates/publicación (P6C) y actas oficiales PDF/CSV con SHA-256 (P6D) implementados. |
| Panel administrativo | Flujo por etapas implementado; consultar la [guía vigente](../user-guide.md). |
| Retiro y eliminación de ediciones | Implementados; consultar el [contrato vigente](../voting/configuracion-api.md). |
| Estructura modular | Convenciones vigentes en [API](../../api/README.md) y [cliente](../../client/README.md). |

## Tickets y antecedentes por funcionalidad

Las specs y los tickets originales conservan el alcance y la evidencia de su
etapa. Los registros de `historial/` preservan decisiones, verificaciones y
referencias a commits; sus bloqueos de revisión y rutas antiguas describen
aquella etapa. Para retomar trabajo, contrastarlos con el contrato vigente.

- **Configuración:** [issues](configurar-edicion/issues/),
  [corrección al agregar especialidades con filas existentes](configurar-edicion/issues/08-agregar-especialidad-con-planilla.md),
  [parejas en el flujo de participantes](configurar-edicion/issues/09-parejas-por-rubro.md),
  [plan de diseño de datos](configurar-edicion/historial/diseno-base-datos.md),
  [planillas por noche](configurar-edicion/historial/planillas-por-noche.md),
  [panel de planillas](configurar-edicion/historial/planilla-noche-admin.md) y
  [especialidades vacías](configurar-edicion/historial/apertura-especialidad-vacia.md).
- **Asignaciones:** [issues](asignaciones-jurado/issues/) y
  [suplencias](asignaciones-jurado/historial/suplencias-jurado.md).
- **Votación:** [issues P1–P2](votacion-offline/issues/),
  [planilla offline P3](votacion-offline/historial/planilla-jurado-offline.md) y
  [recepción P4](votacion-offline/historial/recepcion-planilla-idempotente.md).
- **Cierre y resultados:** [cierre de noche P5](cierre-resultados/historial/cierre-noche.md),
  [cierre total P6A](cierre-resultados/historial/cierre-total-edicion.md),
  [penalizaciones P6B](cierre-resultados/historial/penalizaciones-digitales.md) y
  [resultados P6C](cierre-resultados/historial/resultados-publicacion.md).
- **Administración:** [panel por etapas](panel-admin-flujo/historial/panel-admin-flujo.md) y
  [retiro y eliminación](retiro-ediciones/historial/retiro-ediciones.md).
- **Arquitectura:** [reorganización modular](estructura-modular/historial/estructura-modular.md).

## Integraciones y verificaciones

- [Revisión de integración](revision-integracion/issues/01-validar-y-promover.md): alcance y evidencia de la promoción.
- [Actualización y sincronización de diciembre de 2026](actualizacion-2026-12/spec.md): evidencia de pruebas y límites de la actualización, sin intervención en bases existentes.

Para registrar trabajo nuevo, seguir las [convenciones del tracker](../agents/issue-tracker.md).
