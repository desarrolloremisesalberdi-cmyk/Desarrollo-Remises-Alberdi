-- Ejecutar antes y después del cambio, en el mismo proyecto y sin escrituras
-- concurrentes de la aplicación. Comparar cantidad y huella de cada columna
-- preexistente. Una columna nueva puede añadir otra huella.
-- Devuelve datos agregados, sin mostrar IDs, documentos, hashes ni credenciales individuales.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;

WITH choferes AS (
  SELECT to_jsonb(c) AS datos FROM public.choferes c
)
SELECT count(*) AS choferes,
       count(DISTINCT datos->>'id') AS identificadores_distintos,
       count(*) FILTER (
         WHERE datos->>'clave' ~ '^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$'
       ) AS claves_con_formato_bcrypt
FROM choferes;

WITH choferes AS (
  SELECT to_jsonb(c) AS datos FROM public.choferes c
)
SELECT campo.key AS columna,
       count(*) AS filas,
       encode(sha256(convert_to(
         string_agg(
           encode(sha256(convert_to(jsonb_build_array(datos->'id', campo.value)::text, 'UTF8')), 'hex'),
           '' ORDER BY datos->>'id' COLLATE "C"
         ),
         'UTF8'
       )), 'hex') AS huella
FROM choferes
CROSS JOIN LATERAL jsonb_each(datos) AS campo
GROUP BY campo.key
ORDER BY campo.key;

ROLLBACK;
