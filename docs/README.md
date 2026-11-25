# Documentación del proyecto

La documentación cumple tres propósitos distintos: enseñar a usar el sistema,
explicar los contratos que debe respetar el código y conservar las decisiones
que llevaron al diseño actual. Separarlos evita tratar una propuesta antigua
como si fuera una regla vigente.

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

El sistema implementa configuración, autenticación, votación con guardado local,
recepción oficial, suplencias, cierres, penalizaciones, cálculo de resultados,
resolución manual de empates y publicación. Las actas oficiales PDF/CSV con
SHA-256 todavía están pendientes. Las decisiones reglamentarias abiertas se
mantienen en su registro: no quedan resueltas por aparecer una implementación.

Los nombres de etapas, como P5 o P6C, se conservan en los documentos técnicos para
relacionarlos con su historial. No hace falta conocerlos para usar el sistema ni
para comprender su arquitectura general.

## Vigente: cómo usar y mantener el sistema

- [Guía de uso](user-guide.md): acceso y operación para Administración, Jurado y Escribano. Empieza aquí.
- [Autenticación y cuentas](authentication/README.md): estado, contratos y esquema.
- **API de votación:** [configuración y apertura](voting/configuracion-api.md),
  [asignaciones y suplencias](voting/asignaciones-api.md),
  [planilla y recepción del Jurado](voting/jurado-api.md),
  [cierre de noche](voting/cierre-noche-api.md),
  [cierre total de la votación](voting/cierre-total-api.md),
  [penalizaciones digitales](voting/penalizaciones-api.md) y
  [resultados y publicación](voting/resultados-api.md).
- [Reglas generales del repositorio](../AGENTS.md): integridad, seguridad y auditoría.

## Pendiente: decisiones antes de implementar

- [Registro de decisiones](voting/decision-questions.md): distingue reglas
  confirmadas de preguntas abiertas, como el reglamento definitivo 2027, las
  impugnaciones y los formatos de importación asistida.
- [Reglamento 2027](voting/feat-reglamento-2027-pendiente.md): trabajo diferido hasta contar con el reglamento actualizado.
- [Seguimiento de tareas](../.scratch/README.md): estado por funcionalidad
  y enlaces a los tickets originales. No es una referencia de la API.

## Histórico: consultar solo para entender el origen de una decisión

Estos documentos se conservan como antecedentes. No describen por sí solos el
comportamiento vigente ni autorizan nuevas reglas o migraciones.

- [Planilla, recepción y cierres](voting/planilla-voto-diseno-propuesto.md): diseño de P1–P5 y registro de decisiones.
- [Flujo de creación del evento](voting/flujo-creacion-evento.md): propuesta de asistente administrativo.
- [Modelo conceptual](voting/database-design.md), [plan de trabajo de base de datos](voting/event-database-plan.md)
  y [diseño físico del evento](voting/diseno-fisico-evento.md).
- [Diseño físico inicial de asignaciones](voting/asignaciones-jurado-diseno.md): alcance de la migración `0007`, anterior a las suplencias.
