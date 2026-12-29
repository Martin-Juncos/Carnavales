# Goya 2027: matriz de cumplimiento del reglamento terminado

> **Antecedente anterior a V2.3.** Para decidir cambios usar la [matriz vigente](spec.md).
> En particular, no quitar J3 de Presentador, Reina ni Rey del Carnaval.

**28/12/2026 · Fase 1 · Código `07159b4` · Revisión estática.**
El motor actual puede cambiar el orden de mérito respecto del reglamento:
promedia por noches sin dividir por jurados, excluye aleatorios y elige un
carro acumulado. No usar esta auditoría como certificación del escrutinio.

**Fuente normativa única:** `Reglamento 2027 (terminado).docx`, documento aportado
por el responsable, secciones I–XI y nueve tablas. SHA-256 del archivo original:
`da593cd072c9d372db9189ac3b5758b9a9462cbb4e35bf70d8b00c970891478c`.
No se incorpora el Word al repositorio. Los números remiten a sus apartados,
no a páginas. La [spec anterior](spec.md) y las [decisiones previas](../../voting/decision-questions.md)
explican el software, pero no resuelven dudas normativas.

## Cómo leer la matriz

Cada fila agrupa obligaciones con un mismo control. **Cumple** indica evidencia
en el código para ese control; **Parcial**, cobertura incompleta; **No cumple**,
una diferencia concreta; **No implementado**, sin flujo identificado en el
alcance revisado; **Aclarar**, decisión que no debe tomar el software;
**Externo**, actuación humana o física que el sistema no puede certificar.
La última columna propone cambios o pruebas, no describe funciones ya entregadas.
No se ejecutaron pruebas funcionales ni se inspeccionaron datos, una edición
publicada o procedimientos presenciales. Las rutas de módulos son relativas
a `api/src/modules/` y las líneas corresponden a la revisión indicada.

## I. Disposiciones generales y Comisario

| Apartado y obligación | Estado y evidencia | Acción o comprobación |
| --- | --- | --- |
| COC pública y privada: autoridad exclusiva, resoluciones irrevocables, reformas antes de inscripción | **Externo**. Una cuenta administrativa no acredita una votación de la COC. | Vincular cada aclaración a su acta, alcance y edición. Contrastar el padrón con Aramí, Aymara, Itá Verá, Oh Bahía, Porambá y Tropical; no fijar nombres en código. |
| Designación por mayoría del Comisario para cuatro noches; 1 y 6: colaboradores y acompañante | **Externo**. `comisario/designaciones.js` gestiona la designación operativa, no la convocatoria, elección ni honorarios municipales. | Cotejar designaciones, acompañamiento y responsables con actas. |
| 2–3: orden sorteado, entrada, salida y duración; dos cronómetros digitales sincronizados en cuenta regresiva | **Parcial**. `comisario/marcas.js` registra marcas; no demuestra sincronía de los equipos en ambos extremos. | Ensayar visibilidad, inicio simultáneo, diferencia de relojes y contingencia sin conexión. |
| 4–5 y 12: mesas de ingreso y salida, conteo, formación declarada, lista ante dudas, faltas y firmas | **Parcial**. `comisario/controles.js:4–107` permite conteo manual e incidentes; `comisario/documento-contenido.js:408–415,520–537` identifica las muestras como no oficiales. | Conciliar apertura y cierre con planilla de cada comparsa y firmas del Comisario y representante; verificar firma por falta. |
| 7–10: admisión, contingencias, cabina, torres y carros de sonido | **Parcial**. Los incidentes admiten ampliaciones y referencias a servicio y COC, no prueban la comunicación efectiva. | Ensayar aviso, constancia al cierre y convocatoria con un representante por comparsa si no puede continuar el desfile. La decisión es humana. |
| 11: custodia conjunta con representante de COC cada noche puntuable | **Externo**. La apertura digital no prueba el traslado de los sobres. | Documentar destino por acta, lacrado, firmas artísticas de cada comparsa, custodios, entrega y recepción; ver VI y IX. |
| 13 y V.1.2–3: medición inicial de cada estructura | **No implementado** como control específico en `comisario/controles.js`. | Registrar dimensiones por estructura y acta firmada por todos los presentes con representantes de todas las comparsas. Distinguir incumplimiento de medidas de ausencia. |

