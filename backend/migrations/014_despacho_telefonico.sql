BEGIN;

DO $$
DECLARE
  trip_id_type text;
  runtime text := nullif(current_setting('alberdi.runtime_role', true), '');
BEGIN
  SELECT format_type(atttypid, atttypmod) INTO STRICT trip_id_type
  FROM pg_attribute
  WHERE attrelid = 'public.viajes'::regclass AND attname = 'id' AND NOT attisdropped;

  EXECUTE format('CREATE TABLE public.despacho_telefonico (
    viaje_id %s PRIMARY KEY REFERENCES public.viajes(id),
    operador_id uuid NOT NULL REFERENCES public.operadores(id),
    solicitud_clave uuid NOT NULL UNIQUE,
    movimientos jsonb NOT NULL DEFAULT ''[]''::jsonb
  )', trip_id_type);

  ALTER TABLE public.despacho_telefonico ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON public.despacho_telefonico FROM PUBLIC;
  IF runtime IS NOT NULL THEN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = runtime AND rolcanlogin AND NOT rolsuper AND NOT rolbypassrls)
    THEN RAISE EXCEPTION 'Rol de ejecución inválido'; END IF;
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON public.despacho_telefonico TO %I', runtime);
    EXECUTE format('CREATE POLICY despacho_telefonico_backend ON public.despacho_telefonico TO %I USING (true) WITH CHECK (true)', runtime);
  END IF;
END
$$;

COMMIT;
