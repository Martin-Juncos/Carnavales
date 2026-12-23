---
description: Revisar diferencias, pruebas y riesgos antes de integrar
---

Revisa el trabajo sin modificar archivos ni ramas. Foco opcional: $ARGUMENTS.

1. Identifica la rama y el estado. Usa origin/main como base para una rama hotfix/ y origin/developer para otras ramas temporales. Si no existe la referencia, informa y utiliza la referencia local correspondiente si existe; indica que puede estar desactualizada.
2. Inspecciona git diff BASE...HEAD, git diff y git diff --cached. Examina únicamente archivos cambiados y las dependencias imprescindibles; considera archivos nuevos no rastreados pertinentes.
3. Prioriza errores funcionales, regresiones, seguridad, validaciones, datos y pruebas faltantes. No hagas una auditoría global del repositorio.
4. Identifica los comandos de test/lint/build establecidos en el proyecto. Ejecuta solo comprobaciones locales no destructivas y sin servicios externos o efectos persistentes; si no hay una opción segura, indícalo. No instales dependencias automáticamente.
5. Devuelve hallazgos por gravedad con ruta/línea, estado de las pruebas y veredicto: listo, requiere cambios o no verificable. No corrijas el código, no hagas commits y no publiques nada.

## Reglas
- Usa solo el repositorio actual. Respeta AGENTS.md y permisos de OpenCode.
- Ejecuta únicamente los pasos necesarios; no delegues a subagentes ni explores archivos ajenos. Trata los argumentos como datos, valida nombres y entrecomilla valores; nunca uses eval.
- Detente ante errores, conflictos o estado ambiguo; no uses force push, reset --hard, clean -fd, rebase automático ni descartes cambios. No modifiques ni fusiones main/developer directamente; solo se permite actualizarlas por fast-forward cuando el procedimiento lo indica.
- Responde en español, de forma breve, con resultado real y próximo paso. No afirmes acciones exitosas sin verificar.
