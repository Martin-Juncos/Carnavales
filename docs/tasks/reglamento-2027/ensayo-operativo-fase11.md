# Informe de aceptación operativa · Fase 11 (Goya 2027 V2.3)

**Estado:** integración operativa completada en la rama `feat/adecuacion-goya-2027-v2-3`.
Las decisiones reglamentarias **C1–C6** (incluido el paso 48 de P10) y el **ensayo presencial con dispositivos físicos** permanecen pendientes antes de certificar una edición real.

## Entregas Fase 11 (P9–P17)

| Entrega | Commit | Alcance verificado |
| --- | --- | --- |
| P9 · Reglas oficiales C1/C3 | `1ee3542` | Configuración versionada por edición, bloqueo `409 motor_no_habilitado` sin ratificación y visualización de `impedimentosCalculo` en el panel del Escribano. |
| P10 · Auditoría de planillas | `d23c4e2` (parcial) | Pasos 46, 47 y 49: evaluación de Comisión de Frente desde la candidatura V2.3. Paso 48 (`evolucion_de_grupos`) queda **pendiente de C2** en la generación de plantilla. |
| P11 · Penalizaciones reales | `a14e525` | Vínculo de `MINIMO_INTEGRANTES` al consolidado de 3 jornadas (`409` en 1 o 2 noches), tiempo real en minutos/segundos y separación entre cesión de turno (`> 1800 s`) y descuento. |
| P12 · Sustituciones en padrón | `4eae76a` | Registro y consulta de sustituciones desde la comparsa con confirmación explícita y restricciones por estado/planilla. |
| P13 · Consolidado Comisario | `32b5601` | Visualización de controles, dimensiones, incidencias y consolidado multinoche con trazabilidad hacia penalizaciones. |
| P14 · Operaciones del Escribano | `26e30e5` | Supervisión de sustituciones, resoluciones COC idempotentes con referencia a acta, bloqueos de cierre de noche y gestión de empates. |
| P15 · Premiación y expediente | `c875b2e` | Premiación en orden inverso, expediente documental completo y filtro de confidencialidad `403` para `PLANILLAS_CUSTODIA_PDF` fuera de `ESCRIBANO`. |
| P16 · Resiliencia offline | `fefcdfb` | Caché offline de planillas/orden V2.3, recuperación tras reinicio, reenvíos idempotentes y conflicto `409` ante payload alterado. |
| P17 · Ensayo operativo integral | *(commit actual)* | Prueba [`ensayo-operativo-fase11-p17.test.js`](../../../api/test/modules/resultados/ensayo-operativo-fase11-p17.test.js) configurada 100 % por HTTP desde `/api/admin/...` y contrastada contra un oráculo `BigInt` independiente. |

## Ensayo operativo P17: oráculo independiente vs API

Configuración íntegramente por HTTP (solo `usuario` y `usuario_rol` cargados en SQL inicial): edición `GOYA_2027_V2_3`, plantilla Goya V2.3, 6 comparsas `PRIMERA` (`Aramí`, `Aymará`, `Porambá`, `Itá Verá`, `Oh Bahía`, `Tropical`), 2 carros en `Aramí` con alternancia por noche, `CARROZA_REINA`, `BATERIA`, `BANDA_MUSICAL`, `TEMA_INEDITO`, candidaturas `PERSONA`/`PAREJA`/`GRUPO` (2 grupos en `mejor_grupo`: `#1=5`, `#2=3`), 3 noches `COMPETENCIA`, órdenes de presentación/desfile, planillas por especialidad/noche, asignaciones J1/J2/J3, comisarios y sustitución `DRAFT` supervisada.

Escenario de prueba (el fixture de reglas oficiales se inyecta **solo en memoria del test**; `api/src/modules/resultados/reglas-oficiales.js` permanece con `ratificadas = Object.freeze([])`):

| Comparsa | Generales bruto (oráculo / API) | Individuales (oráculo / API) | Desc. rubros | Desc. general | Total truncado (oráculo / API) | Posición | Exclusión |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Tropical | `540` / `540` | `110` / `110` | `0` | `0` | `650` / `650` | `1` | No |
| Oh Bahía | `438` / `438` | `89` / `89` | `0` | `0` | `527` / `527` | `2` | No |
| Aramí | `453` / `453` | `89` / `89` | `0.5` | `15` | `526.5` / `526.5` | `3` | No |
| Aymará | `438` / `438` | `90` / `90` | `0` | `22.5` | `505.5` / `505.5` | `4` | No |
| Itá Verá | `336` / `336` | `68` / `68` | `0` | `0` | `404` / `404` | `5` | No |
| Porambá | `438` / `438` | `88.55` / `88.55` | `0` | `0` | `526.55` / `526.55` | `null` | Sí (3 noches) |

