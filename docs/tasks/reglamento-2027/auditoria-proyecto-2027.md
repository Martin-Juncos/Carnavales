# Goya 2027: auditoría del tramo aprobado

> Antecedente histórico. Consultar la [matriz vigente V2.3](spec.md).

**14/12/2026 · `feat/brecha-estructural-2027` · `24b349a`**

**Corte confirmado por el responsable:** el último contenido aprobado es «MEJOR GRUPO INFANTIL» (§425). El primer texto rojo (`FF0000`) es «PROCEDIMIENTO PARA LA PUNTUACION DEL JURADO» (§427). Desde ese título inclusive hasta el final es borrador, aunque se vuelva a usar negro. Esta revisión sustituye la comparación inicial con el documento completo.

Fuente: `PROYECTO reglamento 2027 ultimo.docx`, SHA-256 `4AD2531E76463F41A415B5D8EECF5563435D557F8E93535AF21A849DE9E608F1`. § indica la posición del párrafo en `word/document.xml`, desde 1, incluidos vacíos y celdas; no es un número de artículo.

**Dictamen: cumplimiento parcial.** El motor suma los generales y separa los aleatorios de la clasificación de comparsas. No promedia los fijos individuales ni los aleatorios. Tampoco asegura la selección del mejor traje infantil. El secreto del voto, la composición del jurado y las nominaciones requieren controles adicionales. La posibilidad de configurar una regla no demuestra que la edición la tenga cargada.

## 1. Cálculo aprobado y resultado observado