## II. Conformación de primera categoría

| Apartado y obligación | Estado y evidencia | Acción o comprobación |
| --- | --- | --- |
| A.1–2: comisión directiva, personería y dos años consecutivos con la estructura requerida | **Externo**. `padron/padron-evento.js:207–231` registra la comparsa, no acredita antecedentes. | Cotejar documentación y habilitación institucional antes de inscribir. |
| A.3: ≥120 integrantes, ≥90 bailarines, ≤30 bailarines menores, ≥30 ritmistas y ≥25 de ellos mayores de 11 | **Parcial**. `comisario/controles.js:4–41` alerta para primera categoría; el conteo no acredita edad ni composición. | Probar cada límite y su vecino inválido. Conciliar con lista, contando al grupo musical en batería sin duplicar personas. No convertir alerta en exclusión automática. |
| A.4: anunciador, reina, frente, bastonera, embajador, estandarte y cordoneros, maestro y porta bandera; equivalentes exigidos de batería | **Parcial**. El catálogo de `reglamento/plantilla-goya.js:115–150` no garantiza presencia efectiva. | Separar requisitos de formación de candidaturas; comprobar faltantes por noche y aplicar solo consecuencias autorizadas. |
| A.4: ≥7 figuras solistas o jefaturas y ≥3 grupos adicionales al frente, ≥5 integrantes por grupo incluidos jefes | **Parcial**. `padron/padron-evento.js:454–557` registra miembros de grupos. | Probar 6/7 figuras, 2/3 grupos, 4/5 integrantes; no contar Comisión de Frente como tercer grupo. |
| A.4: al menos un carro con base 2 × 3 m y una carroza de Reina de al menos 2 m de ancho por 4 m de largo | **Parcial**. Hay sujetos distintos en la plantilla, no una validación dimensional. | Ver I.13. Controlar identidad entre noches, exclusión de alegorías fuera de medida y prohibición de tracción animal. En V.1.3 el espaldar fijo es ornamentación de la carroza. |
| A.4 y V.1.5–7: batería, banda en vivo con grabaciones parciales permitidas, himno y tema inédito de la edición | **Externo** en la verificación artística. La existencia de rubros musicales no acredita los requisitos. | Verificar decisión anual de la COC sobre banda, repertorio, batería sin invitados y cantidad estable; durante el show evaluar solo percusión. |

## III. Inscripción y representación

| Obligación | Estado y evidencia | Acción o comprobación |
| --- | --- | --- |
| Lista de buena fe: documento, cantidad y ubicación; modificaciones hasta cinco días hábiles antes del inicio | **Parcial**. `padron/padron-evento.js:339–374,423–440` registra nombre, minoría de edad y vínculos, no la lista completa ni ese plazo. | Definir calendario hábil, probar día límite y siguiente. Mantener documentos fuera de la planilla de jurado. Recategorización o suspensión requieren resolución. |
| Carpeta en papel o digital con diseños en color y nombres por figura y grupo | **Externo**. La representación textual del sujeto no equivale a la carpeta. | Verificar entrega y disponibilidad para jurados; no exigir carga digital si se entrega en papel. |
| Titular legal y suplente de comisión directiva, acta o declaración firmada, dos representantes artísticos, copias de DNI y credenciales COC | **Externo**. El padrón de concursantes no acredita representación legal. | Cotejar nombramientos escritos y documentación bajo acceso restringido. Solo los artísticos atienden consultas del jurado. |
| Cuatro noches comprometidas tras aceptar honorarios; solo primera categoría compite | **Parcial**. `resultados/resultados.engine.js:298–299` filtra categorías configuradas. | Probar que solo primera entra al campeonato y separar obligación contractual de cuatro presentaciones de las tres noches puntuables. |

## IV. Jurado

