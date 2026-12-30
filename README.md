# Carnavales 2027

Sistema web para organizar la competencia y registrar la evaluación de las
comparsas. Acompaña el trabajo de Administración, Jurado, Escribano y
Comisario de Corsos: desde la configuración de una edición hasta el cierre y la
publicación de resultados.

El proyecto incluye autenticación, administración, planillas con guardado local,
recepción de votos, suplencias, cierres, penalizaciones y resultados versionados.
La emisión, descarga y verificación de actas PDF/CSV con SHA-256 está implementada. Tener una funcionalidad
implementada no significa que el sistema esté desplegado ni aprobado para operar
en producción; esas verificaciones son un trabajo distinto.

## Cómo está organizado

El sistema tiene tres partes con responsabilidades diferentes:

| Parte | Responsabilidad | Tecnologías |
|---|---|---|
| Cliente | Presentar las pantallas y acompañar las acciones de la persona. | React, Vite y CSS Modules |
| API | Autenticar, autorizar y aplicar las reglas de cada operación. | Node.js, Express y Better Auth |
| Base de datos | Persistir la información y hacer cumplir las restricciones de integridad. | PostgreSQL |

El cliente vive en [client/](client/README.md) y la API en
[api/](api/README.md). Son proyectos npm separados: cada uno tiene sus dependencias,
comandos y pruebas. El desarrollo local usa la API y una base PostgreSQL de
desarrollo. Los contratos y las decisiones del sistema están en
[docs/](docs/README.md).

Por ejemplo, cuando un jurado envía una planilla, la pantalla prepara la solicitud;
la API comprueba quién la envía y si corresponde aceptarla; PostgreSQL conserva
los datos dentro de una operación consistente. Validar un formulario en React
ayuda a evitar errores, pero no reemplaza esas comprobaciones del servidor.

## Dos ideas importantes para entender la votación

**Guardar en el dispositivo no es recibir en el servidor.** Una planilla puede
confirmarse localmente sin conexión. En ese caso queda bloqueada y pendiente de
recepción: recién el acuse de la API confirma que fue recibida oficialmente.
Hasta entonces, no se deben borrar los datos del navegador que conserva la copia.
La PWA precarga la aplicación mediante Service Worker (`sw.js`), ofrece respaldo
del shell ante fallos `5xx` y aplica actualizaciones únicamente mediante el botón
manual **Actualizar**, sin recargas automáticas durante la votación.

**Reintentar no debe duplicar una operación.** Una interrupción puede ocurrir
después de que el servidor guardó la planilla y antes de que llegue su respuesta.
El reenvío conserva el mismo identificador de operación; el servidor puede
reconocerlo en lugar de registrar un segundo voto. A esta propiedad la llamamos
idempotencia.

Estos criterios explican por qué el sistema distingue estados, conserva evidencia
y no ofrece una edición ordinaria de votos confirmados.

## Preparar el entorno de desarrollo

Necesitás Git, npm, PostgreSQL y una versión de Node.js compatible con el campo
`engines` de [api/package.json](api/package.json) y
[client/package.json](client/package.json). Usá bases y cuentas de
desarrollo; no copies credenciales de producción.

1. Copiá `api/.env.example` como `api/.env` y completá la configuración siguiendo
   el [README de la API](api/README.md). Verificá el destino de `DATABASE_URL`
   antes de ejecutar una migración.
2. En una terminal, iniciá la API:

   ```sh
   cd api
   npm ci
   npm run migrate
   npm run dev
   ```

3. Desde la raíz del repositorio, en otra terminal, iniciá el cliente:

   ```sh
   cd client
   npm ci
   npm run dev
   ```

La API escucha por defecto en `127.0.0.1:3000`. Durante el desarrollo, Vite
reenvía `/api` y `/health` a ese servidor. Para entrar, necesitás una cuenta
creada mediante el bootstrap inicial o una invitación; no hay un registro público.

`npm ci` instala las versiones del lockfile. `npm run migrate` modifica el
esquema de la base configurada: no es un requisito para leer el código ni un
comando que deba ejecutarse automáticamente en cualquier entorno.

## Cómo trabajar sobre un cambio

Antes de modificar código, identificá la funcionalidad y leé su contrato.
Mantené la lógica propia del dominio junto a sus módulos; reservá lo compartido
para aquello que realmente usan varias partes del sistema.

Hacé cambios pequeños y verificá el comportamiento, no solamente que el código
compile. Las pruebas de la API se ejecutan con `npm test` desde `api/`;
las del cliente, con el mismo comando desde `client/`. Para las pruebas de
integración, `TEST_DATABASE_URL` debe estar definida en `api/.env` (que `npm test`
carga) o en el entorno de la terminal, y apuntar a una base descartable. Una suite
con pruebas omitidas no equivale a una validación completa.

Para actualizar una instalación existente, primero revisá su historial de
migraciones y prepará una copia de seguridad. Las pruebas sobre una base
descartable no autorizan por sí solas a modificar datos reales.

El build del cliente se genera con `npm run build` desde `client/`. Esto
comprueba la compilación y produce archivos para servir, pero no verifica por sí
solo permisos, reglas de puntuación ni condiciones de despliegue.

`main` y `developer` son las ramas permanentes. Prepará cada tarea en una rama
propia desde `developer`, revisá sus cambios y usá un PR para integrarla. No
incluyas archivos `.env`, dependencias instaladas ni artefactos de compilación.

## Dónde seguir leyendo

- [Índice de documentación](docs/README.md): recorrido por guías, contratos y antecedentes.
- [Tareas y especificaciones](docs/tasks/README.md): pendientes, estado por funcionalidad y evidencia histórica.
- [Guía de uso](docs/user-guide.md): operación del sistema por rol.
- [API](api/README.md) y [cliente](client/README.md): organización y ejecución de cada proyecto.
- [Actas oficiales](docs/voting/actas-api.md): emisión versionada, descarga y verificación.
- [Reglas del repositorio](AGENTS.md): límites de integridad, seguridad y trabajo en equipo.

Las guías técnicas describen lo implementado; no sustituyen un reglamento aprobado.
Si una regla está pendiente, debe resolverse antes de implementar un comportamiento
que dependa de ella.
