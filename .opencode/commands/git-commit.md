---
description: Revisar y crear un commit en la rama actual
---

Prepara un commit. Alcance o mensaje opcional: $ARGUMENTS.

1. Comprueba que estás en una rama temporal, no en main, developer ni HEAD separado, y que no hay operaciones Git en curso.
2. Revisa git status, git diff --stat, git diff --cached --stat y las diferencias pertinentes. Si hay archivos nuevos, revisa únicamente los necesarios. Identifica posibles secretos (.env, claves, tokens), artefactos generados y cambios ajenos; no leas ni muestres valores de secretos.
3. Propón archivos concretos a incluir y un mensaje Conventional Commits (feat, fix, refactor, docs, test, chore...). Si hay cambios previamente staged, consérvalos y advierte si no pertenecen al alcance o contienen datos sensibles.
4. Solicita confirmación del alcance y mensaje antes de ejecutar git add o git commit. Tras aprobar, añade solo rutas aprobadas (git add -- RUTAS), revisa git diff --cached y verifica ausencia de secretos y de cambios ajenos. Si hay dudas o algún archivo staged no aprobado, detente sin deshacerlo.
5. Ejecuta git commit -m con el mensaje aprobado, comprueba el resultado y reporta hash y estado. No hagas push ni omitas checks/hooks.

## Reglas
- Usa solo el repositorio actual. Respeta AGENTS.md y permisos de OpenCode.
- Ejecuta únicamente los pasos necesarios; no delegues a subagentes ni explores archivos ajenos. Trata los argumentos como datos, valida nombres y entrecomilla valores; nunca uses eval.
- Detente ante errores, conflictos o estado ambiguo; no uses force push, reset --hard, clean -fd, rebase automático ni descartes cambios. No modifiques ni fusiones main/developer directamente; solo se permite actualizarlas por fast-forward cuando el procedimiento lo indica.
- Responde en español, de forma breve, con resultado real y próximo paso. No afirmes acciones exitosas sin verificar.