| Obligación | Estado y evidencia | Acción o comprobación |
| --- | --- | --- |
| Designación previa por COC, sector privado, imparcialidad, trayectoria, conocimiento, palco fijo y un representante artístico por comparsa cada noche puntuable | **Externo**. Asignación técnica no demuestra idoneidad ni presencia. | Verificar convocatoria, acreditación, ubicación y asistencia. No inferir de «FIJA» que deban repetirse las mismas personas todas las noches. |
| Mínimo tres, número impar y uno por especialidad | **Parcial**. `ediciones/apertura-noche.js:173–216,266–274` controla asignaciones y planillas; la cobertura no acredita por sí sola la composición. | Probar tres personas distintas con J1/J2/J3, falta de una, duplicación y número par. Consultar distribución si hubiera más de tres. |
| IV y VI: planilla individual completa con mínimos y máximos, secreto, firma y aclaración | **Parcial**. `reglamento/planilla.js:156–242` genera por especialidad; `reglamento/planillas-noche.js:89–135` permite seleccionar subconjuntos. | Comparar planilla digital, sin conexión e impresa contra cada fila de V. Probar omisión de una fila obligatoria. Verificar firmas en papel y sobres; no equiparar sesión con firma. |

## V. Rubros de competencia

### V.1 · Tablas 1–7 y resumen de la tabla 8

Los números entre paréntesis identifican jurados, no puntos: 1 Coreografía,
2 Vestuario, 3 Música. Cada evaluación admite hasta cinco puntos. Una celda
sin evaluación no equivale a «No se presentó».

| Apartado | Subrubros y jurados según el Word | J1 | J2 | J3 | Noche |
| --- | --- | ---: | ---: | ---: | ---: |
| 1.1 Diseño e Interpretación | Diseño (2), realización de vestuario (2), temática (1,2,3) | 5 | 15 | 5 | 25 |
| 1.2 Carro Alegórico | Diseño (2), realización y acabados (1,2), impacto visual (1,3) | 10 | 10 | 5 | 25 |
| 1.3 Carroza de Reina | Diseño (2), realización y acabados (1,2), impacto visual (1,3) | 10 | 10 | 5 | 25 |
| 1.4 Coreografía | Coreografía general (1), Comisión de Frente (1,2), grupos (1,2), puesta en escena (1) | 20 | 10 | 0 | 30 |
| 1.5 Grupo Musical en Vivo | Interpretación (3), animación (1,2,3), originalidad (3) | 5 | 5 | 15 | 25 |
| 1.6 Tema Inédito | Letra (1,2,3), melodía (3), originalidad (3) | 5 | 5 | 15 | 25 |
| 1.7 Batería | Armonía (3), ecualización (3), ritmo y cortes (3), vestuario (2), formación y desplazamientos (1) | 5 | 5 | 15 | 25 |
| **Resumen** | **24 subrubros generales, no 24 individuales** | **60** | **60** | **60** | **180** |

**Parcial** en [la plantilla](../../../api/src/modules/reglamento/plantilla-goya.js),
líneas 25–45, 53–113 y 189–242. Coinciden las cantidades, pero en Coreografía
`evolucion_de_grupos` hereda Baile y `puesta_en_escena` incluye Vestuario.
El Word exige J2 en Grupos y no en Puesta en escena. **Los totales pueden dar
60/60/60 con dos filas equivocadas.** Comparar cada combinación de subrubro y
especialidad, incluida la ausencia de J3 en Coreografía, no solo los subtotales.

### V.2–3 · Catálogo que debe contrastarse con la plantilla

- **Fijos, J1 y J2 (2.1–2.12):** Reina de Comparsa, Anunciador/a, Comisión
  de Frente, Bastonera Mayor, Embajador/a, Porta Estandarte Mayor, Cordoneros/as
  de Comparsa, Maestro de Sala y Porta Bandera, Porta Estandarte de Batería,
  Cordoneros/as de Batería, Bastonera de Batería y Mejor Presentador/a.
- **Nominativos/aleatorios, J1 y J2 (3.1 y 3.4–3.13):** Reina y Rey del Carnaval,
  Espíritu del Carnaval, Mejor Traje Femenino y Masculino, Mejor Bailarina y
  Bailarín, Mejor Pareja de Baile, Elegancia, Simpatía y Mejor Grupo de Pasistas.
  Primera y Segunda Princesa (3.2–3.3) son los puestos segundo y tercero
  de Reina del Carnaval: no generan dos notas adicionales.
- **Infantiles (4–11 años inclusive, clase 2016):** Reina Infantil de Comparsa,
  Reina y Rey Infantil del Carnaval, Anunciador/a, Bastonera, Embajador/a,
  Bailarina, Bailarín, Traje Femenino, Traje Masculino y Grupo Infantil.

