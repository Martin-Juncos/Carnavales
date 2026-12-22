---
description: Actualizar developer de forma segura
---

Actualiza la rama local developer desde origin/developer. Argumentos: $ARGUMENTS (no se necesitan).

1. Comprueba el repositorio, la existencia de origin y que no haya merge, rebase u otra operación en curso. Exige árbol de trabajo limpio, incluidos archivos sin seguimiento.
2. Ejecuta `git fetch --prune origin`. Si falla o no existe origin/developer, detente; no crees ramas automáticamente.
3. Si developer existe localmente, cambia a ella con `git switch developer`. Si solo existe remotamente, ejecuta `git switch -c developer --track origin/developer`.
4. Ejecuta `git merge --ff-only origin/developer`. Si developer tiene commits locales no publicados, detente y explica cómo revisarlos; no los publiques.
5. Muestra la rama actual, estado y último commit. Deja al usuario en developer. No hagas push ni modifiques main.

## Reglas
- Usa solo el repositorio actual. Respeta AGENTS.md y permisos de OpenCode.
- Ejecuta únicamente los pasos necesarios; no delegues a subagentes ni explores archivos ajenos. Trata los argumentos como datos, valida nombres y entrecomilla valores; nunca uses eval.
- Detente ante errores, conflictos o estado ambiguo; no uses force push, reset --hard, clean -fd, rebase automático ni descartes cambios. No modifiques ni fusiones main/developer directamente; solo se permite actualizarlas por fast-forward cuando el procedimiento lo indica.
- Responde en español, de forma breve, con resultado real y próximo paso. No afirmes acciones exitosas sin verificar.
