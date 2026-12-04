BEGIN;
CREATE TABLE public.anunciantes (
  id uuid PRIMARY KEY,
  nombre_comercial text NOT NULL CHECK (length(trim(nombre_comercial)) BETWEEN 1 AND 120),
  activo boolean NOT NULL DEFAULT true
);
CREATE TABLE public.anuncios_imagenes (
  id uuid PRIMARY KEY,
  formato text NOT NULL CHECK (formato IN ('png','jpeg','webp')),
  datos bytea NOT NULL CHECK (octet_length(datos) BETWEEN 1 AND 1048576)
);
CREATE TABLE public.anuncios (
  id uuid PRIMARY KEY,
  anunciante_id uuid NOT NULL REFERENCES public.anunciantes(id),
  texto text NOT NULL CHECK (length(trim(texto)) BETWEEN 1 AND 180),
  imagen_id uuid REFERENCES public.anuncios_imagenes(id),
  inicia_en timestamptz NOT NULL,
  termina_en timestamptz NOT NULL CHECK (termina_en > inicia_en),
  activo boolean NOT NULL DEFAULT false,
  prioridad integer NOT NULL DEFAULT 0 CHECK (prioridad BETWEEN 0 AND 1000),
  rotacion_segundos integer NOT NULL DEFAULT 60 CHECK (rotacion_segundos BETWEEN 15 AND 3600),
  publico text NOT NULL CHECK (publico IN ('chofer','pasajero','ambas'))
);
CREATE INDEX anuncios_vigencia ON public.anuncios(publico, termina_en, prioridad DESC) WHERE activo;
ALTER TABLE public.anunciantes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.anuncios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.anuncios_imagenes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.anunciantes, public.anuncios, public.anuncios_imagenes FROM PUBLIC;
DO $$
DECLARE runtime text := nullif(current_setting('alberdi.runtime_role', true), '');
DECLARE tabla text;
BEGIN
  IF runtime IS NULL THEN RETURN; END IF;
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles
    WHERE rolname = runtime AND rolcanlogin AND NOT rolsuper AND NOT rolbypassrls)
  THEN RAISE EXCEPTION 'Rol de ejecución inválido'; END IF;
  FOREACH tabla IN ARRAY ARRAY['anunciantes','anuncios','anuncios_imagenes'] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON public.%I TO %I', tabla, runtime);
    EXECUTE format('CREATE POLICY publicidad_backend ON public.%I TO %I USING (true) WITH CHECK (true)', tabla, runtime);
  END LOOP;
END
$$;
COMMIT;
