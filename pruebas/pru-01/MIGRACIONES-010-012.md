# Migraciones 010 a 012 en el laboratorio

## Adenda de versión 013

La migración fue autorizada y aplicada exclusivamente en el mismo laboratorio. Respaldo validado en `.env.pg-local/migration-013-20261204-081025475/alberdi_pruebas.dump`. Se compararon 272 viajes, seis campañas y seis anunciantes antes y después. Se conservó la huella de los identificadores, importes y comisiones de viajes y la de los registros de publicidad. El único cambio de esquema fue la columna opcional de sitio web con restricción HTTPS.

Se registró el sitio de Soluciones Casilda mediante la API del panel. Chrome verificó su valor en el campo editable del operador. La API del pasajero devolvió el enlace y el anuncio quedó oculto en el viaje del chofer. La campaña conserva prioridad máxima y vigencia abierta. Pasaron 195 comprobaciones HTTP y las aserciones de Socket.IO, más las suites de rutas, tarifas, publicidad y push simulado.

Fecha local 4 de diciembre de 2026. Se verificó antes de cada versión que el único listener de PostgreSQL del puerto 55432 correspondía al PID y directorio de datos de `alberdi_pruebas` en 127.0.0.1. Cada respaldo se comprobó con `pg_restore --list`. Se compararon todos los identificadores, importes y comisiones de viajes, ordenados por ID, antes y después de cada aplicación.

| Versión | Viajes antes y después | Total importes | Total comisiones | Carpeta local del respaldo |
|---|---:|---:|---:|---|
| 010 | 195 | $261.200 | $39.180 | `.env.pg-local/migration-010-20261204-072913188` |
| 011 | 204 | $271.400 | $40.710 | `.env.pg-local/migration-011-20261204-072927453` |
| 012 | 213 | $281.600 | $42.240 | `.env.pg-local/migration-012-20261204-072936957` |

Los ensayos entre versiones agregaron viajes ficticios. El primer intento de 010 se detuvo y revirtió por un delimitador SQL mal formado. Se corrigió en la 010 y 011 antes de repetir la secuencia. En la 012 se agregó el almacenamiento relacional de imágenes, la configuración de rotación y la política del rol de ejecución. En las tres se comprobó RLS, la política para el rol local del backend, permisos de lectura y alta y ausencia de permiso de borrado.

## Cotizaciones y cobertura

Se comprobó persistencia en PostgreSQL con vigencia configurable de 90 s durante la prueba. Un pasajero ficticio cotizó, un administrador ficticio cambió tarifas y el chofer obtuvo la misma cotización después de reiniciar. Se rechazaron identificadores de cotizaciones vencidas o ajenas. El importe enviado por el cliente no determina la cotización. En solicitudes con cotización el posible importe fijo proviene del servidor. El algoritmo del cobro final y las filas históricas se conservan.

Se verificó el centro y radio inicial de Casilda de 100 km, rechazo de valores inválidos y guardado por administrador. El radio modificado sobrevivió al reinicio y se restituyó el valor de ensayo. El servidor exige coordenadas verificadas de origen y destino dentro de cobertura. Los destinos fijos sin coordenadas verificadas en su registro no pueden despacharse. Sustituir sus datos requiere un relevamiento y futuras decisiones sobre el catálogo y excepciones comerciales. No se modificó la búsqueda de choferes ni la tarifa interurbana.

## Publicidad

El panel permite gestionar anunciantes y campañas, fechas, audiencia, activación, prioridad, rotación y vista previa. El backend entrega una sola campaña vigente del grupo de mayor prioridad. Entre campañas empatadas, usa la cadencia configurada más corta del grupo. Las imágenes, limitadas a 1 MiB y validadas como PNG, JPEG o WebP, se almacenan como bytes en PostgreSQL local y se entregan integradas en la respuesta autorizada. El UUID de almacenamiento permite implementar más adelante un adaptador para Supabase Storage sin cambiar el contrato de las apps. No hay URLs externas de imágenes ni rastreo comercial.

Las marquesinas consultan cambios sin recompilar. El chofer solo ve anuncios fuera de turno activo, viaje, oferta o despacho telefónico. No hay animaciones ni sonidos. Se usaron anunciantes ficticios.

## Validación y límites

El panel compiló localmente. Chrome probó los paneles del pasajero y chofer a 390 y 900 px, Abrir mapa con navegación interceptada y la recuperación del mismo viaje tras recarga y retorno de red. El apartado Publicidad cargó en navegador autenticado. Quedan pendientes la comprobación visual del GPS desactualizado, la inyección de eventos atrasados y duplicados y el ciclo completo en Android físico. Las pruebas HTTP conservaron el seguimiento compartido.

La suite final `autorizacion.cjs --web-fixture --features-012` completó 192 comprobaciones HTTP, incluidas las 157 previas, y aserciones de Socket.IO. También pasaron el simulador push, 18 comprobaciones de rutas, tarifas y cobertura y 8 del simulador de cotización y publicidad. Las capturas nuevas se guardaron en `.env.pg-local` con los nombres `panel-012-pasajero-390-reducido.png`, `panel-012-chofer-390-reducido.png` y `publicidad-20261204.png`.

WSL responde pero carece de una distribución instalada. Desde PowerShell con permisos administrativos, el usuario puede ejecutar `wsl --list --online` y `wsl --install -d Ubuntu-24.04`, verificando después `wsl --list --verbose`. Si el equipo pide reiniciar, hacerlo antes de preparar el recorte regional. No se modificó la configuración de Windows ni se descargó un mapa nacional. Siguen pendientes los recorridos reales y las mediciones de OSRM. [Instalación de WSL](https://learn.microsoft.com/en-us/windows/wsl/install)
