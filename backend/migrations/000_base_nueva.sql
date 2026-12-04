-- Punto de partida exclusivo para una base nueva.
BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM unnest(ARRAY['usuarios', 'choferes', 'viajes', 'tarifas', 'destinos_fijos', 'calificaciones']) AS t(nombre)
    WHERE to_regclass('public.' || nombre) IS NOT NULL
  ) THEN
    RAISE EXCEPTION '000 se aplica exclusivamente a una base sin tablas de aplicación';
  END IF;
END;
$$;

CREATE TABLE public.usuarios (
    id UUID DEFAULT pg_catalog.gen_random_uuid() PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    apellido VARCHAR(100) NOT NULL,
    direccion VARCHAR(255),
    telefono VARCHAR(50) NOT NULL,
    observaciones TEXT,
    dni_foto_url TEXT,
    es_jubilado BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE public.choferes (
    id UUID DEFAULT pg_catalog.gen_random_uuid() PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    apellido VARCHAR(100) NOT NULL,
    email VARCHAR(255) UNIQUE,
    clave VARCHAR(255),
    telefono VARCHAR(50),
    domicilio VARCHAR(255),
    dni VARCHAR(20),
    fecha_nacimiento DATE,
    dni_foto_url TEXT,
    datos_pago TEXT, -- Alias, CBU, MercadoPago
    estado VARCHAR(20) DEFAULT 'inactivo', -- libre, ocupado, inactivo, deshabilitado
    numero_movil INT,
    -- Datos del Vehículo
    vehiculo_modelo VARCHAR(100),
    vehiculo_color VARCHAR(50),
    vehiculo_patente VARCHAR(20) UNIQUE,
    vehiculo_foto_url TEXT,
    foto_url TEXT,
    lat DECIMAL(10, 8),
    lng DECIMAL(11, 8),
    is_online BOOLEAN DEFAULT false,
    ultima_conexion TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE public.viajes (
    id UUID DEFAULT pg_catalog.gen_random_uuid() PRIMARY KEY,
    usuario_id UUID REFERENCES public.usuarios(id),
    chofer_id UUID REFERENCES public.choferes(id),
    estado VARCHAR(20) DEFAULT 'solicitado', -- solicitado, en_camino, en_curso, finalizado, cancelado
    origen_lat DOUBLE PRECISION,
    origen_lng DOUBLE PRECISION,
    destino_lat DOUBLE PRECISION,
    destino_lng DOUBLE PRECISION,
    monto_calculado DECIMAL(10, 2),
    comision_admin DECIMAL(10, 2),
    distancia_km DECIMAL(10, 2),
    hora_inicio TIMESTAMP WITH TIME ZONE,
    hora_fin TIMESTAMP WITH TIME ZONE,
    metodo_pago VARCHAR(50) DEFAULT 'efectivo',
    requiere_cierre_manual BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE public.tarifas (
    id SERIAL PRIMARY KEY,
    bajada_bandera_diurna DECIMAL(10, 2) NOT NULL,
    precio_100m_diurna DECIMAL(10, 2) NOT NULL,
    bajada_bandera_jubilados DECIMAL(10, 2) NOT NULL,
    precio_100m_jubilados DECIMAL(10, 2) NOT NULL,
    bajada_bandera_nocturna DECIMAL(10, 2) NOT NULL,
    precio_100m_nocturna DECIMAL(10, 2) NOT NULL,
    porcentaje_comision_agencia DECIMAL(5, 2) NOT NULL DEFAULT 15.00,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

COMMIT;
