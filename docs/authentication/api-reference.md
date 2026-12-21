# Referencia de API de autenticación

La API es Express y Better Auth. Las rutas de Better Auth se montan bajo
`/api/auth`; esta página documenta las rutas usadas por el cliente y las rutas
propias visibles en `api/src/app.js`. No es una especificación OpenAPI completa.
Si existe `client/dist/index.html`, Express sirve también los archivos estáticos
y el fallback del cliente; no hay endpoints de negocio adicionales en esa ruta.

Las rutas administrativas requieren una sesión válida y el rol
`ADMINISTRADOR`, consultado en PostgreSQL en cada petición. Los endpoints de
Better Auth usan cookies del mismo origen.

## Formato de errores

Los errores de las rutas propias responden `{ "error": "codigo", "mensaje":
"..." }`. Los códigos de dominio (asignaciones, ediciones, invitaciones, roles y
usuarios) se traducen en un único lugar, `api/src/http/manejo-errores.js`. Un error no
previsto responde `500 { "error": "error_interno", "mensaje": "No se pudo
completar la operación." }` sin SQL, stack traces ni credenciales. Un cuerpo
JSON inválido responde `400 { "error": "campos_invalidos", ... }` y uno demasiado
grande, `413 { "error": "cuerpo_demasiado_grande", ... }`.

Conservan su forma anterior: `401 { "error": "no_autenticado" }`, `403 {
"error": "sin_permiso" }`, el `503` de `/health` y el `404` de las rutas `/api`
inexistentes. Las rutas bajo `/api/auth/*` las responde Better Auth, fuera de
este middleware.

## Estado y autenticación

| Método | Ruta | Acceso | Uso |
|---|---|---|---|
| `GET` | `/health` | Público | Devuelve `200` si PostgreSQL responde y `503` si no está disponible. |
| `POST` | `/api/auth/sign-in/email` | Público | Inicia el paso de correo y contraseña; una cuenta habilitada continúa con OTP. |
| `POST` | `/api/auth/two-factor/send-otp` | Usuario en desafío | Envía o reenvía el código, sujeto a los límites por cuenta e IP. |
| `POST` | `/api/auth/two-factor/verify-otp` | Usuario en desafío | Verifica el código y completa el inicio de sesión. |
| `GET` | `/api/auth/get-session` | Sesión | Devuelve la sesión actual. |
| `POST` | `/api/auth/sign-out` | Sesión | Cierra la sesión actual. |
| `POST` | `/api/auth/request-password-reset` | Público | Solicita un enlace de recuperación; no revela si existe el correo. |
| `POST` | `/api/recuperacion/validar` | Público con token | Comprueba mediante cuerpo `{ "token" }` que el enlace de recuperación siga vigente sin consumirlo ni exponerlo en la URL. |
| `POST` | `/api/auth/reset-password` | Token de recuperación | Cambia la contraseña y revoca las sesiones de esa cuenta. |

Better Auth también atiende otras rutas bajo `/api/auth/*`; las anteriores son
las utilizadas por el cliente actual.

## Invitaciones y cuenta propia

| Método | Ruta | Acceso | Uso |
|---|---|---|---|
| `POST` | `/api/invitaciones/consultar` | Público con token | Devuelve correo, rol y nombre de una invitación pendiente mediante cuerpo `{ "token" }`, sin consumir ni exponer el token en query/logs. |
| `POST` | `/api/invitaciones/aceptar` | Público con token | Crea la cuenta desde una invitación. No inicia sesión automáticamente. |
| `GET` | `/api/mi-cuenta/roles` | Sesión | Devuelve los códigos de rol asignados a la persona actual (incluye `COMISARIO` cuando corresponde). |

## Jurado

Requiere rol `JURADO` verificado en la base en cada petición.

| Método | Ruta | Uso |
|---|---|---|
| `GET` | `/api/jurado/contextos` | Noches y especialidades con asignación activa del jurado. |
| `GET` | `/api/jurado/planillas/:asignacionId` | Filas esperadas de la planilla, sin puntajes. Contrato en `docs/voting/jurado-api.md`. |

## Administración

Todas estas rutas requieren rol `ADMINISTRADOR`.

