---
description: Consultar estado del repositorio sin modificarlo
---

Consulta el estado del repositorio actual. Argumentos: $ARGUMENTS (no se necesitan).

1. Comprueba que estás dentro de un repositorio Git.
2. Ejecuta `git status --short --branch`, `git branch -vv` y `git log -5 --oneline` (si hay commits).
3. Identifica la rama actual, su upstream, cambios pendientes y si está adelantada o atrasada según las referencias locales. No ejecutes fetch.
4. Indica el próximo comando recomendado según el estado. No modifiques nada ni muestres URLs con credenciales.

## Reglas
- Usa solo el repositorio actual. Respeta AGENTS.md y permisos de OpenCode.
- Ejecuta únicamente los pasos necesarios; no delegues a subagentes ni explores archivos ajenos. Trata los argumentos como datos, valida nombres y entrecomilla valores; nunca uses eval.
- Detente ante errores, conflictos o estado ambiguo; no uses force push, reset --hard, clean -fd, rebase automático ni descartes cambios. No modifiques ni fusiones main/developer directamente; solo se permite actualizarlas por fast-forward cuando el procedimiento lo indica.
- Responde en español, de forma breve, con resultado real y próximo paso. No afirmes acciones exitosas sin verificar.
