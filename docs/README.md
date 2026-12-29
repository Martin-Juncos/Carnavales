# Documentación del proyecto

La documentación cumple tres propósitos distintos: enseñar a usar el sistema,
explicar los contratos que debe respetar el código y conservar las decisiones
que llevaron al diseño actual. Separarlos evita tratar una propuesta antigua
como si fuera una regla vigente.

## Organización

- `authentication/`: contratos y documentación de autenticación.
- `voting/`: contratos, diseños y decisiones de votación.
- `tasks/`: tareas y specs por funcionalidad, con sus issues y antecedentes.
- `agents/`: convenciones de trabajo para agentes.
- `user-guide.md`: guía de operación por rol.

El [índice de tareas](tasks/README.md) reúne el seguimiento del proyecto.
Las convenciones para registrar trabajo están en [el tracker](agents/issue-tracker.md).

## Por dónde empezar

Si te incorporás al desarrollo, empezá por el [README principal](../README.md).
Después leé la organización de la [API](../api/README.md) y del
[cliente](../client/README.md). Para entender el recorrido de una persona dentro
del sistema, seguí la [guía de uso](user-guide.md).

Antes de cambiar una funcionalidad, consultá su contrato: qué recibe, qué permite,
qué devuelve y qué condiciones pueden impedir la operación. El código y las
pruebas muestran cómo se implementa; el contrato ayuda a distinguir una mejora
interna de un cambio de comportamiento.

## Alcance documentado

El sistema implementa configuración, autenticación (`0042`), votación con guardado local y PWA offline
(con actualización manual controlada, retención de caché entre pestañas y respaldo `5xx`),
recepción oficial, suplencias, cierres, penalizaciones, cálculo de resultados,
resolución manual de empates, publicación, actas individuales por jornada para
firma manuscrita (`0039`), protección reforzada de ediciones retiradas e integridad BD (`0040`–`0041`) y actas oficiales PDF/CSV de resultados con SHA-256 (`0035`).
Para 2027 en adelante (`anio >= 2027`), `0045`–`0047` y `0059`–`0061` incorporan modalidades y promedios, custodia de
PDF desde el cierre de cada jornada, [apertura expresa del escrutinio](voting/resultados-api.md),
cantidad configurable de noches puntuables y flag explícito `categoria_rubro.es_infantil`.
Desde `0062`, solo las ediciones anteriores conservan ese límite. En las nuevas
puntúan automáticamente todas las jornadas de competencia cerradas.
Las migraciones `0048`–`0058` añaden el rol `COMISARIO` (designaciones, marcas, controles, documentos PDF e
informes en cierre, con cola offline protegida entre pestañas), reportes de problema del jurado, endurecimiento de auditoría en BD, rubros individuales/infantiles
sin aporte a la comparsa, múltiples ediciones por año y orden de desfile por comparsa.
La emisión de actas no incluye firma digital ni certificación legal. Las
definiciones reglamentarias aún abiertas se mantienen en su registro: no quedan
resueltas por aparecer una implementación.

## Vigente: cómo usar y mantener el sistema

- [Guía de uso](user-guide.md): acceso y operación para Administración, Jurado, Comisario y Escribano. Empieza aquí.
- [Autenticación y cuentas](authentication/README.md): estado, contratos y esquema.
- **API de votación:** [configuración y apertura](voting/configuracion-api.md),
  [asignaciones y suplencias](voting/asignaciones-api.md),
  [planilla y recepción del Jurado](voting/jurado-api.md),
  [consulta del Comisario](voting/comisario-api.md),
  [supervisión de la jornada](voting/supervision-noche-api.md),
  [actas por jornada](voting/actas-jornada-api.md),
  [cierre de noche](voting/cierre-noche-api.md),
  [cierre total de la votación](voting/cierre-total-api.md),
  [penalizaciones digitales](voting/penalizaciones-api.md),
  [resultados y publicación](voting/resultados-api.md) y
  [actas oficiales PDF/CSV con SHA-256](voting/actas-api.md).
- [Reglas generales del repositorio](../AGENTS.md): integridad, seguridad y auditoría.
- [Glosario de dominio](../GLOSSARY.md): términos canónicos (cargo, sujeto
  evaluable, rubro, clasificación, premio).

## Mantenimiento de esta documentación

Cuando un cambio toque comportamiento documentado, actualiza en el mismo
cambio (no como tarea separada posterior):

- El contrato de API afectado en `voting/` (rutas, campos, códigos de error).
- La [guía de uso](user-guide.md) y el README del cliente si cambia una
  pantalla o un flujo visible.
- El índice de migraciones en `api/README.md` y el resumen de `MEMORY.md`
  cuando cambie el esquema.
- El estado vigente en el seguimiento de tareas (`docs/tasks/`) correspondiente.

Un documento histórico o un borrador superado se anota como tal junto a un
enlace al contrato vigente que lo reemplaza; no se reescribe silenciosamente
para que parezca describir el comportamiento actual. Esta guía cubre la
documentación; no sustituye la verificación de implementación, pruebas ni
despliegue, que siguen siendo pasos distintos.

## Pendiente: decisiones antes de implementar

- [Registro de decisiones](voting/decision-questions.md): distingue reglas
  confirmadas de preguntas abiertas, como el reglamento definitivo 2027, las
  impugnaciones y los formatos de importación asistida.
- [Diseño físico de actas oficiales (P6D)](voting/actas-diseno.md) y su
  [contrato de API](voting/actas-api.md): aprobados por el responsable del
  proyecto e implementados en la migración `0035`; ya no son borradores.
- [Diseño de actas individuales por jornada](voting/actas-jornada-diseno.md) y su
  [contrato de API](voting/actas-jornada-api.md): aprobados e implementados en la
  migración `0039`.
- Goya 2027: [V2.3 y aclaraciones](voting/goya-2027-v2-3.md), [matriz de cumplimiento](tasks/reglamento-2027/spec.md) y [plan de adecuación](tasks/reglamento-2027/plan-adecuacion-2027.md). Objetivo funcional, no contrato desplegado.
- [Seguimiento de tareas](tasks/README.md): estado por funcionalidad
  y enlaces a los tickets originales. No es una referencia de la API.

## Histórico: consultar solo para entender el origen de una decisión

Estos documentos se conservan como antecedentes. No describen por sí solos el
comportamiento vigente ni autorizan nuevas reglas o migraciones.

- [Planilla, recepción y cierres](voting/planilla-voto-diseno-propuesto.md): diseño de P1–P5 y registro de decisiones.
- [Flujo de creación del evento](voting/flujo-creacion-evento.md): propuesta de asistente administrativo.
- [Modelo conceptual](voting/database-design.md), [plan de trabajo de base de datos](tasks/configurar-edicion/historial/diseno-base-datos.md)
  y [diseño físico del evento](voting/diseno-fisico-evento.md).
- [Diseño físico inicial de asignaciones](voting/asignaciones-jurado-diseno.md): alcance de la migración `0007`, anterior a las suplencias.
