# Ensayo E2E Integral 2027 — Precálculo, Verificación y Oportunidades de Mejora

## 1. Resumen ejecutivo del ensayo

Se ejecutó un ensayo end-to-end completo del ciclo electoral de **Carnavales Goyanos 2027** (`GOYA_2027_V1`) sobre un entorno aislado (`TEST_DATABASE_URL` = `carnavales_test_ui`, API temporal en `127.0.0.1:3010` y cliente Vite temporal en `127.0.0.1:5174`, ambos detenidos al concluir sin alterar los servidores ni la base de desarrollo en `3000`/`5173`), operado a través del navegador con **Chrome DevTools MCP**:

* **Edición:** `Carnaval Goya 2027 · Ensayo Integral` (`2027`).
* **Jornadas evaluativas:** 3 noches (`Primera Noche`, `Segunda Noche`, `Tercera Noche`), todas abiertas, puntuadas y cerradas oficialmente.
* **Jurados (3 especialidades distintas):**
  * `Valeria Sosa` — **Baile y Coreografía** (`J1`, `176` filas por noche).
  * `Martín Aguirre` — **Vestuario** (`J2`, `176` filas por noche, incluyendo un registro de `No se presentó` en `Tercera Noche`).
  * `Esteban Ledesma` — **Batería, Música y Sonido** (`J3`, `91` filas por noche).
* **Comparsas y participantes ficticios:** 6 comparsas de categoría `PRIMERA` (`Sol del Paraná`, `Estrella del Estero`, `Brisa de Ámbar`, `Fuego Guaraní`, `Luna de Lapacho`, `Selva de Coral`), con ~100 sujetos e integrantes de grupo ficticios en 25 rubros raíz y 26 subrubros (`1.329` puntuaciones confirmadas en 9 planillas oficiales). `Sol del Paraná` compitió con 2 carros alegóricos (`Carro 1: Templo del Sol` y `Carro 2: Barcaza Dorada`) para validar la regla **D24**.
* **Comisario → Escribano:** `Roberto Cáceres` ejecutó cronometraje, conteos de integrantes (incluidas alertas de composición en Primera Categoría), registro de 4 incidentes, emisión de 3 informes nocturnos PDF y firmas de Comisario y Representante Legal; posteriormente `Dr. Horacio Méndez` (Escribano) registró las 4 penalizaciones vinculadas a esos informes e incidentes.
* **Resultado de la verificación:** la comparación automatizada campo a campo entre el precálculo (`resultado-esperado.json`) y el snapshot #1 generado por el sistema (`resultado-real.json`) arrojó **0 diferencias** en `6` comparsas, `25` rubros raíz y `151` resultados de sujeto, además de coincidencia byte a byte (`SHA-256`) en las actas emitidas.

---

## 2. Precálculo vs. Resultado real del sistema

### 2.1. Clasificación General — Mejor Comparsa (`GOYA_2027_V1`, escala `300`)

| Pos. | Comparsa | Fijos | Nominativos | Carros | Desc. Rubros | Desc. General | Total Precálculo | Total Sistema | Estado |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **1°** | **Sol del Paraná** | `340,00` | `93,33` | `56,00` | `0,00` | `0,00` | **`489,33`** | **`489,33`** | Coincide |
| **2°** | **Estrella del Estero** | `332,00` | `103,33` | `49,00` | `2,00` | `0,00` | **`484,33`** | **`484,33`** | Coincide |
| **3°** | **Luna de Lapacho** | `326,00` | `103,00` | `48,00` | `0,00` | `0,00` | **`477,00`** | **`477,00`** | Coincide |
| **4°** | **Fuego Guaraní** | `319,00` | `101,33` | `50,00` | `0,00` | `2,50` | **`467,83`** | **`467,83`** | Coincide |
| **5°** | **Brisa de Ámbar** | `309,00` | `100,00` | `50,00` | `0,00` | `3,00` | **`456,00`** | **`456,00`** | Coincide |
| **DESC** | **Selva de Coral** | `327,00` | `105,00` | `54,00` | `0,00` | `0,00` | `486,00` *(desc.)* | `486,00` *(desc.)* | Coincide (`descalificadaComparsa: true`, `posicion: null`) |

