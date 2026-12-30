# P0 · Cálculo y secreto del voto en 2027

**Estado:** P0.1–P0.3 para casos definidos en la rama (`0045`–`0047`); D24 resuelto para carros el 15/12/2026. Pendientes otros fijos con varios sujetos y ensayo presencial. Base inspeccionada: `24b349a` (14/12/2026).
**Objetivo:** demostrar que la ponderación correcta llega del reglamento al acta y que las notas permanecen bajo custodia hasta el escrutinio.

Alcance: [auditoría del tramo aprobado](auditoria-proyecto-2027.md), §§40, 105–106 y 110–115. El título rojo «Procedimiento para la puntuación del jurado» y lo posterior siguen en borrador. Las [decisiones D6, D15, D22 y D24](../../voting/decision-questions.md) siguen siendo antecedentes operativos; registrar explícitamente qué cambia para 2027.

## 1. Decisiones iniciales y resolución

El 14/12/2026 el responsable confirmó [precisión, divisor, habilitación parcial y §417](../../voting/decision-questions.md).
Se suman y comparan valores exactos; solo se redondea la presentación. Tres noches
salvo suspensión, sin imputar notas faltantes. Reina Infantil usa el mejor promedio de
uno o dos trajes de la misma candidata. El 15/12 se adoptó la opción A de D24:
aporta el mejor carro acumulado por comparsa y la Carroza de Reina por separado.

| Decisión | Responsable propuesto | Qué desbloquea |
|---|---|---|
| Definir precisión, momento y método de redondeo, y si los empates se comparan antes o después de redondear. Ejemplo: tres aportes de 10/3 dan 9,99 si se recortan a dos decimales por rubro y 10 si se suman primero. | COC | Persistencia, ranking, actas. Los resultados actuales usan `numeric(10,2)` en `0028`. |
| Determinar divisor y elegibilidad si no hay tres noches computables o falta un sujeto en una de ellas. Distinguir cero explícito, fila ausente y noche suspendida. | COC | Cálculo de casos excepcionales. No completar con ceros o cincos por inferencia. |
| Mapear cada raíz a una modalidad y confirmar cómo combina con la selección de sujetos de D24, incluida la excepción de Reina Infantil (§417). | Responsable funcional y COC | La decisión del 15/12 para carros es independiente del §442, que sigue en borrador. |
| Precisar qué acto inicia el escrutinio, quién puede ver el PDF para firmarlo y cómo se custodia y reimprime. Confirmar si se mantiene o sustituye la excepción D15/0039, incluida la impresión en lote. | COC y Escribano | Permisos, impresión, entrega y firma. No equiparar cierre total con apertura del escrutinio sin confirmación. |

Registrar cada respuesta con fecha y referencia en el registro de decisiones. Se puede avanzar con las pruebas de tres noches completas y el relevamiento de accesos mientras se resuelven las excepciones. Ningún caso indefinido debe producir un resultado oficial por defecto.

## 2. Secuencia de trabajo

### P0.1 · Modalidad por versión — Administración, API y PostgreSQL

El [contrato vigente](../../voting/configuracion-api.md) registra `modalidadCalculo` sin modificar el motor v1. Las copias sin clasificación requieren revisión en el borrador 2027.

1. Preparar pruebas de publicación y copia de reglamentos. Distinguir modalidad de cálculo, tipo de nominación, selección de sujetos y participación en la general. No deducir la fórmula del nombre, la categoría visual o `tipoRubro` aislado.
2. En el editor de reglamento, mostrar para cada raíz la modalidad, la operación y si aporta a comparsa. Los subrubros alimentan al padre; no generan otro aporte ni un segundo promedio.
3. Persistir y validar la modalidad mediante migración versionada para las nuevas versiones 2027. Exigir clasificación completa antes de publicar; conservarla al copiar y congelarla con la versión. Si se copia desde v1, exigir revisión de lo que no pueda mapearse sin ambigüedad.
4. Mantener la lectura y reproducción de `GOYA_2026_V1`, sin recalcular históricos. Documentar en [configuración](../../voting/configuracion-api.md).

**Aceptación:** una raíz 2027 sin modalidad impide publicar; una combinación inválida se rechaza también en API; copiar y volver a abrir reproduce la configuración y una versión congelada no admite cambios.

