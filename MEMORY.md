# Memoria operativa

Contexto breve para futuras sesiones; no sustituye la documentación ni contiene
credenciales, URLs privadas, OTP, datos personales o volcados.

## Estado del repositorio

- [Plantilla Goya](docs/tasks/plantilla-goya/spec.md): en un borrador sin categorías ni rubros, el paso 2 precarga el catálogo editable. El paso 4 permite nominar y excluir o reactivar filas por comparsa; el 5 sincroniza y habilita. Revisar especialidades, cupos, modalidades y 9 adicionales antes de publicar.

- P0.3 (`0047`): [D15 para 2027](docs/voting/decision-questions.md) exige noche cerrada para PDF de custodia y apertura expresa por Escribano después del cierre total para notas y resultados. Se audita cada descarga. Pendiente ensayo físico de firma, lacrado y traslado.

- [P0.1 y P0.2](docs/tasks/reglamento-2027/plan-p0.md) (`0045`–`0046`): modalidades en raíces y cálculo `GOYA_2027_V1` por noches válidas, con comparación exacta. Reina Infantil usa el mejor promedio de los trajes de la misma candidata. D24 (15/12/2026): aporta el mejor acumulado de Carro Alegórico por comparsa y la Carroza de Reina aparte. Otros fijos con varios sujetos siguen bloqueados. Históricos preservados.

- Las ramas permanentes son `main` y `developer` de `Martin-Juncos/Carnavales`.
- API: Node.js/Express, Better Auth 1.7.22 y PostgreSQL; migraciones SQL en
  `api/migrations/`.
- Cliente: React/Vite. Autenticación, OTP, invitaciones, recuperación y
  administración están implementados.
- Votación implementada hasta P6D, actas por jornada, Comisario de Corsos y endurecimiento 2027+ (migraciones `0001`–`0059`): recepción idempotente (`permite_no_presentado` validado en API y BD), suplencias (`0040` impide revocación directa tras apertura), jerarquía padre-hijo y rubros fijos (`tipo_rubro = null`), suspensión auditada de noches competitivas abiertas `OPEN -> SUSPENDED` exclusiva de `ESCRIBANO` (`0043`), puestos premiados multi-puesto `puestos_premiados` `1..10` por rubro raíz con premios poblados en actas PDF/CSV y bloque visual de firmas en PDF (`0044`), modalidades y cálculo `GOYA_2027_V1` (`0045`–`0046`), custodia y apertura expresa de escrutinio (`0047`), Comisario de Corsos —designaciones, marcas, controles, documentos PDF e informe en cierre— (`0048`–`0052`), reportes de problema del jurado (`0053`), endurecimiento de auditoría en BD (`0054`), rubros individuales/infantiles sin aporte a la comparsa (`0055`), múltiples ediciones por año (`0056`), orden de desfile por comparsa (`0057`), endurecimiento de integridad/auditoría P0 (`0058`) y endurecimiento de seguridad, CSRF fail-closed, lockout por cuenta y generalización `anio >= 2027` P1 (`0059`). En autenticación (`0042` + `0059`): contraseña mínima de 10 caracteres, verificación de correo exigida, sesión única aplicada tras verificar OTP, validación de token vía `POST`, protección CSRF fail-closed en mutaciones autenticadas por cookie y rate limiting compatible con NAT en PostgreSQL (activo por defecto salvo `DISABLE_RATE_LIMIT=true`). El cliente incluye PWA con precache de compilación (`sw.js`, `SKIP_WAITING`), cache offline de lectura (`carnavales-cache-offline`), limpieza al cerrar sesión, `BroadcastChannel`, timeouts HTTP (15s general, 45s descargas binarias) y CI con `permissions: read`, `concurrency`, `npm run lint` y `npm audit --audit-level=high`. Consultar `docs/README.md` y los contratos vigentes.
- Administración incluye hub de ediciones (con retiro y eliminación completa protegidos por modal), asistente de preparación en 5 etapas, planillas por noche y consulta de resultados post-cierre. Las aperturas y la eliminación completa usan la conexión principal `DATABASE_URL` (sin cuentas dedicadas).

## Comandos y seguridad

- API: `npm run lint` y `npm test` en `api/` (carga `api/.env`); integración PostgreSQL solo con
  `TEST_DATABASE_URL` apuntando a una base descartable.
- Cliente: `npm run lint` y `npm test` en `client/`. No ejecutar builds locales salvo que la tarea
  lo requiera explícitamente.
- `api/.env` es local e ignorado. No copiar secretos a ejemplos, documentación,
  commits ni logs.
- `api/scripts/spikes/auth/session-race.mjs` escribe en la base indicada por `DATABASE_URL`; usar
  exclusivamente una base desechable.

## Flujo Git

`main` y `developer` son las ramas permanentes del repositorio destino. El trabajo
se prepara en una rama desde `developer`, se revisa y luego se propone mediante
PR hacia `developer`; no publicar ni integrar sin aprobación del usuario.
Después de integrar, ejecutar las verificaciones disponibles antes de proponer
un PR de `developer` hacia `main`.

## Pendientes de producto

- **Actas oficiales (P6D):** implementadas en API (`0035`) y cliente: emisión, descarga y verificación en `ResultadosEdicion` del Escribano.
- **Reglamento definitivo 2027:** confirmar el texto oficial y el calendario (`D1`, `D3`, `D13`). Desde el encabezado rojo de procedimiento sigue en borrador. Ver las [aclaraciones del 14/12/2026](docs/voting/decision-questions.md).
- **Parciales:** restricciones y excepciones auditables para cambios administrativos (`D5`) y formatos de importación asistida (`D8`).
- **Diferido post-v1:** flujo digital de impugnaciones (`D17`). Los empates se resuelven manualmente según el contrato de resultados; no hay desempate automático. Votos tardíos y correcciones excepcionales siguen sin procedimiento aprobado.
- **Diseño físico vs. jerarquía de ítems (`D25`):** `AGENTS.md` prevalece; los diseños históricos no reemplazan los contratos ni las migraciones vigentes.
- **Seguimiento:** tareas, specs e historial en `docs/tasks/README.md`; decisiones en `docs/voting/decision-questions.md`.
- No convertir reglas inferidas o implementaciones actuales en decisiones reglamentarias aprobadas.

## Convenciones de estructura

Las convenciones vigentes estan en api/README.md y client/README.md. API modular por dominio, pruebas reflejadas en test/ y spikes aislados en scripts/spikes/auth/. Cliente por features con componentes PascalCase, hooks/utilidades kebab-case y runners Vitest/node:test separados. El motor puro de resultados no accede a infraestructura. Se mantienen las decisiones anteriores sobre UUID y estados HTTP.

## Verificación de actualización (2026-12-02)

La versión integrada en developer hasta 251c742 se revisó junto con las guías docentes locales (c9c5028), conservadas mediante merge y adaptadas a los contratos actuales. API: 347 pruebas sin omisiones con PostgreSQL 18 descartable; cliente: 183 Vitest + 47 node:test y build. npm audit no reportó vulnerabilidades en API/cliente. La transición 0034→0035 conserva registros y no se repite. Evidencia y límites en docs/tasks/actualizacion-2026-12/. No se aplicaron migraciones en bases existentes ni se desplegó producción; una actualización de datos reales requiere revisar antes su historial y contar con autorización separada.
