# 01: Plantilla Goya y endpoint de aplicación

**What to build:** Como Administrador, aplicar sobre una versión de reglamento
en `BORRADOR` una plantilla editable con las categorías, rubros, subrubros,
premiaciones, escala y especialidades de referencia del reglamento de Goya y
del Excel aportado, para no cargarlos uno por uno y poder revisarlos antes de
publicar.

**Blocked by:** ninguna para la implementación de la API. La decisión
reglamentaria definitiva sobre los nueve rubros «A revisar» sigue abierta y no
se resuelve aquí.

**Status:** implementado.

- [x] `POST /api/admin/ediciones/:edicionId/versiones/:versionId/plantilla-goya`
      montado en `crearRutasAdminReglamento`; exige sesión de `ADMINISTRADOR` y
      valida los UUID de ruta. El actor sale de `request.usuario.id`.
- [x] Cuerpo `{}` opcional; se ignora su contenido.
- [x] Versión no `BORRADOR` responde `409 version_no_borrador`.
- [x] Con `fuente = 'GOYA_BASE_V1'` responde `200 { aplicada: false, razon:
      "ya_aplicada", resumen }` sin escribir.
- [x] Primera aplicación sin categorías ni rubros (`409 plantilla_no_vacia` si existen):
      3 categorías, 8 rubros generales, 23 subrubros, 22 competencias con
      24 puestos y 9 rubros a revisar; escala `1..5` si faltaba;
      asociaciones con especialidades; marca de fuente y auditoría en una
      sola transacción con rollback completo ante cualquier fallo.
- [x] Resumen `{ categorias, rubrosGenerales, subrubros, premiaciones,
      adicionales, especialidades }`.
- [x] Reutiliza especialidades existentes; crea Coreografía, Vestuario y
      Música solo si la edición no tiene ninguna.
- [x] El checklist agrega `plantilla_goya_pendiente_revision` como advertencia
      no bloqueante cuando existe la categoría «A revisar».
- [x] Errores traducidos con los códigos existentes; sin SQL ni stack traces
      en la respuesta.
- [x] Sin migraciones nuevas: solo tablas y columnas existentes.
- [x] Pruebas en `api/test/modules/reglamento/plantilla-goya.test.js` con
      PostgreSQL descartable (`TEST_DATABASE_URL`).

**Notas y bloqueos heredados**

- La plantilla no fija el reglamento 2027: es datos editables en borrador.
- Los valores provisionales y las decisiones técnicas están en la
  [spec](../spec.md#decisiones-técnicas-adoptadas-por-falta-de-regla-definitiva).
- Los nombres oficiales de especialidades (`R10`) y la suerte de los nueve
  rubros a revisar siguen pendientes de decisión del responsable del proyecto.
