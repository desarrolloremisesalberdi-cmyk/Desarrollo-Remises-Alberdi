# Rutas y estimaciones

Ubuntu 24.04.5 ya se registró como `Alberdi-OSRM` bajo WSL 2. Se instalaron Podman 4.9.3 y Osmium 1.16.0. Se descargó la imagen oficial de OSRM v6.0.0 fijada por digest y el ejecutable devolvió su versión dentro de un contenedor sin red. El guion `preparar-osrm-local.sh` prepara el recorte regional con límites de 4 CPU y 6 GiB y restringe el servicio al puerto 5000 en loopback.

### Matriz real de laboratorio

Se completó y se verificó contra el MD5 publicado el extracto OSM del 3 de diciembre. El recorte regional ocupa 28 MiB y el grafo MLD 209 MiB. El extractor registró 386.031.616 bytes de RAM pico. El muestreo posterior al ensayo informó 177,7 MB de RAM y 16,50 % de CPU para el servicio. Es una lectura puntual, no una prueba de carga. El contenedor quedó limitado a loopback, 4 CPU y 6 GiB. Los puntos se obtuvieron de entidades de OpenStreetMap.

| Referencia | Ida metros / segundos | Vuelta metros / segundos |
|---|---:|---:|
| Casilda a Sanatorio Regional | 654 / 61 | 782 / 70 |
| Arequito | 31.089 / 2.145 | 31.327 / 2.183 |
| Sanford | 17.065 / 973 | 17.249 / 996 |
| Fuentes | 17.317 / 866 | 17.641 / 905 |
| Pujato | 13.229 / 762 | 13.381 / 778 |
| Rosario | 59.794 / 3.108 | 60.523 / 3.139 |
| Los Molinos | 16.743 / 1.150 | 17.107 / 1.196 |

Las 14 respuestas incluyeron geometría y maniobras. El registro local es `.env.pg-local/osrm-mapas/matriz-osrm-20261204.log`. Se compararon los dos sentidos en cada referencia. Quedan pendientes la inspección de campo de sentidos de circulación, superficies y cortes, y la latencia con usuarios concurrentes.

Se comprobó la integración del backend de laboratorio con `ALBERDI_ROUTE_PROVIDER=osrm` y `ALBERDI_OSRM_ORIGIN=http://127.0.0.1:5000`. Una cotización autenticada para Casilda–Arequito devolvió 31.089 m, 2.145 s, 152 vértices, cotización versionada e importe estimado de $35.198 con la tarifa ficticia vigente. Se conservaron las pruebas automatizadas con su proveedor simulado.

En Chrome se comprobó que el aviso GPS aparece y desaparece en pasajero al alternar la marca de antigüedad en respuestas de prueba. La regresión real de API sigue comprobando el cambio mediante capturas ficticias autenticadas. Quedan pendientes la inyección de eventos atrasados y duplicados en los tres clientes y la verificación visual en operador.

Se preparó `osrm-referencias.cjs` para ensayar ida y vuelta de puntos públicos verificados mediante un OSRM en loopback. Informará longitud, duración, tamaño de geometría y maniobras. No sustituye una inspección de la ruta. En el último inventario local, los cuatro destinos fijos carecían de coordenadas. El backend rechaza su cotización si los puntos suministrados no coinciden con un registro verificado del catálogo. Se conserva el proveedor simulado.

La regresión final pasó 193 comprobaciones HTTP, las aserciones de Socket.IO y las suites locales de push, rutas y publicidad. Chrome recuperó el mismo viaje tras recargar y volver de un corte de red en pasajero, chofer y operador. Se verificaron los paneles a 390 y 900 px y Abrir mapa con navegación interceptada. La inyección de eventos atrasados y duplicados y la transición visual del GPS siguen pendientes.

## Evaluación OSRM del 4 de diciembre de 2026

El equipo dispone de 12 CPU lógicas, aproximadamente 15 GiB de RAM y 260 GiB libres en el volumen del proyecto. WSL responde, pero no tiene una distribución instalada. No se detectaron Docker, `osrm-routed` ni Osmium. Se dejó pendiente la instalación del sistema y no se descargaron extractos ni se ensayaron recorridos reales.

