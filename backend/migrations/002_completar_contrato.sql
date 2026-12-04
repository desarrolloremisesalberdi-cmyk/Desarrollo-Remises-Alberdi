-- Base nueva y existente. Preserva tipos y valores de las columnas ya presentes.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.usuarios
  ADD COLUMN IF NOT EXISTS dni varchar(20),
  ADD COLUMN IF NOT EXISTS email varchar(255),
  ADD COLUMN IF NOT EXISTS clave varchar(255),
  ADD COLUMN IF NOT EXISTS reset_token text,
  ADD COLUMN IF NOT EXISTS es_jubilado boolean DEFAULT false;

ALTER TABLE public.choferes
  ADD COLUMN IF NOT EXISTS licencia_vencimiento date,
  ADD COLUMN IF NOT EXISTS suspendido boolean DEFAULT false;

ALTER TABLE public.tarifas
  ADD COLUMN IF NOT EXISTS precio_espera_hora numeric(10, 2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS precio_km_extra numeric(10, 2) DEFAULT 1100;

CREATE TABLE IF NOT EXISTS public.destinos_fijos (
  id serial PRIMARY KEY,
  nombre_destino varchar(255) NOT NULL,
  precio_fijo numeric(10, 2) NOT NULL,
  created_at timestamp DEFAULT now()
);

ALTER TABLE public.destinos_fijos
  ADD COLUMN IF NOT EXISTS nombre_destino varchar(255),
  ADD COLUMN IF NOT EXISTS precio_fijo numeric(10, 2);

-- El puente solo se instala en la variante histórica. Ambas familias de columnas
-- continúan disponibles. Las escrituras futuras pueden usar cualquiera de ellas.
CREATE FUNCTION public.alberdi_sincronizar_destino_legacy()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.nombre_destino IS NOT DISTINCT FROM OLD.nombre_destino AND NEW.nombre IS DISTINCT FROM OLD.nombre THEN
      NEW.nombre_destino := NEW.nombre;
    ELSIF NEW.nombre IS NOT DISTINCT FROM OLD.nombre AND NEW.nombre_destino IS DISTINCT FROM OLD.nombre_destino THEN
      NEW.nombre := NEW.nombre_destino;
    END IF;
    IF NEW.precio_fijo IS NOT DISTINCT FROM OLD.precio_fijo AND NEW.precio IS DISTINCT FROM OLD.precio THEN
      NEW.precio_fijo := NEW.precio;
    ELSIF NEW.precio IS NOT DISTINCT FROM OLD.precio AND NEW.precio_fijo IS DISTINCT FROM OLD.precio_fijo THEN
      NEW.precio := NEW.precio_fijo;
    END IF;
  END IF;
  NEW.nombre_destino := coalesce(NEW.nombre_destino, NEW.nombre);
  NEW.nombre := coalesce(NEW.nombre, NEW.nombre_destino);
  NEW.precio_fijo := coalesce(NEW.precio_fijo, NEW.precio);
  NEW.precio := coalesce(NEW.precio, NEW.precio_fijo);
  IF NEW.nombre IS DISTINCT FROM NEW.nombre_destino OR NEW.precio IS DISTINCT FROM NEW.precio_fijo THEN
    RAISE EXCEPTION 'Valores incompatibles de destino fijo';
  END IF;
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  columnas_legacy integer;
BEGIN
  SELECT count(*) INTO columnas_legacy
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'destinos_fijos' AND column_name IN ('nombre', 'precio');

  IF columnas_legacy = 1 THEN
    RAISE EXCEPTION 'destinos_fijos tiene una definición histórica parcial';
  ELSIF columnas_legacy = 2 THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'destinos_fijos'
        AND ((column_name IN ('nombre', 'nombre_destino')
              AND (data_type, character_maximum_length) IS DISTINCT FROM ('character varying', 255))
          OR (column_name IN ('precio', 'precio_fijo')
              AND (data_type, numeric_precision, numeric_scale) IS DISTINCT FROM ('numeric', 10, 2)))
    ) THEN
      RAISE EXCEPTION 'Revisar los tipos de las columnas de destino antes de copiar valores';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.destinos_fijos
      WHERE (nombre IS NOT NULL AND nombre_destino IS NOT NULL AND nombre IS DISTINCT FROM nombre_destino)
         OR (precio IS NOT NULL AND precio_fijo IS NOT NULL AND precio IS DISTINCT FROM precio_fijo)
    ) THEN
      RAISE EXCEPTION 'Revisar nombres o precios de destinos divergentes antes de continuar';
    END IF;

    UPDATE public.destinos_fijos
    SET nombre_destino = coalesce(nombre_destino, nombre),
        precio_fijo = coalesce(precio_fijo, precio),
        nombre = coalesce(nombre, nombre_destino),
        precio = coalesce(precio, precio_fijo)
    WHERE nombre_destino IS NULL OR precio_fijo IS NULL OR nombre IS NULL OR precio IS NULL;

    IF NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_trigger
      WHERE tgrelid = 'public.destinos_fijos'::regclass AND tgname = 'alberdi_sincronizar_destino_legacy'
        AND NOT tgisinternal
    ) THEN
      CREATE TRIGGER alberdi_sincronizar_destino_legacy
        BEFORE INSERT OR UPDATE ON public.destinos_fijos
        FOR EACH ROW EXECUTE FUNCTION public.alberdi_sincronizar_destino_legacy();
    END IF;
  END IF;
END;
$$;

ALTER TABLE public.destinos_fijos
  ALTER COLUMN nombre_destino SET NOT NULL,
  ALTER COLUMN precio_fijo SET NOT NULL;

ALTER TABLE public.viajes
  ADD COLUMN IF NOT EXISTS requiere_cierre_manual boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS destino_fijo_id integer,
  ADD COLUMN IF NOT EXISTS costo_fijo numeric(10, 2),
  ADD COLUMN IF NOT EXISTS espera_minutos integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS costo_espera numeric(10, 2) DEFAULT 0;

COMMIT;
