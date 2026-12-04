-- Requiere public.viajes y public.choferes.
BEGIN;
SET LOCAL search_path TO public;

DO $$ 
BEGIN 
  -- Columnas en tabla viajes
  BEGIN
    ALTER TABLE viajes ADD COLUMN calificacion INT;
  EXCEPTION WHEN duplicate_column THEN END;
  BEGIN
    ALTER TABLE viajes ADD COLUMN calificacion_comentario TEXT;
  EXCEPTION WHEN duplicate_column THEN END;
  BEGIN
    ALTER TABLE viajes ADD COLUMN calificacion_etiquetas TEXT;
  EXCEPTION WHEN duplicate_column THEN END;
  BEGIN
    ALTER TABLE viajes ADD COLUMN calificacion_fecha TIMESTAMP WITH TIME ZONE;
  EXCEPTION WHEN duplicate_column THEN END;

  -- Columnas en tabla choferes
  BEGIN
    ALTER TABLE choferes ADD COLUMN calificacion_promedio DECIMAL(3,2) DEFAULT 5.0;
  EXCEPTION WHEN duplicate_column THEN END;
  BEGIN
    ALTER TABLE choferes ADD COLUMN total_calificaciones INT DEFAULT 0;
  EXCEPTION WHEN duplicate_column THEN END;
  BEGIN
    ALTER TABLE choferes ADD COLUMN carnet_foto_url TEXT;
  EXCEPTION WHEN duplicate_column THEN END;
  BEGIN
    ALTER TABLE choferes ADD COLUMN tipo_chofer VARCHAR(50) DEFAULT 'Titular';
  EXCEPTION WHEN duplicate_column THEN END;

  -- Tabla dedicada de calificaciones
  CREATE TABLE IF NOT EXISTS calificaciones (
    id SERIAL PRIMARY KEY,
    viaje_id TEXT,
    chofer_id TEXT,
    usuario_id TEXT,
    estrellas INT NOT NULL CHECK (estrellas >= 1 AND estrellas <= 5),
    comentario TEXT,
    etiquetas TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
  );

  -- Columnas para comprobante de pago anticipado y método de pago
  BEGIN
    ALTER TABLE viajes ADD COLUMN comprobante_url TEXT;
  EXCEPTION WHEN duplicate_column THEN END;
  BEGIN
    ALTER TABLE viajes ADD COLUMN comprobante_estado VARCHAR(20) DEFAULT NULL;
  EXCEPTION WHEN duplicate_column THEN END;
  BEGIN
    ALTER TABLE viajes ADD COLUMN metodo_pago VARCHAR(50) DEFAULT 'efectivo';
  EXCEPTION WHEN duplicate_column THEN END;
  BEGIN
    ALTER TABLE viajes ADD COLUMN es_fuera_de_casilda BOOLEAN DEFAULT FALSE;
  EXCEPTION WHEN duplicate_column THEN END;
  BEGIN
    ALTER TABLE viajes ADD COLUMN origen_direccion TEXT;
  EXCEPTION WHEN duplicate_column THEN END;
  BEGIN
    ALTER TABLE choferes ADD COLUMN ultima_conexion TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now());
  EXCEPTION WHEN duplicate_column THEN END;
END $$;

COMMIT;
