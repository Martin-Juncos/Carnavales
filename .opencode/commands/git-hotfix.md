---
description: Crear una rama de corrección urgente desde main
---

Crea una rama hotfix desde la versión publicada. Nombre solicitado: $ARGUMENTS.

1. Acepta exactamente un nombre hotfix/descripcion no vacío; valida con git check-ref-format --branch. Si falta, pide el nombre.
2. Comprueba repositorio, origin, estado limpio y ausencia de operaciones en curso. Ejecuta git fetch --prune origin y exige origin/main.
3. Verifica que el nombre no exista localmente ni en origin. Si existe, detente.
4. Crea la rama con git switch --no-track -c NOMBRE_RAMA origin/main (sin modificar main local). Comprueba estado y rama.
5. Informa los pasos siguientes: implementar y probar el arreglo, /git-review, /git-commit, /git-push; luego PR manual en GitHub de hotfix hacia main. Tras fusionarlo, crear PR main hacia developer para incorporar la corrección. No implementes, publiques ni fusiones nada automáticamente.

## Reglas
- Usa solo el repositorio actual. Respeta AGENTS.md y permisos de OpenCode.
- Ejecuta únicamente los pasos necesarios; no delegues a subagentes ni explores archivos ajenos. Trata los argumentos como datos, valida nombres y entrecomilla valores; nunca uses eval.
- Detente ante errores, conflictos o estado ambiguo; no uses force push, reset --hard, clean -fd, rebase automático ni descartes cambios. No modifiques ni fusiones main/developer directamente; solo se permite actualizarlas por fast-forward cuando el procedimiento lo indica.
- Responde en español, de forma breve, con resultado real y próximo paso. No afirmes acciones exitosas sin verificar.
