BEGIN;
-- Match the referenced ID type in both legacy and newly provisioned databases.
DO $$
BEGIN
  EXECUTE format($ddl$
CREATE TABLE public.cotizaciones_viaje (
  id uuid PRIMARY KEY,
  pasajero_id %s NOT NULL REFERENCES public.usuarios(id),
  creado_en timestamptz NOT NULL DEFAULT now(),
  vence_en timestamptz NOT NULL,
  datos jsonb NOT NULL,
  CHECK (vence_en > creado_en)
)
  $ddl$,
    (SELECT format_type(atttypid, atttypmod) FROM pg_attribute
     WHERE attrelid = 'public.usuarios'::regclass AND attname = 'id' AND NOT attisdropped));
END
$$;
ALTER TABLE public.viajes ADD COLUMN cotizacion_id uuid REFERENCES public.cotizaciones_viaje(id);
CREATE UNIQUE INDEX viajes_cotizacion_unica ON public.viajes(cotizacion_id) WHERE cotizacion_id IS NOT NULL;
ALTER TABLE public.cotizaciones_viaje ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cotizaciones_viaje FROM PUBLIC;
DO $$
DECLARE runtime text := nullif(current_setting('alberdi.runtime_role', true), '');
BEGIN
  IF runtime IS NULL THEN RETURN; END IF;
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles
    WHERE rolname = runtime AND rolcanlogin AND NOT rolsuper AND NOT rolbypassrls)
  THEN RAISE EXCEPTION 'Rol de ejecución inválido'; END IF;
  EXECUTE format('GRANT SELECT, INSERT ON public.cotizaciones_viaje TO %I', runtime);
  EXECUTE format('CREATE POLICY cotizaciones_viaje_backend ON public.cotizaciones_viaje TO %I USING (true) WITH CHECK (true)', runtime);
END
$$;
COMMIT;