| Método | Ruta | Parámetros/uso |
|---|---|---|
| `GET` | `/api/admin/usuarios` | `pagina`, `limite` (máximo 100) y `buscar` opcionales. Busca por correo o nombre. |
| `POST` | `/api/admin/usuarios/:id/roles/:codigo` | Asigna un rol existente. |
| `DELETE` | `/api/admin/usuarios/:id/roles/:codigo` | Retira un rol e invalida las sesiones del usuario; impide retirar la asignación inicial protegida (`usuario_protegido`) y el auto-retiro de `ADMINISTRADOR` (`409 auto_retiro_no_permitido`). |
| `DELETE` | `/api/admin/usuarios/:id` | Elimina al usuario sin historial; responde `409` si intenta eliminarse a sí mismo (`auto_eliminacion_no_permitida`), si es el primer administrador (`usuario_protegido`) o si otras filas lo referencian (`usuario_con_historial`: asignaciones, auditoría, ediciones o versiones de reglamento). |
| `GET` | `/api/admin/asignaciones` | Consulta de asignaciones por noche y especialidad; contrato en `docs/voting/asignaciones-api.md`. |
| `GET` | `/api/admin/jurados` | Usuarios con rol `JURADO`; contrato en `docs/voting/asignaciones-api.md`. |
| `GET` | `/api/admin/noches` | Catálogo de noches para el panel de asignaciones; contrato en `docs/voting/asignaciones-api.md`. |
| `GET` | `/api/admin/especialidades` | Catálogo de especialidades para el panel de asignaciones; contrato en `docs/voting/asignaciones-api.md`. |
| `POST` | `/api/admin/asignaciones` | Alta de asignación en noche `DRAFT`; contrato en `docs/voting/asignaciones-api.md`. |
| `DELETE` | `/api/admin/asignaciones/:id` | Revocación (baja lógica) de una asignación; contrato en `docs/voting/asignaciones-api.md`. |
| `PATCH` | `/api/admin/asignaciones/:id` | Reemplazo atómico de jurado y/o especialidad; contrato en `docs/voting/asignaciones-api.md`. |
| `GET` | `/api/admin/invitaciones` | `pagina`, `limite` (máximo 100), `estado` y `correo` opcionales. |
| `POST` | `/api/admin/invitaciones` | JSON `{ "correo": "...", "rol": "JURADO" }`; crea y envía una invitación. |
| `POST` | `/api/admin/invitaciones/:id/reenviar` | Emite un enlace nuevo para invitación pendiente o vencida. |
| `POST` | `/api/admin/invitaciones/:id/revocar` | Revoca una invitación pendiente. |

Los listados devuelven paginación y no exponen hashes de contraseñas, tokens de
invitación ni secretos 2FA. Los errores de dominio responden con estado HTTP y
código propios.

## Límites de alcance

- Esta página cubre autenticación, invitaciones y administración de cuentas; los endpoints de votación, Comisario, supervisión, cierres, penalizaciones, resultados y actas están documentados en [`docs/voting/`](../README.md#vigente-cómo-usar-y-mantener-el-sistema).
- No existe una ruta para cambiar el propio rol activo en el servidor: la
  selección del rol es del cliente y no amplía permisos de API.
- La API impide que un administrador se retire su propio rol `ADMINISTRADOR` (`409 auto_retiro_no_permitido`) o elimine su propia cuenta (`409 auto_eliminacion_no_permitida`), y la base protege específicamente al primer administrador.
- **CSRF fail-closed (`app.js`):** toda mutación Express fuera de `/api/auth/*` autenticada por cookie exige `Origin` o `Referer` permitido (o `Sec-Fetch-Site: same-origin`); si faltan o no coinciden, responde `403 { "error": "origen_no_permitido" }`.
- **Bloqueo y rate limiting en PostgreSQL:** tras 5 contraseñas incorrectas en 15 minutos, el inicio de sesión se bloquea temporalmente por cuenta (`429 CUENTA_BLOQUEADA_TEMPORALMENTE`). El rate limiting está siempre activo en `NODE_ENV=production`; fuera de producción permanece activo por defecto salvo `DISABLE_RATE_LIMIT=true` (`api/src/index.js`). Se aplica por usuario autenticado en rutas pesadas/sensibles de Escribano (`20/min`), Comisario documentos (`30/min`), Jurado reportes (`10/min`) e Invitaciones admin (`30/min`).