Para el primer ensayo se recomienda la imagen Linux oficial de OSRM en Docker o un entorno WSL2 con distribución Linux. Windows nativo requeriría preparar la cadena de compilación y sus bibliotecas. Reservar inicialmente 4 hilos, 8 GiB de RAM y 15 GiB de espacio para el recorte, preprocesado y versiones de intercambio. Son reservas de planificación por medir con el extracto. Usar el perfil de automóvil y preparar MLD con `osrm-extract`, `osrm-partition`, `osrm-customize` y `osrm-routed --algorithm mld`. Montar el resultado en solo lectura para servir, publicar únicamente en loopback y conservar en paralelo la versión previa del grafo para revertir. Registrar fecha del extracto, checksum, versión del motor y perfil. [OSRM](https://github.com/Project-OSRM/osrm-backend)

Recortar aproximadamente 125 km alrededor de Casilda para cubrir el radio de 100 km y dejar margen inicial para desvíos. Revisar rutas que toquen el borde y ampliar solo si los recorridos de referencia lo justifican. El extracto nacional de Geofabrik publicado al consultar tenía 417 MB. Priorizar un extracto regional o recorte de una copia local existente. Mantener atribución y revisar las obligaciones ODbL antes de redistribuir. [Extractos Geofabrik](https://download.geofabrik.de/south-america/argentina/index.html) · [Licencia OSM](https://www.openstreetmap.org/copyright)

La matriz de campo incluye dos sentidos dentro de Casilda y de Casilda a Arequito, Sanford, Fuentes, Pujato y Rosario, más caminos rurales y accesos urbanos. Registrar coordenadas públicas, dirección por sentido, maniobras, geometría, metros, segundos, aproximación al punto y alternativas. Comparar con calles de sentido único y restricciones conocidas. Una ruta devuelta por el motor no certifica transitabilidad, superficie, cierres temporales ni tiempos con tráfico real. El grafo se actualiza al preparar y validar un nuevo extracto.

El mismo servidor OSRM podría servir a Alberdi y Ovidio Lagos si ambos backends usan el mismo perfil vial. Separar autenticación, bases, límites y auditorías en cada sistema, evitar que el servicio de rutas registre coordenadas individuales y evaluar saturación por aplicación. Ningún sistema necesita acceso a cuentas, viajes ni bases del otro.

## Cambios del 4 de diciembre

- El proveedor se elige con `ALBERDI_ROUTE_PROVIDER=disabled|osrm|simulated`. OSRM exige un origen explícito en loopback. El lanzador de laboratorio solo permite el origen autorizado y la operación de ruta. El simulador está acotado a pruebas.
- El chofer usa un punto de partida estable y solicita una ruta nueva si se aparta 100 m del trazado, con al menos 15 s entre recálculos por desvío. La actualización por progreso exige 250 m y 25 s. No se probó el comportamiento en campo ni se extendió ese algoritmo al mapa del pasajero.
- El seguimiento público pide la ruta hacia el origen durante la aproximación y hacia el destino durante el traslado. Oculta el vehículo y el trazado cuando falta GPS vigente, ofrece recentrado y mantiene las restricciones del enlace. Las pruebas HTTP verificaron geometría simulada y la ausencia de identificadores personales en la respuesta.
- La 010 prepara la cotización versionada, incluida tarifa, condición de jubilado, coordenadas, importe, franja, geometría y vigencia. Dura 300 s por defecto, configurable mediante `ALBERDI_QUOTE_TTL_SECONDS`. La oferta vinculada accede al importe registrado aun si cambia la tarifa, sin modificar el cierre. Se probó la conservación del valor con un repositorio simulado. La prueba con cambio de tarifa en PostgreSQL, los destinos fijos sin coordenadas y el circuito obligatorio para clientes actualizados siguen pendientes.
- COB-01 valida origen y destino con coordenadas dentro de 100 km de Casilda, en distancia geográfica. El catálogo fijo sin coordenadas mantiene su flujo previo. Se preservan la búsqueda de choferes y las reglas interurbanas. La edición del centro y el radio desde el panel queda habilitada después de aplicar la 011. Solo el rol administrador puede guardar.
- PUB-01 tiene borrador de esquema, validación de texto sin HTML e imágenes PNG, JPEG o WebP limitadas a 1 MiB, y selección por vigencia, prioridad, público y rotación por minuto. Se excluye al chofer en conducción. Siguen pendientes la gestión y vista previa en panel, la marquesina, el almacenamiento de imágenes y el recodificado seguro de las imágenes antes de servirlas.

Las migraciones 010, 011 y 012 se prepararon sin aplicar. Para la 010 y 011 designar explícitamente el rol de ejecución local autorizado mediante `alberdi.runtime_role`, con respaldo y preflight previos. La 012 sigue como borrador de publicidad y no debe habilitarse por el solo hecho de aplicar las otras.

La regresión del 4 de diciembre pasó 157 comprobaciones HTTP, incluidas las 152 anteriores, y las aserciones de Socket.IO. Pasaron el simulador push, 18 comprobaciones de rutas, tarifas, cobertura y vigencia y 8 comprobaciones con almacenamiento simulado de cotización y publicidad. Compiló el panel web local. Siguen pendientes las pruebas visuales de esta iteración, la inyección de eventos en navegador y Android físico. Las capturas disponibles corresponden al ensayo previo con rutas ficticias.

## Proveedores

| Proveedor | Uso actual y evaluación |
| --- | --- |
| Google Maps | Mapa nativo, iframe web, Places y geocodificación en las apps. El portal también conserva el proxy autenticado. Los SDK de mapas y la API de rutas son productos distintos. Google puede aportar información de tráfico con las modalidades correspondientes. Falta medir cobertura y tiempos en Casilda. Compute Routes Essentials publica 10.000 solicitudes sin cargo y US$5 por cada 1.000 en el primer tramo facturable. Maps, Places y geocodificación se facturan por separado. [Precios oficiales](https://developers.google.com/maps/billing-and-pricing/pricing) |
| OSRM y OpenStreetMap | El chofer consultaba un servidor público de demostración. El nuevo adaptador acepta solo una instancia OSRM explícita en loopback. Se recomienda ensayar OSRM propio con datos de Córdoba y Santa Fe. El motor BSD-2-Clause no cobra por consulta. Hay que presupuestar alojamiento, memoria, almacenamiento, preparación y actualización de los datos. La precisión depende de la red vial disponible, del perfil de conducción y de la actualidad de los datos. [OSRM](https://github.com/Project-OSRM/osrm-backend) |
| Teselas y geocodificación abiertas | El panel y seguimiento conservan las integraciones de mapas existentes. OpenStreetMap exige atribución según ODbL. Las teselas públicas tienen una política de uso independiente, sin garantía de disponibilidad. Nominatim cumple otra función y tampoco reemplaza el enrutador. Revisar sus políticas y alternativas antes del despliegue. [Licencia OSM](https://www.openstreetmap.org/copyright) · [Política de teselas](https://operations.osmfoundation.org/policies/tiles/) |

## Contrato central

`POST /api/viajes/ruta` devuelve geometría, metros, segundos y maniobras. `POST /api/viajes/estimacion` usa esa misma distancia. Para un chofer, verifica la titularidad de la oferta vigente o del viaje y lee sus coordenadas de la base. Una ruta ausente devuelve HTTP 422. La caché del proceso limita repeticiones durante 30 segundos. La posición que se envía para seguimiento se agrupa por celdas cercanas a 100 m para reducir consultas. Falta medir desvíos reales, cuotas y latencia.

`ALBERDI_ROUTE_FIXTURES=true` habilita una geometría ficticia con métricas constantes exclusivamente en `ALBERDI_ENV=test`. El cliente la rotula como simulación. `ALBERDI_OSRM_ORIGIN` configura una instancia OSRM en loopback. El lanzador aislado actual bloquea las conexiones a otros puertos, por lo que la prueba con OSRM real requiere habilitar expresamente ese destino local. No se levantó ningún proveedor real en este ensayo.

## Tarifas

El backend usa la tarifa administrativa más reciente, condición de jubilado en la base, horario local, precio por cada 100 metros, importe fijo del catálogo y minutos de espera opcionales para la simulación. La estimación interurbana conserva la regla de referencia de 15 km del simulador previo. Aplica bajada más precio por kilómetro extra sobre todo el recorrido vial cuando corresponde. Esa regla y la fijación de una versión de tarifa por viaje requieren acuerdo comercial antes del piloto. El importe final mantiene el cálculo anterior.

Las apps muestran distancia, duración e importe estimado. Para el chofer se calcula con los datos autorizados de la oferta. Si cambia la tarifa entre dos consultas, puede cambiar el importe porque aún no se guarda una cotización versionada. Los destinos fijos necesitan coordenadas trazables para devolver distancia o duración. Se mantiene el flujo existente de precio fijo para los destinos que carecen de ellas.

## Validación local

`node pruebas/pru-01/rutas.cjs` pasó 12 comprobaciones, incluyendo bandas diurna y nocturna, domingo, jubilado, interurbano, fijo con espera y aislamiento de rutas sintéticas. La suite integral pasó 152 comprobaciones HTTP y aserciones de Socket.IO sobre la 009. Incluyó igualdad del precio estimado para pasajero y chofer en el mismo ensayo, ruta ausente, rechazo de un chofer ajeno, llegada sin GPS reciente, punto cercano explícito, reintento idempotente y un solo evento de llegada.

Android nativo dibuja la geometría sobre el mapa. Web muestra un esquema de la geometría central, sin tiles debajo. Falta validar un mapa base real en web, comparar rutas de ambos proveedores en campo, afinar los desvíos y probar la experiencia con GPS físico.

Chrome confirmó la reconexión y el mismo viaje en los tres clientes. Los paneles del chofer y pasajero se probaron a 390 y 900 px, con respuesta HTTP 200 para ruta y estimación simuladas. También se interceptó Abrir mapa para comprobar su URL. La API y el seguimiento compartido pasaron de posición desactualizada a vigente tras un pulso GPS nuevo. Quedan pendientes la prueba visual de ese cambio y los eventos atrasados y duplicados inyectados en navegador.
