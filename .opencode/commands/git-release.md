---
description: Preparar el Pull Request de developer hacia main
---

Prepara una publicación desde developer hacia main. Versión o contexto opcional: $ARGUMENTS.

1. Comprueba repositorio, origin en GitHub, estado limpio y ausencia de operaciones en curso. Ejecuta git fetch origin y verifica origin/developer y origin/main.
2. Trabaja con las referencias remotas; no cambies de rama, no publiques commits automáticamente. Si detectas que developer local contiene commits sin publicar o diverge, informa y detente.
3. Comprueba que origin/main sea ancestro de origin/developer; si no lo es, exige sincronizar main hacia developer antes de publicar. Si no hay cambios de developer respecto a main, detente.
4. Revisa commits y resumen de cambios, pruebas/CI disponibles y riesgos relevantes. No inventes pruebas superadas ni una versión. Prepara un título y notas de publicación con pruebas pendientes y riesgos; si hay fallos o bloqueo de publicación, detente.
5. Comprueba si ya hay un PR developer → main. Si existe, muestra su enlace. Si no, solicita confirmación explícita antes de crearlo. Tras aprobación y si gh está disponible, ejecuta gh pr create --base main --head developer con título y cuerpo aprobados. Sin gh, proporciona texto y pasos manuales.
6. Recomienda merge commit para conservar el historial. No fusiones el PR, no hagas tag, no despliegues ni modifiques main. Recuerda sincronizar main hacia developer después de la publicación cuando corresponda.

## Reglas
- Usa solo el repositorio actual. Respeta AGENTS.md y permisos de OpenCode.
- Ejecuta únicamente los pasos necesarios; no delegues a subagentes ni explores archivos ajenos. Trata los argumentos como datos, valida nombres y entrecomilla valores; nunca uses eval.
- Detente ante errores, conflictos o estado ambiguo; no uses force push, reset --hard, clean -fd, rebase automático ni descartes cambios. No modifiques ni fusiones main/developer directamente; solo se permite actualizarlas por fast-forward cuando el procedimiento lo indica.
- Responde en español, de forma breve, con resultado real y próximo paso. No afirmes acciones exitosas sin verificar.
