# Issue 03: precarga editable del proyecto Goya 2027

Fuente: `PROYECTO reglamento 2027 ultimo.docx` aportado por el usuario.
Es una referencia para el borrador, no una aprobación del reglamento.

- Aplicar `GOYA_PROYECTO_2027_V1` solo en borradores vacíos. Conservar el
  reconocimiento idempotente de `GOYA_BASE_V1`, sin convertir datos existentes.
- Cargar 7 fijos generales, 24 subrubros, 13 fijos individuales, 8 aleatorios
  y 9 infantiles. No crear premios duplicados ni un premio «Rubro Aleatorio».
- Usar las celdas de las tablas de generales: 12 notas por especialidad. En
  Coreografía son 6 notas (30 puntos), pese a los 25 indicados en la prosa.
- Mantener las dos apariciones de Comisión de Frente en el borrador y avisar
  para que se revise su alcance. Fuera de los generales, asociar Baile y
  Vestuario en individuales, aleatorios e infantiles, más Batería en Reina del
  Carnaval, Rey del Carnaval y Mejor Presentador/a.
- Precargar los nueve rubros infantiles como premios individuales que no aportan
  al puntaje general. No activar automáticamente la excepción de cálculo de
  Reina Infantil; la administración debe asociar los trajes cuando corresponda.
- Precargar 3 nominaciones por comparsa y rubro aleatorio. El máximo transversal
  de 4 rubros distintos y las restricciones de composición de grupos no son
  parámetros del catálogo; requieren validaciones de participación aparte.

Verificación: `api/test/modules/reglamento/plantilla-goya.test.js` y
`client/src/features/admin/ediciones/PasoReglamentoPlantilla.test.jsx`.
