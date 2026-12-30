-- Migración 0044: cantidad de puestos premiados por rubro (ej. 3 para Reina y Princesas).
-- Permite que el motor de resultados detecte empates en todos los puestos del podio
-- y que las actas oficiales adjudiquen cada premio del podio.

ALTER TABLE rubro_version
  ADD COLUMN puestos_premiados integer NOT NULL DEFAULT 1
  CHECK (puestos_premiados >= 1 AND puestos_premiados <= 10);
