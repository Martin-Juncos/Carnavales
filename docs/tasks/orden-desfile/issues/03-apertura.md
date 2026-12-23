# 03. Abrir con la configuración revisada

Depende de 02.

- [x] Retirar la sincronización de `confirmarAperturaNoche` en `PasoOperacionEnVivo.jsx`.
  Indicar los pendientes por comparsa o especialidad y dónde corregirlos.
- [x] En `apertura-noche.js`, validar dentro de la transacción la preparación,
  el orden completo de las comparsas programadas y la concordancia de las
  selecciones con ese orden, respetando los subconjuntos y vacíos permitidos.
  Reutilizar el checklist y `409 apertura_con_bloqueantes`. No completar datos
  al abrir. Preservar publicación, instantánea, auditoría e idempotencia.
- [x] Probar acceso directo a la API, cambios concurrentes, reenvío y apertura
  fallida sin cambios persistidos. Verificar que una noche futura pueda ordenarse
  sin alterar una abierta.
- [ ] Ensayar con Reina primero e intercalar Puesta en escena, Animación,
  Letra y Vestuario de Batería. Comparar IDs y secuencia de la vista previa,
  la planilla recibida y el resumen del jurado para cada especialidad.
- [ ] Ejecutar `npm test` en API y cliente, `npm run build` en cliente y ensayo
  en base descartable. Actualizar contrato de configuración y guía de uso.
