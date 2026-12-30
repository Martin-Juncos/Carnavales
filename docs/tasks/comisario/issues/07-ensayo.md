# 07 · Custodia y ensayo general

**Verificación técnica completada; pasos presenciales pendientes; depende de 06.** [Plan](../spec.md). [Guía de operación](../../../user-guide.md).

- Acordar con la COC el registro de sobres, responsables, lugar, entrega y recepción por noche puntuable. Separar la constancia de custodia del acceso al contenido. Documentar asistencia al escrutinio y presentación del informe. **Pendiente: acuerdo presencial.**
- Ensayar con Comisario, tres ayudantes, representantes y Escribano: dos extremos del circuito, red intermitente, papel, firmas, traslado, lectura del informe y cierre según D14/D15. **Pendiente: ensayo físico.**
- Ejecutar `npm test` en API y cliente, `npm run build` en cliente y pruebas de migraciones en base descartable. Verificar aislamiento entre ediciones y eliminación completa. Actualizar guía de operación y registrar evidencia del ensayo. **Ejecutado lo automatizable; la evidencia del ensayo físico se registra en papel.**

**Aceptación:** cotejar relojes y planillas con el registro físico, explicar cada
diferencia, comprobar que el Comisario no obtiene notas ni PDF de jurados por URL
directa y demostrar recuperación ante caída del dispositivo con respaldo en
papel. Habilitar solo tras resolver discrepancias y decisiones aplicables.

## Evidencia de la verificación técnica

- Suite completa de API: `424/424` pruebas aprobadas (incluye la nueva
  `secret-voto.test.js`, migraciones, aislamiento entre ediciones y eliminación
  completa). Cliente: `279` Vitest + `57` Node = `336/336`; `npm run build`
  correcto.
- `api/test/modules/comisario/secret-voto.test.js`: con una sesión válida de
  Comisario, todas las rutas de Jurado, Escribano y Resultados responden `401`
  sin sesión y `403` con sesión, con cuerpo `{"error":"sin_permiso"}` y sin
  bytes `%PDF`. Comprueba además que las rutas propias del Comisario siguen
  funcionando y que otros roles sí alcanzan las rutas protegidas.
- Migraciones verificadas con esquemas descartables: historial completo hasta
  `0052`, incluidas `0048`–`0052` del módulo y la eliminación completa.
- Aislamiento entre ediciones y borrado físico cubiertos por las pruebas de
  migraciones, designaciones, marcas, controles, documentos y penalizaciones.
- Guía de operación actualizada con custodia, ensayo, respaldo en papel y
  secreto del voto.

## Pendiente para habilitar

1. Acta de acuerdo con la COC: sobres, responsables, lugar, entrega y recepción
   por noche puntuable; asistencia al escrutinio y presentación del informe.
2. Registro del ensayo general: dos extremos, red intermitente, papel, firmas,
   traslado, lectura del informe y cierre; cotejo de relojes y planillas con el
   registro físico y explicación de cada diferencia.
3. Decisiones abiertas: reloj oficial y sincronización, modelos y firmantes,
   batería, efecto del mínimo de integrantes y tratamiento de informes
   pendientes al cierre. Mantener D14/D15 hasta que se documenten.

La habilitación operativa no se registra en la API: depende de estas decisiones
y del cotejo físico. Las muestras PDF siguen siendo no oficiales.
