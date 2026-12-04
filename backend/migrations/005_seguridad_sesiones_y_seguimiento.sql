BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE public.operadores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  clave text NOT NULL,
  rol text NOT NULL CHECK (rol IN ('operador', 'administrador')),
  activo boolean NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX operadores_email_lower_uidx ON public.operadores (lower(email));

-- Match the referenced ID type in both legacy and newly provisioned databases.
DO $$
BEGIN
  EXECUTE format($ddl$
CREATE TABLE public.sesiones (
  token_digest text PRIMARY KEY CHECK (token_digest ~ '^[a-f0-9]{64}$'),
  pasajero_id %s REFERENCES public.usuarios(id),
  chofer_id %s REFERENCES public.choferes(id),
  operador_id uuid REFERENCES public.operadores(id),
  vence_en timestamptz NOT NULL,
  revocada_en timestamptz,
  CHECK (num_nonnulls(pasajero_id, chofer_id, operador_id) = 1)
)
  $ddl$,
    (SELECT format_type(atttypid, atttypmod) FROM pg_attribute
     WHERE attrelid = 'public.usuarios'::regclass AND attname = 'id' AND NOT attisdropped),
    (SELECT format_type(atttypid, atttypmod) FROM pg_attribute
     WHERE attrelid = 'public.choferes'::regclass AND attname = 'id' AND NOT attisdropped));
END
$$;
CREATE INDEX sesiones_pasajero_idx ON public.sesiones (pasajero_id) WHERE pasajero_id IS NOT NULL;
CREATE INDEX sesiones_chofer_idx ON public.sesiones (chofer_id) WHERE chofer_id IS NOT NULL;
CREATE INDEX sesiones_operador_idx ON public.sesiones (operador_id) WHERE operador_id IS NOT NULL;
CREATE INDEX sesiones_vencimiento_idx ON public.sesiones (vence_en);

-- Match the referenced ID type in both legacy and newly provisioned databases.
DO $$
BEGIN
  EXECUTE format($ddl$
CREATE TABLE public.enlaces_seguimiento (
  token_digest text PRIMARY KEY CHECK (token_digest ~ '^[a-f0-9]{64}$'),
  viaje_id %s NOT NULL REFERENCES public.viajes(id),
  creado_en timestamptz NOT NULL DEFAULT now(),
  vence_en timestamptz NOT NULL,
  revocado_en timestamptz,
  CHECK (vence_en > creado_en)
)
  $ddl$,
    (SELECT format_type(atttypid, atttypmod) FROM pg_attribute
     WHERE attrelid = 'public.viajes'::regclass AND attname = 'id' AND NOT attisdropped));
END
$$;
CREATE INDEX enlaces_seguimiento_viaje_idx ON public.enlaces_seguimiento (viaje_id);

-- Sin políticas públicas. El rol de aplicación directo se configura por separado.
ALTER TABLE public.operadores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sesiones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enlaces_seguimiento ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.operadores, public.sesiones, public.enlaces_seguimiento FROM PUBLIC;

-- The migration runner can explicitly designate the existing direct runtime role.
DO $$
DECLARE
  runtime text := nullif(current_setting('alberdi.runtime_role', true), '');
BEGIN
  IF runtime IS NULL THEN RETURN; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles
    WHERE rolname = runtime AND rolcanlogin AND NOT rolsuper AND NOT rolbypassrls
  ) THEN
    RAISE EXCEPTION 'Rol de ejecución inválido';
  END IF;
  EXECUTE format('GRANT SELECT ON public.operadores TO %I', runtime);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON public.sesiones, public.enlaces_seguimiento TO %I', runtime);
  EXECUTE format('CREATE POLICY operadores_lectura_backend ON public.operadores FOR SELECT TO %I USING (true)', runtime);
  EXECUTE format('CREATE POLICY sesiones_backend ON public.sesiones TO %I USING (true) WITH CHECK (true)', runtime);
  EXECUTE format('CREATE POLICY enlaces_backend ON public.enlaces_seguimiento TO %I USING (true) WITH CHECK (true)', runtime);
END
$$;

COMMIT;
