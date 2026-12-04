-- Inventario de solo lectura. Usar en una copia autorizada, antes y después.
BEGIN READ ONLY;

SELECT current_database() AS base_actual, current_setting('server_version') AS version_postgresql;

WITH esperadas(tabla, columnas) AS (VALUES
  ('usuarios', 'id nombre apellido direccion telefono observaciones dni_foto_url es_jubilado created_at dni email clave reset_token'),
  ('choferes', 'id nombre apellido email clave telefono domicilio dni fecha_nacimiento dni_foto_url datos_pago estado numero_movil vehiculo_modelo vehiculo_color vehiculo_patente vehiculo_foto_url foto_url lat lng is_online ultima_conexion created_at calificacion_promedio total_calificaciones carnet_foto_url tipo_chofer licencia_vencimiento suspendido'),
  ('viajes', 'id usuario_id chofer_id estado origen_lat origen_lng destino_lat destino_lng monto_calculado comision_admin distancia_km hora_inicio hora_fin metodo_pago requiere_cierre_manual created_at calificacion calificacion_comentario calificacion_etiquetas calificacion_fecha comprobante_url comprobante_estado es_fuera_de_casilda origen_direccion destino_fijo_id costo_fijo espera_minutos costo_espera'),
  ('tarifas', 'id bajada_bandera_diurna precio_100m_diurna bajada_bandera_jubilados precio_100m_jubilados bajada_bandera_nocturna precio_100m_nocturna porcentaje_comision_agencia created_at precio_espera_hora precio_km_extra'),
  ('destinos_fijos', 'id nombre_destino precio_fijo created_at'),
  ('calificaciones', 'id viaje_id chofer_id usuario_id estrellas comentario etiquetas created_at')
)
SELECT e.tabla, n.columna, coalesce(c.data_type, 'FALTANTE') AS tipo,
       c.is_nullable, c.character_maximum_length, c.numeric_precision, c.numeric_scale,
       c.column_default IS NOT NULL OR c.is_identity = 'YES' AS genera_valor
FROM esperadas e
CROSS JOIN LATERAL regexp_split_to_table(e.columnas, ' ') AS n(columna)
LEFT JOIN information_schema.columns c
  ON c.table_schema = 'public' AND c.table_name = e.tabla AND c.column_name = n.columna
ORDER BY e.tabla, n.columna;

SELECT table_name, column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('usuarios', 'choferes', 'viajes', 'tarifas', 'destinos_fijos', 'calificaciones')
  AND is_nullable = 'NO' AND column_default IS NULL AND is_identity = 'NO' AND is_generated = 'NEVER'
ORDER BY table_name, column_name;

SELECT r.relname AS tabla, c.conname AS restriccion, c.contype AS tipo,
       c.convalidated AS validada, pg_get_constraintdef(c.oid) AS definicion
FROM pg_catalog.pg_constraint c
JOIN pg_catalog.pg_class r ON r.oid = c.conrelid
JOIN pg_catalog.pg_namespace n ON n.oid = r.relnamespace
WHERE n.nspname = 'public'
  AND r.relname IN ('usuarios', 'choferes', 'viajes', 'tarifas', 'destinos_fijos', 'calificaciones')
  AND c.contype IN ('p', 'u', 'f')
ORDER BY r.relname, c.conname;

SELECT tablename, indexname
FROM pg_catalog.pg_indexes
WHERE schemaname = 'public'
  AND tablename IN ('usuarios', 'choferes', 'viajes', 'tarifas', 'destinos_fijos', 'calificaciones')
ORDER BY tablename, indexname;

ROLLBACK;
