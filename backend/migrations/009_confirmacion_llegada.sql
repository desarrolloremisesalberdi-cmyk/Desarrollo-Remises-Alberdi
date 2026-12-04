BEGIN;

ALTER TABLE public.viajes
  ADD COLUMN IF NOT EXISTS oferta_aceptada_en timestamptz,
  ADD COLUMN IF NOT EXISTS llegada_confirmada_en timestamptz;

CREATE OR REPLACE FUNCTION public.registrar_aceptacion_viaje()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF OLD.estado = 'solicitado' AND NEW.estado = 'en_camino' AND NEW.chofer_id IS NOT NULL THEN
    NEW.oferta_aceptada_en := clock_timestamp();
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER registrar_aceptacion_viaje
BEFORE UPDATE OF estado ON public.viajes
FOR EACH ROW EXECUTE FUNCTION public.registrar_aceptacion_viaje();

COMMIT;
