# Importación asistida de nóminas

## Estado

Implementación y pruebas técnicas verificadas; ensayo con archivo original
pendiente. Alcance confirmado: PDF, XLSX y CSV, procesamiento local,
revisión administrativa y guardado previo a la congelación del padrón.

## Contratos de referencia

- [Configuración](../../voting/configuracion-api.md)
- [Decisiones D6/D8](../../voting/decision-questions.md)

## Criterios de aceptación

- Leer texto PDF y OCR local para páginas escaneadas; permitir corregir
  asociaciones de tablas complejas y consultar la fuente.
- Importar XLSX/CSV con columnas explícitas y conservar referencias de origen.
- Revisión obligatoria: identidad, tipo, representación, integrantes y rubros.
- Distribuir según especialidades configuradas y validar contexto en API.
- Guardado atómico con confirmación, RBAC, auditoría e idempotencia.
- Señalar posibles duplicados, sin fusionar personas por nombre silenciosamente.
- Mantener congelación y separación entre padrón de edición y planilla por noche.

## Verificación

- Cliente: 251 pruebas de componentes y 61 pruebas Node aprobadas; build correcto.
- Lectura en navegador: CSV, XLSX, PDF con texto y PDF escaneado sintéticos.
- API: pruebas de permisos, cambio de configuración tras previsualizar,
  congelación tras abrir noche, rollback por cupos, idempotencia concurrente,
  recibos inmutables y eliminación completa aprobadas.
- Suite completa de API: 394 pruebas aprobadas. Las dos pruebas ampliadas de
  importación se ejecutaron además de forma enfocada y aprobaron.
- Migraciones: prueba del historial e idempotencia aprobada, incluida `0043`.
- Revisión visual: fixture con API simulada; no sustituye el ensayo integrado
  con el documento original ni verifica la calidad de extracción de Ita Vera.
- La migración se ejecutó solo en esquemas descartables de pruebas.

## Ensayo pendiente

Aplicar `0043` al entorno de prueba autorizado, abrir la comparsa en
«Comparsas y figuras» y usar «Importar nómina». Revisar especialmente nombres
repetidos, parejas, integrantes, rubros partidos y representación antes de
confirmar. Hace falta el archivo original de Ita Vera para evaluar su extracción
real; las imágenes/texto de la conversación no equivalen al PDF original.

