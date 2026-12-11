# Seguimiento de tareas: Markdown local

Los issues y las especificaciones de este repositorio se guardan en `docs/tasks/`.
Consulta el [estado por funcionalidad](../tasks/README.md) antes de
retomar un ticket antiguo. Los tickets no sustituyen los contratos vigentes.

## Convenciones

- Un directorio por funcionalidad: `docs/tasks/<nombre-de-funcionalidad>/`.
- `spec.md`: problema, alcance, criterios de aceptación y estado de la funcionalidad.
- `issues/01-<tarea>.md`: un archivo por tarea de implementación, numerado desde `01`.
- `historial/`: registros de etapas anteriores con decisiones y evidencia que conviene conservar.
- Registrar el estado y los enlaces de cada funcionalidad en `docs/tasks/README.md`.
- Enlazar los contratos de `docs/voting/` o `docs/authentication/` desde la spec; mantener las reglas vigentes en esos contratos y las decisiones en su registro.
- Al consolidar documentos, eliminar copias redundantes solo después de conservar sus decisiones, aprobaciones y evidencia únicas; marcar los antecedentes con un enlace a la referencia vigente.
- No inventar etiquetas de triage: este repositorio no tiene un vocabulario de triage configurado
- Agregar comentarios e historial de conversación bajo el encabezado `## Comentarios`

## Publicar y consultar

Cuando una skill indique publicar en el issue tracker, crear el archivo Markdown correspondiente dentro de `docs/tasks/<nombre-de-funcionalidad>/`.

Cuando una skill indique consultar un issue, leer el archivo referenciado.
