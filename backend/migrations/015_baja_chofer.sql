BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
DECLARE runtime text := nullif(current_setting('alberdi.runtime_role', true), '');
BEGIN
  IF runtime IS NULL THEN RETURN; END IF;
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles
    WHERE rolname = runtime AND rolcanlogin AND NOT rolsuper AND NOT rolbypassrls)
  THEN RAISE EXCEPTION 'Rol de ejecución inválido'; END IF;
  EXECUTE format('GRANT DELETE ON public.choferes, public.sesiones, public.dispositivos_push TO %I', runtime);
  EXECUTE format('CREATE POLICY choferes_baja_backend ON public.choferes FOR DELETE TO %I USING (true)', runtime);
END
$$;

COMMIT;
