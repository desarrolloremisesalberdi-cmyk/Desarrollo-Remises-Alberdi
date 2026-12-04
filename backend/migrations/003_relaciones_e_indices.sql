-- Ejecutar después de cotejar el esquema y los datos de la base de destino.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = pg_catalog, public;

DO $$
DECLARE
  relacion record;
  origen smallint;
  destino smallint;
BEGIN
  FOR relacion IN
    SELECT * FROM (VALUES
      ('usuario_id', 'public.usuarios'::regclass, 'alberdi_viajes_usuario_fk'),
      ('chofer_id', 'public.choferes'::regclass, 'alberdi_viajes_chofer_fk'),
      ('destino_fijo_id', 'public.destinos_fijos'::regclass, 'alberdi_viajes_destino_fk')
    ) AS r(columna, tabla, restriccion)
  LOOP
    SELECT attnum INTO STRICT origen FROM pg_catalog.pg_attribute
    WHERE attrelid = 'public.viajes'::regclass AND attname = relacion.columna AND NOT attisdropped;
    SELECT attnum INTO STRICT destino FROM pg_catalog.pg_attribute
    WHERE attrelid = relacion.tabla AND attname = 'id' AND NOT attisdropped;

    IF EXISTS (
      SELECT 1 FROM pg_catalog.pg_constraint
      WHERE conrelid = 'public.viajes'::regclass AND contype = 'f' AND origen = ANY(conkey)
        AND (conkey <> ARRAY[origen] OR confrelid <> relacion.tabla OR confkey <> ARRAY[destino])
    ) THEN
      RAISE EXCEPTION 'Clave foránea histórica incompatible para viajes.%', relacion.columna;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_constraint
      WHERE conrelid = 'public.viajes'::regclass AND contype = 'f' AND conkey = ARRAY[origen]
        AND confrelid = relacion.tabla AND confkey = ARRAY[destino]
    ) THEN
      EXECUTE format('ALTER TABLE public.viajes ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %s (id) NOT VALID',
        relacion.restriccion, relacion.columna, relacion.tabla);
    END IF;
  END LOOP;
END;
$$;

CREATE INDEX alberdi_usuarios_dni_idx ON public.usuarios (dni);
CREATE INDEX alberdi_usuarios_email_idx ON public.usuarios (email);
CREATE INDEX alberdi_usuarios_email_lower_idx ON public.usuarios (lower(email));
CREATE INDEX alberdi_choferes_dni_idx ON public.choferes (dni);
CREATE INDEX alberdi_choferes_movil_idx ON public.choferes (numero_movil);
CREATE INDEX alberdi_viajes_usuario_fecha_idx ON public.viajes (usuario_id, created_at DESC);
CREATE INDEX alberdi_viajes_chofer_estado_fecha_idx ON public.viajes (chofer_id, estado, created_at DESC);
CREATE INDEX alberdi_viajes_destino_idx ON public.viajes (destino_fijo_id);
CREATE INDEX alberdi_viajes_fecha_idx ON public.viajes (created_at DESC);
CREATE INDEX alberdi_calificaciones_chofer_fecha_idx ON public.calificaciones (chofer_id, created_at DESC);

COMMIT;
