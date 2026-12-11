-- Migración 0037: color primario visual opcional por comparsa (#rrggbb).
-- Es estrictamente visual (no altera puntajes ni cómputos) y viaja en la planilla del jurado
-- para derivar la paleta de la tarjeta sin conexión en la PWA.

ALTER TABLE comparsa
  ADD COLUMN IF NOT EXISTS color_primario text NULL
  CHECK (
    color_primario IS NULL
    OR color_primario ~ '^#[0-9a-f]{6}$'
  );
