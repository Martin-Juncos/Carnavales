# Importación asistida de nóminas

## Alcance

Lectura local de PDF (texto u OCR español), XLSX y CSV en el navegador.
Revisión obligatoria de cada sujeto, selección explícita de rubros y confirmación
en modal. El archivo no se envía a la API ni a servicios externos. Los motores,
workers e idioma OCR se sirven desde el propio sitio.

El padrón pertenece a la **edición**, no a una noche. La importación respeta
su congelación al abrir la primera noche y no cambia asignaciones de jurados ni
selecciones de planilla por noche. Después se usa el flujo existente de
«Preparar y sincronizar planillas».

## API

Solo `ADMINISTRADOR` en sesión:

- `POST /api/admin/ediciones/:edicionId/comparsas/:comparsaId/importacion/vista-previa`
- `POST /api/admin/ediciones/:edicionId/comparsas/:comparsaId/importacion/confirmar`

Cuerpo común:

```json
{
  "operationId": "UUID generado por el cliente",
  "versionId": "UUID",
  "huellaArchivo": "SHA-256 hexadecimal de los bytes del archivo",
  "items": [{
    "nombre": "Nombre revisado",
    "tipoSujeto": "PERSONA",
    "sujetoId": null,
    "representacion": "Tema o personaje",
    "cargo": "Cargo declarado",
    "origen": "Página 1",
    "integrantes": [],
    "rubroIds": ["UUID"],
    "revisado": true
  }]
}
```

Hasta 500 sujetos, 100 rubros y 100 integrantes por sujeto, cuerpo de 2 MB.
Solo `GRUPO` admite integrantes separados. Parejas se guardan como un único
sujeto con nombre conjunto, como en el panel manual. No se crean puntuaciones.
Para sujetos existentes se conserva su identidad, representación e integrantes.
Los nombres coincidentes requieren elegir explícitamente el sujeto existente;
no se fusionan identidades por similitud. Personas nuevas reciben los valores
por defecto del padrón; la condición de menor no se deduce de nombres ni rubros.

La vista previa devuelve `revision`, `distribucion`, `nuevos`, `existentes` y
`sinRubros`. Las especialidades provienen exclusivamente de `rubro_especialidad`.
Se rechazan rubros de otro tipo/versión, padres con subítems, sin especialidades,
contextos congelados y comparsas inactivas. Las filas generadas requieren
reglamento en borrador; las manuales admiten la versión publicada antes de abrir.
Un sujeto sin rubros seleccionados puede ingresar al padrón; la generación
posterior conserva las reglas nominativas existentes y puede crear sus filas.

Confirmar agrega `confirmar: true` y `revision` obtenida en la vista previa.
La API recalcula la distribución y rechaza cambios de configuración. PostgreSQL
verifica tipos, referencias, congelación y cupos al insertar las filas.
Un fallo revierte sujetos, integrantes, filas, recibo y auditoría juntos.

## Idempotencia y evidencia

Migración `0043`: `importacion_nomina` conserva huellas, resultado e identidad del
administrador. La respuesta incluye referencias de página/fila y cargo por sujeto;
no conserva texto OCR ni el documento original.

Un reenvío equivalente del mismo `operationId`, o del mismo archivo en la misma
comparsa y versión, devuelve el recibo con `repetida: true`. Otro contenido para
esa clave/archivo devuelve `409 importacion_conflicto`. Un archivo corregido
debe subirse como archivo nuevo y sus coincidencias deben revisarse.
No hay reintentos automáticos; tras timeout se puede repetir la misma confirmación.

Los recibos son inmutables y se eliminan únicamente con la eliminación completa
autorizada de la edición. Se audita `nomina_importada` atribuido a la edición.
La API vuelve a comprobar el rol dentro de la transacción.

Errores: `400 importacion_invalida` y validaciones de campos; `401 no_autenticado`;
`403 sin_permiso` o `importacion_sin_permiso`; `404` edición, comparsa o versión
inexistente; `409 padron_congelado` / `importacion_conflicto`.

## Límites de lectura

- PDF hasta 40 páginas; todos los formatos hasta 15 MB.
- PDF: propuestas basadas en posición de columnas; tablas combinadas,
  encabezados y nombres partidos requieren corrección humana. El texto completo
  y el archivo original quedan disponibles mientras se revisa.
- XLSX/CSV: columna `nombre` obligatoria; `tipo`, `cargo`, `representacion`,
  `rubros`, `integrantes` opcionales. Múltiples rubros/integrantes separados
  por punto y coma. XLSX lee todas las hojas con datos. No admite `.xls`.
- No se infieren reglas desde el cargo ni se asignan rubros por semejanza.
- El borrador vive en memoria; recargar o abandonar la comparsa pierde la revisión.
  El recibo confirmado sí queda persistido. No reemplaza la conservación del
  documento fuente por parte de Administración.

## Despliegue

Aplicar `0043` mediante el runner habitual antes de utilizar la API nueva.
No se requiere migrar datos existentes. La migración agrega una tabla y triggers;
no altera votos ni filas previas. Para revertir el despliegue de aplicación,
conservar la tabla y los recibos. No eliminar evidencia de importaciones confirmadas.
