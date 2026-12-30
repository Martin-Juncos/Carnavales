---
description: Eliminar ramas temporales integradas con confirmación
---

Limpia una única rama temporal ya integrada. Nombre solicitado: $ARGUMENTS.

1. Exige exactamente un nombre de rama temporal completo; valida con git check-ref-format --branch. Rechaza main, developer, la rama actual y cualquier rama no reconocida como temporal. No hagas limpieza masiva.
2. Comprueba repositorio, origin, árbol limpio y ninguna operación en curso. Ejecuta git fetch origin. Verifica que la rama local existe, no está abierta en otro worktree y que su tip está integrado en origin/developer (o en origin/main y origin/developer para hotfix) mediante git merge-base --is-ancestor.
3. Si el check falla, puede ser un squash merge o trabajo pendiente. Muestra el diagnóstico y detente: no uses git branch -D, no borres una rama que solo parece integrada y no supongas equivalencia de diffs.
4. Si la rama está integrada, muestra nombre, último commit y si existe remotamente. Pide confirmación para eliminar solo la rama local con git branch -d NOMBRE_RAMA. Si -d falla, informa y no fuerces.
5. No elimines ramas remotas por defecto. Si se pide explícitamente, verifica por separado que su tip actual también está integrado en la base pertinente, que la rama remota no avanzó desde la comprobación y pide confirmación adicional antes de borrar ese nombre exacto; si hay incertidumbre, usa la eliminación manual desde GitHub.

## Reglas
- Usa solo el repositorio actual. Respeta AGENTS.md y permisos de OpenCode.
- Ejecuta únicamente los pasos necesarios; no delegues a subagentes ni explores archivos ajenos. Trata los argumentos como datos, valida nombres y entrecomilla valores; nunca uses eval.
- Detente ante errores, conflictos o estado ambiguo; no uses force push, reset --hard, clean -fd, rebase automático ni descartes cambios. No modifiques ni fusiones main/developer directamente; solo se permite actualizarlas por fast-forward cuando el procedimiento lo indica.
- Responde en español, de forma breve, con resultado real y próximo paso. No afirmes acciones exitosas sin verificar.