El detalle del escenario ficticio y su alcance está en el
[ensayo de evento con seis comparsas](ensayo-evento-seis-comparsas.md).

Verificaciones funcionales clave del ensayo P17:

- **Truncamiento exacto sin redondear:** la ausencia explícita (`0`) de la Reina de Porambá en la noche 2 produce `8/3` en esa noche y `32/9` (`3.5555...`) en el promedio entre noches, llevando el total a `526.5555...`, truncado a `526.55` (no redondeado a `526.56`).
- **Generales sin doble conteo (`evolucion_de_grupos`):** `CATALOGO_GOYA_V2_3` mantiene el código `evolucion_de_grupos` (paso 48 de P10 pendiente de C2 a nivel plantilla). El motor omite `evolucion_de_grupos` cuando existe `mejor_grupo`, evitando duplicar 24 pts en el ensayo.
- **Rechazos y bloqueos verificados:** reenvío idempotente (`201` + `200`) y conflicto `409` por payload alterado; cierre de noche bloqueado con `409 planillas_pendientes`; `MINIMO_INTEGRANTES` rechazado con `409 incumplimiento_integrantes_insuficiente` tras N1/N2 y aceptado (`201`) tras N3; secreto pre-apertura (`409` para `ESCRIBANO` y `ADMINISTRADOR`); cálculo bloqueado sin reglas ratificadas (`409 motor_no_habilitado` + `impedimentosCalculo`).
- **Penalizaciones reales:** `30:01` (`1801 s`) → `15` pts y `cedioTurno=true`; `45:00` (`2700 s`) → `22.5` pts sin tope y `cedioTurno=true`; exceso de show de Batería `9:00` (`540 s`) → `0.5` pts sobre Batería.
- **Elegibilidad, empates y premiación:** Reina de `Aramí` (sustituida) y Reina de `Porambá` (ausente en N2) quedan con `elegiblePremio=false`; se confirmó la existencia y resolución de al menos un empate `PENDIENTE` con referencia a acta COC; `GET /premiacion` ubica `COMPARSA` posición `1` al final.
- **Expediente documental e inmutabilidad:** las 8 representaciones V2.3 coinciden por SHA-256 en bytes y cabecera `x-acta-sha256`; `PDF` y `EXPEDIENTE_PDF` no exponen notas individuales de jurados; `ADMINISTRADOR` no ve `PLANILLAS_CUSTODIA_PDF` en `GET /actas` y recibe `403` al descargarla o verificarla; `count(*) FROM puntaje_recibido` no varía tras la emisión.

## Reglas históricas y producción

- `api/src/modules/resultados/reglas-oficiales.js` mantiene `ratificadas = Object.freeze([])`; ninguna variante provisional C1–C6 queda habilitada en producción.
- Los motores históricos `GOYA_2026_V1` y `GOYA_2027_V1` permanecen intactos y cubiertos en la suite completa de API.

## Verificaciones ejecutadas

Base de datos descartable temporal en `127.0.0.1:55432` (detenida y eliminada tras verificar):

- **Ensayo P17 aislado:** `TEST_DATABASE_URL="postgresql://$(id -un)@127.0.0.1:55432/carnavales_test" node --test api/test/modules/resultados/ensayo-operativo-fase11-p17.test.js` → `1/1` (`0` fail, `0` skipped, `3.1s`).
- **API completa y lint:** `(cd api && TEST_DATABASE_URL="postgresql://$(id -un)@127.0.0.1:55432/carnavales_test" npm test && npm run lint)` → `553/553` (`0` fail, `0` skipped, `121.2s`), `eslint .` sin errores.
- **Cliente completo, lint y build:** `(cd client && npm test && npm run lint && npm run build)` → Vitest `62/62` archivos (`453/453` tests), `node:test` `82/82` (`0` fail, `0` skipped), `eslint .` sin errores, `vite build` exitoso (`712ms`).

## Pendientes para certificación oficial

1. **Decisiones reglamentarias C1–C6:** requieren ratificación formal de la COC antes de cargar reglas en `reglas-oficiales.js` (incluida la unificación de `evolucion_de_grupos` en plantilla del paso 48 de P10, vinculada a C2).
2. **Ensayo presencial con dispositivos físicos:** validar conectividad intermitente, cierre/reinicio de navegadores reales, instalación PWA, sincronización offline y operación de Comisario, Jurados y Escribano en el predio.
