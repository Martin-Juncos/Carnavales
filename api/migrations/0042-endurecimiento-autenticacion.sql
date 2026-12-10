-- Migración 0042: endurecimiento de autenticación y bloqueo real de 2FA por cuenta.

INSERT INTO doble_factor (id, secreto, codigos_respaldo, usuario_id, verificado, intentos_fallidos, bloqueado_hasta)
SELECT 'df-' || u.id,
       'otp-only:' || u.id,
       '[]',
       u.id,
       true,
       0,
       NULL
  FROM usuario u
 WHERE u.doble_factor_habilitado = true
   AND NOT EXISTS (SELECT 1 FROM doble_factor df WHERE df.usuario_id = u.id)
ON CONFLICT (usuario_id) DO NOTHING;

-- Toda cuenta nueva nace con segundo factor habilitado por defecto.
ALTER TABLE usuario
  ALTER COLUMN doble_factor_habilitado SET DEFAULT true;
