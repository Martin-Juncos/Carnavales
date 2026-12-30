# Memoria operativa

Contexto breve para futuras sesiones; no sustituye la documentación ni contiene
credenciales, URLs privadas, OTP, datos personales o volcados.

## Estado del repositorio

- **Goya 2027 · fase 9:** [reglas V2.3 y aclaraciones](docs/voting/goya-2027-v2-3.md),
  [matriz](docs/tasks/reglamento-2027/spec.md) y [plan](docs/tasks/reglamento-2027/plan-adecuacion-2027.md).
  No implementado por esta revisión. Tres noches, 180 generales por noche y
  110 individuales según aclaración, no los 120 impresos. El total de 650 y la
  selección nocturna de nominados siguen provisionales. D24 y los ensayos V1
  describen antecedentes: el nuevo objetivo elige el mejor carro por noche.

- [Plantilla Goya](docs/tasks/plantilla-goya/spec.md): en un borrador sin categorías ni rubros, la etapa 2 (**Categorías y rubros**) precarga `GOYA_PROYECTO_2027_V1` (editable: 4 categorías incluida «Categoría infantil» con `esInfantil: true`, 7 generales con 24 subrubros, 13 individuales, 8 aleatorios y 9 infantiles sin aporte a comparsa; 0 rubros «A revisar»). Revisar especialidades, cupos y modalidades antes de publicar.

- P0.3 (`0047`): [D15 para 2027](docs/voting/decision-questions.md) exige noche cerrada para PDF de custodia y apertura expresa por Escribano después del cierre total para notas y resultados. Se audita cada descarga. Pendiente ensayo físico de firma, lacrado y traslado.

- [P0.1 y P0.2](docs/tasks/reglamento-2027/plan-p0.md) (`0045`–`0046`): modalidades en raíces y cálculo `GOYA_2027_V1` por noches válidas, con comparación exacta. Reina Infantil usa el mejor promedio de los trajes de la misma candidata. D24 (15/12/2026): aporta el mejor acumulado de Carro Alegórico por comparsa y la Carroza de Reina aparte. Otros fijos con varios sujetos siguen bloqueados. Históricos preservados.

- Las ramas permanentes son `main` y `developer` de `Martin-Juncos/Carnavales`.
- API: Node.js/Express, Better Auth 1.7.22 y PostgreSQL; migraciones SQL en
  `api/migrations/`.
- Cliente: React/Vite. Autenticación, OTP, invitaciones, recuperación y
  administración están implementados.
- Votación implementada hasta P6D, actas por jornada, Comisario de Corsos y endurecimiento `2027+` (migraciones `0001`–`0061`): recepción idempotente (`permite_no_presentado` validado en API y BD), suplencias (`0040` impide revocación directa tras apertura), jerarquía padre-hijo y rubros fijos (`tipo_rubro = null`), suspensión auditada de noches competitivas abiertas `OPEN -> SUSPENDED` exclusiva de `ESCRIBANO` (`0043`), puestos premiados multi-puesto `puestos_premiados` `1..10` por rubro raíz con premios poblados en actas PDF/CSV y bloque visual de firmas en PDF (`0044`), modalidades y cálculo `GOYA_2027_V1` (`0045`–`0046`), custodia y apertura expresa de escrutinio (`0047`), Comisario de Corsos —designaciones, marcas, controles, documentos PDF e informes en cierre— (`0048`–`0052`), reportes de problema del jurado (`0053`), endurecimiento de auditoría en BD (`0054`), rubros individuales/infantiles sin aporte a la comparsa (`0055`), múltiples ediciones por año (`0056`), orden de desfile por comparsa (`0057`), endurecimiento de integridad/auditoría P0 (`0058`), endurecimiento de seguridad, CSRF fail-closed, lockout por cuenta y generalización `anio >= 2027` P1 (`0059`), cantidad configurable de noches puntuables `1..3` (`0060`) y flag explícito `categoria_rubro.es_infantil` con triggers de integridad (`0061`).
- Plan P3 (`fix/auditoria-integral-2026`): P3-A..P3-G implementados (pendiente commit de P3-B..P3-H). Comisario con exclusión entre pestañas (Web Locks o reserva auxiliar en IndexedDB) y sincronización de estado `OPEN -> CLOSED/SUSPENDED`; detección triestado de pendientes (`PENDIENTES`/`SIN_PENDIENTES`/`NO_VERIFICABLE`); precondiciones estructurales compartidas en `api/src/modules/resultados/precondiciones-calculo.js` (publicación, apertura y cálculo); Jurado con visibilidad tras medianoche, recuperación de roles ante red/`5xx`, reautenticación sin pérdida y cierre seguro esperando limpieza de `carnavales-cache-offline`; PWA con actualización manual controlada (`src/shared/pwa/actualizacion-sw.js`, `AvisoActualizacion`), retención temporal de caché hasta `CLIENT_READY`, respaldo `5xx` y protección anti-envenenamiento `503` en `/assets/*`; `ErrorConfiguracion extends ErrorDominio` y tabla única de traducción HTTP en `api/src/http/manejo-errores.js`; `engines.node` alineado entre `api/` y `client/`; 0 errores y 0 advertencias de ESLint en ambos paquetes.
- En autenticación (`0042` + `0059`): contraseña mínima de 10 caracteres, verificación de correo exigida, sesión única aplicada tras verificar OTP, validación de token vía `POST`, protección CSRF fail-closed en mutaciones autenticadas por cookie y rate limiting compatible con NAT en PostgreSQL (siempre activo en producción; activo por defecto fuera de ella salvo `DISABLE_RATE_LIMIT=true`).
- Administración incluye hub de ediciones (con retiro y eliminación completa protegidos por modal), asistente de preparación en 4 etapas, planillas por noche y consulta de resultados post-cierre. Las aperturas y la eliminación completa usan la conexión principal `DATABASE_URL` (sin cuentas dedicadas).

