BEGIN;
ALTER TABLE public.anuncios ADD COLUMN sitio_web text
  CHECK (sitio_web IS NULL OR (length(sitio_web) <= 2048 AND sitio_web ~ '^https://'));
COMMIT;