### 2.2. Sanciones aplicadas desde informes del Comisario al Escribano

| Noche | Comparsa | Tipo | Detalle / Vinculación Comisario | Acta Escribano | Efecto verificado |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Primera Noche** | Brisa de Ámbar | `RETRASO_INGRESO` (`6 min`) | Informe v1 · Incidente `#2` (`d49bf87c-450e-4bf1-b550-6684d4fe385f`) | `ACTA-COM-N1-001` | `-3,00 pts` al puntaje general (`459,00 → 456,00`). |
| **Segunda Noche** | Estrella del Estero | `EXCESO_SHOW_BATERIA` (`4 min`) | Informe v1 · Incidente `#1` (`39bfa2ad-9be1-4af0-b50f-f0b512ab2352`) | `ACTA-COM-N2-001` | `-2,00 pts` sobre rubro `G7 · Batería` (`58,00 → 56,00` neto; empata el 2° puesto de rubro con Sol del Paraná). |
| **Segunda Noche** | Fuego Guaraní | `RETRASO_SALIDA` (`5 min`) | Informe v1 · Incidente `#1` (`3e186370-f722-485c-962b-fcb835e1dfe3`) | `ACTA-COM-N2-002` | `-2,50 pts` al puntaje general (`470,33 → 467,83`). |
| **Tercera Noche** | Selva de Coral | `MINIMO_INTEGRANTES` (`112/120`) | Informe v1 · Incidente `#2` (`7a0ec63d-6ac8-4bc5-be72-cf04d17a7a90`) | `ACTA-COM-N3-001` | `descalificadaComparsa: true` para premios generales; conserva premios individuales (`Reina Infantil`, `Carroza de Reina`, `Grupo Musical`, `Bastonera Mayor`). |

### 2.3. Casos reglamentarios y barreras críticas verificadas

| Regla / Caso | Precálculo esperado | Comportamiento observado en el sistema |
| :--- | :--- | :--- |
| **D24 (Carros por comparsa, máx. 1)** | `Sol del Paraná`: `Carro 2: Barcaza Dorada` (`56,00`, `16.800` u.) > `Carro 1: Templo del Sol` (`49,00`, `14.700` u.); suma `56,00` a comparsa. | Idéntico: `carroComputado` = `Carro 2: Barcaza Dorada` (`56`), gana `G2 · Carro Alegórico` con `56,00 pts`. |
| **§417 (`Reina Infantil` I14 — mejor traje)** | `Nina Villalba` (`Selva de Coral`): `I14_1 Traje 1` `[8,6,10] = 24` > `I14_2 Traje 2` `[7,8,5] = 20`; neto `24 ÷ 3 = 8,00 pts`, 1° puesto (aun con comparsa descalificada). | Idéntico: `puntajeNeto: 8`, `nochesTotals: [8, 6, 10]`, `posicion: 1`. |
| **Podio `Reina del Carnaval` (A1, 3 puestos)** | 1° `Luciana Benítez` (`Luna`, `12,33`); 2° `Julieta Morales` (`Sol`, `11,33`); 3° `Yamila Montenegro` (`Fuego`, `11,00`). | Idéntico en JSON (`A1`) y en tarjeta oficial de podio (`REINA DEL CARNAVAL`, `PRIMERA PRINCESA`, `SEGUNDA PRINCESA`). |
| **Registro `No se presentó` (`0` no ordinario)** | `Pilar Espinosa` (`Luna de Lapacho`, `A3`): noches `[5, 4, 0]`, `suma: 9`, `divisor: 3`, `puntajeNeto: 3,00`, `posicion: 4`. | Idéntico: UI mostró `"Votado · No se presentó"` y el escrutinio calculó `(5 + 4 + 0) ÷ 3 = 3,00` (`4°` puesto). |
| **Barreras D15 y RBAC** | `403` en resultados para Jurado; `409` en PDF de custodia pre-cierre de noche; `409` en resultados pre-cierre total y pre-apertura de escrutinio. | Verificado en runtime: Jurado `403 sin_permiso`; Custodia pre-cierre `409 noche_no_habilitada`; pre-cierre total `409 edicion_no_cerrada`; post-cierre pre-escrutinio `409 escrutinio_no_abierto`. |

