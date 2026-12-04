-- Aplicar una vez revisados los huérfanos. Nunca corrige ni elimina filas.
BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
DECLARE
  fk record;
BEGIN
  FOR fk IN
    SELECT c.conname
    FROM pg_catalog.pg_constraint c
    JOIN pg_catalog.pg_attribute a
      ON a.attrelid = c.conrelid AND c.conkey = ARRAY[a.attnum]
    JOIN pg_catalog.pg_attribute d
      ON d.attrelid = c.confrelid AND c.confkey = ARRAY[d.attnum] AND d.attname = 'id'
    WHERE c.conrelid = 'public.viajes'::regclass AND c.contype = 'f' AND NOT c.convalidated
      AND (a.attname = 'usuario_id' AND c.confrelid = 'public.usuarios'::regclass
        OR a.attname = 'chofer_id' AND c.confrelid = 'public.choferes'::regclass
        OR a.attname = 'destino_fijo_id' AND c.confrelid = 'public.destinos_fijos'::regclass)
  LOOP
    EXECUTE format('ALTER TABLE public.viajes VALIDATE CONSTRAINT %I', fk.conname);
  END LOOP;
END;
$$;

COMMIT;