| Apartado | Estado y evidencia | Cambio o prueba de aceptación |
| --- | --- | --- |
| V.2–3 y menores: catálogo | **No cumple**. `plantilla-goya.js:115–150` contiene 13 fijos individuales, 8 aleatorios y 9 infantiles. | Pasar Mejor Grupo de Pasistas a aleatorios, agregar Elegancia, Simpatía y Reina y Rey Infantil del Carnaval. Verificar 12/11/11 en borrador nuevo. |
| Especialidades individuales | **No cumple**. `plantilla-goya.js:25–45` incluye J3 en Presentador y Reina/Rey del Carnaval. | Dejar J1/J2 y verificar criterios descriptivos, incluidas ambas pasadas de Reina de Comparsa en una misma noche. No inferir especialidades infantiles por analogía. |
| 2.3, 2.7–8, 2.10 y 3.10 | **Parcial**. `padron/padron-evento.js:454–557` identifica integrantes de grupos, no de todas las parejas. | Frente ≥5, exactamente dos cordoneros por conjunto. Impedir que ambos tipos de cordoneros o Maestro y Porta Bandera compitan en Pareja. Verificar bandera institucional durante el desfile. |
| V.3: máximo 4 pasistas nominados por rubro y 3 nominaciones por persona | **No cumple**. `plantilla-goya.js:221–242` propone 3 por rubro; `reglamento/planilla.js:366–533` no acredita el límite personal transversal. | Probar 4.º/5.º nominado y 3.ª/4.ª nominación sin duplicar por jurado. Aclarar cómputo de parejas, trajes y grupos de ≥5 antes de aplicar un cupo individual a colectivos. |
| 3.1–3.3, 3.13 y menores | **Parcial**. La plantilla prevé tres puestos para Reina; `esMenor` no prueba edad exacta. | Reina del Carnaval mayor de 18: probar 18/19. Controlar edades 3/4/11/12, grupos infantiles y mayores de ≥5, y segunda/tercera posición sin duplicar votos. |

## VI. Puntuación, campeonato y premios

Evidencia: [motor 2027 y clasificación](../../../api/src/modules/resultados/resultados.engine.js).
Separar el premio de cada participante del aporte de su rubro al campeonato.

| Regla | Estado y evidencia en el motor | Cambio o prueba de aceptación |
| --- | --- | --- |
| Escala 1–5; ausencia del rubro = 0 | **Cumple** en el cálculo, líneas 121–127: exige entero y equivalencia entre cero y ausencia. | Aceptar 1 y 5; rechazar 0 ordinario, 6 y ausencia con nota positiva. |
| Sumar generales | **Cumple** en la acumulación, 144–167: divisor 1 para `FIJO_GENERAL`. | Reconstruir cada subtotal por noche y jurado; no confundir acumulación con el tope pendiente. |
| V.1.2: mejor carro de cada noche | **No cumple**, 162–167 y 319–347: elige después de acumular. | Para A = 25,12,25 y B = 12,22,12 debe aportar 72, no 62. Registrar selección y empates nocturnos; no mezclar Carroza de Reina. |
| V.1.4: promedio de grupos | **Aclarar**, 135–150: se suman filas y se restringen sujetos múltiples. | Definir si se promedia por grupo, jurado o ambos y cómo se conservan los 10 puntos de la tabla. Confirmar si Comisión de Frente aporta también por 2.3. |
| VI.1: máximo de 75 por general | **Aclarar**: V.1.4 da 30 por noche, es decir 90 en tres; los otros seis dan 75 cada uno. | La tabla da 540 en tres noches y siete topes de 75 dan 525. Consultar qué prevalece; no recortar ni normalizar. |
| VI.2: fijos individuales hasta 5 | **No cumple**, 149–167: suma ambos jurados y divide solo por noches. | Seis notas de 5 en tres noches dan 10 hoy; deben aportar 5. Probar además 1 y 5 cada noche → 3. |
| VI.2: incluir nominativos y aleatorios | **No cumple**, 135–140, 294–297 y 324–327: excluye `ALEATORIO` y restringe varios sujetos aportantes. | Admitir varios candidatos sin sumar todos; probar que un aleatorio válido cambia el total una sola vez. No basta activar `sumaAComparsa`. |
| Mejor promedio nominativo por comparsa y rubro | **Aclarar**: la selección del máximo en 324–327 no distingue alternativas temporales. | Con promedios nocturnos A = 5,1,5 y B = 1,5,1, el mejor por noche da 5 y el mejor promedio final 11/3. Solicitar elección y regla para empates. |
| VI.2: máximo individual 120 | **Aclarar**: 12 fijos + 11 evaluaciones independientes identificadas dan 115 a 5 cada una. | Solicitar el desglose de los 120. El documento no enumera 24 rubros individuales. No crear un rubro ni asignar los 5 faltantes a infantiles. |
| Reina Infantil de Comparsa: mejor traje | **Parcial**, 129–134 y 145–171: compara series acumuladas de una candidata; 295 excluye su aporte. | Probar uno y dos trajes, sin contar el espaldar como vestuario. Aclarar si «puntaje final» es el premio o el campeonato y el alcance para los demás infantiles. |
| Tabla 9: total con dos decimales sin redondeo | **No cumple**, 180–197: redondea después de clasificar. | Mostrar 645,6789 como 645,67, conservando precisión interna. Conciliar por comparsa los siete generales, promedios, descuentos y total con el acta. |
| Desempate para comparsa ganadora | **No cumple**, 368–386: clasifica por total y registra empate sin comparar generales. | A igual total, gana la de más generales. Aclarar si se compara antes o después del truncamiento, si los generales son netos y qué hacer si persiste el empate. |
| Premios individuales por mayor puntaje | **Parcial**, 239–289: clasifica sujetos y detecta empates premiados. | Verificar puestos derivados de Reina y no adjudicar empates por orden de identificador. No extender el desempate de comparsa a individuos. |
| Ausencia y sustitución justificada por fuerza mayor | **No implementado** en la clasificación, 239–269: no filtra por asistencia personal. | Separar asistencia de la nota cero. Probar exclusión individual por faltar una noche puntuable y aporte del sustituto justificado sin editar votos ni sustituir el historial. |