### 2.4. Integridad criptográfica verificada (`SHA-256`)

| Documento / Artefacto | Tamaño | Huella `SHA-256` verificada | Resultado |
| :--- | :---: | :--- | :--- |
| Informe Comisario `Primera Noche` (v1) | — | `f539ce1117c40e1cd71864a1af398e5ce104ac1dae74386ee43e5beebe955d12` | Emitido + hash coincide + 2 firmas (`COMISARIO`, `REPRESENTANTE_LEGAL`) |
| Informe Comisario `Segunda Noche` (v1) | — | `cbd17d452cad692f73bfe7eae32543ebf094b266473f3dc9b28d8e0e0262654e` | Emitido + hash coincide + 2 firmas |
| Informe Comisario `Tercera Noche` (v1) | — | `3e154c1f8c71c4ef7d51918cd92dd442ac8241fa63fc2055fc4685dde63a483f` | Emitido + hash coincide + 2 firmas |
| Custodia Planilla N1 (`Baile y Coreografía`, Acta N° `0001`) | — | Huella de planilla `b3ea8fbc3a213d528b16cde13967b3990c86d7b473834e03aaddd621f1686c26` | Emitida tras cierre de N1 + `"Integridad del PDF verificada."` |
| Snapshot de cálculo `#1` (`hashEntradas`) | — | `d86e00847ba3cc14098b01d311e94911a00aac2522cc5d1d7e54daceac1b9bd0` | Calculado y publicado (`GOYA_2027_V1`) |
| **Acta oficial `#1` — CSV** | `18.581` bytes | `cf8ff8a00f5524262366d12b9d052ff41ed7738b986b53d25ac7b9a3543b4720` | Verificado en API (`/CSV/verificar`) y byte a byte en navegador (`coincide: true`) |
| **Acta oficial `#1` — PDF** | `592.220` bytes | `6eb68b5466ce0f2662ff748e49d9d07694abf80e5d9d0e73c3337db59fc8a87d` | Verificado en API (`/PDF/verificar`) y byte a byte en navegador (`coincide: true`) |

---

## 3. Oportunidades de mejora identificadas

### Prioridad Alta (bugs funcionales o riesgo operativo directo)

1. **`PanelComisario` falla al abrir la jornada bajo React `<StrictMode>` o remontaje rápido (`navigator.locks`)**
   * **Evidencia:** En `vite dev` (`StrictMode`), al ingresar como Comisario la pantalla bloqueó el trabajo con `"La jornada está abierta en otra pestaña. Cerrala y actualizá."`, aunque `navigator.locks.query()` confirmó `held: [], pending: []`. En `client/src/features/comisario/PanelComisario.jsx` y `client/src/features/comisario/jornada-local.js` (línea `213`), el doble montaje de `<StrictMode>` invoca `navigator.locks.request(..., { ifAvailable: true })` por segunda vez antes de que aborte/suelte el lock del primer montaje, recibiendo `lock = null` y disparando `detener("ocupada")`.
   * **Mejora:** Coordinar la cancelación del primer intento antes de solicitar el segundo lock (retrasar o encadenar la adquisición tras resolver la liberación pendiente del cleanup anterior, y no abortar con `"ocupada"` durante un remontaje del mismo `tabId` / montaje aún en curso), además de cubrir este caso en pruebas unitarias/componente.

