# 01. Preparar las filas antes de ordenar

- [ ] Reproducir con Reina de Comparsa ya ordenada y filas generales faltantes.
  Comparar orden guardado, selección nocturna y resumen del jurado para localizar
  dónde cambia la secuencia. Cubrir el caso con una prueba de regresión.
- [x] Separar en `sincronizar-planilla.js` la preparación de sujetos y filas
  de la selección por noche. Revisar también la preparación de escalas para
  que retirar la sincronización al abrir no deje un paso sin acceso.
- [x] Al entrar a Orden de desfile, detectar faltantes sin escribir. Si los hay,
  mostrar qué se creará y para qué comparsas, y pedir confirmación en modal
  antes de preparar automáticamente. No ocultar el alcance por versión de la
  generación actual. Si se cancela, permitir consultar sin confirmar un orden parcial.
- [ ] Reutilizar los generadores en borrador. Respetar exclusiones, nominaciones
  y elementos de carga manual. Mostrar qué falta registrar. Recargar al terminar.
- [ ] Probar reingreso, doble confirmación, fallo parcial y reintento sin
  duplicados, permisos de administrador y auditoría. Nunca escribir desde un GET.
