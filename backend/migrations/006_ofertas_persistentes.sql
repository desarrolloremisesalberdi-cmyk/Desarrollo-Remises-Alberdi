BEGIN;
SET LOCAL lock_timeout = '5s';

-- Match the referenced ID type in both legacy and newly provisioned databases.
DO $$
BEGIN
  EXECUTE format($ddl$
ALTER TABLE public.viajes
  ADD COLUMN oferta_chofer_id %s REFERENCES public.choferes(id),
  ADD COLUMN oferta_vence_en timestamptz,
  ADD COLUMN solicitud_clave uuid
  $ddl$,
    (SELECT format_type(atttypid, atttypmod) FROM pg_attribute
     WHERE attrelid = 'public.choferes'::regclass AND attname = 'id' AND NOT attisdropped));
END
$$;
CREATE UNIQUE INDEX viajes_usuario_solicitud_clave_uidx
  ON public.viajes (usuario_id, solicitud_clave) WHERE solicitud_clave IS NOT NULL;

CREATE INDEX viajes_oferta_pendiente_idx
  ON public.viajes (oferta_chofer_id, oferta_vence_en) WHERE estado = 'solicitado';

COMMIT;