### P0.2 · Promedios y resultados reproducibles — depende de P0.1

Implementado para los casos habilitados. `motor-2027.test.js` verifica la inversión
del ganador respecto de v1, varias especialidades, jerarquías, tercios, descuentos,
ausencias, bloqueos y el ejemplo de Reina Infantil (13/3 frente a 11/3).
`resultados.test.js` recorre tres noches con dos comparsas, comprueba 16 contra 14,
publica, coteja el CSV y verifica el hash del PDF. También compara huellas de
cálculos concurrentes. `suspension-noche.test.js` cubre la exclusión de notas y
penalizaciones suspendidas. La prueba de tres noches usa un jurado. El
[ensayo con tres jurados y tres comparsas](ensayo-2027.md) contrasta nueve
planillas con el cálculo independiente: 630 notas, 25 rubros y 75 resultados
por rubro y comparsa, con publicación y actas. `motor-2027.test.js` comprueba
el cambio de líder nocturno, empate, aporte único y rechazo de dos carrozas.

Control del Excel histórico (15/12): las 648 notas generales de seis comparsas
en tres noches, leídas de las celdas de cada estructura y especialidad en vez
de las fórmulas cruzadas del resumen, dieron 507, 501, 444, 426, 423 y 420.
Se conservó Puesta en Escena como rubro separado para este control. No incluye
las premiaciones decimales del libro ni constituye un resultado oficial.

1. Convertir la matriz de pruebas de abajo en regresiones del motor puro. Validar contra un cálculo manual independiente.
2. En `api/src/modules/resultados/resultados.js`, incorporar la identidad de la noche y el conjunto de noches computables. Usar recepciones oficiales, respetar suplencias y excluir suspendidas. No usar el número de filas o jurados como divisor.
3. En `resultados.engine.js`, sumar por sujeto, rubro y noche las notas de todas las especialidades correspondientes. Consolidar hijos para el mismo sujeto. Aplicar una sola vez la operación aprobada sobre los totales nocturnos. Separar puntaje artístico, selección de sujetos, aporte y descuentos.
4. Seleccionar el algoritmo por versión congelada en servidor. Incluir algoritmo, modalidades, noches, parámetros efectivos y entradas ordenadas en la huella del nuevo cálculo. Conservar la explicación de cada aporte, con totales nocturnos, divisor y resultado, para cotejo autorizado.
5. Verificar que clasificación, empates, publicación, pantalla, PDF y CSV consuman el mismo resultado persistido, sin recalcular en el cliente. Actualizar [resultados](../../voting/resultados-api.md) y [actas](../../voting/actas-api.md).

**Aceptación:** se reproduce la matriz siguiente desde la API y en las actas; repetir las mismas entradas produce la misma huella y totales. No se modifican votos recibidos ni actas anteriores.

### P0.3 · Secreto, impresión y firma — en paralelo con P0.1 y P0.2

**Implementación 14/12/2026.** [D15 para 2027](../../voting/decision-questions.md)
reemplaza el permiso de impresión durante una noche abierta. El cierre total
y la apertura del escrutinio son acciones distintas. Las decisiones se aplican
a las rutas directas y a las pantallas; el Service Worker excluye `/api/`.

| Operación | Durante la noche | Noche cerrada | Cierre total | Escrutinio abierto |
|---|---|---|---|---|
| Jurado | Planilla propia, también sin conexión | Sin edición ni notas ajenas | Sin escrutinio | Sin escrutinio |
| Supervisión y verificación de recepción | Escribano, sin notas | Igual | Igual | Igual |
| PDF individual, versiones previas, verificación de PDF y lote | Bloqueado | Escribano | Escribano | Escribano |
| Abrir escrutinio | Bloqueado | Bloqueado | Escribano | Reintento idempotente |
| Resultados y notas detalladas | Bloqueado | Bloqueado | Bloqueado | Escribano y Administrador |
| Calcular, resolver, publicar, emitir acta final | Bloqueado | Bloqueado | Bloqueado | Escribano, con requisitos de cada operación |
| Consultar y descargar acta final | Bloqueado | Bloqueado | Bloqueado | Escribano y Administrador, sobre una publicación |

