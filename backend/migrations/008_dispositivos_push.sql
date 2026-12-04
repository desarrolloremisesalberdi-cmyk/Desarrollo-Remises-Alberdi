BEGIN;

CREATE TABLE IF NOT EXISTS dispositivos_push (
  id uuid PRIMARY KEY,
  sesion_digest text NOT NULL REFERENCES public.sesiones(token_digest),
  proveedor text NOT NULL CHECK (proveedor IN ('expo', 'simulado')),
  token_huella text NOT NULL UNIQUE,
  token_cifrado bytea NOT NULL,
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  desvinculado_en timestamptz
);

CREATE INDEX IF NOT EXISTS dispositivos_push_sesion_activa_idx
  ON dispositivos_push(sesion_digest) WHERE desvinculado_en IS NULL;

ALTER TABLE public.dispositivos_push ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dispositivos_push FROM PUBLIC;

DO $$
DECLARE runtime text := nullif(current_setting('alberdi.runtime_role', true), '');
BEGIN
  IF runtime IS NULL THEN RETURN; END IF;
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles
    WHERE rolname = runtime AND rolcanlogin AND NOT rolsuper AND NOT rolbypassrls)
  THEN RAISE EXCEPTION 'Rol de ejecución inválido'; END IF;
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON public.dispositivos_push TO %I', runtime);
  IF NOT EXISTS (SELECT FROM pg_policies WHERE schemaname = 'public'
      AND tablename = 'dispositivos_push' AND policyname = 'dispositivos_push_backend')
  THEN
    EXECUTE format('CREATE POLICY dispositivos_push_backend ON public.dispositivos_push TO %I USING (true) WITH CHECK (true)', runtime);
  END IF;
END
$$;

COMMIT;