Los §§110–115 distinguen tres formas de participación. El [motor v1](../../../api/src/modules/resultados/resultados.engine.js#L38) suma por sujeto y rubro. El [cálculo general](../../../api/src/modules/resultados/resultados.engine.js#L167) distingue `null`, `NOMINATIVO` y `ALEATORIO`, pero no distingue promedio de acumulación. Una categoría visual no cambia la fórmula.

| Regla aprobada | Ejemplo: totales nocturnos 3, 4 y 5 | Resultado de la rama |
|---|---|---|
| Fijo individual: promediar tres noches | 4 | **No cumple:** 12 tanto con tipo fijo como nominativo. |
| Fijo general: acumular | 12 | **Cumple la suma:** 12. Falta verificar la matriz cargada. |
| Aleatorio: mismo promedio que el individual | 4 en el rubro, 0 en la general | **Parcial:** 12 en el rubro y 0 en la general. |

**Impacto en Mejor Comparsa.** Prueba con una raíz fija individual y otra general, un sujeto por rubro y sin descuentos:

| Comparsa | Individual | General | Motor actual | Promedio individual + general |
|---|---|---|---:|---:|
| A | 5, 5, 5 | 3, 3, 3 | **24** | 14 |
| B | 3, 3, 3 | 5, 4, 4 | 22 | **16** |

El orden se invierte. En un aleatorio con igual divisor para todos, promediar cambia el puntaje publicado aunque conserve el orden. El §434 sobre sumatoria es borrador y no contradice la regla aprobada. Quedan por precisar redondeo, divisor si no se completan tres noches y consolidación de varios sujetos por comparsa.

## 2. Premios y condiciones de participación

| Referencia aprobada | Estado | Hallazgo |
|---|---|---|
| §79, 110, 115: primera categoría y agrupaciones | Parcial | La [API](../../../api/src/modules/resultados/resultados.js#L17) usa `PRIMERA` por defecto, pero permite incluir `AGRUPACION` en la general. Las agrupaciones pueden competir en aleatorios; no por Mejor Comparsa. |
| §119–131: 13 fijos individuales | Configurable | Hay personas, parejas, grupos y rubros. Revisar el catálogo completo, distinguir Comisión de Frente individual del subrubro de Coreografía y contemplar pista y carroza de Reina en la misma noche. La [API del padrón](../../voting/configuracion-api.md) no registra pasadas repetidas; el jurado puede considerarlas conjuntamente. |
| §60, 121, 125–129, 414, 425: grupos y parejas | Parcial | El padrón identifica integrantes. No se acreditan controles automáticos de comisión de mínimo cinco, dos cordoneros, exclusiones de Mejor Pareja ni nominación de todos los grupos elegibles. Tres grupos de cinco para estructura y grupos de cuatro para premio son condiciones de etapas distintas. |
| §115, 404: nominaciones | Parcial | El [tope por rubro y comparsa](../../../client/src/features/admin/ediciones/PasoReglamento.jsx#L1020) admite tres sujetos. No se acredita el límite de cuatro rubros aleatorios distintos por comparsa. Precisar cómo contar las «tres nominaciones» por bailarín y rubro, especialmente dentro de parejas y grupos. |
| §119, 405–414, 417–425: elegibilidad | Parcial | Verificar edad de las reinas, residencia en Goya de Reina del Carnaval y franja infantil de 4 a 11 años. No se acreditó validación automática de todos estos requisitos. |
| §405–407: Reina y dos princesas | Parcial | [Tres puestos configurables](../../../api/src/modules/actas/acta-contenido.js#L73) sobre una clasificación. En una simulación con A, B y C empatadas en 15 y A elegida primera, la [derivación del acta](../../../api/src/modules/actas/acta-contenido.js#L149) solo devuelve Reina. Quedan dos candidatas sin ordenar. El tramo aprobado no define el desempate; se necesita detectar el podio incompleto antes de oficializarlo. |
| §417: Reina Infantil | No cubierto específicamente | Si lleva dos trajes, solo el de mayor puntaje aporta al total de comparsa. El máximo genérico de un nominativo no garantiza vinculación de trajes a la niña ni su aporte correcto. El espaldar fijo se considera carro, no vestuario. Precisar si se compara por noche o al consolidar y cómo representar esta excepción a «solo fijos» del §110. |

## 3. Jurados, planillas y custodia

- **Composición (§84–100), parcial.** La [apertura](../../../api/src/modules/ediciones/apertura-noche.js#L75) comprueba cobertura de especialidades configuradas. La [unicidad](../../../api/migrations/0007-asignaciones-jurado.sql#L74) es por noche, especialidad y persona. No garantiza por sí sola al menos tres personas distintas, número impar ni una por especialidad. Verificar además las atribuciones del J3 (§90–98), incluidas las equivalencias Locutor/Presentador y Banda/Grupo Musical.
- **Secreto (§40, 105), riesgo vigente.** Aunque la consulta de resultados espera el cierre total, el Escribano puede [emitir actas durante una noche abierta](../../voting/actas-jornada-api.md) que [incluyen las notas](../../../api/src/modules/actas/acta-jornada-contenido.js#L558). Esto permite acceso previo al escrutinio; no demuestra que alguien haya consultado votos. Acordar impresión y custodia restringidas. El §40 ya exige sobre cerrado, lacrado, firmas de representantes artísticos y traslado bajo custodia cada noche puntuable.
- **Firma (§106), parcial.** El [PDF individual](../../../api/src/modules/actas/acta-jornada-contenido.js#L669) incluye espacio para firma del jurado. Verificar en papel firma y aclaración al pie. No confundir este requisito aprobado con la certificación y entrega de copias del borrador.

## 4. Matriz aprobada de generales (§135–401)

La [configuración](../../voting/configuracion-api.md) permite asignar especialidades a subrubros y el [motor](../../../api/src/modules/resultados/resultados.engine.js#L56) suma los hijos para el mismo sujeto sin nota adicional del padre. Verificar esta matriz contra cada planilla real. Los números entre paréntesis identifican jurados: 1 Baile/Coreografía, 2 Vestuario, 3 Batería/Música/Sonido.

| Rubro | Subrubros y jurados | J1 | J2 | J3 | Total |
|---|---|---:|---:|---:|---:|
| Diseño e Interpretación | Diseño (2), realización (2), temática (123) | 5 | 15 | 5 | 25 |
| Carro Alegórico | Diseño (2), acabados (12), impacto (13) | 10 | 10 | 5 | 25 |
| Carroza de Reina | Diseño (2), acabados (12), impacto (13) | 10 | 10 | 5 | 25 |
| Coreografía | General (1), comisión (12), evolución (1), puesta (12) | 20 | 10 | 0 | 30 |
| Grupo Musical | Interpretación (3), animación (123), originalidad (3) | 5 | 5 | 15 | 25 |
| Tema Inédito | Letra (123), melodía (3), originalidad (3) | 5 | 5 | 15 | 25 |
| Batería | Armonía (3), ecualización (3), ritmo y cortes (3), vestuario (2), formación (1) | 5 | 5 | 15 | 25 |
| **Suma de celdas** | **36 notas con un sujeto por rubro** | **60** | **60** | **60** | **180** |

**Inconsistencia dentro del tramo aprobado:** el texto anuncia 25 por rubro (175), pero Coreografía tiene seis notas máximas de 5 (30). El subtotal impreso 55 + 60 + 60 da 175, mientras las filas dan 60 + 60 + 60 sin ajuste. Solicitar a la COC una corrección escrita antes de fijar el máximo. Las tablas sí establecen máximos de 5; la escala completa y el uso del cero aparecen después del corte.

## 5. Organización y controles presenciales aprobados

Estos puntos requieren evidencia de la organización. Su ausencia en el software no prueba incumplimiento en el evento.

| Párrafos | Control por verificar |
|---|---|
| §6–29, 44–47, 70–80 | Autoridad de la COC, seis asociaciones enumeradas, designaciones, personería, antigüedad, convenios, credenciales y representantes. |
| §29–42, 73–78, 101–104 | Comisario y al menos tres ayudantes, cronómetros sincronizados, orden sorteado, conteo y planillas firmadas, incidentes, lista de buena fe con DNI y plazo de cinco días hábiles, carpeta artística, palco y representante por comparsa. El sistema admite padrón y orden; el bloqueo al abrir no acredita el plazo de inscripción. |
| §48–68 | Mínimo de 120 integrantes, 90 bailarines, hasta 30 menores de esos 90, 30 ritmistas con 25 mayores de 11; siete figuras, cargos, tema inédito y banda según decisión anual. La exigencia está aprobada; la sanción del §509 no. |
| §62, 66, 164, 191, 313 | Medidas mínimas de carro 2 × 3 m y carroza 2 × 4 m, acta de medición inicial, continuidad entre noches y batería estable sin invitados. |

## 6. Borrador desde §427: exclusiones del dictamen

| Tema | Qué cambia respecto de la revisión inicial |
|---|---|
| §428–434: planillas, escala 1–5, cero, suma | La escala y el cero ya existen en la [base v1](spec.md). El texto posterior no modifica los promedios aprobados. |
| §438–446: mejor nominativo, un carro, desempate | El §164 define el premio al mejor carro, no cuántos aportan a la general. El valor predeterminado de dos carros y el desempate manual **no son incumplimientos demostrados** por este Word. |
| §448–521: protocolo, suspensión, horarios, sanciones y ausencias | No exigir cambios por el punto fijo frente a 0,50 por minuto de batería ni por la exclusión de premios ante falta de integrantes. Son propuestas. |
| §523–555: apertura, omisiones, certificación, copias y cláusulas finales | No exigir asignación excepcional de 5 ni entrega de copias en 48 horas. Sí siguen vigentes secreto, custodia y firma por los artículos anteriores al corte. |

## Evidencia y prioridad

Se inspeccionaron el XML y los estilos del DOCX, el código y los contratos. Desde `api/`, `node --test test/modules/resultados/resultados.engine.test.js test/modules/actas/acta-contenido.test.js`: 15 aprobadas, 0 fallidas. Se ejecutaron además los ejemplos de promedio, inversión del orden y empate triple sobre funciones puras. No se verificaron PostgreSQL, navegador, una edición cargada ni procedimientos presenciales.

Prioridad: corregir la ponderación de individuales y aleatorios, proteger el secreto y validar jurados y matriz antes de abrir. Confirmar con la COC la inconsistencia aritmética, el tratamiento de varios sujetos y los casos no definidos antes de cerrar el cálculo oficial.