Las columnas indican hitos sucesivos. Para los PDF se controla la jornada
del documento: una suspendida no habilita impresión. Cada entrega registra
actor, instante, documento y acción, sin notas. La prueba de actualización
`0046 → 0047` en `actas-jornada.test.js` usa una URL y una operación antiguas
y coteja los bytes tras el cierre. `resultados.test.js` prueba roles, cierre,
aperturas simultáneas y bloqueo directo en PostgreSQL. `SupervisionJornada`
y `ResultadosEdicion` cubren los controles y la confirmación en pantalla.

**Pendiente presencial:** ejecutar la [guía de custodia](../../user-guide.md#custodia-de-planillas-en-2027)
con la impresora del evento, comprobar que todas las firmas y aclaraciones
son legibles al pie, ensayar reimpresión y retiro inmediato y constatar
lacrado, firmas de representantes y traslado. Una descarga no prueba estos pasos.

#### Alcance original

1. Inventariar por rol y momento: planilla propia del Jurado, supervisión, emisión individual, lote, descarga de PDF ya emitido, reimpresión, verificación, detalle de puntajes y resultados. Probar las rutas directamente, además de la interfaz.
2. Comparar [D15](../../voting/decision-questions.md) con el [contrato de actas de jornada](../../voting/actas-jornada-api.md). D15 autoriza al Escribano el PDF individual de una planilla recibida en jornada abierta o cerrada. El lote reúne varias planillas; requiere revisión expresa. Confirmar un circuito que permita firma y aclaración al pie y custodia de sobres cada noche.
3. Con la decisión registrada, aplicar en servidor la misma política temporal y de rol a emisión, lote, descarga y reintentos, incluidos documentos anteriores. Ajustar botones y mensajes. Evitar notas ajenas en vistas previas, JSON de supervisión, cachés compartidas, registros y auditoría. Registrar actor, documento, acción y momento sin copiar las notas.
4. Ensayar impresión, retiro inmediato de la copia, firma, lacrado, traslado y reimpresión controlada con el Escribano y representantes. Documentar responsabilidades en la [guía de uso](../../user-guide.md).

**Aceptación:** las pruebas distinguen jornada abierta, jornada cerrada, edición cerrada y escrutinio habilitado según la decisión. Una URL conocida no permite eludir permisos. Se conserva la votación propia sin conexión y se acredita un circuito practicable de firma y custodia.

## 3. Pruebas de aceptación

| Caso | Resultado esperado |
|---|---|
| Tres noches con totales 3, 4 y 5 | Individual: 4; general: 12; aleatorio: 4 y aporte 0. |
| Dos especialidades por noche: (3+5), (4+5), (5+5) | Individual: (8+9+10)/3 = 9, no 4,5. |
| Padre general con hijos que suman 8, 9 y 10 | 27 una sola vez, sin nota manual del padre. |
| A: individual 5/5/5 y general 3/3/3; B: individual 3/3/3 y general 5/4/4 | A = 14, B = 16. Gana B. La reproducción v1 conserva A = 24, B = 22. |
| Reenvío oficial idéntico o relevo | Cada obligación cuenta una vez. |
| Cero explícito, fila faltante, suspensión, tercios y empate por redondeo | Casos separados con ejemplos aprobados en el paso 1; sin valores improvisados. |
| Sin sesión, Jurado, Administrador y Escribano en cada fase | Solo accesos autorizados por la matriz acordada, también para lote y documentos previos. |

## 4. Cierre del P0

- Ejecutar pruebas enfocadas y suites completas de API y cliente (`npm test` en cada módulo), `npm run build` en `client/` y migraciones en PostgreSQL descartable sobre base nueva y sobre datos v1 de prueba.
- Ensayar tres noches con dos comparsas y tres jurados; comparar cálculo independiente, resultados persistidos y actas. Repetir el control de acceso antes y después del hito autorizado.
- Adjuntar evidencia a la tarea, actualizar contratos y decisiones, y exigir resolución de los bloqueos aplicables antes de habilitar el nuevo motor. La validación integral de la matriz de jurados y las reglas especiales de nominación continúan en P1.
