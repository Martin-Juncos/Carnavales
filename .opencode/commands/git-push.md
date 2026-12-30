---
description: Publicar únicamente la rama temporal actual
---

Sube los commits de la rama actual a origin. Argumentos: $ARGUMENTS (no se necesitan).

1. Comprueba rama actual, origin, estado y ausencia de operaciones en curso. Rechaza main, developer y HEAD separado. Si hay cambios sin commit, informa y detente.
2. Ejecuta git fetch origin. Comprueba si la rama remota del mismo nombre existe. Si existe, comprueba que sea ancestro de HEAD (git merge-base --is-ancestor); si no lo es, detente ante la divergencia y no modifiques el historial.
3. Revisa el resumen de commits por publicar y las rutas afectadas, buscando señales de secretos o archivos accidentales. Si hay sospechas, detente. No muestres valores de secretos.
4. Ejecuta push normal a origin de la rama actual al mismo nombre remoto (git push -u origin NOMBRE_RAMA). Nunca hagas push --all, --mirror, --tags ni force push.
5. Informa qué rama se publicó y si está sincronizada. No crees PR ni hagas merge.

## Reglas
- Usa solo el repositorio actual. Respeta AGENTS.md y permisos de OpenCode.
- Ejecuta únicamente los pasos necesarios; no delegues a subagentes ni explores archivos ajenos. Trata los argumentos como datos, valida nombres y entrecomilla valores; nunca uses eval.
- Detente ante errores, conflictos o estado ambiguo; no uses force push, reset --hard, clean -fd, rebase automático ni descartes cambios. No modifiques ni fusiones main/developer directamente; solo se permite actualizarlas por fast-forward cuando el procedimiento lo indica.
- Responde en español, de forma breve, con resultado real y próximo paso. No afirmes acciones exitosas sin verificar.
