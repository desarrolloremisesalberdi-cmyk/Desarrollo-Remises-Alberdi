BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.viajes
  ADD COLUMN oferta_chofer_id uuid REFERENCES public.choferes(id),
  ADD COLUMN oferta_vence_en timestamptz,
  ADD COLUMN solicitud_clave uuid;

CREATE UNIQUE INDEX viajes_usuario_solicitud_clave_uidx
  ON public.viajes (usuario_id, solicitud_clave) WHERE solicitud_clave IS NOT NULL;

CREATE INDEX viajes_oferta_pendiente_idx
  ON public.viajes (oferta_chofer_id, oferta_vence_en) WHERE estado = 'solicitado';

COMMIT;
