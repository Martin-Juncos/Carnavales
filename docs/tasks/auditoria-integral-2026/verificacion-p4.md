# Verificación complementaria P4 — Seguridad, autenticación y PostgreSQL

**Fecha:** 21/12/2026 · **Rama:** `fix/auditoria-integral-2026`  
**Alcance:** [plan-p3.md §P4](plan-p3.md#p4--verificaciones-complementarias) sobre
las migraciones `0001`–`0061` y la API/cliente vigentes, usando exclusivamente
clústeres PostgreSQL descartables bajo `/home/guido/opencode-temp/` (eliminados
tras cada corrida).

---

## P4-A — Seguridad y autenticación

### Hallazgos corregidos

| ID | Hallazgo | Ubicación | Corrección |
| --- | --- | --- | --- |
| `P4-A-1` | En montaje standalone (`autenticar: true`), `validarIdentificadores` corría antes de `requerirAdministrador`, pudiendo devolver `404` por UUID malformado antes de comprobar sesión/rol. | `admin-ediciones.routes.js`, `admin-apertura.routes.js`, `admin-padron.routes.js`, `admin-reglamento.routes.js`, `admin-planilla.routes.js`, `comisario/designaciones.js` | `requerirAdministrador` ahora se monta **antes** de `validarIdentificadores` en los 6 routers; probado con `401` en rutas con UUID inválido sin sesión. |
| `P4-A-2` | `comisario/designaciones.js` carecía de `manejarErrores` en montaje standalone, aceptaba listas/nombres de `ayudantes` sin cota superior ni límite de JSON explícito, y no validaba `edicion.estado === 'CLOSED'` antes del `INSERT`. | `api/src/modules/comisario/designaciones.js` | Se montó `manejarErrores`, se acotó el cuerpo a `8kb`, `ayudantes` a `3..50` nombres (`<= 200` caracteres cada uno) y se responde `409 edicion_cerrada` antes del `INSERT` (manteniendo el trigger en BD como defensa en profundidad). |
| `P4-A-3` | Las tres rutas de descarga auditada de PDF/CSV carecían de rate limiting por usuario, exponiendo `auditoria` a inundación y lectura masiva repetida. | `escribano.routes.js`, `actas-resultados.routes.js`, `comisario.routes.js`, `app.js` | Se agregó rate limiting en PostgreSQL de `60/min` por usuario autenticado (`escribano-descargas`, `actas-descargas`, `comisario-descargas`), controlado por `limitarPeticiones`. |
| `P4-A-4` | Faltaba una prueba integrada de matriz completa de aislamiento de roles sobre `createApp` y del bloqueo `429` en descargas auditadas. | `api/test/http/autorizacion.test.js` | Agregadas pruebas de matriz para `ADMINISTRADOR`, `JURADO`, `ESCRIBANO`, `COMISARIO` y anónimo en los 8 prefijos principales, orden auth-antes-de-UUID y `429 demasiadas_peticiones` en `limiteDescargas`. |

### Controles verificados conformes

- **Autorización y sesiones:**
  - `api/src/http/autorizacion.js:5-38`: deriva identidad de sesión del servidor y consulta `usuario_rol` en PostgreSQL en cada petición (`401` sin sesión, `403` sin rol).
  - `api/src/modules/auth/auth.js`: bloquea `trustDevice` y endpoints TOTP/backup/`/update-user` (`rutasBloqueadas`); exige `doble_factor_habilitado = true` y verificación de correo; aplica sesión única en `hooks.after` de `/two-factor/verify-otp`; bloquea cuenta tras 5 contraseñas incorrectas en 15 min (`rl:login-fallo:<correo>`); propaga fallo de envío OTP (`503 ENTREGA_OTP_FALLIDA`).
  - `api/src/app.js:68-140`: `Cache-Control: no-store` en `/api`, cabeceras de seguridad (`nosniff`, `DENY`, `no-referrer`, `Permissions-Policy`, `CSP`, `HSTS` bajo HTTPS) y validación CSRF fail-closed en mutaciones autenticadas por cookie.
- **Protección de información sensible:**
  - Revisión de `console.*` en `api/src/`: sin impresión de contraseñas, tokens, cookies, OTP, SQL ni stack traces (`api/src/http/manejo-errores.js:234` registra únicamente el método HTTP).
  - Respuestas de `usuarios.js`, `invitaciones.js` y `mi-cuenta.routes.js`: no exponen hashes, tokens ni secretos 2FA.
- **Trazabilidad administrativa:**
  - `registrarAuditoria` presente en módulos de `auth`, `usuarios` (`invitaciones`, `roles`, `usuarios`), `ediciones`, `padron`, `reglamento`, `votacion`, `comisario`, `escribano` y `actas`, sobre la tabla `auditoria` append-only (`0007`, `0054`, `0058`).
- **Configuración de producción:**
  - `api/src/infra/config.js`: exige `DATABASE_URL` PostgreSQL válida, `BETTER_AUTH_SECRET >= 32` chars (sin placeholder y con entropía en producción), `https://` en `BETTER_AUTH_URL` y `APP_URL` en producción, `TRUST_PROXY` estricto (`false` o entero no negativo).
  - `api/src/infra/email.js`: rechaza `EMAIL_PROVIDER=console` en producción y exige `gmail` con credenciales configuradas.
  - `api/src/index.js:24`: rate limiting siempre activo cuando `NODE_ENV === "production"` (`DISABLE_RATE_LIMIT=true` solo aplica fuera de producción).
- **Aislamiento de Comisario:** `api/test/modules/comisario/secret-voto.test.js` confirma `401` anónimo y `403 sin_permiso` para `COMISARIO` en todas las rutas de Jurado, Escribano, resultados y actas.
- **Dependencias (`npm audit --audit-level=high`):** ejecutado el 21/12/2026 con autorización del usuario: `found 0 vulnerabilities` en `api/` y `found 0 vulnerabilities` en `client/` (`exit 0`).

### Límites conocidos (P4-A)

- **CSP:** `api/src/app.js` mantiene `'unsafe-inline'` en `style-src` y orígenes de Google Fonts (`fonts.googleapis.com` / `fonts.gstatic.com`). Evaluar endurecimiento en un cambio de frontend/infra separado si el entorno productivo restringe CDN externos.
- **Producción real / multi-instancia:** no validado aún sobre HTTPS, proxy inverso real ni múltiples instancias simultáneas (corresponde al despliegue y al ensayo P5).

---

## P4-B — PostgreSQL e integridad

### Verificación de esquema y protecciones (`0001`–`0061`)

- **56 tablas** creadas en `api/migrations/0001`–`0061`:
  - **9 tablas globales/de autenticación** (conservadas fuera de `eliminar_edicion_completa`): `usuario`, `sesion`, `cuenta`, `verificacion`, `doble_factor`, `rol`, `usuario_rol`, `invitacion`, `limite_envio_otp`.
  - **47 tablas por edición:** todas cubiertas por `DELETE` explícito en `eliminar_edicion_completa` (`0058`) y con `GRANT SELECT, DELETE` a `carnavales_propietario_eliminacion` (incluyendo `acta_resultado` y `acta_representacion`, otorgados en `0035`).
- **Triggers `append-only` y `BEFORE TRUNCATE`:** presentes en `auditoria`, `planilla_recibida`, `puntaje_recibido`, `suplentes_asignacion_jurado`, `borrador_traspaso_jurado`, `relevo_asignacion_jurado`, `penalizacion`, `calculo_resultado`, `resultado_comparsa`, `resultado_rubro_sujeto`, `empate_resultado`, `acta_resultado`, `acta_representacion`, `acta_planilla_jornada`, `designacion_comisario`, `marca_desfile`, `control_desfile`, `documento_comisario`, `firma_documento_comisario`, `reporte_problema_jurado` y `orden_desfile_comparsa`.
- **Migraciones concurrentes y rollback:** verificadas previamente en `12d0a43` (`api/test/migrations/migrations.test.js:145-179`).

### Nuevas pruebas de integridad y concurrencia agregadas

1. **Eliminación completa con rol no-superusuario (`api/test/modules/ediciones/ediciones.test.js`):** crea un rol temporal `NOLOGIN IN ROLE carnavales_servicio_eliminar_edicion`, puebla tablas `0001`–`0061` (incluidas `categoria_rubro` con `es_infantil = true`, `rubro_version` padre/hijo infantil, `orden_desfile_comparsa`, `designacion_comisario`, `marca_desfile`, `control_desfile`, `documento_comisario`, `firma_documento_comisario`, `reporte_problema_jurado`), ejecuta `eliminar_edicion_completa` bajo `SET LOCAL ROLE`, y verifica:
   - cero filas residuales de la edición objetivo;
   - edición hermana intacta con `copiada_de_id = NULL`;
   - fila de auditoría ambigua conservada y triggers `append-only`/`BEFORE TRUNCATE` activos (`23514`).
2. **Concurrencia `abrirNoche` vs `eliminarEdicion` (`api/test/modules/ediciones/ediciones.test.js`):** dispara ambas en paralelo sobre una edición `OPEN` con noche `DRAFT` lista para abrir (incluyendo `designacion_comisario`). Sin deadlock (`40P01`) y exactamente un ganador consistente (`edicion_en_votacion` si gana la apertura, o eliminación limpia completa si gana el borrado).
3. **Concurrencia `cerrarNoche` vs `suspenderNoche` (`api/test/modules/escribano/suspension-noche.test.js`):** dispara ambas en paralelo sobre una noche `OPEN` con todas las planillas recibidas. Sin deadlock (`40P01`), un único ganador y evento de auditoría coherente (`noche_cerrada` o `noche_suspendida`).

### Evidencia de ejecución

- **Corrida completa API (`npm test`, PostgreSQL descartable `/home/guido/opencode-temp/pg-p4`):** **499/501** aprobadas (0 omitidas). Los 2 únicos fallos correspondieron a fixtures incompletos en los 2 tests nuevos (`acceso.test.js` por transición directa `DRAFT -> CLOSED` y `ediciones.test.js` por falta de `designacion_comisario` al abrir la noche).
- **Reejecución de los 2 archivos con fixtures corregidos (PostgreSQL descartable):**
  - `api/test/modules/ediciones/ediciones.test.js` (junto con `acceso.test.js`): **24/24** aprobadas en `ediciones.test.js`.
  - `api/test/modules/comisario/acceso.test.js`: **6/6** aprobadas.
- **Total cubierto tras la corrección (sin cambios de código de producción entre corridas):** **501/501** pruebas de API aprobadas, **0 omitidas**.
- **ESLint:** `cd api && npm run lint` (**0 errores, 0 advertencias**) y `cd client && npm run lint` (**0 errores, 0 advertencias**).

### Límites conocidos (P4-B)

- Las 20 tablas estructurales/configuración (`edicion`, `version_reglamento`, `noche`, `comparsa`, `rubro_version`, etc.) no tienen trigger `BEFORE TRUNCATE` (están protegidas por permisos del rol SQL y `DELETE` restringido por triggers de fila). Si se requiere defensa adicional contra errores operativos de un usuario con privilegio `TRUNCATE` en producción, restringir privilegios del rol de la API en PostgreSQL.
- La regla reglamentaria de participación parcial con filas variables entre noches (**B2**) y el ensayo físico presencial (**P5**) permanecen pendientes fuera de P4.