2. **La vista de Jurado no hidrata ni bloquea UI cuando la planilla ya figura `RECIBIDA` en servidor sin borrador local**
   * **Evidencia:** Tras confirmar y enviar las 3 planillas de `Jurado 2` (`POST /api/jurado/planillas` → `201 RECIBIDA`), al volver a `"Abrir planilla →"` sobre `Primera Noche` en un contexto sin su borrador local completo, la tarjeta en `PanelJurado` siguió mostrando `"Abierta · Abrir planilla →"` y `Planilla` mostró `"Planilla abierta"` (`0/176` pendientes) e incluso envió `PUT /api/jurado/planillas/:id/avance` (`200`).
   * **Mejora:** Exponer e hidratar el estado oficial recibido (`RECIBIDA` / timestamp / `operationId`) desde `/api/jurado/contextos` y `GET /api/jurado/planillas/:asignacionId`, mostrando badge `"Recibida oficialmente"` en `PanelJurado` y dejando la planilla en modo solo lectura si cambia de dispositivo o reinstala el navegador.

3. **Riesgo de error humano en `PenalizacionesEscribano` al cargar `Exceso en show de batería`**
   * **Evidencia:** Al seleccionar `Tipo = Exceso en show de batería` en `client/src/features/escribano/components/PenalizacionesEscribano/PenalizacionesEscribano.jsx` (líneas `77` y `289`), el selector `Rubro afectado` preselecciona silenciosamente la primera opción (`G1 · Diseño e Interpretación`) entre `51` opciones (incluidos subrubros y premios individuales `A1..A4`), el campo `Minutos` conserva el valor de la penalización anterior (`6` min de `Retraso de ingreso`), y el modal de confirmación dice `"Descuento calculado sobre el rubro elegido: 2,00 pts."` sin nombrar el rubro elegido.
   * **Mejora:** Usar placeholder obligatorio `"Seleccionar rubro afectado..."` (o sugerir `Batería` por defecto cuando exista), priorizar/filtrar los rubros evaluables válidos para el tipo de sanción, reiniciar `Minutos` tras confirmar una sanción, y mostrar explícitamente el nombre del rubro en el modal de confirmación.

### Prioridad Media (UX operativa y consistencia de flujo)

4. **Fatiga de confirmación y texto contradictorio en `Planilla.jsx` del Jurado**
   * **Evidencia:** Con `176` ítems por noche, el flujo requiere pulsar nota + confirmar modal individual (`"no puede ser modificada"`) = `352+` clics por planilla. Sin embargo, el modal de cierre final de planilla ofrece un botón `"Volver a editar"` (`client/src/features/jurado/components/Planilla/Planilla.jsx:1173`), lo cual contradice la inmutabilidad por ítem.
   * **Mejora:** Evaluar edición libre dentro del borrador local antes del cierre definitivo de planilla (o bien mantener confirmación por ítem pero reemplazar `"Volver a editar"` por `"Seguir revisando"` / `"Cerrar ventana"` y mostrar un resumen navegable de notas antes del envío).

5. **Falta de desambiguación de múltiples sujetos e integrantes en la vista del Jurado y cruces automáticos `GRUPO`**
   * **Evidencia:** En el panel lateral `RESUMEN` de `Planilla`, `Sol del Paraná` (con 2 carros) muestra dos entradas idénticas `"Carro Alegórico › Realización y Acabados"` sin diferenciar `"Carro 1: Templo del Sol"` vs `"Carro 2: Barcaza Dorada"`; la tarjeta tampoco visualiza la lista de `integrante_grupo` ni el campo `representacion` del sujeto. Además, cuando hay más de un rubro `GRUPO` (`Comisión de Frente` y `Mejor Grupo de Pasistas`), la creación automática de planilla genera filas cruzadas `GENERADA` que obligan a excluirlas manualmente una a una en `BORRADOR` para que el cálculo 2027 no devuelva `409 seleccion_pendiente`.
   * **Mejora:** Incluir el nombre del sujeto entre paréntesis cuando el rubro admite múltiples sujetos por comparsa en `RESUMEN`, mostrar integrantes y representación dentro de la tarjeta del jurado, y asociar los sujetos `GRUPO` por rubro o ofrecer exclusión masiva en la configuración de planilla.

