# API

La API es la parte del sistema que recibe las solicitudes del cliente, verifica
la identidad de quien las realiza y aplica las reglas antes de guardar o devolver
información. Está construida con Node.js, Express, Better Auth y PostgreSQL.

## Cómo se reparten las responsabilidades

El punto de entrada `src/index.js` prepara la configuración y las conexiones;
`src/app.js` compone la aplicación HTTP. El código de cada funcionalidad vive
en `src/modules/`, organizado por dominio: usuarios, ediciones, votación,
resultados y las demás áreas del sistema.

Una solicitud sigue, en términos generales, este recorrido:

```text
Cliente → ruta y controles HTTP → servicio del dominio → PostgreSQL
```

La ruta interpreta la petición y construye la respuesta. El servicio resuelve la
operación de negocio. La base de datos conserva los registros y aplica las
restricciones que no deben depender de una pantalla o de una única llamada.
No todas las operaciones necesitan nuevas capas: se separa código cuando existe
una responsabilidad concreta, no para completar un árbol de carpetas.

| Carpeta | Qué contiene |
|---|---|
| `src/modules/` | Rutas `*.routes.js` y servicios de cada dominio. |
| `src/http/` | Autorización, contexto de petición y manejo HTTP de errores. |
| `src/infra/` | Configuración, conexiones a PostgreSQL y correo. |
| `src/shared/` | Utilidades comunes que no dependen de módulos de negocio. |
| `src/cli/` | Comandos operativos, como migraciones y bootstrap. |
| `test/` | Pruebas agrupadas por dominio o área, con helpers compartidos. |

Los archivos JavaScript usan kebab-case e imports relativos explícitos.
Las carpetas transversales `http/`, `infra/` y `shared/` no importan
módulos de negocio. Esta regla evita que una utilidad general termine dependiendo
de una funcionalidad específica.

## Consistencia y pruebas

Una transacción agrupa cambios que deben confirmarse juntos. Si una operación
no puede completarse, no debería dejar una parte de sus registros como si hubiera
terminado. En operaciones críticas también importan la concurrencia y los
reintentos: dos solicitudes simultáneas no deben producir un resultado inválido.

Separar cálculo de persistencia permite probar cada responsabilidad con la
herramienta adecuada. Por ejemplo, `resultados.engine.js` calcula a partir de
datos de entrada sin consultar PostgreSQL; el servicio de resultados administra
las consultas, transacciones y publicación. Una prueba del cálculo no sustituye
una prueba de permisos o de restricciones de la base.

Las migraciones de `migrations/` forman el historial versionado del esquema.
No se renombran ni se modifican para acomodar un cambio de carpetas.
`migrations/pendientes/` reúne antecedentes que no se ejecutan como parte de
la secuencia vigente.

Los experimentos de autenticación están en `scripts/spikes/auth/`. Son
herramientas de investigación, no comandos de arranque ni pruebas automáticas;
solo deben usarse con bases descartables.

## Configuración

Variables principales:

- `DATABASE_URL`: URL de PostgreSQL.
- `DATABASE_URL_APERTURA` (opcional): URL de una cuenta de PostgreSQL miembro del
  rol `carnavales_servicio_apertura`, no superusuario. Solo la usan las aperturas de
  edición y noche; sin ella, ambas rutas responden 503.
  Al arrancar se comprueba la pertenencia al rol y se rechaza un superusuario.
- `DATABASE_URL_ELIMINAR_EDICION` (opcional): URL de una cuenta de PostgreSQL
  dedicada, no superusuario, con membresía heredada en
  `carnavales_servicio_eliminar_edicion`. Solo la usa la eliminación física
  completa de una edición; sin ella, esa ruta responde 503. Al arrancar se
  comprueban el inicio de sesión, la membresía efectiva y que la cuenta no sea
  superusuario. La cuenta de aplicación no debe recibir esta membresía.
  Después de migrar, un DBA debe conceder el rol de servicio al login dedicado:
  `GRANT carnavales_servicio_eliminar_edicion TO <login_dedicado>;`
  No concedas esa membresía a `DATABASE_URL` ni a cuentas personales.
- `BETTER_AUTH_SECRET`: secreto de autenticación propio, mínimo 32 caracteres.
- `BETTER_AUTH_URL`: URL pública/base de Better Auth.
- `APP_URL`: origen del cliente.
- `EMAIL_PROVIDER`: `console` para desarrollo o `gmail` con `GMAIL_USER` y
  `GMAIL_APP_PASSWORD` configurados.
- `HOST` y `PORT`: dirección de escucha; por defecto `127.0.0.1:3000`.
- `TRUST_PROXY`: proxies confiables delante de la API; no lo habilites sin
  conocer la topología del despliegue.

Con `EMAIL_PROVIDER=console`, los códigos y enlaces se escriben en la terminal;
usa esta opción solo en desarrollo y pruebas.

## Comandos

Desde este directorio:

```sh
npm ci
npm run migrate
npm run dev
```

`npm start` inicia el servidor sin modo watch. `npm test` ejecuta las pruebas.
`npm run bootstrap-admin` crea el primer administrador y debe usarse solo durante
la configuración inicial, con una base controlada.

Si existe `client/dist/index.html`, Express también sirve el cliente desde el
mismo origen. El servidor no compila el cliente: genera `client/dist/` con
`npm run build` desde `client/`.

Las pruebas de integración requieren `TEST_DATABASE_URL` apuntando a una base
PostgreSQL descartable con permisos para crear y eliminar esquemas. No ejecutes
pruebas ni `api/scripts/spikes/auth/session-race.mjs` contra producción. La aplicación no aplica
migraciones automáticamente al arrancar.

La migración `0024-retirar-enmienda-reglamento.sql` retira la tabla de
enmiendas solo si está vacía. Si existe historial o una dependencia ajena
a su estructura original, la migración se revierte y queda pendiente.
Conservá los registros y revisá la dependencia antes de volver a ejecutarla; no
vacíes la tabla ni fuerces el borrado con `CASCADE`.

Más detalle: [diseño y estado de autenticación](../docs/authentication/README.md)
y [referencia de rutas](../docs/authentication/api-reference.md).


## Desarrollo y pruebas de integración

El comando `npm test` ejecuta node:test y descubre las pruebas de forma
recursiva. Para incluir las que usan PostgreSQL, definí `TEST_DATABASE_URL`
en el entorno de la terminal antes de ejecutarlo. Ese comando no carga por sí
solo `.env`. Sin esa variable se omiten pruebas de integración: que el proceso
termine correctamente no demuestra que esas operaciones se hayan probado.

La base de pruebas debe ser descartable y permitir crear y eliminar esquemas.
Mantenela separada de la base de desarrollo y de producción. No elimines datos
reales para preparar una prueba.

Si trabajaste con catálogos experimentales de versiones anteriores, prepará una
base descartable nueva para verificar la secuencia vigente desde cero. Ejecutar
las migraciones actuales no convierte automáticamente cualquier base histórica;
una actualización sobre datos existentes requiere revisar compatibilidad y
conservar una copia de seguridad.

Los contratos por funcionalidad se consultan desde el
[índice de documentación](../docs/README.md). Las reglas generales de integridad
y auditoría están en [AGENTS.md](../AGENTS.md).
