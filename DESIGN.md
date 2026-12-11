# Carnavales 2027

## Overview

El panel administrativo conserva su identidad visual existente. La importación
de nóminas es una extensión operativa de «Comparsas y figuras»: prioriza revisar
la fuente y los datos antes de confirmar.

## Colors

La fuente de tokens es `client/src/styles/tokens.css`, con variantes clara y
oscura. Usar `--color-ink`, `--color-surface`, `--color-surface-subtle`,
`--color-border` y los tokens semánticos de advertencia y foco.

## Typography

Heredar la tipografía del panel. En el importador, encabezado de 1,25 rem,
subencabezados de 1 rem y texto con interlineado 1,5. Limitar párrafos a 75ch.

## Layout

El importador organiza la revisión en dos columnas: fuente y navegación (1fr),
registro editable (2fr), con separación de 1,5 rem. A 760 px o menos se apilan.
Los campos ocupan el ancho disponible y las acciones pueden envolver.

## Components

Reutilizar `Button` y `Modal`. Mantener etiquetas visibles, estados de carga,
errores con `role="alert"` y resultados con `role="status"`. La revisión
explícita habilita la vista previa; el modal precede al guardado.

## Do's and Don'ts

- Mostrar el contexto de edición y comparsa.
- Conservar la fuente accesible durante la revisión.
- No comunicar estados únicamente mediante color.
- No presentar una propuesta OCR como dato confirmado.
- No reemplazar controles compartidos por variantes específicas de esta pantalla.
