const fs = require('node:fs');
const assert = require('node:assert/strict');

const [input, output] = process.argv.slice(2);
assert.ok(input && output, 'Indicá entrada GeoJSON de nodos públicos y destino del manifiesto.');
const { features } = JSON.parse(fs.readFileSync(input, 'utf8'));
const center = [-61.168056, -33.044167];
const distance = ([lng, lat]) => Math.hypot(lng - center[0], lat - center[1]);

function asPoint(feature) {
  const [lng, lat] = feature.geometry.coordinates;
  return { lat, lng };
}

function town(name) {
  const towns = features.filter(feature => feature.geometry?.type === 'Point' && feature.properties?.name === name);
  towns.sort((a, b) => distance(a.geometry.coordinates) - distance(b.geometry.coordinates));
  assert.ok(towns.length, 'No se encontró el nodo público de ' + name);
  return asPoint(towns[0]);
}

const casilda = town('Casilda');
const urbanPoints = features.filter(feature => feature.geometry?.type === 'Point' &&
  (['townhall', 'hospital'].includes(feature.properties?.amenity) ||
    ['traffic_signals', 'crossing'].includes(feature.properties?.highway)) && distance(feature.geometry.coordinates) < 0.025 &&
  distance(feature.geometry.coordinates) > 0.003);
urbanPoints.sort((a, b) => distance(a.geometry.coordinates) - distance(b.geometry.coordinates));
assert.ok(urbanPoints.length, 'No se encontró un destino urbano público de referencia en Casilda.');
const urban = urbanPoints[0];
const references = [{ name: 'Casilda, acceso urbano: ' + (urban.properties.name || urban.properties.amenity || urban.properties.highway),
  from: casilda, to: asPoint(urban) }];
for (const name of ['Arequito', 'Sanford', 'Fuentes', 'Pujato', 'Rosario', 'Los Molinos']) {
  references.push({ name: 'Casilda a ' + name, from: casilda, to: town(name) });
}
fs.writeFileSync(output, JSON.stringify(references, null, 2) + '\n');
