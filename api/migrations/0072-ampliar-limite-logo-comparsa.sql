-- Migración 0072: ampliar el límite del logo visual de comparsa de 300 KB a 1 MB
-- (data URL PNG/JPEG/WebP en base64 de hasta 1 400 000 caracteres; 1 MiB en base64 + prefijo = 1 398 127).

DO $$
DECLARE restriccion record;
BEGIN
  FOR restriccion IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'comparsa'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) LIKE '%logo_data_url%'
  LOOP
    EXECUTE format('ALTER TABLE comparsa DROP CONSTRAINT %I', restriccion.conname);
  END LOOP;
END
$$;

ALTER TABLE comparsa
  ADD CONSTRAINT comparsa_logo_data_url_check CHECK (
    logo_data_url IS NULL
    OR (
      length(logo_data_url) <= 1400000
      AND logo_data_url ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$'
    )
  );
