# P2 · Padrón y nominaciones

**Completado (5/5)** · [Plan](../plan-adecuacion-2027.md) · `0064-padron-colectivos-y-cupos-2027.sql`, `padron-evento.js`, `planilla.js`, `reglamento-borrador.js` y Administración.

- [x] 09. Reutilizar personas evaluadas sin pedir DNI ni nacimiento.
- [x] 10. Identificar las cuatro candidaturas de traje con `PERSONA`; leer `TRAJE` histórico.
- [x] 11. Registrar parejas y grupos por nombre y cantidad, no por integrantes ficticios.
- [x] 12. Validar límites de nominaciones en API y panel según C2.
- [x] 13. Separar candidaturas de premios derivados y controles externos.

Aceptación verificada: una pareja de dos y un grupo de cinco no exigen nómina ni
crean participantes ficticios. Una quinta postulación personal al mismo rubro
aleatorio de la comparsa o una cuarta nominación de la misma persona se rechazan
atómicamente sin altas parciales (`409 nominados_comparsa_excedidos` /
`409 nominaciones_persona_excedidas`). Se bloquea la creación de rubros de
Princesas en `GOYA_2027_V2_3` (`409 rubro_premio_derivado`). Evidencia:
`api/test/modules/padron/padron-nominaciones-v23-p2.test.js` (5/5) y
`client/src/features/admin/ediciones/PasoParticipacionV23.test.jsx` (3/3).

Pendiente de ratificación (C2): alcance de cupos para colectivos, trajes e
infantiles, asistencia de colectivos y tratamiento de candidaturas ausentes.