6. **Trazabilidad visual en el vínculo Comisario → Escribano (`PenalizacionesEscribano`)**
   * **Evidencia:** La tabla `Penalizaciones registradas` muestra el UUID crudo del incidente (`Informe v1 · Incidente d49bf87c-450e-4bf1-b550-6684d4fe385f`) en vez de `#2 · Retraso de 6 minutos...`, y los `Informes del Comisario` expandidos no incluyen un botón `"Registrar penalización desde este incidente"` que precargue noche, comparsa, tipo sugerido, minutos e incidente en el formulario.
   * **Mejora:** Mostrar `#número · resumen del hecho` en la columna de origen (dejando el UUID como tooltip/detalle técnico) y agregar un acceso directo por incidente dentro de `Informes del Comisario`.

7. **Destello inicial de `"Revisá el reloj"` en `Cronometro.jsx` y apertura simultánea de múltiples noches**
   * **Evidencia:** En `client/src/features/comisario/Cronometro.jsx:18`, inmediatamente después de registrar `INGRESO` o `INICIO_BATERIA`, el reloj muestra brevemente `"Revisá el reloj"` (~1 segundo) cuando el cálculo inicial da `segundos < 0` por mínima diferencia cliente-servidor antes de estabilizarse el intervalo. Por otra parte, el panel de Administración permite abrir las 3 noches en estado `OPEN` al mismo tiempo sin advertencia sobre jornadas competitivas ya abiertas.
   * **Mejora:** Acotar pequeños desfases de reloj cliente-servidor (`>= -5s` mostrar `00:00` en lugar de error transitorio) y agregar confirmación adicional o advertencia cuando Administración intenta abrir una jornada mientras otra permanece `OPEN`.

### Prioridad Baja (higiene técnica, consola y documentación)

8. **Limpieza de advertencias de consola y atributos de accesibilidad/autocompletado**
   * **Evidencia:** La consola de Chrome DevTools acumuló `68–96` avisos `[issue] A form field element should have an id or name attribute` (incluidos los 6 inputs del diálogo OTP y campos de formularios sin `id`/`name`), la advertencia `[warn] <meta name="apple-mobile-web-app-capable" content="yes"> is deprecated` en `client/index.html:11`, y dos respuestas `409 (Conflict)` en consola al abrir `Resultados y publicación` antes de abrir el escrutinio.
   * **Mejora:** Agregar `id`/`name` estables a los controles de formulario y OTP, incorporar `<meta name="mobile-web-app-capable" content="yes">` en `client/index.html`, y consultar resultados solo cuando el estado de escrutinio habilitado ya conste en el resumen/contexto de la edición.

9. **Sincronización menor de documentación técnica**
   * **Evidencia:** `docs/voting/penalizaciones-api.md` indica que los rubros padre no pueden seleccionarse en `EXCESO_SHOW_BATERIA`, mientras `docs/voting/resultados-api.md` y `api/src/modules/escribano/penalizaciones.js` permiten explícitamente aplicar el descuento sobre `Batería` (`evaluable = true`); asimismo, `GET /api/admin/ediciones/comisarios/contexto` devuelve `edicionId` y `edicion` como texto en lugar de un objeto `{ id, nombre }` como describe `docs/voting/comisario-api.md`.
   * **Mejora:** Actualizar ambos contratos en `docs/voting/` para reflejar el comportamiento vigente en producción.
