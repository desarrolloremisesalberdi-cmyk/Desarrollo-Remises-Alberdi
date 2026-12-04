# Índice regional de direcciones

Datos © OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright).
El archivo casilda-addresses.json es una base derivada distribuida bajo ODbL 1.0.
Incluye calles y localidades hasta 100 km de Casilda, y alturas publicadas hasta 35 km.
Un resultado sin altura representa una ubicación aproximada. Las alturas ausentes
pueden ubicarse seleccionando un punto en el mapa.

Para regenerar, usar un extracto regional de OpenStreetMap en PBF y ejecutar
`osmium tags-filter extracto.osm.pbf nwr/addr:housenumber w/highway n/place -o filtrado.osm.pbf`,
`osmium export filtrado.osm.pbf -f geojsonseq -o filtrado.geojsonseq` y
`python backend/data/build-address-index.py filtrado.geojsonseq backend/data/casilda-addresses.json`.
El archivo de esta versión proviene del extracto Geofabrik Argentina del 3 de diciembre de 2026,
recortado previamente para OSRM en Alberdi. Las búsquedas se resuelven en el backend de Alberdi.
