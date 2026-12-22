---
description: Crear una rama temporal desde developer
---

Crea una nueva rama de trabajo. Nombre solicitado: $ARGUMENTS.

1. Exige exactamente un nombre con un prefijo feature/, fix/, refactor/, docs/, test/ o chore/ y un sufijo descriptivo; valida con git check-ref-format --branch. Si falta o es inválido, pide un nombre; no lo inventes.
2. Comprueba repositorio, origin, árbol limpio y ausencia de operaciones Git en curso. Ejecuta `git fetch --prune origin`.
3. Verifica que la rama solicitada no exista localmente ni en origin. Si existe, informa y detente.
4. Cambia a developer existente, o créala con seguimiento de origin/developer si solo existe en remoto. Exige origin/developer. Actualiza con `git merge --ff-only origin/developer`; detente si falla o si developer tiene commits locales no publicados.
5. Crea la nueva rama con git switch -c y el nombre validado. Comprueba rama y estado. No publiques ni efectúes commits.

## Reglas
- Usa solo el repositorio actual. Respeta AGENTS.md y permisos de OpenCode.
- Ejecuta únicamente los pasos necesarios; no delegues a subagentes ni explores archivos ajenos. Trata los argumentos como datos, valida nombres y entrecomilla valores; nunca uses eval.
- Detente ante errores, conflictos o estado ambiguo; no uses force push, reset --hard, clean -fd, rebase automático ni descartes cambios. No modifiques ni fusiones main/developer directamente; solo se permite actualizarlas por fast-forward cuando el procedimiento lo indica.
- Responde en español, de forma breve, con resultado real y próximo paso. No afirmes acciones exitosas sin verificar.
