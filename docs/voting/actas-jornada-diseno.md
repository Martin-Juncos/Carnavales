# Diseño físico y funcional: actas individuales de registro de votación por jornada (`0039`)

> **Aprobado e implementado en la migración `0039`.** Extiende la custodia de
> jornadas (`0036`) y el modelo de actas oficiales (`0035`) para permitir que el
> `ESCRIBANO` emita e imprima un acta individual por cada planilla de jurado
> recibida, con firma manuscrita de jurado y escribano como segunda prueba física
> de la votación. El contrato vigente de API está en [actas-jornada-api.md](actas-jornada-api.md).

## 1. Excepción acotada a `D15` y alcance de `D20`

- **Excepción acotada a `D15`:** el secreto estricto de puntajes antes del cierre
  total se flexibiliza **únicamente** dentro del PDF oficial emitido por el
  `ESCRIBANO` para una `planilla_recibida` concreta.
  - Solo el `ESCRIBANO` puede emitir, listar, descargar o verificar estas actas
    (tanto con la noche `OPEN` como `CLOSED`). `JURADO` y `ADMINISTRADOR` reciben
    `403 sin_permiso`.
  - Ningún endpoint JSON ni el DOM de la interfaz web devuelven puntajes
    numéricos; las calificaciones residen exclusivamente dentro del archivo PDF
    descargado tras confirmación explícita y auditoría.
  - Cada acta individual muestra **exclusivamente** las calificaciones de esa
    planilla (nunca votos de otros jurados, promedios ni rankings).
- **Alcance de `D20`:** materializa las planillas imprimibles individuales por
  jornada mediante documentos PDF inmutables, versionados por emisión y
  verificables mediante SHA-256 sobre los bytes exactos almacenados. No incluye
  firma digital ni certificación legal ([actas-diseno.md §7](actas-diseno.md#7-emisión-sin-firma-digital-ni-certificación-diseñada)).

## 2. Modelo físico (`0039-actas-planilla-jornada.sql`)

Tabla `acta_planilla_jornada`:

- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `edicion_id uuid NOT NULL REFERENCES edicion (id) ON DELETE RESTRICT`
- `noche_id uuid NOT NULL`, FK compuesta `(noche_id, edicion_id) → noche (id, edicion_id)`
- `planilla_id uuid NOT NULL REFERENCES planilla_recibida (id) ON DELETE RESTRICT`
- `numero integer NOT NULL CHECK (numero > 0)` con `UNIQUE (edicion_id, numero)` —
  numeración correlativa por edición (`Acta N° 0001`, `0002`...).
- `generada_por text NOT NULL REFERENCES usuario (id) ON DELETE RESTRICT`
- `generada_en timestamptz NOT NULL DEFAULT clock_timestamp()`
- `operation_id uuid NOT NULL UNIQUE`
- `hash_planilla_origen text NOT NULL CHECK (hash_planilla_origen ~ '^[0-9a-f]{64}$')` —
  vinculado exactamente a `planilla_recibida.hash_contenido`.
- `contenido bytea NOT NULL`, `hash_sha256 text NOT NULL CHECK (hash_sha256 ~ '^[0-9a-f]{64}$')`,
  `tamanio_bytes integer NOT NULL CHECK (tamanio_bytes > 0)` con
  `CHECK (octet_length(contenido) = tamanio_bytes)` y `content_type = 'application/pdf'`.

### Triggers, bloqueos y auditoría

- **Orden canónico de bloqueos:** `pg_advisory_xact_lock(hashtextextended('actas-jornada:' || edicion_id, 0))`
  para serializar correlativos `numero` e idempotencia, seguido de
  `noche FOR SHARE → edicion FOR SHARE` para evitar inversiones de bloqueo `40P01`.
- **Trigger `BEFORE INSERT OR UPDATE OR DELETE`:**
  - Bloquea `UPDATE`, `TRUNCATE` y `DELETE` (`ACTA_JORNADA_INMODIFICABLE`), salvo
    `DELETE` bajo `edicion_eliminacion_autorizada(OLD.edicion_id)`.
  - En `INSERT`, valida edición no retirada, noche `COMPETENCIA` en `OPEN` o
    `CLOSED`, pertenencia de `planilla_recibida` a `(edicion_id, noche_id)`,
    coincidencia exacta de `hash_planilla_origen` con
    `planilla_recibida.hash_contenido` y rol `ESCRIBANO` del emisor.
- **Auditoría:** trigger `AFTER INSERT` registra `acta_planilla_jornada_generada`
  en `auditoria` dentro de la misma transacción.
- **Eliminación completa (`D21`):** `auditoria_atribuible_a_edicion` y
  `eliminar_edicion_completa` purgan `acta_planilla_jornada` (antes de
  `planilla_recibida`) y su auditoría asociada.

## 3. Formato PDF y lote por jornada

Generación pura en `pdf-lib` (`acta-jornada-contenido.js`), sin dependencias
nativas y siguiendo la identidad visual de Carnavales Goyanos:

- **Cabecera:** logotipo a color, `Acta N° 0001`, título **ACTA DE REGISTRO DE VOTACIÓN**,
  subtítulo *Registro documental de calificaciones emitidas por el jurado* y línea
  divisoria magenta.
- **Metadatos:** `Noche de evaluación`, `Fecha de evaluación`, `Escribano/a interviniente`,
  `Jurado interviniente`, `Especialidad` y `Edición` (y cadena de relevo si hubo
  traspaso de suplente).
- **Tabla `Ítems votados`:** `N°`, `Rubro`, `Ítem evaluado`, `Comparsa`,
  `Participante / Grupo` y `Puntaje` (`1`–`5` o `No se presentó (0)`), más columna
  `Autor` cuando hubo relevo con múltiples autores. Si una planilla válida no
  tiene filas puntuables, muestra una constancia explícita.
- **Constancia y firma:** párrafo `CONSTANCIA Y CONFORMIDAD` que ratifica los
  ítems y calificaciones emitidas junto a la fecha y hora de recepción oficial,
  bloque de firmas con aclaración para jurado(s) y escribano/a (sin dividirse
  entre páginas) y pie con logotipo negro, código corto de referencia
  (`Cód. XXXX-XXXX-XXXX`, derivado de los primeros 12 caracteres del hash de la
  planilla) y `DOCUMENTO DE REGISTRO Página X de Y`. El SHA-256 completo permanece
  almacenado y verificable en PostgreSQL y en la pestaña **Custodia**.
- **Lote de jornada:** `ensamblarLotePdf` concatena en un único PDF la última
  versión oficial de cada planilla recibida de la noche (emitiendo primero la
  primera versión de aquellas que aún no tenían acta).