## VII. Desarrollo del corso

| Obligación | Estado y evidencia | Acción o comprobación |
| --- | --- | --- |
| 1 y horarios: concentración 15 minutos antes, desfile de 60 minutos y show de 5 a 8 | **Parcial**. `comisario/marcas.js` permite registrar tiempos; no se verificó el reloj oficial. | Ensayar extremos y desvíos de un segundo. Separar alerta de resolución sancionatoria. |
| 1–3: paradas injustificadas, violencia, desorden, ebriedad y averías | **Externo** con soporte de incidentes en `comisario/controles.js`. | Ensayar registro y comunicación a COC; apartar el carro averiado sin detener a las demás comparsas. |
| 4: aviso climático antes de las 20:00 y reprogramación; noche iniciada e incompleta no computable | **Parcial**. `resultados/resultados.js:85–102` selecciona noches cerradas, no suspendidas. | Simular suspensión tras desfile parcial, conservar evidencia y excluir toda la noche. Aclarar divisor y elegibilidad si no se recuperan tres noches; no promover premiación. |
| Sorteo rotativo, premiación en orden inverso y excepciones por WhatsApp o COC | **Parcial**. `padron/padron-evento.js:661–713` guarda orden manual en borrador sin repetidos. | Contrastar rotación con sorteo; proponer orden desde clasificación firme, campeona última. Conservar acuerdo de excepción y aclarar empates. |

## VIII. Sanciones, incumplimientos y prohibiciones

