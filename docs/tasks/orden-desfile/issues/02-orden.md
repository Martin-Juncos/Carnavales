# 02. Confirmar el orden y revisar las planillas

Depende de 01.

- [x] En `OrdenDesfileComparsa.jsx` mostrar rubro y subrubro, participante
  cuando corresponda y especialidades. Marcar pendientes al final. Mantener
  juntos los rubros de una persona y permitir mover cada criterio general.
- [x] Confirmar en modal el orden completo, incluso con filtros activos.
  Reutilizar `orden-desfile.js`: validar los pares activos y propagar en una
  transacción solo a noches competitivas en borrador. Rechazar datos desactualizados.
- [x] Preparar las selecciones nocturnas antes de abrir. Conservar subconjuntos
  manuales y vacíos explícitos. Ante nuevas candidatas, mostrar diferencias y
  permitir incluirlas o mantener la selección con confirmación. Evitar reemplazar
  una selección parcial por todas las candidatas al sincronizar.
- [x] Mostrar la secuencia final por noche y especialidad. Probar altas tardías,
  filtros, varias comparsas, selecciones parciales, vacías y noches ya abiertas.
