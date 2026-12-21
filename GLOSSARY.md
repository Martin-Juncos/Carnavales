# Glosario de Carnavales 2027

Vocabulario de evaluación y premiación. Las reglas y su evidencia se registran
en [las decisiones de votación](docs/voting/decision-questions.md#hallazgos-del-reglamento-aportado).
Este glosario no sustituye el reglamento ni las reglas confirmadas del proyecto.

## Cargo

Función que ocupa una persona dentro de su comparsa: Reina de Comparsa,
Anunciadora o Solista, por ejemplo. El cargo no determina todos los rubros en
los que puede competir esa persona. No debe confundirse con un rol de acceso
al sistema ni con una distinción obtenida en la premiación.

## Sujeto evaluable

Persona, pareja, grupo, traje, carro u otro participante al que se atribuye
una evaluación. Se distingue de su cargo y de aquello que representa.
Por ejemplo, Ana Gómez es la persona evaluada; Reina es su cargo.

La columna «INTEGRANTE» de la planilla modelo usa una denominación amplia.
En un grupo, sus integrantes son las personas que lo componen: el puntaje del
grupo no es un puntaje individual de cada integrante.

## Rubro

Competencia o aspecto que se evalúa para un sujeto, como Reina de Comparsas,
Reina del Carnaval o Impacto visual. No equivale a la persona evaluada ni
necesariamente a un premio independiente. Cuando un rubro tiene subrubros,
su resultado se obtiene de estos; no recibe una nota manual adicional.

## Clasificación

Orden de los resultados de una competencia, con las resoluciones oficiales
de empates que correspondan. Puede ordenar comparsas o sujetos de un rubro.
No es por sí misma un premio.

## Premio

Distinción adjudicada según el resultado y la regla reglamentaria aplicable.
Una clasificación puede producir varios premios: la elección de Reina del
Carnaval adjudica Reina, Primera Princesa y Segunda Princesa del Carnaval
según sus puestos primero, segundo y tercero, respectivamente. No todo
premio corresponde al primer puesto ni todo rubro puntuado constituye un
premio separado.

## Acta oficial

Documento de resultados emitido por el Escribano sobre una versión publicada.
Se genera en PDF y CSV con hash SHA-256 sobre los bytes de cada archivo, es
versionado e inmutable y registra la clasificación general, los rankings por
rubro, las penalizaciones y las resoluciones de empate. No contiene notas
individuales por jurado. No implica firma digital ni certificación electrónica.

## Categoría de rubro

Agrupación visual o administrativa de rubros. No identifica al sujeto ni
adjudica un premio por sí sola. Por ejemplo, un encabezado «Reina» puede
agrupar rubros sin identificar a la candidata ni a la ganadora.

## Representación

Tema, personaje o concepto artístico que presenta un sujeto. No es su
identidad, su cargo ni el premio al que aspira.

## Comisario de Corsos

Actor operativo designado por jornada (incluidas noches de premiación) para
registrar marcas de desfile, controles e informes con ayudantes. No accede a
puntuaciones de jurados, actas ni resultados.

## Orden de desfile / pasada

Secuencia efectiva en la que desfilan las comparsas en una jornada y, dentro
de cada comparsa, sus pares `(sujeto, rubro)`. Se edita mientras la jornada
sigue en `DRAFT` y se congela al abrirla.
