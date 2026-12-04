BEGIN;
CREATE TABLE public.cobertura_servicio (
  id smallint PRIMARY KEY CHECK (id = 1),
  lat double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng double precision NOT NULL CHECK (lng BETWEEN -180 AND 180),
  radio_km double precision NOT NULL CHECK (radio_km BETWEEN 1 AND 500)
);
INSERT INTO public.cobertura_servicio VALUES (1, -33.044167, -61.168056, 100);
ALTER TABLE public.cobertura_servicio ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cobertura_servicio FROM PUBLIC;
DO $$
DECLARE runtime text := nullif(current_setting('alberdi.runtime_role', true), '');
BEGIN
  IF runtime IS NULL THEN RETURN; END IF;
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles
    WHERE rolname = runtime AND rolcanlogin AND NOT rolsuper AND NOT rolbypassrls)
  THEN RAISE EXCEPTION 'Rol de ejecución inválido'; END IF;
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON public.cobertura_servicio TO %I', runtime);
  EXECUTE format('CREATE POLICY cobertura_servicio_backend ON public.cobertura_servicio TO %I USING (true) WITH CHECK (true)', runtime);
END
$$;
COMMIT;
