BEGIN;

ALTER TABLE viajes
  ADD COLUMN IF NOT EXISTS destino_direccion text,
  ADD COLUMN IF NOT EXISTS espera_iniciada_en timestamptz;

ALTER TABLE choferes
  ADD COLUMN IF NOT EXISTS gps_actualizado_en timestamptz;

COMMIT;