| Obligación | Estado y evidencia | Acción o comprobación |
| --- | --- | --- |
| Pirotecnia sonora, fuegos artificiales, propaganda y temas partidarios, discriminatorios u ofensivos | **Externo**. `comisario/controles.js` permite constancias, no valoración automática. | Registrar hecho, descargo y resolución competente sin inventar deducciones. |
| 0,50 por minuto de retraso de ingreso o exceso de salida; show contra Batería | **Parcial**. `escribano/penalizaciones.js:58–76` usa minutos enteros y 0,50; motor 209–216 y 316–350 separa descuentos. | Dos minutos de exceso de show restan 1 solo en Batería. Aclarar fracciones y si el show inferior al mínimo se penaliza. |
| Más de 30 minutos de retraso de ingreso cede turno al final | **Aclarar**. El código marca cesión y limita el descuento a 30 minutos; el texto menciona cesión, no ese tope. | Probar 30 y 31 minutos y comprobar el cambio efectivo del orden. Solicitar resolución sobre el descuento, sin extender la cesión a salida. |
| Incumplimiento de integrantes comprobado en la totalidad de noches | **Parcial**. `escribano/penalizaciones.js:49–56` y motor 207–209,368–375 aplican exclusión por penalización, no acreditan todas las noches. | Comparar una noche insuficiente contra todas. Precisar si incluye premiación, suspensión y premios individuales antes de excluir. |
| Ausencia parcial (50 %) o total: cero en atributos no presentados y sanción de 1.000 entradas anticipadas | **No implementado** como flujo conjunto en `escribano/penalizaciones.js`. | Precisar base del 50 %. Separar constancia económica de puntos; no sobrescribir notas recibidas ni imputar cero a atributos presentes. |
| Impugnaciones y pedidos escritos hasta 48 h después de cada noche; COC resuelve antes de la siguiente | **No implementado** como expediente con plazos en los controles revisados. | Registrar presentación, evidencia, hora y resolución; probar el límite y consultar plazos solapados o última noche. No modificar el voto original. |

## IX. Apertura de sobres y escrutinio

| Obligación | Estado y evidencia | Acción o comprobación |
| --- | --- | --- |
| Escribano abre con Comisario y representantes, a puertas cerradas; medios audiovisuales en silencio | **Parcial**. `resultados/resultados.js:62–79,108–123` exige apertura explícita para ediciones aplicables y registra el acto. | Verificar bloqueo antes de abrir y ensayar recepción de sobres, asistentes y custodia con Escribano y COC. El acceso físico no concede permisos digitales de lectura. |
| Copia simple de planillas y acta a delegados con 48 h de antelación a premios | **Parcial**. `actas/actas.js:90,239` genera y descarga actas; no acredita entrega de ambas copias. | Conciliar copias con resultados, destinatario, versión y hora de entrega. Probar emisión tardía sin confundir este plazo con el de impugnación. |

## X. Presentaciones oficiales

**Externo.** Reina y Rey del Carnaval representan a Goya. Ante imposibilidad,
el orden es Primera Princesa, Segunda Princesa, Reina de Comparsas o figura
designada por la COC. Contrastar con el acta y documentar la designación:
no recalcular puestos ni elegir automáticamente entre varias reinas.

## XI. Cláusula de protección

**Parcial.** La precarga en borrador vacío (`reglamento/plantilla-goya.js:272–369`)
y los tipos de sanción en `escribano/penalizaciones.js` no demuestran por sí
solos que toda modificación esté impedida una vez iniciada la competencia.
Probar rechazo de cambios posteriores y de sanciones no previstas. Verificar
firmas de representantes y municipio. Rige desde 2027 y siguientes; toda
reforma requiere pedido y aprobación por mayoría de la COC. No aplicar
cambios retroactivos a ediciones, resultados o votos históricos.

## Prioridad de adecuación y evidencia de cierre

1. **Resolver antes de certificar el cálculo:** solicitar a la COC ejemplos
   numéricos para Coreografía, grupos, Comisión de Frente, 120 puntos,
   infantiles, mejor nominado, suspensión, descuentos y empates. Registrar
   por separado qué decidió, cuándo, para qué edición y con qué acta.
2. **Versionar plantilla y cálculo juntos.** No basta modificar la precarga:
   puede devolver `ya_aplicada` en una edición existente. Revisar el borrador
   real antes de publicar, sin regenerar una edición congelada. Contrastar
   con [configuración](../../voting/configuracion-api.md) y
   [resultados](../../voting/resultados-api.md); actualizar contratos al implementar.
3. **Validar padrón, planillas y operación.** Ensayar inscripción, apertura,
   presencia, sustituciones, controles, sanciones e impugnaciones. Actualizar
   [penalizaciones](../../voting/penalizaciones-api.md) y guías por rol según
   las resoluciones, distinguiendo lo digital de la custodia física.
4. **Verificar independientemente.** Usar las seis comparsas, tres noches
   puntuables y premiación. Comparar planillas, aportes por noche, descuentos,
   puestos y acta con cálculo independiente; incluir los casos de esta matriz
   en [pruebas del motor](../../../api/test/modules/resultados/motor-2027.test.js)
   y ensayar presencialmente sobres, firmas y entrega. Estas pruebas están pendientes.
