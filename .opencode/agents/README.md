# Comandos Git para OpenCode

Flujo simplificado: main (estable), developer (integración), ramas temporales por tarea.
Pensado para trabajar en proyectos individuales y equipos pequeños, también con Gentle AI.
Los comandos son prompts de OpenCode, no scripts de terminal. Sus acciones dependen del
modelo, permisos y herramientas disponibles; las instrucciones no son un bloqueo técnico.

## Instalación global (CachyOS, Linux)

Descarga el ZIP y abre una terminal en la carpeta donde está guardado:

```bash
unzip OpenCode_Git_Commands.zip
mkdir -p ~/.config/opencode/commands
cp -n opencode-git-commands/commands/*.md ~/.config/opencode/commands/
```

cp -n evita sobrescribir comandos existentes. Si ya tienes uno con el mismo nombre,
revisa ambos archivos antes de reemplazarlo. Reinicia OpenCode y escribe /git- para verlos.
Si configuraste una ruta de configuración personalizada, usa su directorio commands/.

## Instalación solo para un proyecto

Desde la raíz del repositorio (adapta la ruta a donde descomprimiste el ZIP):

```bash
mkdir -p .opencode/commands
cp -n /RUTA/opencode-git-commands/commands/*.md .opencode/commands/
```

No necesitas instalar ambas versiones.

## Requisitos

- Git configurado, repositorio clonado y remoto origin.
- Ramas main y developer ya creadas en GitHub. Si aún no existe developer,
  créala desde main actualizado y publícala antes de usar estos comandos.
- Para crear PR desde OpenCode: GitHub CLI (gh), autenticado con gh auth login.
  Si no tienes gh, puedes crear los PR manualmente desde GitHub.
- OpenCode con permiso para usar terminal y Git. Los comandos no fuerzan un modelo,
  agente ni nivel de permisos específicos.

## Flujo diario dentro de OpenCode

| Comando | Acción |
| --- | --- |
| /git-status | Consulta estado y rama sin modificar nada. |
| /git-sync | Actualiza developer y te deja en esa rama. |
| /git-start feature/login | Crea la rama desde developer actualizado. |
| /git-review | Revisa los cambios y las pruebas. |
| /git-commit | Propone alcance y mensaje; pide confirmación antes del commit. |
| /git-push | Publica los commits de tu rama temporal. |
| /git-pr | Crea PR a developer (sin fusionarlo). |
| /git-release v1.0.0 | Prepara PR developer → main; pide confirmación para crearlo. |
| /git-hotfix hotfix/login-error | Crea una rama desde origin/main. |
| /git-cleanup feature/login | Elimina una rama integrada si es seguro y lo confirmas. |

Ejemplo:
1. /git-start feature/login (ya incluye la sincronización)
2. Implementa tu funcionalidad y ejecuta sus pruebas.
3. /git-review
4. /git-commit (aprueba los archivos y mensaje)
5. /git-push
6. /git-pr
7. Revisa el PR en GitHub y fusiónalo a developer (Squash and merge si lo prefieres).
8. /git-sync y /git-cleanup feature/login cuando corresponda.
9. Cuando developer esté listo, /git-release v1.0.0 y revisa el PR a main.
   Usa merge commit para integrar ramas permanentes y sincroniza main → developer.

Si trabajas con hotfix, después de probar, hacer commit y push, crea PR manualmente
desde la rama hotfix hacia main y luego PR main hacia developer.
Si usaste squash, /git-cleanup puede detenerse porque git no reconoce los commits
originales como ancestros: verifica el PR y los commits pendientes manualmente.

## Seguridad y consumo

- Un comando de OpenCode consume tokens; para consultas mecánicas frecuentes,
  git status, git fetch o git branch son opciones sin consumo de IA.
- Los prompts limitan el alcance, no requieren subagentes y evitan operaciones destructivas.
- /git-commit, /git-release y /git-cleanup requieren confirmaciones adicionales.
- /git-push y /git-pr ejecutan la acción solicitada si se cumplen los requisitos.
- Las fusiones quedan a cargo de la persona. Configura protección y CI en GitHub
  para evitar pushes directos a main y developer.
- No se ha ejecutado el paquete en una instalación de OpenCode ni sobre tu repositorio.
  Prueba primero en un repositorio de práctica.

Documentación oficial: https://opencode.ai/docs/commands/