## Comandos y seguridad

- Simulación V2.3: `ENABLE_RESULT_SIMULATION=true` únicamente fuera de producción. Panel de resultados compara cuatro escenarios sin guardar resultados oficiales; exige tres noches cerradas y escrutinio abierto. Ver [contrato y pruebas](docs/tasks/simulacion-resultados/spec.md).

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
- **Reglamento 2027:** resolver C1–C6 de la guía V2.3 antes de certificar. No extrapolar el corte de aprobación del borrador anterior.
- **Parciales:** restricciones y excepciones auditables para cambios administrativos (`D5`) y formatos de importación asistida (`D8`).
- **Diferido post-v1 / abierto:** flujo digital de impugnaciones (`D17`) y regla de participación parcial con filas variables entre noches (B2 de `plan-p3.md`). Los empates se resuelven manualmente según el contrato de resultados; no hay desempate automático. Votos tardíos y correcciones excepcionales siguen sin procedimiento aprobado.
- **Diseño físico vs. jerarquía de ítems (`D25`):** `AGENTS.md` prevalece; los diseños históricos no reemplazan los contratos ni las migraciones vigentes.
- **Seguimiento:** tareas, specs e historial en `docs/tasks/README.md`; decisiones en `docs/voting/decision-questions.md`.
- No convertir reglas inferidas o implementaciones actuales en decisiones reglamentarias aprobadas.

## Convenciones de estructura

Las convenciones vigentes estan en api/README.md y client/README.md. API modular por dominio, pruebas reflejadas en test/ y spikes aislados en scripts/spikes/auth/. Cliente por features con componentes PascalCase, hooks/utilidades kebab-case y runners Vitest/node:test separados. El motor puro de resultados no accede a infraestructura. Se mantienen las decisiones anteriores sobre UUID y estados HTTP.

## Noches puntuables

`0062` reemplaza el límite de `0060` solo para nuevas ediciones 2027+: `noches_puntuables IS NULL` indica que cuentan todas las jornadas de competencia cerradas. Los límites guardados siguen vigentes.

## Verificación de actualización (2026-12-02)

La versión integrada en developer hasta 251c742 se revisó junto con las guías docentes locales (c9c5028), conservadas mediante merge y adaptadas a los contratos actuales. API: 347 pruebas sin omisiones con PostgreSQL 18 descartable; cliente: 183 Vitest + 47 node:test y build. npm audit no reportó vulnerabilidades en API/cliente. La transición 0034→0035 conserva registros y no se repite. Evidencia y límites en docs/tasks/actualizacion-2026-12/. No se aplicaron migraciones en bases existentes ni se desplegó producción; una actualización de datos reales requiere revisar antes su historial y contar con autorización separada.
