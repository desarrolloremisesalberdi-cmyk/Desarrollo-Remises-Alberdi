-- Solo después de cotejar las columnas requeridas por estas consultas.
-- Resultados agregados sin IDs, credenciales, documentos ni datos de contacto.
BEGIN READ ONLY;

SELECT
  (SELECT count(*) FROM public.usuarios) AS usuarios,
  (SELECT count(*) FROM public.choferes) AS choferes,
  (SELECT count(*) FROM public.viajes) AS viajes,
  (SELECT count(*) FROM public.tarifas) AS tarifas,
  (SELECT count(*) FROM public.destinos_fijos) AS destinos_fijos,
  (SELECT count(*) FROM public.calificaciones) AS calificaciones;

SELECT count(*) FILTER (WHERE v.usuario_id IS NOT NULL AND u.id IS NULL) AS usuarios_huerfanos,
       count(*) FILTER (WHERE v.chofer_id IS NOT NULL AND c.id IS NULL) AS choferes_huerfanos,
       count(*) FILTER (WHERE v.destino_fijo_id IS NOT NULL AND d.id IS NULL) AS destinos_huerfanos,
       count(*) FILTER (WHERE v.estado IS NULL OR v.estado NOT IN
         ('solicitado', 'en_camino', 'en_viaje', 'en_curso', 'finalizado', 'cancelado')) AS otros_estados,
       sum(v.monto_calculado) AS total_importes,
       sum(v.comision_admin) AS total_comisiones,
       sum(v.costo_espera) AS total_esperas
FROM public.viajes v
LEFT JOIN public.usuarios u ON u.id = v.usuario_id
LEFT JOIN public.choferes c ON c.id = v.chofer_id
LEFT JOIN public.destinos_fijos d ON d.id = v.destino_fijo_id;

SELECT count(*) FILTER (WHERE c.viaje_id IS NOT NULL AND v.id IS NULL) AS viaje_sin_referencia,
       count(*) FILTER (WHERE c.chofer_id IS NOT NULL AND h.id IS NULL) AS chofer_sin_referencia,
       count(*) FILTER (WHERE c.usuario_id IS NOT NULL AND u.id IS NULL) AS usuario_sin_referencia,
       count(*) FILTER (WHERE c.estrellas IS NULL OR c.estrellas NOT BETWEEN 1 AND 5) AS estrellas_invalidas
FROM public.calificaciones c
LEFT JOIN public.viajes v ON v.id::text = c.viaje_id
LEFT JOIN public.choferes h ON h.id::text = c.chofer_id
LEFT JOIN public.usuarios u ON u.id::text = c.usuario_id;

SELECT count(*) AS viajes_con_calificaciones_duplicadas
FROM (
  SELECT viaje_id FROM public.calificaciones WHERE viaje_id IS NOT NULL
  GROUP BY viaje_id HAVING count(*) > 1
) AS duplicadas;

SELECT
  (SELECT count(*) FROM (
    SELECT dni FROM public.usuarios WHERE dni IS NOT NULL GROUP BY dni HAVING count(*) > 1
  ) AS duplicados) AS dni_pasajero_duplicado,
  (SELECT count(*) FROM (
    SELECT lower(email) FROM public.usuarios WHERE email IS NOT NULL GROUP BY lower(email) HAVING count(*) > 1
  ) AS duplicados) AS email_pasajero_duplicado,
  (SELECT count(*) FROM (
    SELECT dni FROM public.choferes WHERE dni IS NOT NULL GROUP BY dni HAVING count(*) > 1
  ) AS duplicados) AS dni_chofer_duplicado;

ROLLBACK;
