-- Migración 0038: el orden de presentación se congela por noche (al salir esa noche de DRAFT),
-- no de forma global al abrir la primera noche de la edición.
-- Se conserva `orden_presentacion_exigir_noche_draft_trg` para proteger toda noche abierta o cerrada.

DROP TRIGGER IF EXISTS orden_presentacion_exigir_padron_editable ON orden_presentacion;
